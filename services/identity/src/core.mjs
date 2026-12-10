// Identity 内核领域服务：公司/部门/岗位/用户/角色/权限/会话/审计。
// 所有查询按 company_id 隔离；权限同时看 permission code 与 scope（company/department）。
// 不依赖 HTTP，便于单测；HTTP 适配器见 src/http.mjs。

import { execTransaction, PERMISSIONS, SYSTEM_ROLES, seedCompanyRoles } from './db.mjs';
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

function optionalText(value, field, options) {
  if (value === undefined || value === null || value === '') return null;
  return text(value, field, options);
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

function int(value, field, { min = 0, max = 10000 } = {}) {
  const number = Number(value);
  assert(Number.isInteger(number) && number >= min && number <= max, 400, 'VALIDATION', `${field} 必须是 ${min}-${max} 的整数`);
  return number;
}

function boolean(value, field) {
  assert(typeof value === 'boolean', 400, 'VALIDATION', `${field} 必须是布尔`);
  return value;
}

function pagination(query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  return { page, limit, offset: (page - 1) * limit };
}

function company(db, id) {
  const row = db.prepare('SELECT * FROM companies WHERE id = ?').get(id);
  if (!row) fail(404, 'COMPANY_NOT_FOUND', '公司不存在');
  return row;
}

function userRow(db, companyId, id) {
  const row = db.prepare('SELECT * FROM users WHERE id = ? AND company_id = ?').get(id, companyId);
  if (!row) fail(404, 'USER_NOT_FOUND', '用户不存在');
  return row;
}

function departmentRow(db, companyId, id) {
  const row = db.prepare('SELECT * FROM departments WHERE id = ? AND company_id = ?').get(id, companyId);
  if (!row) fail(404, 'DEPARTMENT_NOT_FOUND', '部门不存在');
  return row;
}

function positionRow(db, companyId, id) {
  const row = db.prepare('SELECT * FROM positions WHERE id = ? AND company_id = ?').get(id, companyId);
  if (!row) fail(404, 'POSITION_NOT_FOUND', '岗位不存在');
  return row;
}

function roleRow(db, companyId, id) {
  const row = db.prepare('SELECT * FROM roles WHERE id = ? AND company_id = ?').get(id, companyId);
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
    departmentId: row.department_id ?? null,
    departmentName: row.department_name ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function publicRole(db, row) {
  const permissions = db.prepare('SELECT permission_code FROM role_permissions WHERE role_id = ? ORDER BY permission_code').all(row.id).map((item) => item.permission_code);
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

function audit(db, companyId, actorUserId, action, resourceType, resourceId, detail = {}, meta = {}) {
  db.prepare('INSERT INTO audit_logs(id, company_id, actor_user_id, action, resource_type, resource_id, detail_json, ip, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(newId(), companyId, actorUserId, action, resourceType, resourceId ?? null, JSON.stringify(detail), meta.ip ?? null, meta.userAgent ?? null, nowIso());
}

function permissionRows(db, companyId, userId) {
  return db.prepare(`
    SELECT rp.permission_code AS code, ur.scope_type, ur.scope_department_id, d.path
    FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id AND r.company_id = ?
    JOIN role_permissions rp ON rp.role_id = r.id
    LEFT JOIN departments d ON d.id = ur.scope_department_id
    WHERE ur.user_id = ?
  `).all(companyId, userId);
}

function isPlatformAdmin(db, userId) {
  const row = db.prepare('SELECT platform_admin FROM users WHERE id = ?').get(userId);
  return Boolean(row?.platform_admin);
}

function effectivePermissionCodes(db, companyId, userId) {
  return new Set(permissionRows(db, companyId, userId).map((row) => row.code));
}

function hasRoleCode(db, companyId, userId, roleCode) {
  return Boolean(db.prepare(`
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.company_id = ? AND r.code = ?
  `).get(userId, companyId, roleCode));
}

function assertAnyPermission(db, auth, permission) {
  if (auth.platformAdmin) return;
  const rows = permissionRows(db, auth.companyId, auth.userId);
  assert(rows.some((row) => row.code === permission), 403, 'FORBIDDEN', `缺少权限 ${permission}`);
}

function assertCompanyPermission(db, auth, permission) {
  if (auth.platformAdmin) return;
  const rows = permissionRows(db, auth.companyId, auth.userId);
  assert(rows.some((row) => row.code === permission && row.scope_type === 'company'), 403, 'FORBIDDEN', `缺少公司级权限 ${permission}`);
}

function assertDepartmentPermission(db, auth, permission, departmentId) {
  if (auth.platformAdmin) return;
  if (!departmentId) return assertCompanyPermission(db, auth, permission);
  const target = departmentRow(db, auth.companyId, departmentId);
  const rows = permissionRows(db, auth.companyId, auth.userId).filter((row) => row.code === permission);
  const allowed = rows.some((row) => row.scope_type === 'company' || (row.scope_type === 'department' && row.path && target.path.startsWith(row.path)));
  assert(allowed, 403, 'FORBIDDEN', `缺少部门范围权限 ${permission}`);
}

function allowedDepartmentIds(db, auth, permission) {
  if (auth.platformAdmin) return null;
  const rows = permissionRows(db, auth.companyId, auth.userId).filter((row) => row.code === permission);
  if (rows.some((row) => row.scope_type === 'company')) return null;
  const scopes = rows.filter((row) => row.scope_type === 'department' && row.scope_department_id);
  if (scopes.length === 0) return new Set();
  const ids = new Set();
  for (const scope of scopes) {
    const target = db.prepare('SELECT id, path FROM departments WHERE id = ? AND company_id = ?').get(scope.scope_department_id, auth.companyId);
    if (!target) continue;
    for (const row of db.prepare('SELECT id FROM departments WHERE company_id = ? AND path LIKE ?').all(auth.companyId, `${target.path}%`)) {
      ids.add(row.id);
    }
  }
  return ids;
}

function assertCanGrantRole(db, auth, role) {
  if (auth.platformAdmin) return;
  const actorPermissions = effectivePermissionCodes(db, auth.companyId, auth.userId);
  if (role.code === 'owner' && !hasRoleCode(db, auth.companyId, auth.userId, 'owner')) {
    fail(403, 'ROLE_ESCALATION', '只有 owner 可以授予 owner 角色');
  }
  const rolePermissions = db.prepare('SELECT permission_code FROM role_permissions WHERE role_id = ?').all(role.id).map((row) => row.permission_code);
  const missing = rolePermissions.filter((permission) => !actorPermissions.has(permission));
  assert(missing.length === 0, 403, 'ROLE_ESCALATION', '不能授予超出自身权限的角色', { missing });
}

function countOwners(db, companyId) {
  const row = db.prepare(`
    SELECT COUNT(DISTINCT ur.user_id) AS c
    FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE r.company_id = ? AND r.code = 'owner'
  `).get(companyId);
  return Number(row.c);
}

function assertNotLastOwner(db, companyId, userId) {
  if (!hasRoleCode(db, companyId, userId, 'owner')) return;
  assert(countOwners(db, companyId) > 1, 409, 'LAST_OWNER', '不能移除/停用公司最后一个 owner');
}

export function getSession(db, token) {
  if (!token) fail(401, 'AUTH_REQUIRED', '缺少 Bearer token');
  const row = db.prepare(`
    SELECT s.id AS session_id, s.expires_at, s.revoked_at, u.id AS user_id, u.company_id, u.platform_admin, u.status AS user_status, u.display_name, u.email,
           c.status AS company_status
    FROM sessions s JOIN users u ON u.id = s.user_id JOIN companies c ON c.id = s.company_id
    WHERE s.token_hash = ?
  `).get(hashToken(token));
  if (!row) fail(401, 'AUTH_INVALID', '会话不存在');
  if (row.revoked_at) fail(401, 'AUTH_INVALID', '会话已撤销');
  if (row.expires_at <= nowIso()) fail(401, 'AUTH_EXPIRED', '会话已过期');
  assert(row.user_status === 'active', 403, 'USER_DISABLED', '用户已停用');
  assert(row.company_status === 'active', 403, 'COMPANY_SUSPENDED', '公司已停用');
  db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(nowIso(), row.session_id);
  return {
    sessionId: row.session_id,
    userId: row.user_id,
    companyId: row.company_id,
    platformAdmin: Boolean(row.platform_admin),
    displayName: row.display_name,
    email: row.email,
  };
}

export function login(db, { companySlug, email: userEmail, password, ttlMs = 8 * 60 * 60 * 1000 }) {
  const c = db.prepare('SELECT * FROM companies WHERE slug = ?').get(slug(companySlug, 'companySlug'));
  assert(c && c.status === 'active', 401, 'AUTH_INVALID', '公司或账号不正确');
  const user = db.prepare('SELECT * FROM users WHERE company_id = ? AND email = ?').get(c.id, email(userEmail));
  assert(user && user.status === 'active', 401, 'AUTH_INVALID', '公司或账号不正确');
  assert(verifyPassword(password, user.password_hash), 401, 'AUTH_INVALID', '公司或账号不正确');
  const token = createSessionToken();
  const expiresAt = new Date(Date.now() + Math.max(60_000, Math.min(ttlMs, 30 * 24 * 60 * 60 * 1000))).toISOString();
  db.prepare('INSERT INTO sessions(id, token_hash, user_id, company_id, expires_at, revoked_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)')
    .run(newId(), hashToken(token), user.id, c.id, expiresAt, nowIso(), nowIso());
  audit(db, c.id, user.id, 'auth.login', 'session', null, { email: user.email });
  return { token, expiresAt, user: publicUser(user) };
}

export function logout(db, auth, meta = {}) {
  db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?').run(nowIso(), auth.sessionId);
  audit(db, auth.companyId, auth.userId, 'auth.logout', 'session', auth.sessionId, {}, meta);
  return { ok: true };
}

export function me(db, auth) {
  const user = userRow(db, auth.companyId, auth.userId);
  const roles = db.prepare(`
    SELECT ur.id AS assignment_id, ur.scope_type, ur.scope_department_id, r.id, r.code, r.name
    FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.company_id = ?
    ORDER BY r.code
  `).all(auth.userId, auth.companyId).map((row) => ({
    assignmentId: row.assignment_id,
    roleId: row.id,
    code: row.code,
    name: row.name,
    scopeType: row.scope_type,
    scopeDepartmentId: row.scope_department_id ?? null,
  }));
  const permissions = [...effectivePermissionCodes(db, auth.companyId, auth.userId)].sort();
  return { user: publicUser(user), roles, permissions };
}

export function listCompanies(db, auth) {
  assert(auth.platformAdmin, 403, 'FORBIDDEN', '只有平台管理员可以列出公司');
  return db.prepare('SELECT * FROM companies ORDER BY created_at').all().map(publicCompany);
}

export function createCompany(db, auth, input, meta = {}) {
  assert(auth.platformAdmin, 403, 'FORBIDDEN', '只有平台管理员可以创建公司');
  const name = text(input.name, 'name', { min: 2, max: 120 });
  const companySlug = slug(input.slug);
  const ownerEmail = input.ownerEmail ? email(input.ownerEmail) : null;
  const ownerPassword = input.ownerPassword ? String(input.ownerPassword) : null;
  if (ownerEmail) {
    assert(ownerPassword && ownerPassword.length >= 8, 400, 'VALIDATION', 'ownerPassword 至少 8 位');
  }
  return execTransaction(db, () => {
    const companyId = newId();
    const now = nowIso();
    db.prepare('INSERT INTO companies(id, name, slug, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(companyId, name, companySlug, 'active', now, now);
    const roles = seedCompanyRoles(db, companyId);
    let owner = null;
    if (ownerEmail) {
      const userId = newId();
      db.prepare('INSERT INTO users(id, company_id, email, display_name, password_hash, status, platform_admin, department_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)')
        .run(userId, companyId, ownerEmail, input.ownerName ? text(input.ownerName, 'ownerName') : 'Owner', hashPassword(ownerPassword), 'active', now, now);
      db.prepare('INSERT INTO user_roles(id, user_id, role_id, scope_type, scope_department_id, created_at) VALUES (?, ?, ?, ?, NULL, ?)')
        .run(newId(), userId, roles.owner, 'company', now);
      owner = publicUser(userRow(db, companyId, userId));
    }
    audit(db, companyId, auth.userId, 'company.create', 'company', companyId, { slug: companySlug }, meta);
    return { company: publicCompany(company(db, companyId)), owner };
  });
}

export function getCompany(db, auth, companyId) {
  assertCompanyPermission(db, auth, 'company:read');
  return publicCompany(company(db, companyId));
}

export function updateCompany(db, auth, companyId, input, meta = {}) {
  assertCompanyPermission(db, auth, 'company:update');
  const current = company(db, companyId);
  const name = input.name !== undefined ? text(input.name, 'name', { min: 2, max: 120 }) : current.name;
  const status = input.status !== undefined ? text(input.status, 'status', { min: 6, max: 10 }) : current.status;
  assert(['active', 'suspended'].includes(status), 400, 'VALIDATION', 'status 只允许 active/suspended');
  db.prepare('UPDATE companies SET name = ?, status = ?, updated_at = ? WHERE id = ?').run(name, status, nowIso(), companyId);
  audit(db, companyId, auth.userId, 'company.update', 'company', companyId, { name, status }, meta);
  return publicCompany(company(db, companyId));
}

function userListWhere(db, auth, query, permission = 'user:read') {
  assertAnyPermission(db, auth, permission);
  const allowed = allowedDepartmentIds(db, auth, permission);
  const clauses = ['u.company_id = ?'];
  const params = [auth.companyId];
  if (allowed !== null) {
    if (allowed.size === 0) return { clauses: ['1 = 0'], params: [], allowed };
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
    clauses.push('(u.email LIKE ? OR u.display_name LIKE ?)');
    const like = `%${String(query.q).slice(0, 80)}%`;
    params.push(like, like);
  }
  return { clauses, params, allowed };
}

export function listUsers(db, auth, query = {}) {
  const { page, limit, offset } = pagination(query);
  const { clauses, params } = userListWhere(db, auth, query);
  const where = clauses.join(' AND ');
  const total = Number(db.prepare(`SELECT COUNT(*) AS c FROM users u WHERE ${where}`).get(...params).c);
  const rows = db.prepare(`
    SELECT u.*, d.name AS department_name FROM users u
    LEFT JOIN departments d ON d.id = u.department_id
    WHERE ${where}
    ORDER BY u.created_at ASC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  return { items: rows.map(publicUser), total, page, limit };
}

export function getUser(db, auth, id) {
  assertAnyPermission(db, auth, 'user:read');
  const target = userRow(db, auth.companyId, id);
  const allowed = allowedDepartmentIds(db, auth, 'user:read');
  if (allowed !== null) {
    if (!target.department_id || !allowed.has(target.department_id)) fail(403, 'FORBIDDEN', '用户不在你的部门范围');
  }
  const roles = db.prepare(`
    SELECT ur.id AS assignment_id, ur.scope_type, ur.scope_department_id, r.id, r.code, r.name
    FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.company_id = ?
    ORDER BY r.code
  `).all(target.id, auth.companyId).map((row) => ({
    assignmentId: row.assignment_id,
    roleId: row.id,
    code: row.code,
    name: row.name,
    scopeType: row.scope_type,
    scopeDepartmentId: row.scope_department_id ?? null,
  }));
  const positions = db.prepare(`
    SELECT up.id AS assignment_id, up.is_primary, p.*, d.name AS department_name
    FROM user_positions up JOIN positions p ON p.id = up.position_id
    LEFT JOIN departments d ON d.id = p.department_id
    WHERE up.user_id = ? AND p.company_id = ?
    ORDER BY p.name
  `).all(target.id, auth.companyId).map((row) => ({
    assignmentId: row.assignment_id,
    isPrimary: Boolean(row.is_primary),
    ...publicPosition(row),
  }));
  return { user: publicUser(target), roles, positions };
}

export function createUser(db, auth, companyId, input, meta = {}) {
  const departmentId = input.departmentId ? String(input.departmentId) : null;
  if (departmentId) assertDepartmentPermission(db, auth, 'user:create', departmentId);
  else assertCompanyPermission(db, auth, 'user:create');
  const userEmail = email(input.email);
  const displayName = text(input.displayName, 'displayName', { min: 1, max: 120 });
  const password = String(input.password ?? '');
  assert(password.length >= 8, 400, 'VALIDATION', 'password 至少 8 位');
  if (departmentId) departmentRow(db, companyId, departmentId);
  const explicitRoles = Array.isArray(input.roleIds);
  const roleIds = explicitRoles ? [...input.roleIds] : [];
  return execTransaction(db, () => {
    const id = newId();
    const now = nowIso();
    db.prepare('INSERT INTO users(id, company_id, email, display_name, password_hash, status, platform_admin, department_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)')
      .run(id, companyId, userEmail, displayName, hashPassword(password), 'active', departmentId, now, now);
    const memberRole = db.prepare('SELECT id FROM roles WHERE company_id = ? AND code = ?').get(companyId, 'member');
    if (!explicitRoles && memberRole) roleIds.push(memberRole.id);
    for (const roleId of roleIds) {
      const role = roleRow(db, companyId, String(roleId));
      // member 是公司基线角色，允许作为默认/显式基线；其他角色仍受越权检查。
      if (role.code !== 'member') assertCanGrantRole(db, auth, role);
      db.prepare('INSERT INTO user_roles(id, user_id, role_id, scope_type, scope_department_id, created_at) VALUES (?, ?, ?, ?, NULL, ?)')
        .run(newId(), id, role.id, 'company', now);
    }
    audit(db, companyId, auth.userId, 'user.create', 'user', id, { email: userEmail, departmentId, roleIds }, meta);
    return publicUser(userRow(db, companyId, id));
  });
}

export function updateUser(db, auth, companyId, userId, input, meta = {}) {
  const current = userRow(db, companyId, userId);
  if (current.department_id) assertDepartmentPermission(db, auth, 'user:update', current.department_id);
  else assertCompanyPermission(db, auth, 'user:update');
  const fields = {};
  if (input.displayName !== undefined) fields.display_name = text(input.displayName, 'displayName', { min: 1, max: 120 });
  if (input.status !== undefined) {
    fields.status = text(input.status, 'status', { min: 6, max: 10 });
    assert(['active', 'disabled'].includes(fields.status), 400, 'VALIDATION', 'status 只允许 active/disabled');
    if (fields.status === 'disabled') assertNotLastOwner(db, companyId, userId);
  }
  if (input.departmentId !== undefined) {
    fields.department_id = input.departmentId ? String(input.departmentId) : null;
    if (fields.department_id) {
      departmentRow(db, companyId, fields.department_id);
      assertDepartmentPermission(db, auth, 'user:update', fields.department_id);
    }
  }
  if (Object.keys(fields).length === 0) return publicUser(current);
  const keys = Object.keys(fields);
  db.prepare(`UPDATE users SET ${keys.map((key) => `${key} = ?`).join(', ')}, updated_at = ? WHERE id = ? AND company_id = ?`)
    .run(...keys.map((key) => fields[key]), nowIso(), userId, companyId);
  audit(db, companyId, auth.userId, 'user.update', 'user', userId, { fields: Object.keys(fields) }, meta);
  return publicUser(userRow(db, companyId, userId));
}

export function deleteUser(db, auth, companyId, userId, meta = {}) {
  const target = userRow(db, companyId, userId);
  if (target.department_id) assertDepartmentPermission(db, auth, 'user:delete', target.department_id);
  else assertCompanyPermission(db, auth, 'user:delete');
  assert(userId !== auth.userId, 409, 'SELF_DELETE', '不能删除自己');
  assertNotLastOwner(db, companyId, userId);
  db.prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ? AND company_id = ?').run('disabled', nowIso(), userId, companyId);
  db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(nowIso(), userId);
  audit(db, companyId, auth.userId, 'user.disable', 'user', userId, {}, meta);
  return { ok: true };
}

export function disableUser(db, auth, companyId, userId, meta = {}) {
  const target = userRow(db, companyId, userId);
  if (target.department_id) assertDepartmentPermission(db, auth, 'user:disable', target.department_id);
  else assertCompanyPermission(db, auth, 'user:disable');
  assert(userId !== auth.userId, 409, 'SELF_DISABLE', '不能停用自己');
  assertNotLastOwner(db, companyId, userId);
  db.prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ? AND company_id = ?').run('disabled', nowIso(), userId, companyId);
  db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(nowIso(), userId);
  audit(db, companyId, auth.userId, 'user.disable', 'user', userId, {}, meta);
  return { ok: true };
}

export function listSessions(db, auth, query = {}) {
  assertCompanyPermission(db, auth, 'session:revoke');
  const { page, limit, offset } = pagination(query);
  const total = Number(db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE company_id = ?').get(auth.companyId).c);
  const rows = db.prepare(`
    SELECT s.*, u.email, u.display_name
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.company_id = ?
    ORDER BY s.created_at DESC LIMIT ? OFFSET ?
  `).all(auth.companyId, limit, offset);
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
      active: !row.revoked_at && row.expires_at > nowIso(),
    })),
    total,
    page,
    limit,
  };
}

export function revokeSession(db, auth, companyId, sessionId, meta = {}) {
  assertCompanyPermission(db, auth, 'session:revoke');
  const row = db.prepare('SELECT * FROM sessions WHERE id = ? AND company_id = ?').get(sessionId, companyId);
  if (!row) fail(404, 'SESSION_NOT_FOUND', '会话不存在');
  db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?').run(nowIso(), sessionId);
  audit(db, companyId, auth.userId, 'session.revoke', 'session', sessionId, { userId: row.user_id }, meta);
  return { ok: true };
}

export function assignRole(db, auth, companyId, userId, input, meta = {}) {
  const target = userRow(db, companyId, userId);
  const role = roleRow(db, companyId, String(input.roleId));
  const scopeType = input.scopeType ?? 'company';
  assert(['company', 'department'].includes(scopeType), 400, 'VALIDATION', 'scopeType 只允许 company/department');
  if (scopeType === 'company') assertCompanyPermission(db, auth, 'user:assign_role');
  else {
    assert(input.scopeDepartmentId, 400, 'VALIDATION', '部门范围必须给 scopeDepartmentId');
    assertDepartmentPermission(db, auth, 'user:assign_role', String(input.scopeDepartmentId));
    departmentRow(db, companyId, String(input.scopeDepartmentId));
  }
  if (target.department_id) assertDepartmentPermission(db, auth, 'user:assign_role', target.department_id);
  assertCanGrantRole(db, auth, role);
  const existing = db.prepare('SELECT id FROM user_roles WHERE user_id = ? AND role_id = ? AND scope_type = ? AND IFNULL(scope_department_id, \'\') = IFNULL(?, \'\')')
    .get(userId, role.id, scopeType, scopeType === 'department' ? String(input.scopeDepartmentId) : null);
  assert(!existing, 409, 'ROLE_ALREADY_ASSIGNED', '该角色/范围已分配');
  const assignmentId = newId();
  db.prepare('INSERT INTO user_roles(id, user_id, role_id, scope_type, scope_department_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(assignmentId, userId, role.id, scopeType, scopeType === 'department' ? String(input.scopeDepartmentId) : null, nowIso());
  audit(db, companyId, auth.userId, 'user.assign_role', 'user', userId, { roleId: role.id, scopeType, scopeDepartmentId: input.scopeDepartmentId ?? null }, meta);
  return { id: assignmentId, roleId: role.id, scopeType, scopeDepartmentId: input.scopeDepartmentId ?? null };
}

export function removeRole(db, auth, companyId, userId, assignmentId, meta = {}) {
  assertCompanyPermission(db, auth, 'user:assign_role');
  userRow(db, companyId, userId);
  const assignment = db.prepare('SELECT ur.*, r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.id = ? AND ur.user_id = ? AND r.company_id = ?')
    .get(assignmentId, userId, companyId);
  if (!assignment) fail(404, 'ASSIGNMENT_NOT_FOUND', '角色分配不存在');
  if (assignment.code === 'owner') assertNotLastOwner(db, companyId, userId);
  db.prepare('DELETE FROM user_roles WHERE id = ?').run(assignmentId);
  audit(db, companyId, auth.userId, 'user.remove_role', 'user', userId, { assignmentId, roleId: assignment.role_id }, meta);
  return { ok: true };
}

export function assignPosition(db, auth, companyId, userId, input, meta = {}) {
  userRow(db, companyId, userId);
  const position = positionRow(db, companyId, String(input.positionId));
  assertDepartmentPermission(db, auth, 'user:update', position.department_id);
  const existing = db.prepare('SELECT id FROM user_positions WHERE user_id = ? AND position_id = ?').get(userId, position.id);
  assert(!existing, 409, 'POSITION_ALREADY_ASSIGNED', '岗位已分配');
  const id = newId();
  db.prepare('INSERT INTO user_positions(id, user_id, position_id, is_primary, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, userId, position.id, input.isPrimary ? 1 : 0, nowIso());
  audit(db, companyId, auth.userId, 'user.assign_position', 'user', userId, { positionId: position.id }, meta);
  return { id, positionId: position.id };
}

export function listRoles(db, auth) {
  assertAnyPermission(db, auth, 'role:read');
  return db.prepare('SELECT * FROM roles WHERE company_id = ? ORDER BY is_system DESC, code').all(auth.companyId).map((row) => publicRole(db, row));
}

export function getRole(db, auth, id) {
  assertAnyPermission(db, auth, 'role:read');
  return publicRole(db, roleRow(db, auth.companyId, id));
}

export function createRole(db, auth, input, meta = {}) {
  assertCompanyPermission(db, auth, 'role:create');
  const roleCode = code(input.code);
  assert(!SYSTEM_ROLES.some((role) => role.code === roleCode), 409, 'SYSTEM_ROLE_CODE', '系统角色 code 不可复用');
  const name = text(input.name, 'name', { min: 1, max: 80 });
  const permissions = Array.isArray(input.permissions) ? input.permissions.map((item) => String(item)) : [];
  for (const permission of permissions) {
    assert(PERMISSIONS.some((item) => item.code === permission), 400, 'VALIDATION', `未知权限 ${permission}`);
  }
  if (!auth.platformAdmin) {
    const actorPermissions = effectivePermissionCodes(db, auth.companyId, auth.userId);
    const missing = permissions.filter((permission) => !actorPermissions.has(permission));
    assert(missing.length === 0, 403, 'ROLE_ESCALATION', '不能创建超出自身权限的角色', { missing });
  }
  return execTransaction(db, () => {
    const id = newId();
    const now = nowIso();
    db.prepare('INSERT INTO roles(id, company_id, name, code, description, is_system, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)')
      .run(id, auth.companyId, name, roleCode, input.description ? text(input.description, 'description', { max: 300 }) : '', now, now);
    const insert = db.prepare('INSERT INTO role_permissions(role_id, permission_code) VALUES (?, ?)');
    for (const permission of permissions) insert.run(id, permission);
    audit(db, auth.companyId, auth.userId, 'role.create', 'role', id, { code: roleCode, permissions }, meta);
    return publicRole(db, roleRow(db, auth.companyId, id));
  });
}

export function updateRole(db, auth, id, input, meta = {}) {
  assertCompanyPermission(db, auth, 'role:update');
  const role = roleRow(db, auth.companyId, id);
  assert(!role.is_system, 409, 'SYSTEM_ROLE_IMMUTABLE', '系统角色不可编辑');
  const name = input.name !== undefined ? text(input.name, 'name', { min: 1, max: 80 }) : role.name;
  const description = input.description !== undefined ? text(input.description, 'description', { max: 300 }) : role.description;
  db.prepare('UPDATE roles SET name = ?, description = ?, updated_at = ? WHERE id = ?').run(name, description, nowIso(), id);
  audit(db, auth.companyId, auth.userId, 'role.update', 'role', id, { name, description }, meta);
  return publicRole(db, roleRow(db, auth.companyId, id));
}

export function setRolePermissions(db, auth, id, input, meta = {}) {
  assertCompanyPermission(db, auth, 'role:assign_permission');
  const role = roleRow(db, auth.companyId, id);
  assert(!role.is_system, 409, 'SYSTEM_ROLE_IMMUTABLE', '系统角色权限不可编辑');
  const permissions = Array.isArray(input.permissions) ? input.permissions.map((item) => String(item)) : [];
  for (const permission of permissions) assert(PERMISSIONS.some((item) => item.code === permission), 400, 'VALIDATION', `未知权限 ${permission}`);
  if (!auth.platformAdmin) {
    const actorPermissions = effectivePermissionCodes(db, auth.companyId, auth.userId);
    const missing = permissions.filter((permission) => !actorPermissions.has(permission));
    assert(missing.length === 0, 403, 'ROLE_ESCALATION', '不能授予超出自身权限的权限', { missing });
  }
  return execTransaction(db, () => {
    db.prepare('DELETE FROM role_permissions WHERE role_id = ?').run(id);
    const insert = db.prepare('INSERT INTO role_permissions(role_id, permission_code) VALUES (?, ?)');
    for (const permission of permissions) insert.run(id, permission);
    audit(db, auth.companyId, auth.userId, 'role.set_permissions', 'role', id, { permissions }, meta);
    return publicRole(db, roleRow(db, auth.companyId, id));
  });
}

export function deleteRole(db, auth, id, meta = {}) {
  assertCompanyPermission(db, auth, 'role:delete');
  const role = roleRow(db, auth.companyId, id);
  assert(!role.is_system, 409, 'SYSTEM_ROLE_IMMUTABLE', '系统角色不可删除');
  const assigned = db.prepare('SELECT COUNT(*) AS c FROM user_roles WHERE role_id = ?').get(id).c;
  assert(Number(assigned) === 0, 409, 'ROLE_ASSIGNED', '角色仍被用户使用，不能删除');
  db.prepare('DELETE FROM roles WHERE id = ?').run(id);
  audit(db, auth.companyId, auth.userId, 'role.delete', 'role', id, { code: role.code }, meta);
  return { ok: true };
}

export function listDepartments(db, auth) {
  assertAnyPermission(db, auth, 'department:read');
  const allowed = allowedDepartmentIds(db, auth, 'department:read');
  const rows = db.prepare('SELECT * FROM departments WHERE company_id = ? ORDER BY path').all(auth.companyId);
  const items = rows.filter((row) => allowed === null || allowed.has(row.id)).map(publicDepartment);
  return items;
}

export function createDepartment(db, auth, companyId, input, meta = {}) {
  const parentId = input.parentId ? String(input.parentId) : null;
  if (parentId) assertDepartmentPermission(db, auth, 'department:create', parentId);
  else assertCompanyPermission(db, auth, 'department:create');
  const parent = parentId ? departmentRow(db, companyId, parentId) : null;
  const id = newId();
  const path = `${parent ? parent.path : '/'}${id}/`;
  const depth = parent ? parent.depth + 1 : 0;
  db.prepare('INSERT INTO departments(id, company_id, parent_id, name, code, path, depth, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, companyId, parentId, text(input.name, 'name', { min: 1, max: 80 }), code(input.code), path, depth, 'active', nowIso(), nowIso());
  audit(db, companyId, auth.userId, 'department.create', 'department', id, { parentId, code: input.code }, meta);
  return publicDepartment(departmentRow(db, companyId, id));
}

export function updateDepartment(db, auth, companyId, id, input, meta = {}) {
  const current = departmentRow(db, companyId, id);
  assertDepartmentPermission(db, auth, 'department:update', id);
  const name = input.name !== undefined ? text(input.name, 'name', { min: 1, max: 80 }) : current.name;
  const status = input.status !== undefined ? text(input.status, 'status', { min: 6, max: 10 }) : current.status;
  assert(['active', 'disabled'].includes(status), 400, 'VALIDATION', 'status 只允许 active/disabled');
  db.prepare('UPDATE departments SET name = ?, status = ?, updated_at = ? WHERE id = ?').run(name, status, nowIso(), id);
  audit(db, companyId, auth.userId, 'department.update', 'department', id, { name, status }, meta);
  return publicDepartment(departmentRow(db, companyId, id));
}

export function moveDepartment(db, auth, companyId, id, input, meta = {}) {
  const current = departmentRow(db, companyId, id);
  assertDepartmentPermission(db, auth, 'department:move', id);
  const parentId = input.parentId ? String(input.parentId) : null;
  const parent = parentId ? departmentRow(db, companyId, parentId) : null;
  if (parentId) {
    assertDepartmentPermission(db, auth, 'department:move', parentId);
    assert(!parent.path.startsWith(current.path), 409, 'DEPARTMENT_CYCLE', '不能移动到自己的子树');
  }
  const newPath = `${parent ? parent.path : '/'}${current.id}/`;
  const depthDelta = (parent ? parent.depth + 1 : 0) - current.depth;
  return execTransaction(db, () => {
    const descendants = db.prepare('SELECT id, path, depth FROM departments WHERE company_id = ? AND path LIKE ?').all(companyId, `${current.path}%`);
    for (const row of descendants) {
      const suffix = row.path.slice(current.path.length);
      db.prepare('UPDATE departments SET path = ?, depth = ? WHERE id = ?')
        .run(`${newPath}${suffix}`, row.depth + depthDelta, row.id);
    }
    db.prepare('UPDATE departments SET parent_id = ?, updated_at = ? WHERE id = ?').run(parentId, nowIso(), id);
    audit(db, companyId, auth.userId, 'department.move', 'department', id, { parentId }, meta);
    return publicDepartment(departmentRow(db, companyId, id));
  });
}

export function deleteDepartment(db, auth, companyId, id, meta = {}) {
  departmentRow(db, companyId, id);
  assertDepartmentPermission(db, auth, 'department:delete', id);
  const children = db.prepare('SELECT COUNT(*) AS c FROM departments WHERE company_id = ? AND parent_id = ?').get(companyId, id).c;
  const users = db.prepare('SELECT COUNT(*) AS c FROM users WHERE company_id = ? AND department_id = ?').get(companyId, id).c;
  const positions = db.prepare('SELECT COUNT(*) AS c FROM positions WHERE company_id = ? AND department_id = ?').get(companyId, id).c;
  assert(Number(children) === 0 && Number(users) === 0 && Number(positions) === 0, 409, 'DEPARTMENT_NOT_EMPTY', '部门仍有子部门/用户/岗位');
  db.prepare('DELETE FROM departments WHERE id = ?').run(id);
  audit(db, companyId, auth.userId, 'department.delete', 'department', id, {}, meta);
  return { ok: true };
}

export function listPositions(db, auth, query = {}) {
  assertAnyPermission(db, auth, 'position:read');
  const allowed = allowedDepartmentIds(db, auth, 'position:read');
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
  const rows = db.prepare(`SELECT p.*, d.name AS department_name FROM positions p LEFT JOIN departments d ON d.id = p.department_id WHERE ${clauses.join(' AND ')} ORDER BY d.path, p.name`).all(...params);
  return { items: rows.map(publicPosition), total: rows.length };
}

export function createPosition(db, auth, companyId, input, meta = {}) {
  const departmentId = String(input.departmentId);
  departmentRow(db, companyId, departmentId);
  assertDepartmentPermission(db, auth, 'position:create', departmentId);
  const id = newId();
  const now = nowIso();
  db.prepare('INSERT INTO positions(id, company_id, department_id, name, code, level, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, companyId, departmentId, text(input.name, 'name', { min: 1, max: 80 }), code(input.code), input.level ? text(input.level, 'level', { max: 20 }) : 'P6', 'active', now, now);
  audit(db, companyId, auth.userId, 'position.create', 'position', id, { departmentId, code: input.code }, meta);
  return publicPosition(positionRow(db, companyId, id));
}

export function updatePosition(db, auth, companyId, id, input, meta = {}) {
  const current = positionRow(db, companyId, id);
  assertDepartmentPermission(db, auth, 'position:update', current.department_id);
  const name = input.name !== undefined ? text(input.name, 'name', { min: 1, max: 80 }) : current.name;
  const level = input.level !== undefined ? text(input.level, 'level', { max: 20 }) : current.level;
  const status = input.status !== undefined ? text(input.status, 'status', { min: 6, max: 10 }) : current.status;
  assert(['active', 'disabled'].includes(status), 400, 'VALIDATION', 'status 只允许 active/disabled');
  db.prepare('UPDATE positions SET name = ?, level = ?, status = ?, updated_at = ? WHERE id = ?').run(name, level, status, nowIso(), id);
  audit(db, companyId, auth.userId, 'position.update', 'position', id, { name, level, status }, meta);
  return publicPosition(positionRow(db, companyId, id));
}

export function deletePosition(db, auth, companyId, id, meta = {}) {
  const position = positionRow(db, companyId, id);
  assertDepartmentPermission(db, auth, 'position:delete', position.department_id);
  const assigned = db.prepare('SELECT COUNT(*) AS c FROM user_positions WHERE position_id = ?').get(id).c;
  assert(Number(assigned) === 0, 409, 'POSITION_ASSIGNED', '岗位仍被用户使用');
  db.prepare('DELETE FROM positions WHERE id = ?').run(id);
  audit(db, companyId, auth.userId, 'position.delete', 'position', id, {}, meta);
  return { ok: true };
}

export function listPermissions(db, auth) {
  assertAnyPermission(db, auth, 'permission:read');
  return PERMISSIONS.map((permission) => ({ ...permission }));
}

export function listAudit(db, auth, query = {}) {
  assertAnyPermission(db, auth, 'audit:read');
  const allowed = allowedDepartmentIds(db, auth, 'audit:read');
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
  const total = Number(db.prepare(`SELECT COUNT(*) AS c FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id WHERE ${where}`).get(...params).c);
  const rows = db.prepare(`
    SELECT a.*, u.email AS actor_email, u.display_name AS actor_name
    FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
    WHERE ${where} ORDER BY a.created_at DESC LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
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
