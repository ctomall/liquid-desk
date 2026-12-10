// OTA 客户端：检查更新、验证签名、下载并校验制品。
// 不负责安装/替换 app；install 由 Electron adapter 或平台安装器完成（见 ota/README.md）。
// 公开仓库可直接从 GitHub Releases 读取；私有仓库需要显式 headers（不要把 token 写进客户端）。

import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isNewer, compareOsVersion } from './semver.mjs';
import {
  OtaError,
  decodeSignature,
  selectArtifact,
  validateManifest,
  verifyDetachedSignature,
} from './verify.mjs';

const DEFAULT_ARTIFACT_HOSTS = [
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
];

async function fetchBytes(url, { fetchImpl = fetch, timeoutMs = 15000, maxBytes = 1024 * 1024, headers = {} } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { signal: controller.signal, headers, redirect: 'follow' });
    if (!response.ok) throw new OtaError('OTA_HTTP', `${url} 返回 HTTP ${response.status}`);
    const length = Number(response.headers.get('content-length') ?? 0);
    if (length > maxBytes) throw new OtaError('OTA_TOO_LARGE', `响应超过 ${maxBytes} 字节`);
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) throw new OtaError('OTA_TOO_LARGE', `响应超过 ${maxBytes} 字节`);
    return buffer;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchManifest({
  feedUrl,
  publicKey,
  fetchImpl = fetch,
  timeoutMs = 15000,
  headers = {},
  artifactHosts,
  allowInsecure = false,
} = {}) {
  if (typeof feedUrl !== 'string') throw new OtaError('OTA_FEED', 'feedUrl 必填');
  const manifestBytes = await fetchBytes(feedUrl, { fetchImpl, timeoutMs, maxBytes: 512 * 1024, headers });
  const signatureText = await fetchBytes(`${feedUrl}.sig`, { fetchImpl, timeoutMs, maxBytes: 4096, headers });
  verifyDetachedSignature(manifestBytes, decodeSignature(signatureText.toString('utf8')), publicKey);
  let manifest;
  try {
    manifest = JSON.parse(manifestBytes.toString('utf8'));
  } catch {
    throw new OtaError('OTA_MANIFEST_JSON', 'manifest 不是合法 JSON');
  }
  const feedHost = new URL(feedUrl).host;
  const allowedHosts = artifactHosts ?? [...new Set([feedHost, ...DEFAULT_ARTIFACT_HOSTS])];
  validateManifest(manifest, { allowedHosts, allowInsecure });
  return { manifest, manifestBytes, signatureText: signatureText.toString('utf8') };
}

export async function checkForUpdate({
  feedUrl,
  publicKey,
  currentVersion,
  platform,
  arch,
  osVersion,
  channel = 'stable',
  fetchImpl = fetch,
  timeoutMs = 15000,
  headers = {},
  artifactHosts,
  allowInsecure = false,
} = {}) {
  const { manifest } = await fetchManifest({
    feedUrl,
    publicKey,
    fetchImpl,
    timeoutMs,
    headers,
    artifactHosts,
    allowInsecure,
  });

  if (manifest.channel !== channel) {
    return { status: 'channel-mismatch', currentVersion, manifest };
  }
  if (!isNewer(manifest.version, currentVersion)) {
    return { status: 'up-to-date', currentVersion, manifest };
  }
  if (manifest.minimumOs && compareOsVersion(osVersion ?? '0.0', manifest.minimumOs) < 0) {
    return { status: 'unsupported-os', currentVersion, manifest, minimumOs: manifest.minimumOs };
  }
  const artifact = selectArtifact(manifest, { platform, arch });
  if (!artifact) {
    return { status: 'no-artifact', currentVersion, manifest, platform, arch };
  }
  return { status: 'update-available', currentVersion, manifest, artifact };
}

export async function downloadArtifact({
  artifact,
  destDir,
  fetchImpl = fetch,
  timeoutMs = 120000,
  headers = {},
  maxBytes = 1024 * 1024 * 1024,
  allowInsecure = false,
} = {}) {
  const url = new URL(artifact.url);
  if (url.protocol !== 'https:' && !(allowInsecure && url.protocol === 'http:')) {
    throw new OtaError('OTA_ARTIFACT_URL', 'artifact URL 必须是 https');
  }
  await mkdir(destDir, { recursive: true });
  const tempPath = join(destDir, `.download-${randomUUID()}`);
  const finalPath = join(destDir, url.pathname.split('/').pop() || 'artifact.bin');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const hash = createHash('sha256');
  let bytes = 0;
  try {
    const response = await fetchImpl(artifact.url, { signal: controller.signal, headers, redirect: 'follow' });
    if (!response.ok) throw new OtaError('OTA_HTTP', `${artifact.url} 返回 HTTP ${response.status}`);
    if (!response.body) throw new OtaError('OTA_DOWNLOAD', '响应没有 body');
    const stream = Readable.fromWeb(response.body);
    stream.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > maxBytes) controller.abort();
      hash.update(chunk);
    });
    await pipeline(stream, createWriteStream(tempPath, { mode: 0o600 }));
    if (bytes !== artifact.size) throw new OtaError('OTA_ARTIFACT_SIZE', `size 不匹配: 实际 ${bytes}, 期望 ${artifact.size}`);
    const digest = hash.digest('hex');
    if (digest !== artifact.sha256) throw new OtaError('OTA_ARTIFACT_SHA', `sha256 不匹配: 实际 ${digest}`);
    await rename(tempPath, finalPath);
    const info = await stat(finalPath);
    return { path: finalPath, size: info.size, sha256: digest };
  } catch (error) {
    await rm(tempPath, { force: true });
    if (error?.name === 'AbortError') throw new OtaError('OTA_TIMEOUT', '下载超时或超过大小上限');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
