// 真实 AppImage 运行截图：Xvfb + AppImage + CDP + 同一个 pg 控制台。
import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { bootstrapCompany, createDatabase, resetSchema } from '../services/identity/src/db.mjs';
import { startServer } from '../services/identity/src/http.mjs';
import { seedIdentityDemo } from './lib/identity-demo.mjs';

const require = createRequire('/home/pro/.dsh-src/profiles/web/');
const { chromium } = require('playwright-core');
const ROOT = join(import.meta.dirname, '..');
const APP = join(ROOT, 'dist', 'desktop-appimage', 'LiquidDesk-0.2.1-x86_64.AppImage');
const OUT = '/storage/artifacts/pro/identity-appimage-20261210';
const SCREENS = join(OUT, 'screens');
const USER_DATA = '/tmp/ld-appimage-user';

async function main() {
  await mkdir(SCREENS, { recursive: true });
  await rm(USER_DATA, { recursive: true, force: true });
  const db = createDatabase({ database: 'liquid_desk_identity_test' });
  let server;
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
    child = spawn(APP, ['--no-sandbox', '--remote-debugging-port=9225', `--user-data-dir=${USER_DATA}`], {
      detached: true,
      env: {
        ...process.env,
        APPIMAGE_EXTRACT_AND_RUN: '1',
        CONSOLE_URL: `${started.url}/console/`,
        ELECTRON_NO_SANDBOX: '1',
        ELECTRON_SOFTWARE_RENDERING: '1',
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
    const screenshots = [];
    for (const [name, pageName] of [['appimage-overview', null], ['appimage-users', 'users'], ['appimage-roles', 'roles']]) {
      if (pageName) await page.click(`[data-page="${pageName}"]`);
      await page.waitForTimeout(400);
      const path = join(SCREENS, `${name}.png`);
      await page.screenshot({ path });
      screenshots.push(path);
    }
    await writeFile(join(OUT, 'README.md'), `# AppImage 实拍\n\n- 产物：${APP}\n- 启动：APPIMAGE_EXTRACT_AND_RUN=1 + Xvfb + CDP\n- 窗口：${check.viewport.width}×${check.viewport.height}，desktop=${check.desktop}，status=${check.status}\n- titlebar：${check.note}\n- 页面错误：${errors.length ? errors.join(' | ') : '无'}\n- 截图：\n${screenshots.map((path) => `  - ${path}`).join('\n')}\n`, 'utf8');
    console.log(JSON.stringify({ ok: true, check, errors, screenshots }, null, 2));
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (child) { try { process.kill(-child.pid, 'SIGTERM'); } catch { try { child.kill('SIGTERM'); } catch {} } }
    if (server) await new Promise((resolve) => server.close(resolve));
    await db.close();
  }
}

main().catch((error) => {
  console.error(error?.stack ?? error?.message ?? error);
  process.exitCode = 1;
});
