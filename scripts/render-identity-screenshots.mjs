// 渲染身份控制台并截图：真实 pg API + 真实 Chromium（Playwright core）。
// 运行：node scripts/render-identity-screenshots.mjs
// 产物：/storage/artifacts/pro/identity-console-<date>/screens/*.png

import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { bootstrapCompany, createDatabase, resetSchema } from '../services/identity/src/db.mjs';
import { startServer } from '../services/identity/src/http.mjs';

const require = createRequire('/home/pro/.dsh-src/profiles/web/');
const { chromium } = require('playwright-core');

const OUT = '/storage/artifacts/pro/identity-console-20261210';
const SCREENS = join(OUT, 'screens');
const DB_NAME = 'liquid_desk_identity_test';

async function api(base, method, path, token, body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const parsed = text ? JSON.parse(text) : null;
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status} ${text}`);
  return parsed;
}

async function seed(base) {
  const login = await api(base, 'POST', '/api/auth/login', null, {
    companySlug: 'demo', email: 'owner@demo.test', password: 'DemoPass!123',
  });
  const token = login.token;
  const departments = {};
  for (const [key, name, code, parent] of [
    ['eng', '研发', 'eng', null],
    ['platform', '平台组', 'platform', 'eng'],
    ['product', '产品', 'product', null],
    ['design', '设计', 'design', null],
    ['hr', '人力', 'hr', null],
    ['finance', '财务', 'finance', null],
    ['marketing', '市场', 'marketing', null],
    ['sales', '销售', 'sales', null],
  ]) {
    departments[key] = await api(base, 'POST', '/api/departments', token, { name, code, ...(parent ? { parentId: departments[parent].id } : {}) });
  }
  const positions = {};
  for (const [key, name, code, dept, level] of [
    ['backend', '后端工程师', 'backend-engineer', 'platform', 'P6'],
    ['frontend', '前端工程师', 'frontend-engineer', 'platform', 'P6'],
    ['pm', '产品经理', 'product-manager', 'product', 'P7'],
    ['designer', '设计师', 'designer', 'design', 'P6'],
    ['hrbp', 'HRBP', 'hrbp', 'hr', 'P7'],
    ['finance', '财务专员', 'finance-specialist', 'finance', 'P5'],
    ['sales', '销售经理', 'sales-manager', 'sales', 'P7'],
    ['ops', '运营', 'operations', 'marketing', 'P6'],
  ]) {
    positions[key] = await api(base, 'POST', '/api/positions', token, { name, code, departmentId: departments[dept].id, level });
  }
  const deptRole = await api(base, 'POST', '/api/roles', token, {
    name: '部门 HR', code: 'dept-hr', permissions: ['user:read', 'user:create', 'department:read'],
  });
  const people = [
    ['张伟', 'zhang.wei@demo.test', 'eng', 'backend', []],
    ['李娜', 'li.na@demo.test', 'product', 'pm', []],
    ['王强', 'wang.qiang@demo.test', 'design', 'designer', []],
    ['陈静', 'chen.jing@demo.test', 'hr', 'hrbp', [deptRole.id]],
    ['刘洋', 'liu.yang@demo.test', 'sales', 'sales', []],
    ['赵敏', 'zhao.min@demo.test', 'finance', 'finance', []],
    ['周杰', 'zhou.jie@demo.test', 'marketing', 'ops', []],
    ['孙悦', 'sun.yue@demo.test', 'platform', 'frontend', []],
    ['吴昊', 'wu.hao@demo.test', 'eng', 'backend', []],
  ];
  for (const [displayName, email, dept, position, roleIds] of people) {
    const payload = { displayName, email, password: 'UserPass!123', departmentId: departments[dept].id };
    if (roleIds.length) payload.roleIds = roleIds;
    const user = await api(base, 'POST', '/api/users', token, payload);
    await api(base, 'POST', `/api/users/${user.id}/positions`, token, { positionId: positions[position].id, isPrimary: true });
  }
  const disabled = await api(base, 'GET', '/api/users?q=wu.hao', token);
  if (disabled.items[0]) await api(base, 'PATCH', `/api/users/${disabled.items[0].id}`, token, { status: 'disabled' });
  return { token, departments, positions };
}

async function main() {
  await mkdir(SCREENS, { recursive: true });
  const db = createDatabase({ database: DB_NAME });
  let server;
  let browser;
  try {
    await resetSchema(db);
    await bootstrapCompany(db, {
      name: 'LiquidDesk Demo', slug: 'demo', ownerEmail: 'owner@demo.test',
      ownerPassword: 'DemoPass!123', ownerName: 'Demo Owner', platformAdmin: false,
    });
    const started = await startServer(db, {
      port: 0,
      host: '127.0.0.1',
      staticDir: join(import.meta.dirname, '..', 'apps', 'identity-console'),
      tokensCss: join(import.meta.dirname, '..', 'apps', 'desktop', 'src', 'layers', 'contracts', 'generated', 'tokens.css'),
    });
    server = started.server;
    await seed(started.url);
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || '/usr/local/bin/chromium',
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(`${started.url}/console/`, { waitUntil: 'networkidle' });
    const loginPath = join(SCREENS, 'login.png');
    await page.screenshot({ path: loginPath });
    await page.fill('#company', 'demo');
    await page.fill('#email', 'owner@demo.test');
    await page.fill('#password', 'DemoPass!123');
    await page.click('#login-form button[type=submit]');
    await page.waitForSelector('#content .stat-grid', { timeout: 15000 });
    const layout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      font: getComputedStyle(document.body).fontFamily,
      theme: document.documentElement.dataset.theme,
    }));
    const screenshots = [];
    const shots = [
      ['overview', () => page.waitForSelector('#content .stat-grid')],
      ['users', () => page.click('[data-page="users"]')],
      ['roles', () => page.click('[data-page="roles"]')],
      ['org', () => page.click('[data-page="org"]')],
      ['positions', () => page.click('[data-page="positions"]')],
      ['audit', () => page.click('[data-page="audit"]')],
    ];
    screenshots.push(loginPath);
    for (const [name, action] of shots) {
      await action();
      await page.waitForTimeout(400);
      const path = join(SCREENS, `${name}.png`);
      await page.screenshot({ path });
      screenshots.push(path);
      if (name === 'users') {
        await page.click('[data-page="users"]');
        await page.waitForTimeout(200);
        await page.click('[data-user]');
        await page.waitForTimeout(300);
        const detailPath = join(SCREENS, 'user-detail.png');
        await page.screenshot({ path: detailPath });
        screenshots.push(detailPath);
        await page.click('#close-drawer');
      }
      if (name === 'audit') {
        await page.click('[data-page="audit"]');
        await page.waitForTimeout(200);
        await page.click('[data-audit]');
        await page.waitForTimeout(300);
        const detailPath = join(SCREENS, 'audit-detail.png');
        await page.screenshot({ path: detailPath });
        screenshots.push(detailPath);
        await page.click('#close-drawer');
      }
    }
    const darkContext = await browser.newContext({
      viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'zh-CN', timezoneId: 'Asia/Shanghai',
    });
    const dark = await darkContext.newPage();
    await dark.goto(`${started.url}/console/?theme=dark`, { waitUntil: 'networkidle' });
    await dark.fill('#company', 'demo');
    await dark.fill('#email', 'owner@demo.test');
    await dark.fill('#password', 'DemoPass!123');
    await dark.click('#login-form button[type=submit]');
    await dark.waitForSelector('#content .stat-grid', { timeout: 15000 });
    await dark.waitForTimeout(500);
    const darkPath = join(SCREENS, 'overview-dark.png');
    await dark.screenshot({ path: darkPath });
    screenshots.push(darkPath);

    await writeFile(join(OUT, 'README.md'), `# Identity Console 实拍截图\n\n- 数据源：PostgreSQL \`${DB_NAME}\`（reset + seed demo）\n- 渲染：Chromium headless + Playwright core，1440×900 @2x\n- 页面：overview/users/roles/org/positions/audit + overview-dark\n- 布局检查：scrollWidth=${layout.scrollWidth}, innerWidth=${layout.innerWidth}, font=${layout.font}\n- 页面错误：${errors.length ? errors.join(' | ') : '无'}\n\n## 截图\n\n${screenshots.map((path) => `- ${path}`).join('\n')}\n`, 'utf8');
    console.log(JSON.stringify({ ok: true, url: started.url, layout, errors, screenshots }, null, 2));
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) await new Promise((resolve) => server.close(resolve));
    await db.close();
  }
}

main().catch((error) => {
  console.error(error?.stack ?? error?.message ?? error);
  process.exitCode = 1;
});
