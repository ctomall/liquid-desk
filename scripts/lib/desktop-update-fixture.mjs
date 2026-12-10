// 生成真实可暂存的 app.asar zip：复制 apps/desktop，改版本，asar pack，再 zip。
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export async function buildDesktopUpdateZip({ root = resolve(import.meta.dirname, '..', '..'), version = '0.2.2', outDir }) {
  const temp = join(outDir, `.app-${version}`);
  await rm(temp, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  await cp(join(root, 'apps', 'desktop'), temp, { recursive: true });
  await rm(join(temp, 'test'), { recursive: true, force: true });
  const packagePath = join(temp, 'package.json');
  const pkg = JSON.parse(await readFile(packagePath, 'utf8'));
  pkg.version = version;
  await writeFile(packagePath, JSON.stringify(pkg, null, 2) + '\n');
  const asarPath = join(outDir, `app-${version}.asar`);
  execFileSync(join(root, 'node_modules', '.bin', 'asar'), ['pack', temp, asarPath], { stdio: 'inherit' });
  const zipPath = join(outDir, `LiquidDesk-${version}.zip`);
  execFileSync('python3', ['-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1],"w",zipfile.ZIP_DEFLATED); z.write(sys.argv[2],"app.asar"); z.close()', zipPath, asarPath], { stdio: 'inherit' });
  await rm(temp, { recursive: true, force: true });
  return { zipPath, asarPath, version };
}
