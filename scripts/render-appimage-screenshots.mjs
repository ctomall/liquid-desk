// 真实 AppImage 运行截图：Xvfb + AppImage + CDP + 同一个 pg 控制台。
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { bootstrapCompany, createDatabase, resetSchema } from '../services/identity/src/db.mjs';
import { startServer } from '../services/identity/src/http.mjs';
import { seedIdentityDemo } from './lib/identity-demo.mjs';
import { hashFile, signManifest, validateManifest } from '../ota/src/verify.mjs';

const require = createRequire('/home/pro/.dsh-src/profiles/web/');
const { chromium } = require('playwright-core');
const ROOT = join(import.meta.dirname, '..');
const APP = join(ROOT, 'dist', 'desktop-appimage', 'LiquidDesk-0.2.1-x86_64.AppImage');
const OUT = '/storage/artifacts/pro/identity-appimage-20261210';
const SCREENS = join(OUT, 'screens');
const USER_DATA = '/tmp/ld-appimage-user';
const UPDATE = '/storage/artifacts/pro/identity-appimage-update-20261210';
const NEW_IMAGE = join(UPDATE, 'build', 'LiquidDesk-0.2.2-x86_64.AppImage');
const FEED = join(UPDATE, 'feed');

async function main() {
  await mkdir(SCREENS, { recursive: true });
  await rm(USER_DATA, { recursive: true, force: true });
  const db = createDatabase({ database: 'liquid_desk_identity_test' });
  let server;
  let feedServer;
  let child;
  let browser;
  try {
    await resetSchema(db);
    await bootstrapCompany(db, {
      name: 'LiquidDesk Demo', slug: 'demo', ownerEmail: 'owner@demo.test',
      ownerPassword: 'DemoPass!123', ownerName: 'Demo Owner', platformAdmin: false,
    });
    const started = await startServer(db, {
      port: 0, host: '127.0.0.1',
      staticDir: join(ROOT, 'apps', 'identity-console'),
      tokensCss: join(ROOT, 'apps', 'desktop', 'src', 'layers', 'contracts', 'generated', 'tokens.css'),
    });
    server = started.server;
    await seedIdentityDemo(started.url);
    await mkdir(FEED, { recursive: true });
    const imageInfo = await stat(NEW_IMAGE);
    const imageSha = await hashFile(NEW_IMAGE);
    feedServer = createServer(async (req, res) => {
      const pathName = new URL(req.url, 'http://localhost').pathname;
      const file = pathName === '/latest.json' ? join(FEED, 'latest.json')
        : pathName === '/latest.json.sig' ? join(FEED, 'latest.json.sig')
        : pathName === '/LiquidDesk-0.2.2-x86_64.AppImage' ? NEW_IMAGE : null;
      if (!file) { res.writeHead(404); res.end('not found'); return; }
      try { const body = await readFile(file); res.writeHead(200, { 'content-type': file.endsWith('.json') ? 'application/json' : 'application/octet-stream', 'content-length': body.length }); res.end(body); } catch { res.writeHead(404); res.end('not found'); }
    });
    await new Promise((resolve) => feedServer.listen(0, '127.0.0.1', resolve));
    const feedPort = feedServer.address().port;
    const manifest = { schemaVersion: 1, channel: 'stable', version: '0.2.2', publishedAt: new Date().toISOString(), artifacts: [{ platform: 'linux', arch: 'x64', kind: 'AppImage', url: `http://127.0.0.1:${feedPort}/LiquidDesk-0.2.2-x86_64.AppImage`, size: imageInfo.size, sha256: imageSha }] };
    validateManifest(manifest, { allowedHosts: [`127.0.0.1:${feedPort}`], allowInsecure: true });
    const manifestPath = join(FEED, 'latest.json');
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    const privateKey = await readFile('/storage/artifacts/pro/ota-dev-keys/ota-private.pem', 'utf8');
    await writeFile(join(FEED, 'latest.json.sig'), `${await signManifest(manifestPath, privateKey)}\n`);
    child = spawn(APP, ['--no-sandbox', '--remote-debugging-port=9225', `--user-data-dir=${USER_DATA}`], {
      detached: true,
      env: {
        ...process.env,
        APPIMAGE_EXTRACT_AND_RUN: '1',
        CONSOLE_URL: `${started.url}/console/`,
        ELECTRON_NO_SANDBOX: '1',
        ELECTRON_SOFTWARE_RENDERING: '1',
        APPIMAGE: APP,
        OTA_FEED_URL: `http://127.0.0.1:${feedPort}/latest.json`,
        OTA_PUBLIC_KEY_PATH: join(ROOT, 'ota', 'keys', 'ota-public.pem'),
        OTA_ALLOW_INSECURE: '1',
        CURRENT_VERSION: '0.2.1',
      },
      stdio: 'pipe',
    });
    const errors = [];
    for (let i = 0; i < 40; i += 1) {
      try { browser = await chromium.connectOverCDP('http://127.0.0.1:9225'); break; } catch { await new Promise((resolve) => setTimeout(resolve, 500)); }
    }
    if (!browser) throw new Error('AppImage CDP 连接失败');
    const page = browser.contexts().flatMap((context) => context.pages())[0];
    if (!page) throw new Error('AppImage 没有页面');
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.waitForSelector('#login-form', { timeout: 20000 });
    await page.fill('#company', 'demo');
    await page.fill('#email', 'owner@demo.test');
    await page.fill('#password', 'DemoPass!123');
    await page.click('#login-form button[type=submit]');
    await page.waitForSelector('#content .stat-grid', { timeout: 20000 });
    await page.waitForFunction(() => document.documentElement.dataset.windowStatus === 'ready');
    const check = await page.evaluate(() => ({
      desktop: document.documentElement.dataset.desktop,
      status: document.documentElement.dataset.windowStatus,
      note: document.querySelector('.titlebar-note')?.textContent,
      viewport: { width: innerWidth, height: innerHeight },
    }));
    await page.click('#update-button');
    await page.waitForFunction(() => document.querySelector('#modal-title')?.textContent === '软件更新');
    await page.waitForSelector('#download-update');
    const screenshots = [];
    const updateAvailablePath = join(SCREENS, 'appimage-update-available.png');
    await page.screenshot({ path: updateAvailablePath });
    screenshots.push(updateAvailablePath);
    await page.click('#download-update');
    await page.waitForFunction(() => document.body.innerText.includes('已下载并校验'), { timeout: 30000 });
    await page.click('#stage-update');
    await page.waitForFunction(() => document.body.innerText.includes('已暂存，重启应用后安装'), { timeout: 30000 }).catch(async (error) => {
      console.error('STAGE_BODY', await page.locator('#update-body').innerText());
      console.error('STAGE_STATE', JSON.stringify(await page.evaluate(() => window.desktop.getUpdateState())));
      throw error;
    });
    const updateStagedPath = join(SCREENS, 'appimage-update-staged.png');
    await page.screenshot({ path: updateStagedPath });
    screenshots.push(updateStagedPath);
    await page.click('#close-update');
    for (const [name, pageName] of [['appimage-overview', null], ['appimage-users', 'users'], ['appimage-roles', 'roles']]) {
      if (pageName) await page.click(`[data-page="${pageName}"]`);
      await page.waitForTimeout(400);
      const path = join(SCREENS, `${name}.png`);
      await page.screenshot({ path });
      screenshots.push(path);
    }
    await writeFile(join(OUT, 'README.md'), `# AppImage 实拍\n\n- 产物：${APP}\n- 启动：APPIMAGE_EXTRACT_AND_RUN=1 + Xvfb + CDP\n- 窗口：${check.viewport.width}×${check.viewport.height}，desktop=${check.desktop}，status=${check.status}\n- titlebar：${check.note}\n- OTA：0.2.1 → 0.2.2 AppImage，签名/下载/暂存验证\n- 页面错误：${errors.length ? errors.join(' | ') : '无'}\n- 截图：\n${screenshots.map((path) => `  - ${path}`).join('\n')}\n`, 'utf8');
    console.log(JSON.stringify({ ok: true, check, errors, screenshots }, null, 2));
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (feedServer) await new Promise((resolve) => feedServer.close(resolve));
    if (child) { try { process.kill(-child.pid, 'SIGTERM'); } catch { try { child.kill('SIGTERM'); } catch {} } }
    if (server) await new Promise((resolve) => server.close(resolve));
    await db.close();
  }
}

main().catch((error) => {
  console.error(error?.stack ?? error?.message ?? error);
  process.exitCode = 1;
});
