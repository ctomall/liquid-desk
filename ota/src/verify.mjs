// OTA manifest 的生成、校验、签名验证与制品校验。
// 安全边界：
// - manifest 必须由 Ed25519 私钥签名；客户端用内置公钥验证 detached signature。
// - 制品必须与 manifest 中的 sha256/size 一致；URL 默认只允许 https 与 allowlist host。
// - 本模块不负责代码签名/公证；macOS 的 Gatekeeper 仍需 Developer ID + notarization。

import { createHash, createPublicKey, sign as cryptoSign, verify as cryptoVerify } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { compareOsVersion, parseSemver } from './semver.mjs';

export const MANIFEST_SCHEMA_VERSION = 1;
export const SUPPORTED_PLATFORMS = new Set(['darwin', 'win32', 'linux']);
export const SUPPORTED_ARCHITECTURES = new Set(['arm64', 'x64', 'universal']);
export const SUPPORTED_KINDS = new Set(['dmg', 'zip', 'exe', 'msi', 'AppImage', 'deb']);

export class OtaError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'OtaError';
    this.code = code;
  }
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function assert(condition, code, message) {
  if (!condition) throw new OtaError(code, message);
}

export function validateManifest(manifest, options = {}) {
  const { allowedHosts = [], allowInsecure = false } = options;
  assert(isObject(manifest), 'OTA_MANIFEST_INVALID', 'manifest 必须是对象');
  assert(manifest.schemaVersion === MANIFEST_SCHEMA_VERSION, 'OTA_MANIFEST_SCHEMA', `schemaVersion 必须是 ${MANIFEST_SCHEMA_VERSION}`);
  assert(typeof manifest.channel === 'string' && /^[a-z][a-z0-9-]{1,31}$/.test(manifest.channel), 'OTA_MANIFEST_CHANNEL', 'channel 非法');
  parseSemver(manifest.version);
  assert(!Number.isNaN(Date.parse(manifest.publishedAt)), 'OTA_MANIFEST_TIME', 'publishedAt 必须是 ISO 时间');
  if (manifest.minimumOs !== undefined) {
    compareOsVersion(manifest.minimumOs, '0.0');
  }
  assert(Array.isArray(manifest.artifacts) && manifest.artifacts.length > 0, 'OTA_MANIFEST_ARTIFACTS', 'artifacts 不能为空');

  const seen = new Set();
  for (const artifact of manifest.artifacts) {
    assert(isObject(artifact), 'OTA_MANIFEST_ARTIFACT', 'artifact 必须是对象');
    assert(SUPPORTED_PLATFORMS.has(artifact.platform), 'OTA_MANIFEST_PLATFORM', `未知 platform: ${artifact.platform}`);
    assert(SUPPORTED_ARCHITECTURES.has(artifact.arch), 'OTA_MANIFEST_ARCH', `未知 arch: ${artifact.arch}`);
    assert(SUPPORTED_KINDS.has(artifact.kind), 'OTA_MANIFEST_KIND', `未知 kind: ${artifact.kind}`);
    assert(typeof artifact.url === 'string', 'OTA_MANIFEST_URL', 'artifact.url 必须是字符串');
    let url;
    try {
      url = new URL(artifact.url);
    } catch {
      throw new OtaError('OTA_MANIFEST_URL', `artifact.url 非法: ${artifact.url}`);
    }
    assert(url.protocol === 'https:' || (allowInsecure && url.protocol === 'http:'), 'OTA_MANIFEST_URL', 'artifact.url 必须是 https');
    if (allowedHosts.length > 0) {
      assert(allowedHosts.includes(url.host), 'OTA_MANIFEST_HOST', `artifact host 不在 allowlist: ${url.host}`);
    }
    assert(Number.isInteger(artifact.size) && artifact.size > 0, 'OTA_MANIFEST_SIZE', 'artifact.size 必须是正整数');
    assert(typeof artifact.sha256 === 'string' && /^[0-9a-f]{64}$/.test(artifact.sha256), 'OTA_MANIFEST_SHA', 'artifact.sha256 必须是 64 位小写 hex');
    const key = `${artifact.platform}:${artifact.arch}:${artifact.kind}`;
    assert(!seen.has(key), 'OTA_MANIFEST_DUPLICATE', `重复 artifact: ${key}`);
    seen.add(key);
  }
  return manifest;
}

export async function hashFile(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

export async function verifyArtifact(artifact, path) {
  const info = await stat(path);
  assert(info.isFile(), 'OTA_ARTIFACT_MISSING', `不是文件: ${path}`);
  assert(info.size === artifact.size, 'OTA_ARTIFACT_SIZE', `size 不匹配: 实际 ${info.size}, 期望 ${artifact.size}`);
  const digest = await hashFile(path);
  assert(digest === artifact.sha256, 'OTA_ARTIFACT_SHA', `sha256 不匹配: 实际 ${digest}`);
  return { path, size: info.size, sha256: digest };
}

export function verifyDetachedSignature(manifestBytes, signatureBytes, publicKeyPem) {
  assert(Buffer.isBuffer(manifestBytes), 'OTA_SIGNATURE_INPUT', 'manifestBytes 必须是 Buffer');
  assert(Buffer.isBuffer(signatureBytes), 'OTA_SIGNATURE_INPUT', 'signatureBytes 必须是 Buffer');
  assert(typeof publicKeyPem === 'string' && publicKeyPem.includes('BEGIN PUBLIC KEY'), 'OTA_PUBLIC_KEY', '公钥必须是 SPKI PEM');
  let key;
  try {
    key = createPublicKey(publicKeyPem);
  } catch {
    throw new OtaError('OTA_PUBLIC_KEY', '公钥无法解析');
  }
  const ok = cryptoVerify(null, manifestBytes, key, signatureBytes);
  assert(ok, 'OTA_SIGNATURE_INVALID', 'manifest 签名校验失败');
  return true;
}

export function decodeSignature(text) {
  const compact = String(text).replace(/\s+/g, '');
  assert(compact.length > 0, 'OTA_SIGNATURE_INVALID', '签名为空');
  const bytes = Buffer.from(compact, 'base64');
  assert(bytes.length === 64, 'OTA_SIGNATURE_INVALID', `Ed25519 签名应为 64 字节，实际 ${bytes.length}`);
  return bytes;
}

export async function verifyManifestFiles({ manifestPath, signaturePath, publicKeyPath }) {
  const [manifestBytes, signatureText, publicKeyPem] = await Promise.all([
    readFile(manifestPath),
    readFile(signaturePath, 'utf8'),
    readFile(publicKeyPath, 'utf8'),
  ]);
  verifyDetachedSignature(manifestBytes, decodeSignature(signatureText), publicKeyPem);
  let manifest;
  try {
    manifest = JSON.parse(manifestBytes.toString('utf8'));
  } catch {
    throw new OtaError('OTA_MANIFEST_JSON', 'manifest 不是合法 JSON');
  }
  validateManifest(manifest);
  return manifest;
}

export function selectArtifact(manifest, { platform, arch }) {
  const exact = manifest.artifacts.find((artifact) => artifact.platform === platform && artifact.arch === arch);
  if (exact) return exact;
  return manifest.artifacts.find((artifact) => artifact.platform === platform && artifact.arch === 'universal') ?? null;
}

export function buildManifest({ version, channel, baseUrl, artifacts, minimumOs, publishedAt = new Date().toISOString() }) {
  parseSemver(version);
  assert(typeof baseUrl === 'string' && baseUrl.startsWith('https://'), 'OTA_BASE_URL', 'baseUrl 必须是 https');
  assert(Array.isArray(artifacts) && artifacts.length > 0, 'OTA_MANIFEST_ARTIFACTS', 'artifacts 不能为空');
  return {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    channel,
    version,
    publishedAt,
    ...(minimumOs ? { minimumOs } : {}),
    artifacts: artifacts.map((artifact) => ({
      platform: artifact.platform,
      arch: artifact.arch,
      kind: artifact.kind,
      url: `${baseUrl.replace(/\/$/, '')}/${encodeURIComponent(basename(artifact.path))}`,
      size: artifact.size,
      sha256: artifact.sha256,
    })),
  };
}

export async function collectArtifacts(specs) {
  const collected = [];
  for (const spec of specs) {
    const info = await stat(spec.path);
    collected.push({
      platform: spec.platform,
      arch: spec.arch,
      kind: spec.kind,
      path: spec.path,
      size: info.size,
      sha256: await hashFile(spec.path),
    });
  }
  return collected;
}

export async function signManifest(manifestPath, privateKeyPem) {
  const bytes = await readFile(manifestPath);
  let key;
  try {
    key = cryptoSign(null, bytes, privateKeyPem);
  } catch {
    throw new OtaError('OTA_PRIVATE_KEY', '私钥无法用于 Ed25519 签名');
  }
  return key.toString('base64');
}
