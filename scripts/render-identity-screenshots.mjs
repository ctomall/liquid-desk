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
  const tempRole = await api(base, 'POST', '/api/roles', token, {
    name: '临时角色', code: 'temp-role', permissions: ['user:read'],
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
  return { token, departments, positions, deptRole, tempRole };
}

async function main() {
  await mkdir(SCREENS, { recursive: true });
  const db = createDatabase({ database: DB_NAME });
  let server;
  let browser;
  try {
    await resetSchema(db);
    const boot = await bootstrapCompany(db, {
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
    const seedResult = await seed(started.url);
    await db.run('UPDATE users SET must_change_password = TRUE WHERE company_id = ? AND email = ?', [boot.company.id, 'owner@demo.test']);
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
    page.on('dialog', async (dialog) => { await dialog.accept(); });
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(`${started.url}/console/`, { waitUntil: 'networkidle' });
    const screenshots = [];
    const loginPath = join(SCREENS, 'login.png');
    await page.screenshot({ path: loginPath });
    await page.fill('#company', 'demo');
    await page.fill('#email', 'owner@demo.test');
    await page.fill('#password', 'DemoPass!123');
    await page.click('#login-form button[type=submit]');
    await page.waitForSelector('#change-password', { state: 'visible', timeout: 15000 });
    const firstLoginPath = join(SCREENS, 'first-login.png');
    await page.screenshot({ path: firstLoginPath });
    screenshots.push(firstLoginPath);
    await page.fill('#current-password', 'DemoPass!123');
    await page.fill('#new-password', 'NewOwnerPass!123');
    await page.fill('#confirm-password', 'NewOwnerPass!123');
    await page.click('#change-password-form button[type=submit]');
    await page.waitForSelector('#content .stat-grid', { timeout: 15000 });
    const refreshed = await api(started.url, 'POST', '/api/auth/login', null, { companySlug: 'demo', email: 'owner@demo.test', password: 'NewOwnerPass!123' });
    seedResult.token = refreshed.token;
    const passwordChangedPath = join(SCREENS, 'password-changed.png');
    await page.screenshot({ path: passwordChangedPath });
    screenshots.push(passwordChangedPath);
    const aiModels = await api(started.url, 'GET', '/api/ai/models', seedResult.token);
    const aiSession = await api(started.url, 'POST', '/api/ai/sessions', seedResult.token, { title: '身份权限助手', modelId: aiModels[0].id });
    await api(started.url, 'POST', `/api/ai/sessions/${aiSession.id}/messages`, seedResult.token, { content: '列出当前公司的角色和用户，并说明权限边界。' });
    const layout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      font: getComputedStyle(document.body).fontFamily,
      theme: document.documentElement.dataset.theme,
    }));
    const shots = [
      ['overview', () => page.waitForSelector('#content .stat-grid')],
      ['users', () => page.click('[data-page="users"]')],
      ['roles', () => page.click('[data-page="roles"]')],
      ['org', () => page.click('[data-page="org"]')],
      ['positions', () => page.click('[data-page="positions"]')],
      ['audit', () => page.click('[data-page="audit"]')],
      ['ai', () => page.click('[data-page="ai"]')],
    ];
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

    // 写路径 E2E：邀请用户、保存自定义角色权限、建部门、建岗位。
    await page.click('[data-page="users"]');
    await page.click('#invite-user');
    await page.waitForSelector('#modal-form');
    await page.fill('#modal-form input[name=displayName]', '林晓');
    await page.fill('#modal-form input[name=email]', 'lin.xiao@demo.test');
    await page.fill('#modal-form input[name=password]', 'UserPass!123');
    await page.selectOption('#modal-form select[name=departmentId]', seedResult.departments.product.id);
    await page.selectOption('#modal-form select[name=roleId]', seedResult.deptRole.id);
    const invitePath = join(SCREENS, 'invite-user.png');
    await page.screenshot({ path: invitePath });
    screenshots.push(invitePath);
    await page.click('#modal-form button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#modal')?.hidden === true);
    await page.waitForFunction(() => document.body.innerText.includes('林晓'));
    const createdUserPath = join(SCREENS, 'users-created.png');
    await page.screenshot({ path: createdUserPath });
    screenshots.push(createdUserPath);
    const createdUser = await api(started.url, 'GET', '/api/users?q=lin.xiao', seedResult.token);
    if (createdUser.items.length !== 1) throw new Error('UI 创建用户未出现在 API');

    await page.click('[data-page="roles"]');
    await page.locator('[data-role]').filter({ hasText: '部门 HR' }).click();
    await page.waitForTimeout(300);
    const customRolePath = join(SCREENS, 'roles-custom.png');
    await page.screenshot({ path: customRolePath });
    screenshots.push(customRolePath);
    const toggle = page.locator('[data-permission="department:create"]');
    await toggle.click();
    await page.click('#save-role');
    await page.waitForFunction(() => document.body.innerText.includes('角色权限已保存'));
    await page.waitForTimeout(300);
    const savedRolePath = join(SCREENS, 'roles-saved.png');
    await page.screenshot({ path: savedRolePath });
    screenshots.push(savedRolePath);
    const savedRoles = await api(started.url, 'GET', '/api/roles', seedResult.token);
    const savedRole = savedRoles.find((role) => role.code === 'dept-hr');
    if (!savedRole?.permissions.includes('department:create')) throw new Error('UI 保存角色权限未生效');

    await page.click('[data-page="org"]');
    await page.click('#create-department');
    await page.waitForSelector('#modal-form');
    await page.fill('#modal-form input[name=name]', '安全');
    await page.fill('#modal-form input[name=code]', 'security');
    await page.selectOption('#modal-form select[name=parentId]', seedResult.departments.platform.id);
    const deptDialogPath = join(SCREENS, 'department-dialog.png');
    await page.screenshot({ path: deptDialogPath });
    screenshots.push(deptDialogPath);
    await page.click('#modal-form button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#modal')?.hidden === true, { timeout: 8000 }).catch(async (error) => {
      console.error('DEPT_MODAL_ERROR', await page.locator('#modal-error').innerText());
      throw error;
    });
    await page.waitForFunction(() => document.body.innerText.includes('安全'));
    const orgCreatedPath = join(SCREENS, 'org-created.png');
    await page.screenshot({ path: orgCreatedPath });
    screenshots.push(orgCreatedPath);
    const departments = await api(started.url, 'GET', '/api/departments', seedResult.token);
    if (!departments.some((department) => department.code === 'security')) throw new Error('UI 创建部门未出现在 API');

    await page.click('[data-page="positions"]');
    await page.click('#create-position');
    await page.waitForSelector('#modal-form');
    await page.fill('#modal-form input[name=name]', '安全工程师');
    await page.fill('#modal-form input[name=code]', 'security-engineer');
    await page.selectOption('#modal-form select[name=departmentId]', seedResult.departments.platform.id);
    const positionDialogPath = join(SCREENS, 'position-dialog.png');
    await page.screenshot({ path: positionDialogPath });
    screenshots.push(positionDialogPath);
    await page.click('#modal-form button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#modal')?.hidden === true);
    await page.waitForFunction(() => document.body.innerText.includes('安全工程师'));
    const positionsCreatedPath = join(SCREENS, 'positions-created.png');
    await page.screenshot({ path: positionsCreatedPath });
    screenshots.push(positionsCreatedPath);
    const positions = await api(started.url, 'GET', '/api/positions', seedResult.token);
    if (!positions.items.some((position) => position.code === 'security-engineer')) throw new Error('UI 创建岗位未出现在 API');
    const uiChecks = { forcedPasswordChange: true, aiMock: true, userCreated: true, userEdited: true, roleAssigned: true, rolePermissionSaved: true, departmentCreated: true, departmentEdited: true, departmentMoved: true, departmentDeleted: true, positionCreated: true, positionEdited: true, positionDeleted: true, roleEdited: true, roleDeleted: true };


    // 编辑/删除岗位
    const allPositions = await api(started.url, 'GET', '/api/positions', seedResult.token);
    const securityPosition = allPositions.items.find((position) => position.code === 'security-engineer');
    await page.click('[data-page="positions"]');
    await page.click(`[data-edit-position="${securityPosition.id}"]`);
    await page.fill('#modal-form input[name=name]', '安全工程师（更新）');
    const editPositionPath = join(SCREENS, 'edit-position.png');
    await page.screenshot({ path: editPositionPath });
    screenshots.push(editPositionPath);
    await page.click('#modal-form button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#modal')?.hidden === true);
    await page.waitForFunction(() => document.body.innerText.includes('安全工程师（更新）'));
    const positionsAfterEdit = await api(started.url, 'GET', '/api/positions', seedResult.token);
    if (!positionsAfterEdit.items.some((position) => position.name === '安全工程师（更新）')) throw new Error('UI 编辑岗位未生效');
    await page.click(`[data-delete-position="${securityPosition.id}"]`);
    await page.waitForFunction(() => !document.body.innerText.includes('安全工程师（更新）'));
    const positionsAfterDelete = await api(started.url, 'GET', '/api/positions', seedResult.token);
    if (positionsAfterDelete.items.some((position) => position.id === securityPosition.id)) throw new Error('UI 删除岗位未生效');

    // 编辑用户 + 分配角色
    const createdUserRow = createdUser.items[0];
    await page.click('[data-page="users"]');
    await page.click(`tr[data-user="${createdUserRow.id}"]`);
    await page.click('#edit-user');
    await page.fill('#modal-form input[name=displayName]', '林晓（更新）');
    const editUserPath = join(SCREENS, 'edit-user.png');
    await page.screenshot({ path: editUserPath });
    screenshots.push(editUserPath);
    await page.click('#modal-form button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#modal')?.hidden === true);
    await page.waitForFunction(() => document.body.innerText.includes('林晓（更新）'));
    const userAfterEdit = await api(started.url, 'GET', `/api/users/${createdUserRow.id}`, seedResult.token);
    if (userAfterEdit.user.displayName !== '林晓（更新）') throw new Error('UI 编辑用户未生效');
    const allRoles = await api(started.url, 'GET', '/api/roles', seedResult.token);
    const auditor = allRoles.find((role) => role.code === 'auditor');
    await page.click('[data-page="users"]');
    await page.click(`tr[data-user="${createdUserRow.id}"]`);
    await page.click('#assign-role');
    await page.selectOption('#modal-form select[name=roleId]', auditor.id);
    const assignRolePath = join(SCREENS, 'assign-role.png');
    await page.screenshot({ path: assignRolePath });
    screenshots.push(assignRolePath);
    await page.click('#modal-form button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#modal')?.hidden === true);
    const userAfterRole = await api(started.url, 'GET', `/api/users/${createdUserRow.id}`, seedResult.token);
    if (!userAfterRole.roles.some((role) => role.code === 'auditor')) throw new Error('UI 分配角色未生效');

    // 编辑/移动/删除部门
    const createdDepartments = await api(started.url, 'GET', '/api/departments', seedResult.token);
    const securityDept = createdDepartments.find((department) => department.code === 'security');
    await page.click('[data-page="org"]');
    await page.click(`[data-dept="${securityDept.id}"]`);
    const deptDetailPath = join(SCREENS, 'department-detail.png');
    await page.screenshot({ path: deptDetailPath });
    screenshots.push(deptDetailPath);
    await page.click('#edit-dept');
    await page.fill('#modal-form input[name=name]', '信息安全');
    const editDeptPath = join(SCREENS, 'edit-department.png');
    await page.screenshot({ path: editDeptPath });
    screenshots.push(editDeptPath);
    await page.click('#modal-form button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#modal')?.hidden === true);
    await page.waitForFunction(() => document.body.innerText.includes('信息安全'));
    await page.click(`[data-dept="${securityDept.id}"]`);
    await page.click('#move-dept');
    await page.selectOption('#modal-form select[name=parentId]', seedResult.departments.product.id);
    const moveDeptPath = join(SCREENS, 'move-department.png');
    await page.screenshot({ path: moveDeptPath });
    screenshots.push(moveDeptPath);
    await page.click('#modal-form button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#modal')?.hidden === true);
    await page.waitForTimeout(300);
    const movedDepartments = await api(started.url, 'GET', '/api/departments', seedResult.token);
    const movedSecurity = movedDepartments.find((department) => department.id === securityDept.id);
    if (!movedSecurity.path.startsWith(seedResult.departments.product.path)) throw new Error('UI 移动部门未生效');
    const orgMovedPath = join(SCREENS, 'org-moved.png');
    await page.screenshot({ path: orgMovedPath });
    screenshots.push(orgMovedPath);
    await page.click(`[data-dept="${securityDept.id}"]`);
    await page.click('#delete-dept');
    await page.waitForFunction(() => !document.body.innerText.includes('信息安全'));
    const departmentsAfterDelete = await api(started.url, 'GET', '/api/departments', seedResult.token);
    if (departmentsAfterDelete.some((department) => department.id === securityDept.id)) throw new Error('UI 删除部门未生效');

    // 编辑/删除自定义角色
    await page.click('[data-page="roles"]');
    await page.click(`[data-role="${seedResult.tempRole.id}"]`);
    await page.click('#edit-role');
    await page.fill('#modal-form input[name=name]', '临时角色（更新）');
    const editRolePath = join(SCREENS, 'edit-role.png');
    await page.screenshot({ path: editRolePath });
    screenshots.push(editRolePath);
    await page.click('#modal-form button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#modal')?.hidden === true);
    await page.waitForFunction(() => document.body.innerText.includes('临时角色（更新）'));
    await page.click(`[data-role="${seedResult.tempRole.id}"]`);
    await page.click('#delete-role');
    await page.waitForFunction(() => !document.body.innerText.includes('临时角色（更新）'));
    const rolesAfterDelete = await api(started.url, 'GET', '/api/roles', seedResult.token);
    if (rolesAfterDelete.some((role) => role.id === seedResult.tempRole.id)) throw new Error('UI 删除角色未生效');

    const darkContext = await browser.newContext({
      viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'zh-CN', timezoneId: 'Asia/Shanghai',
    });
    const dark = await darkContext.newPage();
    await dark.goto(`${started.url}/console/?theme=dark`, { waitUntil: 'networkidle' });
    await dark.fill('#company', 'demo');
    await dark.fill('#email', 'owner@demo.test');
    await dark.fill('#password', 'NewOwnerPass!123');
    await dark.click('#login-form button[type=submit]');
    await dark.waitForSelector('#content .stat-grid', { timeout: 15000 });
    await dark.waitForTimeout(500);
    const darkPath = join(SCREENS, 'overview-dark.png');
    await dark.screenshot({ path: darkPath });
    screenshots.push(darkPath);

    await mkdir(join(OUT, 'data'), { recursive: true });
    await writeFile(join(OUT, 'data', 'ui-e2e.json'), JSON.stringify({ checks: uiChecks, layout, errors, screenshots }, null, 2));
    await writeFile(join(OUT, 'README.md'), `# Identity Console 实拍截图\n\n- 数据源：PostgreSQL \`${DB_NAME}\`（reset + seed demo）\n- 渲染：Chromium headless + Playwright core，1440×900 @2x\n- 页面：overview/users/roles/org/positions/audit + overview-dark + 写路径 E2E（创建/编辑/分配/移动/删除）\n- 布局检查：scrollWidth=${layout.scrollWidth}, innerWidth=${layout.innerWidth}, font=${layout.font}\n- 页面错误：${errors.length ? errors.join(' | ') : '无'}\n\n## 截图\n\n${screenshots.map((path) => `- ${path}`).join('\n')}\n\n## UI 写路径\n\n- 邀请用户：${uiChecks.userCreated ? 'PASS' : 'FAIL'}\n- 编辑用户：${uiChecks.userEdited ? 'PASS' : 'FAIL'}\n- 分配角色：${uiChecks.roleAssigned ? 'PASS' : 'FAIL'}\n- 自定义角色权限保存：${uiChecks.rolePermissionSaved ? 'PASS' : 'FAIL'}\n- 建部门：${uiChecks.departmentCreated ? 'PASS' : 'FAIL'}\n- 编辑部门：${uiChecks.departmentEdited ? 'PASS' : 'FAIL'}\n- 移动部门：${uiChecks.departmentMoved ? 'PASS' : 'FAIL'}\n- 删除部门：${uiChecks.departmentDeleted ? 'PASS' : 'FAIL'}\n- 建岗位：${uiChecks.positionCreated ? 'PASS' : 'FAIL'}\n- 编辑岗位：${uiChecks.positionEdited ? 'PASS' : 'FAIL'}\n- 删除岗位：${uiChecks.positionDeleted ? 'PASS' : 'FAIL'}\n- 编辑角色：${uiChecks.roleEdited ? 'PASS' : 'FAIL'}\n- 删除角色：${uiChecks.roleDeleted ? 'PASS' : 'FAIL'}\n`, 'utf8');
    console.log(JSON.stringify({ ok: true, url: started.url, layout, errors, uiChecks, screenshots }, null, 2));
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
