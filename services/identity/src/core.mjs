// Identity 内核领域服务（PostgreSQL 版）：公司/部门/岗位/用户/角色/权限/会话/审计。
// 所有查询按 company_id 隔离；权限同时看 permission code 与 scope（company/department）。
// 不依赖 HTTP，便于单测；HTTP 适配器见 src/http.mjs。

import { PERMISSIONS, SYSTEM_ROLES, execTransaction, seedCompanyRoles } from './db.mjs';
import { createSessionToken, hashPassword, hashToken, newId, nowIso, verifyPassword } from './security.mjs';

export class IdentityError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'IdentityError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function fail(status, code, message, details) {
  throw new IdentityError(status, code, message, details);
}

function assert(condition, status, code, message) {
  if (!condition) fail(status, code, message);
}

function text(value, field, { min = 1, max = 200 } = {}) {
  assert(typeof value === 'string', 400, 'VALIDATION', `${field} 必须是字符串`);
  const trimmed = value.trim();
  assert(trimmed.length >= min && trimmed.length <= max, 400, 'VALIDATION', `${field} 长度必须在 ${min}-${max}`);
  return trimmed;
}

function email(value) {
  const normalized = text(value, 'email', { min: 3, max: 254 }).toLowerCase();
  assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized), 400, 'VALIDATION', 'email 格式不合法');
  return normalized;
}

function slug(value, field = 'slug') {
  const normalized = text(value, field, { min: 2, max: 32 }).toLowerCase();
  assert(/^[a-z][a-z0-9-]{1,31}$/.test(normalized), 400, 'VALIDATION', `${field} 只允许 a-z0-9-，且以字母开头`);
  return normalized;
}

function code(value, field = 'code') {
  const normalized = text(value, field, { min: 2, max: 32 }).toLowerCase();
  assert(/^[a-z][a-z0-9-]{1,31}$/.test(normalized), 400, 'VALIDATION', `${field} 只允许 a-z0-9-，且以字母开头`);
  return normalized;
}

function pagination(query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  return { page, limit, offset: (page - 1) * limit };
}

async function companyRow(db, id) {
  const row = await db.get('SELECT * FROM companies WHERE id = ?', [id]);
  if (!row) fail(404, 'COMPANY_NOT_FOUND', '公司不存在');
  return row;
}

async function userRow(db, companyId, id) {
  const row = await db.get('SELECT * FROM users WHERE id = ? AND company_id = ?', [id, companyId]);
  if (!row) fail(404, 'USER_NOT_FOUND', '用户不存在');
  return row;
}

async function departmentRow(db, companyId, id) {
  const row = await db.get('SELECT * FROM departments WHERE id = ? AND company_id = ?', [id, companyId]);
  if (!row) fail(404, 'DEPARTMENT_NOT_FOUND', '部门不存在');
  return row;
}

async function positionRow(db, companyId, id) {
  const row = await db.get('SELECT * FROM positions WHERE id = ? AND company_id = ?', [id, companyId]);
  if (!row) fail(404, 'POSITION_NOT_FOUND', '岗位不存在');
  return row;
}

async function roleRow(db, companyId, id) {
  const row = await db.get('SELECT * FROM roles WHERE id = ? AND company_id = ?', [id, companyId]);
  if (!row) fail(404, 'ROLE_NOT_FOUND', '角色不存在');
  return row;
}

export function publicCompany(row) {
  return { id: row.id, name: row.name, slug: row.slug, status: row.status, createdAt: row.created_at, updatedAt: row.updated_at };
}

export function publicUser(row) {
  return {
    id: row.id,
    companyId: row.company_id,
    email: row.email,
    displayName: row.display_name,
    status: row.status,
    platformAdmin: Boolean(row.platform_admin),
    mustChangePassword: Boolean(row.must_change_password),
    passwordChangedAt: row.password_changed_at ?? null,
    departmentId: row.department_id ?? null,
    departmentName: row.department_name ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function publicRole(db, row) {
  const permissions = (await db.all('SELECT permission_code FROM role_permissions WHERE role_id = ? ORDER BY permission_code', [row.id])).map((item) => item.permission_code);
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    isSystem: Boolean(row.is_system),
    permissions,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function publicDepartment(row) {
  return {
    id: row.id,
    parentId: row.parent_id ?? null,
    name: row.name,
    code: row.code,
    path: row.path,
    depth: row.depth,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function publicPosition(row) {
  return {
    id: row.id,
    departmentId: row.department_id,
    departmentName: row.department_name ?? null,
    name: row.name,
    code: row.code,
    level: row.level,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function audit(db, companyId, actorUserId, action, resourceType, resourceId, detail = {}, meta = {}) {
  await db.run(
    'INSERT INTO audit_logs(id, company_id, actor_user_id, action, resource_type, resource_id, detail_json, ip, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [newId(), companyId, actorUserId, action, resourceType, resourceId ?? null, JSON.stringify(detail), meta.ip ?? null, meta.userAgent ?? null, nowIso()],
  );
}

async function permissionRows(db, companyId, userId) {
  return db.all(`
    SELECT rp.permission_code AS code, ur.scope_type, ur.scope_department_id, d.path
    FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id AND r.company_id = ?
    JOIN role_permissions rp ON rp.role_id = r.id
    LEFT JOIN departments d ON d.id = ur.scope_department_id
    WHERE ur.user_id = ?
  `, [companyId, userId]);
}

async function effectivePermissionCodes(db, companyId, userId) {
  return new Set((await permissionRows(db, companyId, userId)).map((row) => row.code));
}

async function hasRoleCode(db, companyId, userId, roleCode) {
  return Boolean(await db.get(`
    SELECT 1 AS found FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.company_id = ? AND r.code = ?
  `, [userId, companyId, roleCode]));
}

export async function assertAnyPermission(db, auth, permission) {
  if (auth.platformAdmin) return;
  const rows = await permissionRows(db, auth.companyId, auth.userId);
  assert(rows.some((row) => row.code === permission), 403, 'FORBIDDEN', `缺少权限 ${permission}`);
}

async function assertCompanyPermission(db, auth, permission) {
  if (auth.platformAdmin) return;
  const rows = await permissionRows(db, auth.companyId, auth.userId);
  assert(rows.some((row) => row.code === permission && row.scope_type === 'company'), 403, 'FORBIDDEN', `缺少公司级权限 ${permission}`);
}

async function assertDepartmentPermission(db, auth, permission, departmentId) {
  if (auth.platformAdmin) return;
  if (!departmentId) return assertCompanyPermission(db, auth, permission);
  const target = await departmentRow(db, auth.companyId, departmentId);
  const rows = (await permissionRows(db, auth.companyId, auth.userId)).filter((row) => row.code === permission);
  const allowed = rows.some((row) => row.scope_type === 'company' || (row.scope_type === 'department' && row.path && target.path.startsWith(row.path)));
  assert(allowed, 403, 'FORBIDDEN', `缺少部门范围权限 ${permission}`);
}

async function allowedDepartmentIds(db, auth, permission) {
  if (auth.platformAdmin) return null;
  const rows = (await permissionRows(db, auth.companyId, auth.userId)).filter((row) => row.code === permission);
  if (rows.some((row) => row.scope_type === 'company')) return null;
  const scopes = rows.filter((row) => row.scope_type === 'department' && row.scope_department_id);
  if (scopes.length === 0) return new Set();
  const ids = new Set();
  for (const scope of scopes) {
    const target = await db.get('SELECT id, path FROM departments WHERE id = ? AND company_id = ?', [scope.scope_department_id, auth.companyId]);
    if (!target) continue;
    for (const row of await db.all('SELECT id FROM departments WHERE company_id = ? AND path LIKE ?', [auth.companyId, `${target.path}%`])) {
      ids.add(row.id);
    }
  }
  return ids;
}

async function companyPermissionCodes(db, auth) {
  return new Set((await permissionRows(db, auth.companyId, auth.userId))
    .filter((row) => row.scope_type === 'company')
    .map((row) => row.code));
}

async function assertCanGrantPermissions(db, auth, permissions) {
  if (auth.platformAdmin) return;
  const actorPermissions = await companyPermissionCodes(db, auth);
  const missing = permissions.filter((permission) => !actorPermissions.has(permission));
  assert(missing.length === 0, 403, 'ROLE_ESCALATION', '不能授予超出公司级自身权限的权限', { missing });
}

async function assertCanGrantRole(db, auth, role, scopeType = 'company', scopeDepartmentId = null) {
  if (auth.platformAdmin) return;
  if (role.code === 'owner' && !(await hasRoleCode(db, auth.companyId, auth.userId, 'owner'))) {
    fail(403, 'ROLE_ESCALATION', '只有 owner 可以授予 owner 角色');
  }
  const rolePermissions = (await db.all('SELECT permission_code FROM role_permissions WHERE role_id = ?', [role.id])).map((row) => row.permission_code);
  if (scopeType === 'company') {
    await assertCanGrantPermissions(db, auth, rolePermissions);
    return;
  }
  const target = await departmentRow(db, auth.companyId, String(scopeDepartmentId));
  const actorRows = await permissionRows(db, auth.companyId, auth.userId);
  const missing = rolePermissions.filter((permission) => !actorRows.some((row) => {
    if (row.code !== permission) return false;
    if (row.scope_type === 'company') return true;
    return row.scope_type === 'department' && row.path && target.path.startsWith(row.path);
  }));
  assert(missing.length === 0, 403, 'ROLE_ESCALATION', '不能授予超出部门范围权限的角色', { missing });
}

async function countOwners(db, companyId) {
  const row = await db.get(`
    SELECT COUNT(DISTINCT ur.user_id) AS c
    FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE r.company_id = ? AND r.code = 'owner'
  `, [companyId]);
  return Number(row.c);
}

async function assertNotLastOwner(db, companyId, userId) {
  if (!(await hasRoleCode(db, companyId, userId, 'owner'))) return;
  assert((await countOwners(db, companyId)) > 1, 409, 'LAST_OWNER', '不能移除/停用公司最后一个 owner');
}

export async function getSession(db, token) {
  if (!token) fail(401, 'AUTH_REQUIRED', '缺少 Bearer token');
  const row = await db.get(`
    SELECT s.id AS session_id, s.expires_at, s.revoked_at, u.id AS user_id, u.company_id, u.platform_admin, u.must_change_password, u.status AS user_status, u.display_name, u.email,
           c.status AS company_status
    FROM sessions s JOIN users u ON u.id = s.user_id JOIN companies c ON c.id = s.company_id
    WHERE s.token_hash = ?
  `, [hashToken(token)]);
  if (!row) fail(401, 'AUTH_INVALID', '会话不存在');
  if (row.revoked_at) fail(401, 'AUTH_INVALID', '会话已撤销');
  if (new Date(row.expires_at).toISOString() <= nowIso()) fail(401, 'AUTH_EXPIRED', '会话已过期');
  assert(row.user_status === 'active', 403, 'USER_DISABLED', '用户已停用');
  assert(row.company_status === 'active', 403, 'COMPANY_SUSPENDED', '公司已停用');
  await db.run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', [nowIso(), row.session_id]);
  return {
    sessionId: row.session_id,
    userId: row.user_id,
    companyId: row.company_id,
    platformAdmin: Boolean(row.platform_admin),
    mustChangePassword: Boolean(row.must_change_password),
    displayName: row.display_name,
    email: row.email,
  };
}

export async function login(db, { companySlug, email: userEmail, password, ttlMs = 8 * 60 * 60 * 1000 }, meta = {}) {
  const normalizedEmail = email(userEmail);
  let c;
  if (companySlug) {
    c = await db.get('SELECT * FROM companies WHERE slug = ?', [slug(companySlug, 'companySlug')]);
  } else {
    const matches = await db.all('SELECT c.* FROM users u JOIN companies c ON c.id = u.company_id WHERE u.email = ? AND c.status = ? ORDER BY c.created_at LIMIT 2', [normalizedEmail, 'active']);
    if (matches.length > 1) fail(400, 'COMPANY_REQUIRED', '该邮箱属于多个公司，请提供公司标识');
    c = matches[0];
  }
  assert(c && c.status === 'active', 401, 'AUTH_INVALID', '公司或账号不正确');
  const user = await db.get('SELECT * FROM users WHERE company_id = ? AND email = ?', [c.id, normalizedEmail]);
  if (!user || user.status !== 'active' || !verifyPassword(password, user.password_hash)) {
    await audit(db, c.id, user?.id ?? null, 'auth.login.failed', 'session', null, { email: normalizedEmail, reason: 'invalid_credentials' }, meta);
    fail(401, 'AUTH_INVALID', '公司或账号不正确');
  }
  const token = createSessionToken();
  const expiresAt = new Date(Date.now() + Math.max(60_000, Math.min(ttlMs, 30 * 24 * 60 * 60 * 1000))).toISOString();
  await db.run('INSERT INTO sessions(id, token_hash, user_id, company_id, expires_at, revoked_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)', [newId(), hashToken(token), user.id, c.id, expiresAt, nowIso(), nowIso()]);
  await audit(db, c.id, user.id, 'auth.login', 'session', null, { email: user.email }, meta);
  return { token, expiresAt, user: publicUser(user) };
}

export async function changePassword(db, auth, { currentPassword, newPassword }, meta = {}) {
  const user = await userRow(db, auth.companyId, auth.userId);
  assert(verifyPassword(currentPassword, user.password_hash), 400, 'CURRENT_PASSWORD_INVALID', '当前密码不正确');
  assert(typeof newPassword === 'string' && newPassword.length >= 12, 400, 'VALIDATION', '新密码至少 12 位');
  assert(newPassword !== currentPassword, 400, 'VALIDATION', '新密码不能与当前密码相同');
  await db.run('UPDATE users SET password_hash = ?, must_change_password = FALSE, password_changed_at = ?, updated_at = ? WHERE id = ? AND company_id = ?', [hashPassword(newPassword), nowIso(), nowIso(), auth.userId, auth.companyId]);
  await db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id <> ? AND revoked_at IS NULL', [nowIso(), auth.userId, auth.sessionId]);
  await audit(db, auth.companyId, auth.userId, 'auth.password_change', 'user', auth.userId, { revokedOtherSessions: true }, meta);
  return { ok: true, mustChangePassword: false };
}

export async function logout(db, auth, meta = {}) {
  await db.run('UPDATE sessions SET revoked_at = ? WHERE id = ?', [nowIso(), auth.sessionId]);
  await audit(db, auth.companyId, auth.userId, 'auth.logout', 'session', auth.sessionId, {}, meta);
  return { ok: true };
}

export async function me(db, auth) {
  const user = await userRow(db, auth.companyId, auth.userId);
  const roles = (await db.all(`
    SELECT ur.id AS assignment_id, ur.scope_type, ur.scope_department_id, r.id, r.code, r.name
    FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.company_id = ?
    ORDER BY r.code
  `, [auth.userId, auth.companyId])).map((row) => ({
    assignmentId: row.assignment_id,
    roleId: row.id,
    code: row.code,
    name: row.name,
    scopeType: row.scope_type,
    scopeDepartmentId: row.scope_department_id ?? null,
  }));
  const permissions = [...(await effectivePermissionCodes(db, auth.companyId, auth.userId))].sort();
  return { user: publicUser(user), roles, permissions };
}

export async function listCompanies(db, auth) {
  assert(auth.platformAdmin, 403, 'FORBIDDEN', '只有平台管理员可以列出公司');
  return (await db.all('SELECT * FROM companies ORDER BY created_at')).map(publicCompany);
}

export async function createCompany(db, auth, input, meta = {}) {
  assert(auth.platformAdmin, 403, 'FORBIDDEN', '只有平台管理员可以创建公司');
  const name = text(input.name, 'name', { min: 2, max: 120 });
  const companySlug = slug(input.slug);
  const ownerEmail = input.ownerEmail ? email(input.ownerEmail) : null;
  const ownerPassword = input.ownerPassword ? String(input.ownerPassword) : null;
  if (ownerEmail) assert(ownerPassword && ownerPassword.length >= 8, 400, 'VALIDATION', 'ownerPassword 至少 8 位');
  return execTransaction(db, async (tx) => {
    const companyId = newId();
    const now = nowIso();
    await tx.run('INSERT INTO companies(id, name, slug, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [companyId, name, companySlug, 'active', now, now]);
    const roles = await seedCompanyRoles(tx, companyId);
    let owner = null;
    if (ownerEmail) {
      const userId = newId();
      await tx.run('INSERT INTO users(id, company_id, email, display_name, password_hash, status, platform_admin, department_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, FALSE, NULL, ?, ?)', [userId, companyId, ownerEmail, input.ownerName ? text(input.ownerName, 'ownerName') : 'Owner', hashPassword(ownerPassword), 'active', now, now]);
      await tx.run('INSERT INTO user_roles(id, user_id, role_id, scope_type, scope_department_id, created_at) VALUES (?, ?, ?, ?, NULL, ?)', [newId(), userId, roles.owner, 'company', now]);
      owner = publicUser(await userRow(tx, companyId, userId));
    }
    await audit(tx, companyId, auth.userId, 'company.create', 'company', companyId, { slug: companySlug }, meta);
    return { company: publicCompany(await companyRow(tx, companyId)), owner };
  });
}

export async function getCompany(db, auth, companyId) {
  await assertCompanyPermission(db, auth, 'company:read');
  return publicCompany(await companyRow(db, companyId));
}

export async function updateCompany(db, auth, companyId, input, meta = {}) {
  await assertCompanyPermission(db, auth, 'company:update');
  const current = await companyRow(db, companyId);
  const name = input.name !== undefined ? text(input.name, 'name', { min: 2, max: 120 }) : current.name;
  const status = input.status !== undefined ? text(input.status, 'status', { min: 6, max: 10 }) : current.status;
  assert(['active', 'suspended'].includes(status), 400, 'VALIDATION', 'status 只允许 active/suspended');
  await db.run('UPDATE companies SET name = ?, status = ?, updated_at = ? WHERE id = ?', [name, status, nowIso(), companyId]);
  await audit(db, companyId, auth.userId, 'company.update', 'company', companyId, { name, status }, meta);
  return publicCompany(await companyRow(db, companyId));
}

async function userListWhere(db, auth, query, permission = 'user:read') {
  await assertAnyPermission(db, auth, permission);
  const allowed = await allowedDepartmentIds(db, auth, permission);
  const clauses = ['u.company_id = ?'];
  const params = [auth.companyId];
  if (allowed !== null) {
    if (allowed.size === 0) return { clauses: ['1 = 0'], params: [] };
    const ids = [...allowed];
    clauses.push(`u.department_id IN (${ids.map(() => '?').join(', ')})`);
    params.push(...ids);
  }
  if (query.status) {
    clauses.push('u.status = ?');
    params.push(text(query.status, 'status', { min: 6, max: 10 }));
  }
  if (query.departmentId) {
    clauses.push('u.department_id = ?');
    params.push(String(query.departmentId));
  }
  if (query.q) {
    clauses.push('(u.email ILIKE ? OR u.display_name ILIKE ?)');
    const like = `%${String(query.q).slice(0, 80)}%`;
    params.push(like, like);
  }
  return { clauses, params };
}

export async function listUsers(db, auth, query = {}) {
  const { page, limit, offset } = pagination(query);
  const { clauses, params } = await userListWhere(db, auth, query);
  const where = clauses.join(' AND ');
  const total = Number((await db.get(`SELECT COUNT(*) AS c FROM users u WHERE ${where}`, params)).c);
  const rows = await db.all(`
    SELECT u.*, d.name AS department_name FROM users u
    LEFT JOIN departments d ON d.id = u.department_id
    WHERE ${where}
    ORDER BY u.created_at ASC
    LIMIT ? OFFSET ?
  `, [...params, limit, offset]);
  return { items: rows.map(publicUser), total, page, limit };
}

export async function getUser(db, auth, id) {
  await assertAnyPermission(db, auth, 'user:read');
  const target = await userRow(db, auth.companyId, id);
  const allowed = await allowedDepartmentIds(db, auth, 'user:read');
  if (allowed !== null) {
    if (!target.department_id || !allowed.has(target.department_id)) fail(403, 'FORBIDDEN', '用户不在你的部门范围');
  }
  const roles = (await db.all(`
    SELECT ur.id AS assignment_id, ur.scope_type, ur.scope_department_id, r.id, r.code, r.name
    FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.company_id = ?
    ORDER BY r.code
  `, [target.id, auth.companyId])).map((row) => ({
    assignmentId: row.assignment_id,
    roleId: row.id,
    code: row.code,
    name: row.name,
    scopeType: row.scope_type,
    scopeDepartmentId: row.scope_department_id ?? null,
  }));
  const positions = (await db.all(`
    SELECT up.id AS assignment_id, up.is_primary, p.*, d.name AS department_name
    FROM user_positions up JOIN positions p ON p.id = up.position_id
    LEFT JOIN departments d ON d.id = p.department_id
    WHERE up.user_id = ? AND p.company_id = ?
    ORDER BY p.name
  `, [target.id, auth.companyId])).map((row) => ({
    assignmentId: row.assignment_id,
    isPrimary: Boolean(row.is_primary),
    ...publicPosition(row),
  }));
  return { user: publicUser(target), roles, positions };
}

export async function createUser(db, auth, companyId, input, meta = {}) {
  const departmentId = input.departmentId ? String(input.departmentId) : null;
  if (departmentId) await assertDepartmentPermission(db, auth, 'user:create', departmentId);
  else await assertCompanyPermission(db, auth, 'user:create');
  const userEmail = email(input.email);
  const displayName = text(input.displayName, 'displayName', { min: 1, max: 120 });
  const password = String(input.password ?? '');
  assert(password.length >= 8, 400, 'VALIDATION', 'password 至少 8 位');
  const mustChangePassword = input.mustChangePassword === true;
  if (departmentId) await departmentRow(db, companyId, departmentId);
  const explicitRoles = Array.isArray(input.roleIds);
  const roleIds = explicitRoles ? [...input.roleIds] : [];
  return execTransaction(db, async (tx) => {
    const id = newId();
    const now = nowIso();
    await tx.run('INSERT INTO users(id, company_id, email, display_name, password_hash, status, platform_admin, must_change_password, department_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, FALSE, ?, ?, ?, ?)', [id, companyId, userEmail, displayName, hashPassword(password), 'active', mustChangePassword, departmentId, now, now]);
    const memberRole = await tx.get('SELECT id FROM roles WHERE company_id = ? AND code = ?', [companyId, 'member']);
    if (!explicitRoles && memberRole) roleIds.push(memberRole.id);
    for (const roleId of roleIds) {
      const role = await roleRow(tx, companyId, String(roleId));
      if (role.code !== 'member') await assertCanGrantRole(tx, auth, role, 'company');
      await tx.run('INSERT INTO user_roles(id, user_id, role_id, scope_type, scope_department_id, created_at) VALUES (?, ?, ?, ?, NULL, ?)', [newId(), id, role.id, 'company', now]);
    }
    await audit(tx, companyId, auth.userId, 'user.create', 'user', id, { email: userEmail, departmentId, roleIds, mustChangePassword }, meta);
    return publicUser(await userRow(tx, companyId, id));
  });
}

export async function updateUser(db, auth, companyId, userId, input, meta = {}) {
  const current = await userRow(db, companyId, userId);
  if (current.department_id) await assertDepartmentPermission(db, auth, 'user:update', current.department_id);
  else await assertCompanyPermission(db, auth, 'user:update');
  const fields = {};
  if (input.displayName !== undefined) fields.display_name = text(input.displayName, 'displayName', { min: 1, max: 120 });
  if (input.status !== undefined) {
    fields.status = text(input.status, 'status', { min: 6, max: 10 });
    assert(['active', 'disabled'].includes(fields.status), 400, 'VALIDATION', 'status 只允许 active/disabled');
    if (fields.status === 'disabled') await assertNotLastOwner(db, companyId, userId);
  }
  if (input.departmentId !== undefined) {
    fields.department_id = input.departmentId ? String(input.departmentId) : null;
    if (fields.department_id) {
      await departmentRow(db, companyId, fields.department_id);
      await assertDepartmentPermission(db, auth, 'user:update', fields.department_id);
    }
  }
  if (Object.keys(fields).length === 0) return publicUser(current);
  const keys = Object.keys(fields);
  await db.run(`UPDATE users SET ${keys.map((key) => `${key} = ?`).join(', ')}, updated_at = ? WHERE id = ? AND company_id = ?`, [...keys.map((key) => fields[key]), nowIso(), userId, companyId]);
  await audit(db, companyId, auth.userId, 'user.update', 'user', userId, { fields: Object.keys(fields) }, meta);
  return publicUser(await userRow(db, companyId, userId));
}

export async function deleteUser(db, auth, companyId, userId, meta = {}) {
  const target = await userRow(db, companyId, userId);
  if (target.department_id) await assertDepartmentPermission(db, auth, 'user:delete', target.department_id);
  else await assertCompanyPermission(db, auth, 'user:delete');
  assert(userId !== auth.userId, 409, 'SELF_DELETE', '不能删除自己');
  await assertNotLastOwner(db, companyId, userId);
  await db.run('UPDATE users SET status = ?, updated_at = ? WHERE id = ? AND company_id = ?', ['disabled', nowIso(), userId, companyId]);
  await db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [nowIso(), userId]);
  await audit(db, companyId, auth.userId, 'user.disable', 'user', userId, {}, meta);
  return { ok: true };
}

export async function disableUser(db, auth, companyId, userId, meta = {}) {
  const target = await userRow(db, companyId, userId);
  if (target.department_id) await assertDepartmentPermission(db, auth, 'user:disable', target.department_id);
  else await assertCompanyPermission(db, auth, 'user:disable');
  assert(userId !== auth.userId, 409, 'SELF_DISABLE', '不能停用自己');
  await assertNotLastOwner(db, companyId, userId);
  await db.run('UPDATE users SET status = ?, updated_at = ? WHERE id = ? AND company_id = ?', ['disabled', nowIso(), userId, companyId]);
  await db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [nowIso(), userId]);
  await audit(db, companyId, auth.userId, 'user.disable', 'user', userId, {}, meta);
  return { ok: true };
}

export async function assignRole(db, auth, companyId, userId, input, meta = {}) {
  const target = await userRow(db, companyId, userId);
  const role = await roleRow(db, companyId, String(input.roleId));
  const scopeType = input.scopeType ?? 'company';
  assert(['company', 'department'].includes(scopeType), 400, 'VALIDATION', 'scopeType 只允许 company/department');
  if (scopeType === 'company') await assertCompanyPermission(db, auth, 'user:assign_role');
  else {
    assert(input.scopeDepartmentId, 400, 'VALIDATION', '部门范围必须给 scopeDepartmentId');
    await assertDepartmentPermission(db, auth, 'user:assign_role', String(input.scopeDepartmentId));
    await departmentRow(db, companyId, String(input.scopeDepartmentId));
  }
  if (target.department_id) await assertDepartmentPermission(db, auth, 'user:assign_role', target.department_id);
  await assertCanGrantRole(db, auth, role, scopeType, scopeType === 'department' ? String(input.scopeDepartmentId) : null);
  const existing = await db.get('SELECT id FROM user_roles WHERE user_id = ? AND role_id = ? AND scope_type = ? AND COALESCE(scope_department_id, \'\') = COALESCE(?, \'\')', [userId, role.id, scopeType, scopeType === 'department' ? String(input.scopeDepartmentId) : null]);
  assert(!existing, 409, 'ROLE_ALREADY_ASSIGNED', '该角色/范围已分配');
  const assignmentId = newId();
  await db.run('INSERT INTO user_roles(id, user_id, role_id, scope_type, scope_department_id, created_at) VALUES (?, ?, ?, ?, ?, ?)', [assignmentId, userId, role.id, scopeType, scopeType === 'department' ? String(input.scopeDepartmentId) : null, nowIso()]);
  await audit(db, companyId, auth.userId, 'user.assign_role', 'user', userId, { roleId: role.id, scopeType, scopeDepartmentId: input.scopeDepartmentId ?? null }, meta);
  return { id: assignmentId, roleId: role.id, scopeType, scopeDepartmentId: input.scopeDepartmentId ?? null };
}

export async function removeRole(db, auth, companyId, userId, assignmentId, meta = {}) {
  await assertCompanyPermission(db, auth, 'user:assign_role');
  await userRow(db, companyId, userId);
  const assignment = await db.get('SELECT ur.*, r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.id = ? AND ur.user_id = ? AND r.company_id = ?', [assignmentId, userId, companyId]);
  if (!assignment) fail(404, 'ASSIGNMENT_NOT_FOUND', '角色分配不存在');
  if (assignment.code === 'owner') await assertNotLastOwner(db, companyId, userId);
  await db.run('DELETE FROM user_roles WHERE id = ?', [assignmentId]);
  await audit(db, companyId, auth.userId, 'user.remove_role', 'user', userId, { assignmentId, roleId: assignment.role_id }, meta);
  return { ok: true };
}

export async function assignPosition(db, auth, companyId, userId, input, meta = {}) {
  await userRow(db, companyId, userId);
  const position = await positionRow(db, companyId, String(input.positionId));
  await assertDepartmentPermission(db, auth, 'user:update', position.department_id);
  const existing = await db.get('SELECT id FROM user_positions WHERE user_id = ? AND position_id = ?', [userId, position.id]);
  assert(!existing, 409, 'POSITION_ALREADY_ASSIGNED', '岗位已分配');
  const id = newId();
  await db.run('INSERT INTO user_positions(id, user_id, position_id, is_primary, created_at) VALUES (?, ?, ?, ?, ?)', [id, userId, position.id, Boolean(input.isPrimary), nowIso()]);
  await audit(db, companyId, auth.userId, 'user.assign_position', 'user', userId, { positionId: position.id }, meta);
  return { id, positionId: position.id };
}

export async function listRoles(db, auth) {
  await assertAnyPermission(db, auth, 'role:read');
  const rows = await db.all('SELECT * FROM roles WHERE company_id = ? ORDER BY is_system DESC, code', [auth.companyId]);
  return Promise.all(rows.map((row) => publicRole(db, row)));
}

export async function getRole(db, auth, id) {
  await assertAnyPermission(db, auth, 'role:read');
  return publicRole(db, await roleRow(db, auth.companyId, id));
}

export async function createRole(db, auth, input, meta = {}) {
  await assertCompanyPermission(db, auth, 'role:create');
  const roleCode = code(input.code);
  assert(!SYSTEM_ROLES.some((role) => role.code === roleCode), 409, 'SYSTEM_ROLE_CODE', '系统角色 code 不可复用');
  const name = text(input.name, 'name', { min: 1, max: 80 });
  const permissions = Array.isArray(input.permissions) ? input.permissions.map((item) => String(item)) : [];
  for (const permission of permissions) assert(PERMISSIONS.some((item) => item.code === permission), 400, 'VALIDATION', `未知权限 ${permission}`);
  await assertCanGrantPermissions(db, auth, permissions);
  return execTransaction(db, async (tx) => {
    const id = newId();
    const now = nowIso();
    await tx.run('INSERT INTO roles(id, company_id, name, code, description, is_system, created_at, updated_at) VALUES (?, ?, ?, ?, ?, FALSE, ?, ?)', [id, auth.companyId, name, roleCode, input.description ? text(input.description, 'description', { max: 300 }) : '', now, now]);
    for (const permission of permissions) await tx.run('INSERT INTO role_permissions(role_id, permission_code) VALUES (?, ?)', [id, permission]);
    await audit(tx, auth.companyId, auth.userId, 'role.create', 'role', id, { code: roleCode, permissions }, meta);
    return publicRole(tx, await roleRow(tx, auth.companyId, id));
  });
}

export async function updateRole(db, auth, id, input, meta = {}) {
  await assertCompanyPermission(db, auth, 'role:update');
  const role = await roleRow(db, auth.companyId, id);
  assert(!role.is_system, 409, 'SYSTEM_ROLE_IMMUTABLE', '系统角色不可编辑');
  const name = input.name !== undefined ? text(input.name, 'name', { min: 1, max: 80 }) : role.name;
  const description = input.description !== undefined ? text(input.description, 'description', { min: 0, max: 300 }) : role.description;
  await db.run('UPDATE roles SET name = ?, description = ?, updated_at = ? WHERE id = ?', [name, description, nowIso(), id]);
  await audit(db, auth.companyId, auth.userId, 'role.update', 'role', id, { name, description }, meta);
  return publicRole(db, await roleRow(db, auth.companyId, id));
}

export async function setRolePermissions(db, auth, id, input, meta = {}) {
  await assertCompanyPermission(db, auth, 'role:assign_permission');
  const role = await roleRow(db, auth.companyId, id);
  assert(!role.is_system, 409, 'SYSTEM_ROLE_IMMUTABLE', '系统角色权限不可编辑');
  const permissions = Array.isArray(input.permissions) ? input.permissions.map((item) => String(item)) : [];
  for (const permission of permissions) assert(PERMISSIONS.some((item) => item.code === permission), 400, 'VALIDATION', `未知权限 ${permission}`);
  await assertCanGrantPermissions(db, auth, permissions);
  return execTransaction(db, async (tx) => {
    await tx.run('DELETE FROM role_permissions WHERE role_id = ?', [id]);
    for (const permission of permissions) await tx.run('INSERT INTO role_permissions(role_id, permission_code) VALUES (?, ?)', [id, permission]);
    await audit(tx, auth.companyId, auth.userId, 'role.set_permissions', 'role', id, { permissions }, meta);
    return publicRole(tx, await roleRow(tx, auth.companyId, id));
  });
}

export async function deleteRole(db, auth, id, meta = {}) {
  await assertCompanyPermission(db, auth, 'role:delete');
  const role = await roleRow(db, auth.companyId, id);
  assert(!role.is_system, 409, 'SYSTEM_ROLE_IMMUTABLE', '系统角色不可删除');
  const assigned = Number((await db.get('SELECT COUNT(*) AS c FROM user_roles WHERE role_id = ?', [id])).c);
  assert(assigned === 0, 409, 'ROLE_ASSIGNED', '角色仍被用户使用，不能删除');
  await db.run('DELETE FROM roles WHERE id = ?', [id]);
  await audit(db, auth.companyId, auth.userId, 'role.delete', 'role', id, { code: role.code }, meta);
  return { ok: true };
}

export async function listDepartments(db, auth) {
  await assertAnyPermission(db, auth, 'department:read');
  const allowed = await allowedDepartmentIds(db, auth, 'department:read');
  const rows = await db.all('SELECT * FROM departments WHERE company_id = ? ORDER BY path', [auth.companyId]);
  return rows.filter((row) => allowed === null || allowed.has(row.id)).map(publicDepartment);
}

export async function createDepartment(db, auth, companyId, input, meta = {}) {
  const parentId = input.parentId ? String(input.parentId) : null;
  if (parentId) await assertDepartmentPermission(db, auth, 'department:create', parentId);
  else await assertCompanyPermission(db, auth, 'department:create');
  const parent = parentId ? await departmentRow(db, companyId, parentId) : null;
  const id = newId();
  const path = `${parent ? parent.path : '/'}${id}/`;
  const depth = parent ? parent.depth + 1 : 0;
  await db.run('INSERT INTO departments(id, company_id, parent_id, name, code, path, depth, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [id, companyId, parentId, text(input.name, 'name', { min: 1, max: 80 }), code(input.code), path, depth, 'active', nowIso(), nowIso()]);
  await audit(db, companyId, auth.userId, 'department.create', 'department', id, { parentId, code: input.code }, meta);
  return publicDepartment(await departmentRow(db, companyId, id));
}

export async function updateDepartment(db, auth, companyId, id, input, meta = {}) {
  const current = await departmentRow(db, companyId, id);
  await assertDepartmentPermission(db, auth, 'department:update', id);
  const name = input.name !== undefined ? text(input.name, 'name', { min: 1, max: 80 }) : current.name;
  const status = input.status !== undefined ? text(input.status, 'status', { min: 6, max: 10 }) : current.status;
  assert(['active', 'disabled'].includes(status), 400, 'VALIDATION', 'status 只允许 active/disabled');
  await db.run('UPDATE departments SET name = ?, status = ?, updated_at = ? WHERE id = ?', [name, status, nowIso(), id]);
  await audit(db, companyId, auth.userId, 'department.update', 'department', id, { name, status }, meta);
  return publicDepartment(await departmentRow(db, companyId, id));
}

export async function moveDepartment(db, auth, companyId, id, input, meta = {}) {
  const current = await departmentRow(db, companyId, id);
  await assertDepartmentPermission(db, auth, 'department:move', id);
  const parentId = input.parentId ? String(input.parentId) : null;
  const parent = parentId ? await departmentRow(db, companyId, parentId) : null;
  if (parentId) {
    await assertDepartmentPermission(db, auth, 'department:move', parentId);
    assert(!parent.path.startsWith(current.path), 409, 'DEPARTMENT_CYCLE', '不能移动到自己的子树');
  }
  const newPath = `${parent ? parent.path : '/'}${current.id}/`;
  const depthDelta = (parent ? parent.depth + 1 : 0) - current.depth;
  return execTransaction(db, async (tx) => {
    const descendants = await tx.all('SELECT id, path, depth FROM departments WHERE company_id = ? AND path LIKE ?', [companyId, `${current.path}%`]);
    for (const row of descendants) {
      const suffix = row.path.slice(current.path.length);
      await tx.run('UPDATE departments SET path = ?, depth = ? WHERE id = ?', [`${newPath}${suffix}`, row.depth + depthDelta, row.id]);
    }
    await tx.run('UPDATE departments SET parent_id = ?, updated_at = ? WHERE id = ?', [parentId, nowIso(), id]);
    await audit(tx, companyId, auth.userId, 'department.move', 'department', id, { parentId }, meta);
    return publicDepartment(await departmentRow(tx, companyId, id));
  });
}

export async function deleteDepartment(db, auth, companyId, id, meta = {}) {
  await departmentRow(db, companyId, id);
  await assertDepartmentPermission(db, auth, 'department:delete', id);
  const children = Number((await db.get('SELECT COUNT(*) AS c FROM departments WHERE company_id = ? AND parent_id = ?', [companyId, id])).c);
  const users = Number((await db.get('SELECT COUNT(*) AS c FROM users WHERE company_id = ? AND department_id = ?', [companyId, id])).c);
  const positions = Number((await db.get('SELECT COUNT(*) AS c FROM positions WHERE company_id = ? AND department_id = ?', [companyId, id])).c);
  assert(children === 0 && users === 0 && positions === 0, 409, 'DEPARTMENT_NOT_EMPTY', '部门仍有子部门/用户/岗位');
  await db.run('DELETE FROM departments WHERE id = ?', [id]);
  await audit(db, companyId, auth.userId, 'department.delete', 'department', id, {}, meta);
  return { ok: true };
}

export async function listPositions(db, auth, query = {}) {
  await assertAnyPermission(db, auth, 'position:read');
  const allowed = await allowedDepartmentIds(db, auth, 'position:read');
  const clauses = ['p.company_id = ?'];
  const params = [auth.companyId];
  if (allowed !== null) {
    if (allowed.size === 0) return { items: [], total: 0 };
    clauses.push(`p.department_id IN (${[...allowed].map(() => '?').join(', ')})`);
    params.push(...allowed);
  }
  if (query.departmentId) {
    clauses.push('p.department_id = ?');
    params.push(String(query.departmentId));
  }
  const rows = await db.all(`SELECT p.*, d.name AS department_name FROM positions p LEFT JOIN departments d ON d.id = p.department_id WHERE ${clauses.join(' AND ')} ORDER BY d.path, p.name`, params);
  return { items: rows.map(publicPosition), total: rows.length };
}

export async function createPosition(db, auth, companyId, input, meta = {}) {
  const departmentId = String(input.departmentId);
  await departmentRow(db, companyId, departmentId);
  await assertDepartmentPermission(db, auth, 'position:create', departmentId);
  const id = newId();
  const now = nowIso();
  await db.run('INSERT INTO positions(id, company_id, department_id, name, code, level, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [id, companyId, departmentId, text(input.name, 'name', { min: 1, max: 80 }), code(input.code), input.level ? text(input.level, 'level', { max: 20 }) : 'P6', 'active', now, now]);
  await audit(db, companyId, auth.userId, 'position.create', 'position', id, { departmentId, code: input.code }, meta);
  return publicPosition(await positionRow(db, companyId, id));
}

export async function updatePosition(db, auth, companyId, id, input, meta = {}) {
  const current = await positionRow(db, companyId, id);
  await assertDepartmentPermission(db, auth, 'position:update', current.department_id);
  const name = input.name !== undefined ? text(input.name, 'name', { min: 1, max: 80 }) : current.name;
  const level = input.level !== undefined ? text(input.level, 'level', { max: 20 }) : current.level;
  const status = input.status !== undefined ? text(input.status, 'status', { min: 6, max: 10 }) : current.status;
  assert(['active', 'disabled'].includes(status), 400, 'VALIDATION', 'status 只允许 active/disabled');
  await db.run('UPDATE positions SET name = ?, level = ?, status = ?, updated_at = ? WHERE id = ?', [name, level, status, nowIso(), id]);
  await audit(db, companyId, auth.userId, 'position.update', 'position', id, { name, level, status }, meta);
  return publicPosition(await positionRow(db, companyId, id));
}

export async function deletePosition(db, auth, companyId, id, meta = {}) {
  const position = await positionRow(db, companyId, id);
  await assertDepartmentPermission(db, auth, 'position:delete', position.department_id);
  const assigned = Number((await db.get('SELECT COUNT(*) AS c FROM user_positions WHERE position_id = ?', [id])).c);
  assert(assigned === 0, 409, 'POSITION_ASSIGNED', '岗位仍被用户使用');
  await db.run('DELETE FROM positions WHERE id = ?', [id]);
  await audit(db, companyId, auth.userId, 'position.delete', 'position', id, {}, meta);
  return { ok: true };
}

export async function listPermissions(db, auth) {
  await assertAnyPermission(db, auth, 'permission:read');
  return PERMISSIONS.map((permission) => ({ ...permission }));
}

export async function listSessions(db, auth, query = {}) {
  await assertCompanyPermission(db, auth, 'session:revoke');
  const { page, limit, offset } = pagination(query);
  const total = Number((await db.get('SELECT COUNT(*) AS c FROM sessions WHERE company_id = ?', [auth.companyId])).c);
  const rows = await db.all(`
    SELECT s.*, u.email, u.display_name
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.company_id = ?
    ORDER BY s.created_at DESC LIMIT ? OFFSET ?
  `, [auth.companyId, limit, offset]);
  return {
    items: rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      email: row.email,
      displayName: row.display_name,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      revokedAt: row.revoked_at ?? null,
      lastSeenAt: row.last_seen_at,
      active: !row.revoked_at && new Date(row.expires_at).toISOString() > nowIso(),
    })),
    total,
    page,
    limit,
  };
}

export async function revokeSession(db, auth, companyId, sessionId, meta = {}) {
  await assertCompanyPermission(db, auth, 'session:revoke');
  const row = await db.get('SELECT * FROM sessions WHERE id = ? AND company_id = ?', [sessionId, companyId]);
  if (!row) fail(404, 'SESSION_NOT_FOUND', '会话不存在');
  await db.run('UPDATE sessions SET revoked_at = ? WHERE id = ?', [nowIso(), sessionId]);
  await audit(db, companyId, auth.userId, 'session.revoke', 'session', sessionId, { userId: row.user_id }, meta);
  return { ok: true };
}

export async function listAudit(db, auth, query = {}) {
  await assertAnyPermission(db, auth, 'audit:read');
  const allowed = await allowedDepartmentIds(db, auth, 'audit:read');
  const { page, limit, offset } = pagination(query);
  const clauses = ['a.company_id = ?'];
  const params = [auth.companyId];
  if (allowed !== null) {
    if (allowed.size === 0) return { items: [], total: 0, page, limit };
    clauses.push(`u.department_id IN (${[...allowed].map(() => '?').join(', ')})`);
    params.push(...allowed);
  }
  if (query.action) {
    clauses.push('a.action = ?');
    params.push(String(query.action));
  }
  const where = clauses.join(' AND ');
  const total = Number((await db.get(`SELECT COUNT(*) AS c FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id WHERE ${where}`, params)).c);
  const rows = await db.all(`
    SELECT a.*, u.email AS actor_email, u.display_name AS actor_name
    FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
    WHERE ${where} ORDER BY a.created_at DESC LIMIT ? OFFSET ?
  `, [...params, limit, offset]);
  return {
    items: rows.map((row) => ({
      id: row.id,
      action: row.action,
      resourceType: row.resource_type,
      resourceId: row.resource_id,
      actorUserId: row.actor_user_id,
      actorEmail: row.actor_email,
      actorName: row.actor_name,
      detail: JSON.parse(row.detail_json || '{}'),
      ip: row.ip,
      userAgent: row.user_agent,
      createdAt: row.created_at,
    })),
    total,
    page,
    limit,
  };
}
