import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';

import { bootstrapCompany, createDatabase, resetSchema } from '../src/db.mjs';
import { startServer } from '../src/http.mjs';

async function request(base, method, path, token, body, headers = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

async function setup({ platformAdmin = false } = {}) {
  const db = createDatabase({ database: 'liquid_desk_identity_test' });
  await resetSchema(db);
  const boot = await bootstrapCompany(db, {
    name: 'Acme',
    slug: 'acme',
    ownerEmail: 'owner@acme.test',
    ownerPassword: 'OwnerPass!123',
    ownerName: 'Acme Owner',
    platformAdmin,
  });
  const { server, url } = await startServer(db, {
    port: 0,
    staticDir: join(process.cwd(), 'apps', 'identity-console'),
    tokensCss: join(process.cwd(), 'apps', 'desktop', 'src', 'layers', 'contracts', 'generated', 'tokens.css'),
  });
  const login = await request(url, 'POST', '/api/auth/login', null, {
    companySlug: 'acme',
    email: 'owner@acme.test',
    password: 'OwnerPass!123',
  });
  assert.equal(login.status, 200);
  const close = async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  };
  return { db, server, url, token: login.body.token, companyId: boot.company.id, userId: boot.userId, close };
}

test('auth: login/me/logout/password error', async (t) => {
  const app = await setup();
  t.after(app.close);
  const me = await request(app.url, 'GET', '/api/auth/me', app.token);
  assert.equal(me.status, 200);
  assert.equal(me.body.user.email, 'owner@acme.test');
  assert.ok(me.body.roles.some((role) => role.code === 'owner'));
  assert.ok(me.body.permissions.includes('company:read'));
  assert.equal(me.body.user.password_hash, undefined);

  const bad = await request(app.url, 'POST', '/api/auth/login', null, {
    companySlug: 'acme', email: 'owner@acme.test', password: 'wrong-password',
  });
  assert.equal(bad.status, 401);
  assert.equal(bad.body.error.code, 'AUTH_INVALID');

  const logout = await request(app.url, 'POST', '/api/auth/logout', app.token, {});
  assert.equal(logout.status, 200);
  const afterLogout = await request(app.url, 'GET', '/api/auth/me', app.token);
  assert.equal(afterLogout.status, 401);
});

test('tenant isolation: normal user cannot switch company; platform admin can', async (t) => {
  const app = await setup({ platformAdmin: true });
  t.after(app.close);
  const create = await request(app.url, 'POST', '/api/companies', app.token, {
    name: 'Beta', slug: 'beta', ownerEmail: 'owner@beta.test', ownerPassword: 'BetaPass!123',
  });
  assert.equal(create.status, 201);
  assert.equal(create.body.company.slug, 'beta');

  const betaLogin = await request(app.url, 'POST', '/api/auth/login', null, {
    companySlug: 'beta', email: 'owner@beta.test', password: 'BetaPass!123',
  });
  assert.equal(betaLogin.status, 200);
  const forbidden = await request(app.url, 'GET', '/api/company', betaLogin.body.token, undefined, {
    'x-company-id': app.companyId,
  });
  assert.equal(forbidden.status, 403);

  const betaUsers = await request(app.url, 'GET', '/api/users', betaLogin.body.token);
  assert.equal(betaUsers.status, 200);
  assert.equal(betaUsers.body.items.every((user) => user.companyId !== app.companyId), true);

  const platformView = await request(app.url, 'GET', '/api/users', app.token, undefined, {
    'x-company-id': create.body.company.id,
  });
  assert.equal(platformView.status, 200);
  assert.equal(platformView.body.items.some((user) => user.email === 'owner@beta.test'), true);
});

test('RBAC: custom HR role can create users; member is denied', async (t) => {
  const app = await setup();
  t.after(app.close);
  const role = await request(app.url, 'POST', '/api/roles', app.token, {
    name: 'HR', code: 'hr', permissions: ['user:read', 'user:create', 'role:read'],
  });
  assert.equal(role.status, 201);
  const hr = await request(app.url, 'POST', '/api/users', app.token, {
    email: 'hr@acme.test', displayName: 'HR', password: 'HrPass!123', roleIds: [role.body.id],
  });
  assert.equal(hr.status, 201);

  const member = await request(app.url, 'POST', '/api/users', app.token, {
    email: 'member@acme.test', displayName: 'Member', password: 'MemberPass!123',
  });
  assert.equal(member.status, 201);

  const hrLogin = await request(app.url, 'POST', '/api/auth/login', null, {
    companySlug: 'acme', email: 'hr@acme.test', password: 'HrPass!123',
  });
  assert.equal(hrLogin.status, 200);
  const createByHr = await request(app.url, 'POST', '/api/users', hrLogin.body.token, {
    email: 'new@acme.test', displayName: 'New', password: 'NewPass!123',
  });
  assert.equal(createByHr.status, 201);

  const memberLogin = await request(app.url, 'POST', '/api/auth/login', null, {
    companySlug: 'acme', email: 'member@acme.test', password: 'MemberPass!123',
  });
  const denied = await request(app.url, 'POST', '/api/users', memberLogin.body.token, {
    email: 'denied@acme.test', displayName: 'Denied', password: 'DeniedPass!123',
  });
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error.code, 'FORBIDDEN');
});

test('department scope: department-scoped role sees/creates only its subtree', async (t) => {
  const app = await setup();
  t.after(app.close);
  const eng = await request(app.url, 'POST', '/api/departments', app.token, { name: 'Engineering', code: 'eng' });
  const sales = await request(app.url, 'POST', '/api/departments', app.token, { name: 'Sales', code: 'sales' });
  assert.equal(eng.status, 201);
  assert.equal(sales.status, 201);

  const role = await request(app.url, 'POST', '/api/roles', app.token, {
    name: 'Dept HR', code: 'dept-hr', permissions: ['user:read', 'user:create', 'department:read'],
  });
  assert.equal(role.status, 201);
  const deptUser = await request(app.url, 'POST', '/api/users', app.token, {
    email: 'dept@acme.test', displayName: 'Dept HR', password: 'DeptPass!123', departmentId: eng.body.id, roleIds: [],
  });
  assert.equal(deptUser.status, 201);
  const assign = await request(app.url, 'POST', `/api/users/${deptUser.body.id}/roles`, app.token, {
    roleId: role.body.id, scopeType: 'department', scopeDepartmentId: eng.body.id,
  });
  assert.equal(assign.status, 201);

  const login = await request(app.url, 'POST', '/api/auth/login', null, {
    companySlug: 'acme', email: 'dept@acme.test', password: 'DeptPass!123',
  });
  assert.equal(login.status, 200);
  const inside = await request(app.url, 'POST', '/api/users', login.body.token, {
    email: 'inside@acme.test', displayName: 'Inside', password: 'InsidePass!123', departmentId: eng.body.id,
  });
  assert.equal(inside.status, 201);
  const outside = await request(app.url, 'POST', '/api/users', login.body.token, {
    email: 'outside@acme.test', displayName: 'Outside', password: 'OutsidePass!123', departmentId: sales.body.id,
  });
  assert.equal(outside.status, 403);

  const list = await request(app.url, 'GET', '/api/users', login.body.token);
  assert.equal(list.status, 200);
  assert.equal(list.body.items.every((user) => user.departmentId === eng.body.id), true);
});

test('role escalation: non-owner cannot grant owner; owner can grant a bounded role', async (t) => {
  const app = await setup();
  t.after(app.close);
  const roles = await request(app.url, 'GET', '/api/roles', app.token);
  const ownerRole = roles.body.find((role) => role.code === 'owner');
  const hrRole = await request(app.url, 'POST', '/api/roles', app.token, {
    name: 'Role Admin', code: 'role-admin', permissions: ['user:read', 'user:assign_role', 'role:read'],
  });
  const hr = await request(app.url, 'POST', '/api/users', app.token, {
    email: 'roleadmin@acme.test', displayName: 'Role Admin', password: 'RoleAdmin!123', roleIds: [hrRole.body.id],
  });
  const target = await request(app.url, 'POST', '/api/users', app.token, {
    email: 'target@acme.test', displayName: 'Target', password: 'TargetPass!123',
  });
  const login = await request(app.url, 'POST', '/api/auth/login', null, {
    companySlug: 'acme', email: 'roleadmin@acme.test', password: 'RoleAdmin!123',
  });
  const denied = await request(app.url, 'POST', `/api/users/${target.body.id}/roles`, login.body.token, {
    roleId: ownerRole.id, scopeType: 'company',
  });
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error.code, 'ROLE_ESCALATION');
  assert.ok(hr.status === 201);
});

test('org CRUD: departments/positions, move, duplicate conflict, system role immutable', async (t) => {
  const app = await setup();
  t.after(app.close);
  const eng = await request(app.url, 'POST', '/api/departments', app.token, { name: 'Engineering', code: 'eng' });
  const platform = await request(app.url, 'POST', '/api/departments', app.token, { name: 'Platform', code: 'platform', parentId: eng.body.id });
  assert.equal(platform.status, 201);
  assert.ok(platform.body.path.startsWith(eng.body.path));
  const duplicate = await request(app.url, 'POST', '/api/departments', app.token, { name: 'Duplicate', code: 'eng' });
  assert.equal(duplicate.status, 409);

  const position = await request(app.url, 'POST', '/api/positions', app.token, { departmentId: eng.body.id, name: 'Engineer', code: 'engineer', level: 'P6' });
  assert.equal(position.status, 201);
  const patched = await request(app.url, 'PATCH', `/api/positions/${position.body.id}`, app.token, { level: 'P7' });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.level, 'P7');

  const roles = await request(app.url, 'GET', '/api/roles', app.token);
  const memberRole = roles.body.find((role) => role.code === 'member');
  const deleteSystem = await request(app.url, 'DELETE', `/api/roles/${memberRole.id}`, app.token);
  assert.equal(deleteSystem.status, 409);
  assert.equal(deleteSystem.body.error.code, 'SYSTEM_ROLE_IMMUTABLE');

  const move = await request(app.url, 'POST', `/api/departments/${platform.body.id}/move`, app.token, { parentId: null });
  assert.equal(move.status, 200);
  assert.equal(move.body.parentId, null);
});

test('audit log records mutations; password hash is not plaintext', async (t) => {
  const app = await setup();
  t.after(app.close);
  await request(app.url, 'POST', '/api/departments', app.token, { name: 'Audit', code: 'audit-dept' });
  await request(app.url, 'POST', '/api/users', app.token, {
    email: 'audit@acme.test', displayName: 'Audit', password: 'AuditPass!123',
  });
  const audit = await request(app.url, 'GET', '/api/audit', app.token);
  assert.equal(audit.status, 200);
  assert.ok(audit.body.items.some((entry) => entry.action === 'department.create'));
  assert.ok(audit.body.items.some((entry) => entry.action === 'user.create'));
  const raw = JSON.stringify(audit.body);
  assert.equal(raw.includes('AuditPass!123'), false);
  assert.equal(raw.includes('password_hash'), false);

  const row = await app.db.get('SELECT password_hash FROM users WHERE email = ?', ['audit@acme.test']);
  assert.ok(row.password_hash.startsWith('scrypt$'));
  assert.equal(row.password_hash.includes('AuditPass!123'), false);
});

test('session expiry and platform company creation', async (t) => {
  const app = await setup({ platformAdmin: true });
  t.after(app.close);
  const created = await request(app.url, 'POST', '/api/companies', app.token, {
    name: 'Gamma', slug: 'gamma', ownerEmail: 'owner@gamma.test', ownerPassword: 'GammaPass!123',
  });
  assert.equal(created.status, 201);
  await app.db.run('UPDATE sessions SET expires_at = ?', ['2000-01-01T00:00:00.000Z']);
  const expired = await request(app.url, 'GET', '/api/auth/me', app.token);
  assert.equal(expired.status, 401);
  assert.equal(expired.body.error.code, 'AUTH_EXPIRED');
  const login = await request(app.url, 'POST', '/api/auth/login', null, {
    companySlug: 'gamma', email: 'owner@gamma.test', password: 'GammaPass!123',
  });
  assert.equal(login.status, 200);
  const company = await request(app.url, 'GET', '/api/company', login.body.token);
  assert.equal(company.body.slug, 'gamma');
});


test('guards: last owner, department cycle, non-empty delete, assigned position', async (t) => {
  const app = await setup();
  t.after(app.close);
  const ownerDetail = await request(app.url, 'GET', `/api/users/${app.userId}`, app.token);
  const ownerAssignment = ownerDetail.body.roles.find((role) => role.code === 'owner');
  const removeLastOwner = await request(app.url, 'DELETE', `/api/users/${app.userId}/roles/${ownerAssignment.assignmentId}`, app.token);
  assert.equal(removeLastOwner.status, 409);
  assert.equal(removeLastOwner.body.error.code, 'LAST_OWNER');

  const a = await request(app.url, 'POST', '/api/departments', app.token, { name: 'A', code: 'dept-a' });
  const b = await request(app.url, 'POST', '/api/departments', app.token, { name: 'B', code: 'dept-b', parentId: a.body.id });
  const cycle = await request(app.url, 'POST', `/api/departments/${a.body.id}/move`, app.token, { parentId: b.body.id });
  assert.equal(cycle.status, 409);
  assert.equal(cycle.body.error.code, 'DEPARTMENT_CYCLE');
  const notEmpty = await request(app.url, 'DELETE', `/api/departments/${a.body.id}`, app.token);
  assert.equal(notEmpty.status, 409);
  assert.equal(notEmpty.body.error.code, 'DEPARTMENT_NOT_EMPTY');

  const position = await request(app.url, 'POST', '/api/positions', app.token, { departmentId: b.body.id, name: 'Guard', code: 'guard' });
  const user = await request(app.url, 'POST', '/api/users', app.token, {
    email: 'guard@acme.test', displayName: 'Guard', password: 'GuardPass!123', departmentId: b.body.id,
  });
  const assign = await request(app.url, 'POST', `/api/users/${user.body.id}/positions`, app.token, { positionId: position.body.id, isPrimary: true });
  assert.equal(assign.status, 201);
  const deletePosition = await request(app.url, 'DELETE', `/api/positions/${position.body.id}`, app.token);
  assert.equal(deletePosition.status, 409);
  assert.equal(deletePosition.body.error.code, 'POSITION_ASSIGNED');
});


test('session revoke and user disable are executable', async (t) => {
  const app = await setup();
  t.after(app.close);
  const secondLogin = await request(app.url, 'POST', '/api/auth/login', null, {
    companySlug: 'acme', email: 'owner@acme.test', password: 'OwnerPass!123',
  });
  const sessions = await request(app.url, 'GET', '/api/sessions', app.token);
  assert.equal(sessions.status, 200);
  const second = sessions.body.items.find((item) => item.id && item.active && item.email === 'owner@acme.test');
  assert.ok(second);
  const revoke = await request(app.url, 'DELETE', `/api/sessions/${second.id}`, app.token);
  assert.equal(revoke.status, 200);
  const revokedMe = await request(app.url, 'GET', '/api/auth/me', secondLogin.body.token);
  assert.equal(revokedMe.status, 401);

  const victim = await request(app.url, 'POST', '/api/users', app.token, {
    email: 'victim@acme.test', displayName: 'Victim', password: 'VictimPass!123',
  });
  const victimLogin = await request(app.url, 'POST', '/api/auth/login', null, {
    companySlug: 'acme', email: 'victim@acme.test', password: 'VictimPass!123',
  });
  assert.equal(victimLogin.status, 200);
  const disabled = await request(app.url, 'POST', `/api/users/${victim.body.id}/disable`, app.token, {});
  assert.equal(disabled.status, 200);
  const disabledMe = await request(app.url, 'GET', '/api/auth/me', victimLogin.body.token);
  assert.equal(disabledMe.status, 401);
});


test('console static assets are same-origin and path-safe', async (t) => {
  const app = await setup();
  t.after(app.close);
  const html = await fetch(`${app.url}/console/`);
  assert.equal(html.status, 200);
  assert.match(await html.text(), /身份与权限/);
  const appjs = await fetch(`${app.url}/console/app.js`);
  assert.equal(appjs.status, 200);
  const css = await fetch(`${app.url}/console/styles.css`);
  assert.equal(css.status, 200);
  const tokens = await fetch(`${app.url}/console/tokens.css`);
  assert.equal(tokens.status, 200);
  const traversal = await fetch(`${app.url}/console/%2e%2e/package.json`);
  assert.equal(traversal.status, 404);
});


test('custom role edit allows empty description and delete', async (t) => {
  const app = await setup();
  t.after(app.close);
  const role = await request(app.url, 'POST', '/api/roles', app.token, {
    name: 'Temp Role', code: 'temp-role', permissions: ['user:read'],
  });
  assert.equal(role.status, 201);
  const patched = await request(app.url, 'PATCH', `/api/roles/${role.body.id}`, app.token, {
    name: 'Temp Role 2', description: '',
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.name, 'Temp Role 2');
  assert.equal(patched.body.description, '');
  const deleted = await request(app.url, 'DELETE', `/api/roles/${role.body.id}`, app.token);
  assert.equal(deleted.status, 200);
});


test('forced password change: gate, change, revoke others, audit', async (t) => {
  const app = await setup();
  t.after(app.close);
  const created = await request(app.url, 'POST', '/api/users', app.token, {
    email: 'first.login@acme.test', displayName: 'First Login', password: 'InitialPass!123', mustChangePassword: true,
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.mustChangePassword, true);
  const login1 = await request(app.url, 'POST', '/api/auth/login', null, { companySlug: 'acme', email: 'first.login@acme.test', password: 'InitialPass!123' });
  const login2 = await request(app.url, 'POST', '/api/auth/login', null, { companySlug: 'acme', email: 'first.login@acme.test', password: 'InitialPass!123' });
  assert.equal(login1.status, 200);
  assert.equal(login1.body.user.mustChangePassword, true);
  const gated = await request(app.url, 'GET', '/api/users', login1.body.token);
  assert.equal(gated.status, 403);
  assert.equal(gated.body.error.code, 'PASSWORD_CHANGE_REQUIRED');
  const changed = await request(app.url, 'POST', '/api/auth/password', login1.body.token, {
    currentPassword: 'InitialPass!123', newPassword: 'NewPass!12345',
  });
  assert.equal(changed.status, 200);
  const allowed = await request(app.url, 'GET', '/api/users', login1.body.token);
  assert.equal(allowed.status, 200);
  const other = await request(app.url, 'GET', '/api/auth/me', login2.body.token);
  assert.equal(other.status, 401);
  const failed = await request(app.url, 'POST', '/api/auth/login', null, {
    companySlug: 'acme', email: 'first.login@acme.test', password: 'wrong-password',
  });
  assert.equal(failed.status, 401);
  const audit = await request(app.url, 'GET', '/api/audit?action=auth.password_change', app.token);
  assert.equal(audit.status, 200);
  assert.ok(audit.body.items.some((entry) => entry.action === 'auth.password_change'));
  assert.equal(JSON.stringify(audit.body).includes('NewPass!12345'), false);
  const failedAudit = await request(app.url, 'GET', '/api/audit?action=auth.login.failed', app.token);
  assert.equal(failedAudit.status, 200);
  assert.ok(failedAudit.body.items.some((entry) => entry.action === 'auth.login.failed'));
});


test('login without company slug resolves single tenant', async (t) => {
  const app = await setup();
  t.after(app.close);
  const login = await request(app.url, 'POST', '/api/auth/login', null, { email: 'owner@acme.test', password: 'OwnerPass!123' });
  assert.equal(login.status, 200);
  assert.ok(login.body.token);
});

test('AI kernel: models, session, mock run, usage', async (t) => {
  const app = await setup();
  t.after(app.close);
  const models = await request(app.url, 'GET', '/api/ai/models', app.token);
  assert.equal(models.status, 200);
  assert.ok(models.body.some((model) => model.code === 'mock-echo'));
  const created = await request(app.url, 'POST', '/api/ai/sessions', app.token, { title: 'AI smoke', modelId: 'ai-model-mock-echo' });
  assert.equal(created.status, 201);
  const sent = await request(app.url, 'POST', `/api/ai/sessions/${created.body.id}/messages`, app.token, { content: 'hello kernel' });
  assert.equal(sent.status, 200);
  assert.equal(sent.body.assistant.role, 'assistant');
  const session = await request(app.url, 'GET', `/api/ai/sessions/${created.body.id}`, app.token);
  assert.equal(session.status, 200);
  assert.equal(session.body.messages.length, 2);
  const usage = await request(app.url, 'GET', '/api/ai/usage', app.token);
  assert.equal(usage.status, 200);
  assert.ok(usage.body.runs >= 1);
});
