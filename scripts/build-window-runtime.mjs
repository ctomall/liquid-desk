// 从 contracts/window-fsm.ts 生成 Electron 运行时表；--noCheck 因为窗口契约中的 token 类型
// 与 contracts/tokens.json 的已知类型漂移不该阻塞运行时表生成，契约本身仍由 gate 校验。
import { execFileSync } from 'node:child_process';
import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = join(ROOT, 'apps', 'desktop', 'src', 'generated');
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
execFileSync(join(ROOT, 'node_modules', '.bin', 'tsc'), [
  join(ROOT, 'contracts', 'window-fsm.ts'),
  join(ROOT, 'contracts', 'window-contract.ts'),
  '--outDir', OUT,
  '--module', 'esnext',
  '--target', 'es2022',
  '--moduleResolution', 'bundler',
  '--skipLibCheck',
  '--noCheck',
], { cwd: ROOT, stdio: 'inherit' });
for (const file of await readdir(OUT)) {
  if (file.endsWith('.js')) await rename(join(OUT, file), join(OUT, file.replace(/\.js$/, '.mjs')));
}
console.log('WINDOW RUNTIME GENERATED', OUT);
