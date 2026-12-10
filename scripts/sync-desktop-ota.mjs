// 把 OTA 运行时镜像进 Electron app；打包后不能引用 app 目录之外的相对路径。
import { copyFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
const ROOT = resolve(import.meta.dirname, '..');
const SRC = join(ROOT, 'ota', 'src');
const DST = join(ROOT, 'apps', 'desktop', 'src', 'ota');
await mkdir(DST, { recursive: true });
for (const file of ['client.mjs', 'verify.mjs', 'semver.mjs']) {
  await copyFile(join(SRC, file), join(DST, file));
}
console.log('DESKTOP OTA MIRROR SYNCED', DST);
