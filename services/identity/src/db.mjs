// Identity 内核：SQLite schema、权限目录、系统角色、公司与管理员种子。
// 依赖 Node 内置 node:sqlite（Node >= 22.5，当前验证 24.22.3），零 npm 依赖。

import { DatabaseSync } from 'node:sqlite';
import { newId, nowIso, hashPassword } from './security.mjs';

export const PERMISSIONS = [
  { code: 'company:read', group: 'company', name: '查看公司' },
  { code: 'company:update', group: 'company', name: '编辑公司' },
  { code: 'company:create', group: 'company', name: '创建公司（平台级）' },
  { code: 'user:read', group: 'user', name: '查看用户' },
  { code: 'user:create', group: 'user', name: '创建/邀请用户' },
  { code: 'user:update', group: 'user', name: '编辑用户' },
  { code: 'user:disable', group: 'user', name: '停用用户' },
  { code: 'user:delete', group: 'user', name: '删除用户' },
  { code: 'user:assign_role', group: 'user', name: '分配角色' },
  { code: 'role:read', group: 'role', name: '查看角色' },
  { code: 'role:create', group: 'role', name: '创建角色' },
  { code: 'role:update', group: 'role', name: '编辑角色' },
  { code: 'role:delete', group: 'role', name: '删除角色' },
  { code: 'role:assign_permission', group: 'role', name: '配置角色权限' },
  { code: 'department:read', group: 'department', name: '查看部门' },
  { code: 'department:create', group: 'department', name: '创建部门' },
  { code: 'department:update', group: 'department', name: '编辑部门' },
  { code: 'department:delete', group: 'department', name: '删除部门' },
  { code: 'department:move', group: 'department', name: '移动部门' },
  { code: 'position:read', group: 'position', name: '查看岗位' },
  { code: 'position:create', group: 'position', name: '创建岗位' },
  { code: 'position:update', group: 'position', name: '编辑岗位' },
  { code: 'position:delete', group: 'position', name: '删除岗位' },
  { code: 'audit:read', group: 'audit', name: '查看审计日志' },
  { code: 'permission:read', group: 'permission', name: '查看权限目录' },
  { code: 'session:revoke', group: 'session', name: '撤销会话' },
];

const ALL_COMPANY = PERMISSIONS.map((permission) => permission.code).filter((code) => code !== 'company:create');

export const SYSTEM_ROLES = [
  {
    code: 'owner',
    name: 'Owner',
    description: '公司所有者，拥有公司内全部权限',
    permissions: ALL_COMPANY,
  },
  {
    code: 'company_admin',
    name: 'Company Admin',
    description: '公司管理员，除平台建公司外全部权限',
    permissions: ALL_COMPANY,
  },
  {
    code: 'hr_admin',
    name: 'HR Admin',
    description: '组织/用户/岗位管理',
    permissions: [
      'company:read',
      'user:read', 'user:create', 'user:update', 'user:disable', 'user:assign_role',
      'role:read',
      'department:read', 'department:create', 'department:update', 'department:move', 'department:delete',
      'position:read', 'position:create', 'position:update', 'position:delete',
      'permission:read',
      'audit:read',
    ],
  },
  {
    code: 'auditor',
    name: 'Auditor',
    description: '只读审计与组织查看',
    permissions: [
      'company:read', 'user:read', 'role:read',
      'department:read', 'position:read', 'audit:read', 'permission:read',
    ],
  },
  {
    code: 'member',
    name: 'Member',
    description: '普通成员，只读基础目录',
    permissions: ['company:read', 'user:read', 'department:read', 'position:read'],
  },
];

function execTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function openDatabase(path = ':memory:') {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  migrate(db);
  return db;
}

export function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      parent_id TEXT REFERENCES departments(id) ON DELETE RESTRICT,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      path TEXT NOT NULL,
      depth INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(company_id, code)
    );

    CREATE TABLE IF NOT EXISTS positions (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      level TEXT NOT NULL DEFAULT 'P6',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(company_id, code)
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      platform_admin INTEGER NOT NULL DEFAULT 0,
      department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(company_id, email)
    );

    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_system INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(company_id, code)
    );

    CREATE TABLE IF NOT EXISTS permissions (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      group_name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      permission_code TEXT NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
      PRIMARY KEY(role_id, permission_code)
    );

    CREATE TABLE IF NOT EXISTS user_roles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      scope_type TEXT NOT NULL DEFAULT 'company',
      scope_department_id TEXT REFERENCES departments(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_positions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      position_id TEXT NOT NULL REFERENCES positions(id) ON DELETE CASCADE,
      is_primary INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, position_id)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      resource_id TEXT,
      detail_json TEXT NOT NULL DEFAULT '{}',
      ip TEXT,
      user_agent TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_users_company ON users(company_id);
    CREATE INDEX IF NOT EXISTS idx_departments_company_path ON departments(company_id, path);
    CREATE INDEX IF NOT EXISTS idx_positions_company_department ON positions(company_id, department_id);
    CREATE INDEX IF NOT EXISTS idx_user_roles_user ON user_roles(user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_company_created ON audit_logs(company_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
  `);
  seedPermissions(db);
}

function seedPermissions(db) {
  const insert = db.prepare('INSERT OR IGNORE INTO permissions(code, name, group_name) VALUES (?, ?, ?)');
  for (const permission of PERMISSIONS) insert.run(permission.code, permission.name, permission.group);
}

export function seedCompanyRoles(db, companyId) {
  const now = nowIso();
  const insertRole = db.prepare('INSERT OR IGNORE INTO roles(id, company_id, name, code, description, is_system, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)');
  const insertPerm = db.prepare('INSERT OR IGNORE INTO role_permissions(role_id, permission_code) VALUES (?, ?)');
  const findRole = db.prepare('SELECT id FROM roles WHERE company_id = ? AND code = ?');
  const result = {};
  for (const role of SYSTEM_ROLES) {
    insertRole.run(newId(), companyId, role.name, role.code, role.description, now, now);
    const row = findRole.get(companyId, role.code);
    for (const permission of role.permissions) insertPerm.run(row.id, permission);
    result[role.code] = row.id;
  }
  return result;
}

export function createCompanyRow(db, { name, slug, status = 'active' }) {
  const id = newId();
  const now = nowIso();
  db.prepare('INSERT INTO companies(id, name, slug, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, name, slug, status, now, now);
  const roles = seedCompanyRoles(db, id);
  return { id, name, slug, status, roles };
}

export function bootstrapCompany(db, { name, slug, ownerEmail, ownerPassword, ownerName = 'Owner', platformAdmin = false }) {
  return execTransaction(db, () => {
    const company = createCompanyRow(db, { name, slug });
    const userId = newId();
    const now = nowIso();
    db.prepare('INSERT INTO users(id, company_id, email, display_name, password_hash, status, platform_admin, department_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)')
      .run(userId, company.id, ownerEmail.toLowerCase(), ownerName, hashPassword(ownerPassword), 'active', platformAdmin ? 1 : 0, now, now);
    db.prepare('INSERT INTO user_roles(id, user_id, role_id, scope_type, scope_department_id, created_at) VALUES (?, ?, ?, ?, NULL, ?)')
      .run(newId(), userId, company.roles.owner, 'company', now);
    return { company, userId, ownerRoleId: company.roles.owner };
  });
}

export { execTransaction };
