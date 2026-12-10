import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { applyPending, stageUpdate } from '../src/install-adapter.mjs';
import { hashFile } from '../src/ota/verify.mjs';
import { buildDesktopUpdateZip } from '../../../scripts/lib/desktop-update-fixture.mjs';

test('install adapter: stage zip and apply app.asar to resources', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'ld-install-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixture = await buildDesktopUpdateZip({ outDir: root, version: '0.2.2' });
  const userData = join(root, 'userData');
  const resources = join(root, 'resources');
  await mkdir(resources, { recursive: true });
  await writeFile(join(resources, 'app.asar'), 'OLD APP ASAR');
  const downloaded = { path: fixture.zipPath, size: (await readFile(fixture.zipPath)).length, sha256: await hashFile(fixture.zipPath) };
  const staged = await stageUpdate({ downloaded, version: '0.2.2', userData });
  assert.equal(staged.status, 'staged');
  assert.match(staged.asarSha256, /^[0-9a-f]{64}$/);
  const applied = await applyPending({ userData, resourcesPath: resources, isPackaged: true });
  assert.equal(applied.status, 'applied');
  assert.equal(applied.version, '0.2.2');
  assert.equal(await hashFile(join(resources, 'app.asar')), staged.asarSha256);
});

test('install adapter: apply is skipped when not packaged', async () => {
  const result = await applyPending({ userData: '/tmp/does-not-matter', resourcesPath: '/tmp', isPackaged: false });
  assert.deepEqual(result, { status: 'skipped', reason: 'not-packaged' });
});


test('install adapter: AppImage file replacement keeps target executable', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'ld-appimage-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const userData = join(root, 'userData');
  const target = join(root, 'LiquidDesk.AppImage');
  const next = join(root, 'next.AppImage');
  await writeFile(target, 'OLD APPIMAGE');
  await writeFile(next, 'NEW APPIMAGE');
  const sha256 = await hashFile(next);
  const staged = await stageUpdate({ downloaded: { path: next, size: 12, sha256 }, version: '0.2.2', userData, kind: 'AppImage', appImagePath: target });
  assert.equal(staged.kind, 'AppImage');
  const applied = await applyPending({ userData, resourcesPath: root, isPackaged: true, appImagePath: target });
  assert.equal(applied.status, 'applied');
  assert.equal(applied.kind, 'AppImage');
  assert.equal(await readFile(target, 'utf8'), 'NEW APPIMAGE');
});
