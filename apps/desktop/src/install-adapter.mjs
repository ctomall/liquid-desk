// 安装 adapter：把已验证的 zip 更新解包为 app.asar，暂存到 userData；
// 打包应用下次启动时在创建窗口前替换 resources/app.asar，然后 relaunch 到新版本。
// 只处理 app.asar（应用代码）；Electron 二进制/签名/公证不在本 adapter 范围。
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { promisify } from 'node:util';

// Electron 的 fs 会把 *.asar 当虚拟归档；安装器必须用 original-fs 访问真实 app.asar。
const require = createRequire(import.meta.url);
let rawFs;
try { rawFs = require('original-fs'); } catch { rawFs = require('node:fs'); }
const copyFile = promisify(rawFs.copyFile);
const mkdir = promisify(rawFs.mkdir);
const readFile = promisify(rawFs.readFile);
const rename = promisify(rawFs.rename);
const rm = promisify(rawFs.rm);
const writeFile = promisify(rawFs.writeFile);

function hashRaw(path) {
  return new Promise((resolve, reject) => {
    const hash = require('node:crypto').createHash('sha256');
    const stream = rawFs.createReadStream(path);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

const run = promisify(execFile);

async function extractAppAsar(zipPath, dir) {
  await mkdir(dir, { recursive: true });
  await run('unzip', ['-o', zipPath, 'app.asar', '-d', dir]);
  return join(dir, 'app.asar');
}

export async function stageUpdate({ downloaded, version, userData, kind = 'zip', appImagePath }) {
  if (!downloaded?.path) throw new Error('缺少已下载制品');
  const updatesDir = join(userData, 'updates');
  await mkdir(updatesDir, { recursive: true });
  if (kind === 'AppImage') {
    const imagePath = join(updatesDir, `pending-${version}.AppImage`);
    await copyFile(downloaded.path, imagePath);
    await require('node:fs').promises.chmod(imagePath, 0o755);
    const pending = { kind, version, image: imagePath, target: appImagePath ?? null, sha256: downloaded.sha256, size: downloaded.size, stagedAt: new Date().toISOString() };
    await writeFile(join(updatesDir, 'pending.json'), JSON.stringify(pending, null, 2) + '\n');
    return { status: 'staged', ...pending };
  }
  const zipPath = join(updatesDir, `pending-${version}.zip`);
  await copyFile(downloaded.path, zipPath);
  const tempDir = join(updatesDir, `.extract-${randomUUID()}`);
  const extracted = await extractAppAsar(zipPath, tempDir);
  const asarSha256 = await hashRaw(extracted);
  const asarPath = join(updatesDir, `pending-${version}.asar`);
  await copyFile(extracted, asarPath);
  await rm(extracted, { force: true });
  await rm(tempDir, { recursive: true, force: true });
  const pending = {
    version,
    zip: zipPath,
    asar: asarPath,
    sha256: downloaded.sha256,
    asarSha256,
    size: downloaded.size,
    stagedAt: new Date().toISOString(),
    kind: 'zip',
  };
  await writeFile(join(updatesDir, 'pending.json'), JSON.stringify(pending, null, 2) + '\n');
  return { status: 'staged', ...pending };
}

export async function readPending(userData) {
  try {
    return JSON.parse(await readFile(join(userData, 'updates', 'pending.json'), 'utf8'));
  } catch {
    return null;
  }
}

export async function applyPending({ userData, resourcesPath, isPackaged, appImagePath }) {
  if (!isPackaged) return { status: 'skipped', reason: 'not-packaged' };
  const pending = await readPending(userData);
  if (!pending) return { status: 'none' };
  if (pending.kind === 'AppImage') {
    if (!appImagePath) return { status: 'skipped', reason: 'not-appimage' };
    const actualImage = await hashRaw(pending.image);
    if (actualImage !== pending.sha256) throw new Error(`pending AppImage sha256 不匹配: ${actualImage}`);
    const imageTarget = `${appImagePath}.pending`;
    await copyFile(pending.image, imageTarget);
    await require('node:fs').promises.chmod(imageTarget, 0o755);
    await rename(imageTarget, appImagePath);
    await rm(join(userData, 'updates', 'pending.json'), { force: true });
    await rm(pending.image, { force: true });
    return { status: 'applied', version: pending.version, kind: 'AppImage', sha256: actualImage };
  }
  const actual = await hashRaw(pending.asar);
  if (actual !== pending.asarSha256) throw new Error(`pending asar sha256 不匹配: ${actual}`);
  const target = join(resourcesPath, 'app.asar');
  const tempTarget = `${target}.pending`;
  await copyFile(pending.asar, tempTarget);
  await rename(tempTarget, target);
  await rm(join(userData, 'updates', 'pending.json'), { force: true });
  await rm(pending.asar, { force: true });
  await rm(pending.zip, { force: true });
  return { status: 'applied', version: pending.version, kind: 'zip', asarSha256: actual };
}
