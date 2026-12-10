// 真实 Electron 窗口截图：Xvfb + Playwright _electron + 同一个 pg 控制台。
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { bootstrapCompany, createDatabase, resetSchema } from '../services/identity/src/db.mjs';
import { startServer } from '../services/identity/src/http.mjs';
import { seedIdentityDemo } from './lib/identity-demo.mjs';

const require = createRequire('/home/pro/.dsh-src/profiles/web/');
const { _electron: electron } = require('playwright-core');
const ROOT = join(import.meta.dirname, '..');
const OUT = '/storage/artifacts/pro/identity-electron-20261210';
const SCREENS = join(OUT, 'screens');
const DB = 'liquid_desk_identity_test';

async function main() {
  await mkdir(SCREENS, { recursive: true });
  const db = createDatabase({ database: DB });
  let server;
  let electronApp;
  try {
    await resetSchema(db);
    await bootstrapCompany(db, {
      name: 'LiquidDesk Demo', slug: 'demo', ownerEmail: 'owner@demo.test',
      ownerPassword: 'DemoPass!123', ownerName: 'Demo Owner', platformAdmin: false,
    });
    const started = await startServer(db, {
      port: 0,
      host: '127.0.0.1',
      staticDir: join(ROOT, 'apps', 'identity-console'),
      tokensCss: join(ROOT, 'apps', 'desktop', 'src', 'layers', 'contracts', 'generated', 'tokens.css'),
    });
    server = started.server;
    await seedIdentityDemo(started.url);
    electronApp = await electron.launch({
      executablePath: join(ROOT, 'node_modules', 'electron', 'dist', 'electron'),
      args: [join(ROOT, 'apps', 'desktop', 'src', 'main.mjs')],
      cwd: ROOT,
      env: {
        ...process.env,
        CONSOLE_URL: `${started.url}/console/`,
        ELECTRON_NO_SANDBOX: '1',
        ELECTRON_SOFTWARE_RENDERING: '1',
      },
    });
    const page = await electronApp.firstWindow();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.waitForSelector('#login-form', { timeout: 20000 });
    await page.fill('#company', 'demo');
    await page.fill('#email', 'owner@demo.test');
    await page.fill('#password', 'DemoPass!123');
    await page.click('#login-form button[type=submit]');
    await page.waitForSelector('#content .stat-grid', { timeout: 20000 });
    await page.waitForFunction(() => document.documentElement.dataset.windowStatus === 'ready');
    const desktopCheck = await page.evaluate(async () => ({
      desktop: document.documentElement.dataset.desktop,
      status: document.documentElement.dataset.windowStatus,
      state: await window.desktop.getState(),
      viewport: { width: innerWidth, height: innerHeight },
      font: getComputedStyle(document.body).fontFamily,
    }));
    const screenshots = [];
    for (const [name, pageName] of [['electron-overview', null], ['electron-users', 'users'], ['electron-roles', 'roles'], ['electron-org', 'org']]) {
      if (pageName) await page.click(`[data-page="${pageName}"]`);
      await page.waitForTimeout(400);
      const path = join(SCREENS, `${name}.png`);
      await page.screenshot({ path });
      screenshots.push(path);
    }
    await writeFile(join(OUT, 'README.md'), `# Electron 窗口实拍\n\n- Electron 45.7.0 / Xvfb / Playwright _electron\n- 窗口：1440×900，frame=false，titleBar 自绘，window-fsm 状态 \`ready\`
- 说明：Xvfb 无窗口管理器，maximize 未做视觉验收；FSM 的 close/hide/show 由 4 条单测覆盖\n- Console URL：${started.url}/console/\n- Glass tier：${desktopCheck.state.glassTier}（${desktopCheck.state.glassReason}）\n- 视口：${desktopCheck.viewport.width}×${desktopCheck.viewport.height}\n- 字体：${desktopCheck.font}\n- 页面错误：${errors.length ? errors.join(' | ') : '无'}\n- 截图：\n${screenshots.map((path) => `  - ${path}`).join('\n')}\n`, 'utf8');
    console.log(JSON.stringify({ ok: true, desktopCheck, errors, screenshots }, null, 2));
  } finally {
    if (electronApp) await electronApp.close().catch(() => {});
    if (server) await new Promise((resolve) => server.close(resolve));
    await db.close();
  }
}

main().catch((error) => {
  console.error(error?.stack ?? error?.message ?? error);
  process.exitCode = 1;
});
