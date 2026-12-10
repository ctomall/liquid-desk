// Electron OTA adapter：检查签名 manifest、下载制品、校验 size/sha256。
// 不负责替换 app（安装器/平台签名仍未实现）；状态广播给 renderer。
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkForUpdate, downloadArtifact } from './ota/client.mjs';
import { stageUpdate } from './install-adapter.mjs';

function serialize(result) {
  return {
    status: result.status,
    currentVersion: result.currentVersion,
    version: result.manifest?.version,
    channel: result.manifest?.channel,
    minimumOs: result.minimumOs,
    artifact: result.artifact
      ? { kind: result.artifact.kind, platform: result.artifact.platform, arch: result.artifact.arch, size: result.artifact.size, sha256: result.artifact.sha256, url: result.artifact.url }
      : null,
  };
}

export function createUpdateManager({ send, currentVersion, publicKeyPath, feedUrl, allowInsecure = false, tempDir, userData }) {
  let state = { status: 'idle', currentVersion };
  let lastArtifact = null;
  const emit = () => { try { send?.(state); } catch { /* window may be destroyed */ } };

  async function check() {
    state = { status: 'checking', currentVersion };
    emit();
    try {
      const publicKey = await readFile(publicKeyPath, 'utf8');
      const result = await checkForUpdate({
        feedUrl,
        publicKey,
        currentVersion,
        platform: process.platform,
        arch: process.arch,
        osVersion: process.getSystemVersion?.() ?? '0.0',
        channel: process.env.OTA_CHANNEL ?? 'stable',
        allowInsecure,
      });
      lastArtifact = result.artifact ?? null;
      state = { status: result.status, currentVersion, result: serialize(result) };
      emit();
      return serialize(result);
    } catch (error) {
      state = { status: 'error', currentVersion, error: { code: error.code ?? 'OTA_ERROR', message: error.message } };
      emit();
      throw error;
    }
  }

  async function download() {
    if (!lastArtifact) throw new Error('没有已检查到的可用制品');
    state = { ...state, status: 'downloading', currentVersion };
    emit();
    try {
      const downloaded = await downloadArtifact({
        artifact: lastArtifact,
        destDir: tempDir ?? join(process.cwd(), '.ota-downloads'),
        allowInsecure,
      });
      state = { ...state, status: 'verified', currentVersion, downloaded };
      emit();
      return downloaded;
    } catch (error) {
      state = { ...state, status: 'error', currentVersion, error: { code: error.code ?? 'OTA_ERROR', message: error.message } };
      emit();
      throw error;
    }
  }

  async function stage() {
    if (!state.downloaded) throw new Error('没有已下载的更新');
    if (!state.result?.version) throw new Error('没有可暂存版本');
    state = { ...state, status: 'staging', currentVersion };
    emit();
    try {
      const staged = await stageUpdate({ downloaded: state.downloaded, version: state.result.version, userData, kind: state.result.artifact?.kind ?? 'zip', appImagePath: process.env.APPIMAGE });
      state = { ...state, status: 'staged', currentVersion, staged };
      emit();
      return staged;
    } catch (error) {
      state = { ...state, status: 'error', currentVersion, error: { code: error.code ?? 'OTA_ERROR', message: error.message } };
      emit();
      throw error;
    }
  }

  return { check, download, stage, getState: () => state };
}
