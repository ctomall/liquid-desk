import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { compareSemver, isNewer, compareOsVersion } from '../src/semver.mjs';
import {
  OtaError,
  buildManifest,
  collectArtifacts,
  decodeSignature,
  selectArtifact,
  validateManifest,
  verifyArtifact,
  verifyDetachedSignature,
} from '../src/verify.mjs';
import { checkForUpdate, downloadArtifact, fetchManifest } from '../src/client.mjs';

function makeKeypair() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return {
    privateKey,
    publicPem: publicKey.export({ type: 'spki', format: 'pem' }),
  };
}

function makeServer(routes) {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const body = routes[req.url];
      if (body === undefined) {
        res.writeHead(404).end('not found');
        return;
      }
      res.writeHead(200, { 'content-type': 'application/octet-stream' });
      res.end(body);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

test('semver: 版本比较与 prerelease 优先级', () => {
  assert.ok(compareSemver('0.2.0', '0.1.9') > 0);
  assert.ok(compareSemver('1.0.0-beta.1', '0.9.9') > 0);
  assert.ok(compareSemver('1.0.0', '1.0.0-rc.1') > 0);
  assert.ok(compareSemver('1.0.0-alpha.1', '1.0.0-alpha.2') < 0);
  assert.ok(isNewer('0.2.0', '0.2.0') === false);
  assert.ok(compareOsVersion('26.0', '26.0.0') === 0);
  assert.throws(() => compareSemver('nope', '1.0.0'));
});

test('manifest: 校验必填字段/URL/hash/重复制品', () => {
  const valid = {
    schemaVersion: 1,
    channel: 'stable',
    version: '0.2.0',
    publishedAt: '2026-12-10T00:00:00Z',
    artifacts: [
      {
        platform: 'darwin',
        arch: 'arm64',
        kind: 'dmg',
        url: 'https://example.test/LiquidDesk.dmg',
        size: 10,
        sha256: 'a'.repeat(64),
      },
    ],
  };
  assert.equal(validateManifest(valid).version, '0.2.0');
  assert.throws(() => validateManifest({ ...valid, artifacts: [] }), OtaError);
  assert.throws(() => validateManifest({ ...valid, artifacts: [{ ...valid.artifacts[0], sha256: 'bad' }] }), OtaError);
  assert.throws(() => validateManifest({ ...valid, artifacts: [{ ...valid.artifacts[0], url: 'http://example.test/a' }] }), OtaError);
  assert.throws(() => validateManifest({ ...valid, artifacts: [valid.artifacts[0], { ...valid.artifacts[0] }] }), OtaError);
  assert.equal(selectArtifact(valid, { platform: 'darwin', arch: 'x64' }), null);
  assert.equal(selectArtifact({ ...valid, artifacts: [{ ...valid.artifacts[0], arch: 'universal' }] }, { platform: 'darwin', arch: 'x64' }).arch, 'universal');
});

test('signature: 正确签名通过；篡改 manifest / 错误公钥失败', () => {
  const { privateKey, publicPem } = makeKeypair();
  const bytes = Buffer.from(JSON.stringify({ schemaVersion: 1, channel: 'stable', version: '1.0.0' }));
  const signature = sign(null, bytes, privateKey);
  assert.equal(verifyDetachedSignature(bytes, signature, publicPem), true);
  assert.throws(() => verifyDetachedSignature(Buffer.from(bytes.toString() + ' '), signature, publicPem), OtaError);
  const other = makeKeypair();
  assert.throws(() => verifyDetachedSignature(bytes, signature, other.publicPem), OtaError);
  assert.equal(decodeSignature(signature.toString('base64')).length, 64);
});

test('artifact: size/sha256 校验，篡改文件失败', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ld-ota-art-'));
  try {
    const payload = Buffer.from('installer-bytes');
    const artifactPath = join(dir, 'LiquidDesk.dmg');
    await writeFile(artifactPath, payload);
    const sha256 = (await import('node:crypto')).createHash('sha256').update(payload).digest('hex');
    const artifact = { platform: 'darwin', arch: 'arm64', kind: 'dmg', size: payload.length, sha256 };
    assert.equal((await verifyArtifact(artifact, artifactPath)).sha256, sha256);
    await writeFile(artifactPath, 'tampered');
    await assert.rejects(() => verifyArtifact(artifact, artifactPath), OtaError);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('build-manifest: collect + hash + URL', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ld-ota-build-'));
  try {
    const path = join(dir, 'LiquidDesk.dmg');
    await writeFile(path, 'hello');
    const collected = await collectArtifacts([{ platform: 'darwin', arch: 'arm64', kind: 'dmg', path }]);
    assert.equal(collected[0].size, 5);
    const manifest = buildManifest({
      version: '0.2.0',
      channel: 'stable',
      baseUrl: 'https://github.com/OWNER/REPO/releases/download/v0.2.0',
      artifacts: collected,
    });
    assert.match(manifest.artifacts[0].url, /^https:\/\/github\.com\/OWNER\/REPO\/releases\/download\/v0\.2\.0\/LiquidDesk\.dmg$/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('client: 端到端检查、签名拒绝、下载校验', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ld-ota-e2e-'));
  const artifactBytes = Buffer.from('real-installer');
  const sha256 = (await import('node:crypto')).createHash('sha256').update(artifactBytes).digest('hex');
  const { privateKey, publicPem } = makeKeypair();
  const server = await makeServer({});
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  const manifest = {
    schemaVersion: 1,
    channel: 'stable',
    version: '0.2.0',
    publishedAt: '2026-12-10T00:00:00Z',
    minimumOs: '26.0',
    artifacts: [
      {
        platform: 'darwin',
        arch: 'arm64',
        kind: 'dmg',
        url: `${base}/artifact.bin`,
        size: artifactBytes.length,
        sha256,
      },
    ],
  };
  const manifestBytes = Buffer.from(JSON.stringify(manifest));
  const signature = sign(null, manifestBytes, privateKey).toString('base64') + '\n';
  server.removeAllListeners('request');
  server.on('request', (req, res) => {
    const route = { '/latest.json': manifestBytes, '/latest.json.sig': signature, '/artifact.bin': artifactBytes }[req.url];
    if (route === undefined) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': 'application/octet-stream' });
    res.end(route);
  });

  try {
    const update = await checkForUpdate({
      feedUrl: `${base}/latest.json`,
      publicKey: publicPem,
      currentVersion: '0.1.0',
      platform: 'darwin',
      arch: 'arm64',
      osVersion: '26.0',
      allowInsecure: true,
    });
    assert.equal(update.status, 'update-available');
    assert.equal(update.artifact.sha256, sha256);

    const upToDate = await checkForUpdate({
      feedUrl: `${base}/latest.json`,
      publicKey: publicPem,
      currentVersion: '0.2.0',
      platform: 'darwin',
      arch: 'arm64',
      osVersion: '26.0',
      allowInsecure: true,
    });
    assert.equal(upToDate.status, 'up-to-date');

    const tooOld = await checkForUpdate({
      feedUrl: `${base}/latest.json`,
      publicKey: publicPem,
      currentVersion: '0.1.0',
      platform: 'darwin',
      arch: 'arm64',
      osVersion: '25.0',
      allowInsecure: true,
    });
    assert.equal(tooOld.status, 'unsupported-os');

    const downloaded = await downloadArtifact({ artifact: update.artifact, destDir: join(dir, 'dl'), allowInsecure: true });
    assert.equal(downloaded.sha256, sha256);
    assert.equal((await readFile(downloaded.path)).toString(), artifactBytes.toString());

    const badManifest = Buffer.from(JSON.stringify({ ...manifest, version: '9.9.9' }));
    server.removeAllListeners('request');
    server.on('request', (req, res) => {
      res.writeHead(200, { 'content-type': 'application/octet-stream' });
      if (req.url === '/latest.json') return res.end(badManifest);
      if (req.url === '/latest.json.sig') return res.end(signature);
      res.end(artifactBytes);
    });
    await assert.rejects(
      () => fetchManifest({ feedUrl: `${base}/latest.json`, publicKey: publicPem, allowInsecure: true }),
      (error) => error instanceof OtaError && error.code === 'OTA_SIGNATURE_INVALID',
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});


test('cli: keygen → build-manifest → sign → verify；篡改退出 3', async () => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const cli = join(root, 'ota', 'src', 'cli.mjs');
  const dir = await mkdtemp(join(tmpdir(), 'ld-ota-cli-'));
  const run = promisify(execFile);
  try {
    const artifact = join(dir, 'LiquidDesk-1.2.3-arm64.dmg');
    await writeFile(artifact, 'cli-installer');
    await run(process.execPath, [cli, 'keygen', '--out-dir', join(dir, 'keys')], { cwd: root });
    const manifest = join(dir, 'latest.json');
    const sig = join(dir, 'latest.json.sig');
    await run(process.execPath, [
      cli, 'build-manifest', '--version', '1.2.3', '--channel', 'stable',
      '--base-url', 'https://github.com/OWNER/REPO/releases/download/v1.2.3',
      '--artifact', `darwin:arm64:dmg:${artifact}`, '--out', manifest,
    ], { cwd: root });
    await run(process.execPath, [
      cli, 'sign', '--manifest', manifest, '--key', join(dir, 'keys', 'ota-private.pem'), '--out', sig,
    ], { cwd: root });
    const verified = await run(process.execPath, [
      cli, 'verify', '--manifest', manifest, '--sig', sig,
      '--public-key', join(dir, 'keys', 'ota-public.pem'), '--artifact', artifact,
    ], { cwd: root });
    const parsed = JSON.parse(verified.stdout);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.version, '1.2.3');

    const tampered = join(dir, 'tampered.json');
    await writeFile(tampered, (await readFile(manifest, 'utf8')) + ' ');
    await assert.rejects(
      () => run(process.execPath, [
        cli, 'verify', '--manifest', tampered, '--sig', sig,
        '--public-key', join(dir, 'keys', 'ota-public.pem'),
      ], { cwd: root }),
      (error) => error.code === 3 && String(error.stderr).includes('OTA_SIGNATURE_INVALID'),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
