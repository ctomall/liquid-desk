// 真实 Electron 窗口截图：Xvfb + Playwright _electron + 同一个 pg 控制台。
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { bootstrapCompany, createDatabase, resetSchema } from '../services/identity/src/db.mjs';
import { startServer } from '../services/identity/src/http.mjs';
import { seedIdentityDemo } from './lib/identity-demo.mjs';
import { buildDesktopUpdateZip } from './lib/desktop-update-fixture.mjs';
import { hashFile, signManifest, validateManifest } from '../ota/src/verify.mjs';

const require = createRequire('/home/pro/.dsh-src/profiles/web/');
const { _electron: electron } = require('playwright-core');
const ROOT = join(import.meta.dirname, '..');
const OUT = '/storage/artifacts/pro/identity-electron-20261210';
const SCREENS = join(OUT, 'screens');
const DB = 'liquid_desk_identity_test';
const FEED = '/storage/artifacts/pro/identity-electron-update-20261210/feed';


async function main() {
  await mkdir(SCREENS, { recursive: true });
  const db = createDatabase({ database: DB });
  let server;
  let feedServer;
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
    await mkdir(FEED, { recursive: true });
    const updateFixture = await buildDesktopUpdateZip({ outDir: FEED, version: '0.2.2' });
    const artifactPath = updateFixture.zipPath;
    const artifactName = artifactPath.split('/').pop();
    const artifactInfo = await stat(artifactPath);
    const sha256 = await hashFile(artifactPath);
    feedServer = createServer(async (req, res) => {
      const pathName = new URL(req.url, 'http://localhost').pathname;
      const file = pathName === '/latest.json' ? join(FEED, 'latest.json')
        : pathName === '/latest.json.sig' ? join(FEED, 'latest.json.sig')
        : pathName === `/${artifactName}` ? artifactPath : null;
      if (!file) { res.writeHead(404); res.end('not found'); return; }
      try {
        const body = await readFile(file);
        res.writeHead(200, { 'content-type': file.endsWith('.json') ? 'application/json' : 'application/octet-stream', 'content-length': body.length });
        res.end(body);
      } catch {
        res.writeHead(404); res.end('not found');
      }
    });
    await new Promise((resolve) => feedServer.listen(0, '127.0.0.1', resolve));
    const feedPort = feedServer.address().port;
    const manifest = {
      schemaVersion: 1,
      channel: 'stable',
      version: '0.2.2',
      publishedAt: new Date().toISOString(),
      artifacts: [{ platform: 'linux', arch: 'x64', kind: 'zip', url: `http://127.0.0.1:${feedPort}/${artifactName}`, size: artifactInfo.size, sha256 }],
    };
    validateManifest(manifest, { allowedHosts: [`127.0.0.1:${feedPort}`], allowInsecure: true });
    const manifestPath = join(FEED, 'latest.json');
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    const privateKey = await readFile('/storage/artifacts/pro/ota-dev-keys/ota-private.pem', 'utf8');
    await writeFile(join(FEED, 'latest.json.sig'), `${await signManifest(manifestPath, privateKey)}\n`);
    electronApp = await electron.launch({
      executablePath: join(ROOT, 'node_modules', 'electron', 'dist', 'electron'),
      args: [join(ROOT, 'apps', 'desktop', 'src', 'main.mjs')],
      cwd: ROOT,
      env: {
        ...process.env,
        CONSOLE_URL: `${started.url}/console/`,
        ELECTRON_NO_SANDBOX: '1',
        ELECTRON_SOFTWARE_RENDERING: '1',
        OTA_FEED_URL: `http://127.0.0.1:${feedPort}/latest.json`,
        OTA_PUBLIC_KEY_PATH: join(ROOT, 'ota', 'keys', 'ota-public.pem'),
        OTA_ALLOW_INSECURE: '1',
        CURRENT_VERSION: '0.2.1',
      },
    });
    const page = await electronApp.firstWindow();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.waitForSelector('#login-form', { timeout: 20000 });
    await page.fill('#email', 'owner@demo.test');
    await page.fill('#password', 'DemoPass!123');
    await page.click('#login-form button[type=submit]');
    await page.waitForSelector('#content .stat-grid', { timeout: 20000 });
    await page.waitForFunction(() => document.documentElement.dataset.windowStatus === 'ready');
    await page.click('#update-button');
    await page.waitForFunction(() => document.querySelector('#modal-title')?.textContent === '软件更新');
    await page.waitForSelector('#download-update');
    const screenshots = [];
    const updateAvailablePath = join(SCREENS, 'electron-update-available.png');
    await page.screenshot({ path: updateAvailablePath });
    screenshots.push(updateAvailablePath);
    await page.click('#download-update');
    await page.waitForFunction(() => document.body.innerText.includes('已下载并校验'));
    const updateVerifiedPath = join(SCREENS, 'electron-update-verified.png');
    await page.screenshot({ path: updateVerifiedPath });
    screenshots.push(updateVerifiedPath);
    const verifiedState = await page.evaluate(() => window.desktop.getUpdateState());
    if (verifiedState.status !== 'verified') throw new Error(`OTA 状态不是 verified: ${verifiedState.status}`);
    if (verifiedState.downloaded.sha256 !== sha256) throw new Error('OTA 下载 sha256 不匹配');
    await page.click('#stage-update');
    await page.waitForFunction(() => document.body.innerText.includes('已暂存，重启应用后安装'), { timeout: 8000 }).catch(async (error) => {
      console.error('STAGE_BODY', await page.locator('#update-body').innerText());
      console.error('STAGE_STATE', JSON.stringify(await page.evaluate(() => window.desktop.getUpdateState())));
      throw error;
    });
    const updateStagedPath = join(SCREENS, 'electron-update-staged.png');
    await page.screenshot({ path: updateStagedPath });
    screenshots.push(updateStagedPath);
    const updateState = await page.evaluate(() => window.desktop.getUpdateState());
    if (updateState.status !== 'staged') throw new Error(`OTA 状态不是 staged: ${updateState.status}`);
    await page.click('#close-update');
    const desktopCheck = await page.evaluate(async () => ({
      desktop: document.documentElement.dataset.desktop,
      status: document.documentElement.dataset.windowStatus,
      state: await window.desktop.getState(),
      viewport: { width: innerWidth, height: innerHeight },
      font: getComputedStyle(document.body).fontFamily,
    }));
    const overviewPath = join(SCREENS, 'electron-overview.png');
    await page.waitForTimeout(400);
    await page.screenshot({ path: overviewPath });
    screenshots.push(overviewPath);
    for (const [name, pageName] of [['electron-users', 'users'], ['electron-roles', 'roles'], ['electron-org', 'org']]) {
      const nextWindow = electronApp.waitForEvent('window');
      await page.click(`[data-page="${pageName}"]`);
      const modulePage = await nextWindow;
      modulePage.on('pageerror', (error) => errors.push(String(error)));
      modulePage.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
      await modulePage.waitForSelector('#content', { timeout: 20000 });
      await modulePage.waitForTimeout(700);
      const path = join(SCREENS, `${name}.png`);
      await modulePage.screenshot({ path });
      screenshots.push(path);
      await modulePage.evaluate(() => window.desktop.close());
      await page.waitForTimeout(250);
    }
    await writeFile(join(OUT, 'README.md'), `# Electron 窗口实拍\n\n- Electron 45.7.0 / Xvfb / Playwright _electron\n- 窗口：1440×900，frame=false，titleBar 自绘，window-fsm 状态 \`ready\`
- 说明：Xvfb 无窗口管理器，maximize 未做视觉验收；FSM 的 close/hide/show 由 4 条单测覆盖\n- Console URL：${started.url}/console/\n- Glass tier：${desktopCheck.state.glassTier}（${desktopCheck.state.glassReason}）\n- 视口：${desktopCheck.viewport.width}×${desktopCheck.viewport.height}\n- 字体：${desktopCheck.font}\n- 页面错误：${errors.length ? errors.join(' | ') : '无'}\n- OTA：0.2.1 → 0.2.2 本地签名 fixture，zip/app.asar 下载、sha256 校验、staged 暂存通过（仅验证 adapter，不是生产发布）\n- 截图：\n${screenshots.map((path) => `  - ${path}`).join('\n')}\n`, 'utf8');
    console.log(JSON.stringify({ ok: true, desktopCheck, updateState, errors, screenshots }, null, 2));
  } finally {
    if (electronApp) await electronApp.close().catch(() => {});
    if (feedServer) await new Promise((resolve) => feedServer.close(resolve));
    if (server) await new Promise((resolve) => server.close(resolve));
    await db.close();
  }
}

main().catch((error) => {
  console.error(error?.stack ?? error?.message ?? error);
  process.exitCode = 1;
});
