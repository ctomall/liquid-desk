#!/usr/bin/env node
// LiquidDesk OTA CLI（零依赖）。
// 命令：keygen / build-manifest / sign / verify / check
// 示例见 ota/README.md。私钥只写本地 0600 文件或 GitHub Secret，绝不入库。

import { generateKeyPairSync } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  OtaError,
  buildManifest,
  collectArtifacts,
  signManifest,
  validateManifest,
  verifyArtifact,
  verifyManifestFiles,
} from './verify.mjs';
import { checkForUpdate, fetchManifest } from './client.mjs';

const HELP = `LiquidDesk OTA CLI

  node ota/src/cli.mjs keygen --out-dir .ota-keys [--force]
  node ota/src/cli.mjs build-manifest --version 0.2.0 --channel stable \\
    --base-url https://github.com/OWNER/REPO/releases/download/v0.2.0 \\
    --artifact darwin:arm64:dmg:dist/LiquidDesk.dmg --out latest.json [--minimum-os 26.0]
  node ota/src/cli.mjs sign --manifest latest.json --key .ota-keys/ota-private.pem --out latest.json.sig
  node ota/src/cli.mjs verify --manifest latest.json --sig latest.json.sig --public-key ota/keys/ota-public.pem \\
    [--artifact dist/LiquidDesk.dmg] [--json]
  node ota/src/cli.mjs check --feed https://.../latest.json --public-key ota/keys/ota-public.pem \\
    --current 0.1.0 [--platform darwin] [--arch arm64] [--os 26.0] [--channel stable] [--json]
  node ota/src/cli.mjs manifest --feed ... --public-key ... [--json]   # 仅签名校验 + 打印 manifest

退出码：0 成功；2 用法；3 校验失败。
`;

function usage(message) {
  if (message) console.error(message);
  console.error(HELP);
  process.exitCode = 2;
}

function requireArg(values, name) {
  if (!values[name]) throw new OtaError('OTA_USAGE', `缺少 --${name}`);
  return values[name];
}

function parseArtifactSpec(spec) {
  const parts = spec.split(':');
  if (parts.length !== 4) throw new OtaError('OTA_USAGE', `--artifact 格式应为 platform:arch:kind:path，收到 ${spec}`);
  const [platform, arch, kind, path] = parts;
  return { platform, arch, kind, path };
}

async function commandKeygen(values) {
  const outDir = values['out-dir'] ?? '.ota-keys';
  await mkdir(outDir, { recursive: true });
  const privatePath = join(outDir, 'ota-private.pem');
  const publicPath = join(outDir, 'ota-public.pem');
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
  await writeFile(privatePath, privatePem, { mode: 0o600, flag: values.force ? 'w' : 'wx' });
  await writeFile(publicPath, publicPem, { mode: 0o644, flag: values.force ? 'w' : 'wx' });
  console.log(JSON.stringify({ privateKey: privatePath, publicKey: publicPath }, null, 2));
}

async function commandBuildManifest(values) {
  const version = requireArg(values, 'version');
  const channel = values.channel ?? 'stable';
  const baseUrl = requireArg(values, 'base-url');
  const out = values.out ?? 'latest.json';
  const artifactSpecs = (values.artifact ?? []).map(parseArtifactSpec);
  if (artifactSpecs.length === 0) throw new OtaError('OTA_USAGE', '至少一个 --artifact');
  const collected = await collectArtifacts(artifactSpecs);
  const manifest = buildManifest({
    version,
    channel,
    baseUrl,
    artifacts: collected,
    minimumOs: values['minimum-os'],
  });
  validateManifest(manifest);
  await writeFile(out, JSON.stringify(manifest, null, 2) + '\n');
  console.log(JSON.stringify({ manifest: out, version, channel, artifacts: manifest.artifacts.length }, null, 2));
}

async function commandSign(values) {
  const manifestPath = requireArg(values, 'manifest');
  const keyPath = requireArg(values, 'key');
  const out = values.out ?? `${manifestPath}.sig`;
  const privateKey = await readFile(keyPath, 'utf8');
  const signature = await signManifest(manifestPath, privateKey);
  await writeFile(out, signature + '\n', { mode: 0o644 });
  console.log(JSON.stringify({ manifest: manifestPath, signature: out, algorithm: 'ed25519' }, null, 2));
}

async function commandVerify(values) {
  const manifest = await verifyManifestFiles({
    manifestPath: requireArg(values, 'manifest'),
    signaturePath: requireArg(values, 'sig'),
    publicKeyPath: requireArg(values, 'public-key'),
  });
  let artifactResult = null;
  const artifactPath = Array.isArray(values.artifact) ? values.artifact[0] : values.artifact;
  if (artifactPath) {
    const artifact = manifest.artifacts.find((candidate) => candidate.url.endsWith(`/${artifactPath.split('/').pop()}`));
    if (!artifact) throw new OtaError('OTA_ARTIFACT_NOT_IN_MANIFEST', '制品不在 manifest 中');
    artifactResult = await verifyArtifact(artifact, artifactPath);
  }
  console.log(JSON.stringify({ ok: true, version: manifest.version, channel: manifest.channel, artifacts: manifest.artifacts.length, artifact: artifactResult }, null, 2));
}

async function commandCheck(values) {
  const publicKey = await readFile(requireArg(values, 'public-key'), 'utf8');
  const result = await checkForUpdate({
    feedUrl: requireArg(values, 'feed'),
    publicKey,
    currentVersion: requireArg(values, 'current'),
    platform: values.platform ?? process.platform,
    arch: values.arch ?? process.arch,
    osVersion: values.os ?? process.getSystemVersion?.() ?? '0.0',
    channel: values.channel ?? 'stable',
    allowInsecure: Boolean(values['allow-insecure']),
  });
  console.log(JSON.stringify(result, null, 2));
  if (result.status === 'update-available' && values.download) {
    const { downloadArtifact } = await import('./client.mjs');
    const downloaded = await downloadArtifact({
      artifact: result.artifact,
      destDir: values.download,
      allowInsecure: Boolean(values['allow-insecure']),
    });
    console.log(JSON.stringify({ downloaded }, null, 2));
  }
}

async function commandManifest(values) {
  const publicKey = await readFile(requireArg(values, 'public-key'), 'utf8');
  const result = await fetchManifest({
    feedUrl: requireArg(values, 'feed'),
    publicKey,
    allowInsecure: Boolean(values['allow-insecure']),
  });
  console.log(JSON.stringify(result.manifest, null, 2));
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      'out-dir': { type: 'string' },
      force: { type: 'boolean' },
      version: { type: 'string' },
      channel: { type: 'string' },
      'base-url': { type: 'string' },
      artifact: { type: 'string', multiple: true },
      out: { type: 'string' },
      'minimum-os': { type: 'string' },
      manifest: { type: 'string' },
      key: { type: 'string' },
      sig: { type: 'string' },
      'public-key': { type: 'string' },
      feed: { type: 'string' },
      current: { type: 'string' },
      platform: { type: 'string' },
      arch: { type: 'string' },
      os: { type: 'string' },
      download: { type: 'string' },
      'allow-insecure': { type: 'boolean' },
      json: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  const command = positionals[0];
  if (!command || values.help) {
    console.log(HELP);
    return;
  }
  const dispatch = {
    keygen: commandKeygen,
    'build-manifest': commandBuildManifest,
    sign: commandSign,
    verify: commandVerify,
    check: commandCheck,
    manifest: commandManifest,
  };
  const handler = dispatch[command];
  if (!handler) return usage(`未知命令: ${command}`);
  await handler(values);
}

main().catch((error) => {
  if (error instanceof OtaError) {
    console.error(`OTA_ERROR ${error.code}: ${error.message}`);
    process.exitCode = 3;
    return;
  }
  console.error(error?.stack ?? error?.message ?? error);
  process.exitCode = 3;
});
