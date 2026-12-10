// Identity 内核：PostgreSQL schema、权限目录、系统角色、公司与管理员种子。
// 使用 pg 连接池；本地默认走 Unix socket + peer（user=当前系统用户，database=liquid_desk_identity）。
// 测试用 liquid_desk_identity_test，并在每个测试前 resetSchema。

import pg from 'pg';
import { newId, nowIso, hashPassword } from './security.mjs';

const { Pool } = pg;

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
  { code: 'ai:read', group: 'ai', name: '查看 AI 工作台' },
  { code: 'ai:use', group: 'ai', name: '使用 AI 会话' },
  { code: 'ai:manage', group: 'ai', name: '管理 AI 配置' },
];

const ALL_COMPANY = PERMISSIONS.map((permission) => permission.code).filter((code) => code !== 'company:create');

export const SYSTEM_ROLES = [
  { code: 'owner', name: 'Owner', description: '公司所有者，拥有公司内全部权限', permissions: ALL_COMPANY },
  { code: 'company_admin', name: 'Company Admin', description: '公司管理员，除平台建公司外全部权限', permissions: ALL_COMPANY },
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
      'permission:read', 'audit:read',
    ],
  },
  {
    code: 'auditor',
    name: 'Auditor',
    description: '只读审计与组织查看',
    permissions: ['company:read', 'user:read', 'role:read', 'department:read', 'position:read', 'audit:read', 'permission:read'],
  },
  {
    code: 'member',
    name: 'Member',
    description: '普通成员，只读基础目录',
    permissions: ['company:read', 'user:read', 'department:read', 'position:read'],
  },
];

// 把 `?` 占位符转成 PostgreSQL `$1, $2...`，让领域层 SQL 保持可读。
function toPg(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

export function createDatabase(config = {}) {
  const poolConfig = process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL }
    : {
        host: process.env.PGHOST ?? '/var/run/postgresql',
        port: Number(process.env.PGPORT ?? 5432),
        user: process.env.PGUSER ?? process.env.USER,
        database: process.env.PGDATABASE ?? 'liquid_desk_identity',
      };
  const pool = new Pool({ ...poolConfig, max: 10, ...config });
  const db = {
    pool,
    async query(sql, params = []) {
      return pool.query(toPg(sql), params);
    },
    async get(sql, params = []) {
      const result = await pool.query(toPg(sql), params);
      return result.rows[0];
    },
    async all(sql, params = []) {
      const result = await pool.query(toPg(sql), params);
      return result.rows;
    },
    async run(sql, params = []) {
      return pool.query(toPg(sql), params);
    },
    async withTransaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const tx = {
          query: async (sql, params = []) => client.query(toPg(sql), params),
          get: async (sql, params = []) => (await client.query(toPg(sql), params)).rows[0],
          all: async (sql, params = []) => (await client.query(toPg(sql), params)).rows,
          run: async (sql, params = []) => client.query(toPg(sql), params),
        };
        const result = await fn(tx);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    close() {
      return pool.end();
    },
  };
  return db;
}

export async function migrate(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL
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
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL,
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
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL,
      UNIQUE(company_id, code)
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      platform_admin BOOLEAN NOT NULL DEFAULT FALSE,
      must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
      password_changed_at TIMESTAMPTZ,
      department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL,
      UNIQUE(company_id, email)
    );

    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_system BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL,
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
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_positions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      position_id TEXT NOT NULL REFERENCES positions(id) ON DELETE CASCADE,
      is_primary BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL,
      UNIQUE(user_id, position_id)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL,
      last_seen_at TIMESTAMPTZ NOT NULL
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
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_providers (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      config_json TEXT NOT NULL DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_models (
      id TEXT PRIMARY KEY,
      provider_id TEXT NOT NULL REFERENCES ai_providers(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      display_name TEXT NOT NULL,
      context_window INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TIMESTAMPTZ NOT NULL,
      UNIQUE(provider_id, code)
    );

    CREATE TABLE IF NOT EXISTS ai_sessions (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      model_id TEXT NOT NULL REFERENCES ai_models(id) ON DELETE RESTRICT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES ai_sessions(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      tokens_in INTEGER NOT NULL DEFAULT 0,
      tokens_out INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_runs (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES ai_sessions(id) ON DELETE CASCADE,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      model_id TEXT NOT NULL REFERENCES ai_models(id) ON DELETE RESTRICT,
      status TEXT NOT NULL,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_usage (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      session_id TEXT REFERENCES ai_sessions(id) ON DELETE SET NULL,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_sessions_company_user ON ai_sessions(company_id, user_id, updated_at);
    CREATE INDEX IF NOT EXISTS idx_ai_messages_session ON ai_messages(session_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_ai_runs_company ON ai_runs(company_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_ai_usage_company ON ai_usage(company_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_users_company ON users(company_id);
    CREATE INDEX IF NOT EXISTS idx_departments_company_path ON departments(company_id, path);
    CREATE INDEX IF NOT EXISTS idx_positions_company_department ON positions(company_id, department_id);
    CREATE INDEX IF NOT EXISTS idx_user_roles_user ON user_roles(user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_company_created ON audit_logs(company_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
    ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;
  `);
  await seedPermissions(db);
  await seedAi(db);
  for (const company of await db.all('SELECT id FROM companies')) {
    await seedCompanyRoles(db, company.id);
  }
}

async function seedAi(db) {
  const now = nowIso();
  await db.run("INSERT INTO ai_providers(id, code, name, kind, status, config_json, created_at) VALUES ('ai-provider-mock','mock','Mock Provider','mock','active','{}',?) ON CONFLICT (code) DO NOTHING", [now]);
  await db.run("INSERT INTO ai_models(id, provider_id, code, display_name, context_window, status, created_at) VALUES ('ai-model-mock-echo','ai-provider-mock','mock-echo','Mock Echo','8192','active',?) ON CONFLICT (provider_id, code) DO NOTHING", [now]);
}

export async function resetSchema(db) {
  const row = await db.get('SELECT current_database() AS name');
  if (!String(row.name).endsWith('_test')) {
    throw new Error(`resetSchema 只允许测试库，当前为 ${row.name}`);
  }
  await db.query('DROP SCHEMA public CASCADE');
  await db.query('CREATE SCHEMA public');
  await migrate(db);
}

async function seedPermissions(db) {
  for (const permission of PERMISSIONS) {
    await db.run(
      'INSERT INTO permissions(code, name, group_name) VALUES (?, ?, ?) ON CONFLICT (code) DO NOTHING',
      [permission.code, permission.name, permission.group],
    );
  }
}

export async function seedCompanyRoles(db, companyId) {
  const now = nowIso();
  const result = {};
  for (const role of SYSTEM_ROLES) {
    await db.run(
      'INSERT INTO roles(id, company_id, name, code, description, is_system, created_at, updated_at) VALUES (?, ?, ?, ?, ?, TRUE, ?, ?) ON CONFLICT (company_id, code) DO NOTHING',
      [newId(), companyId, role.name, role.code, role.description, now, now],
    );
    const row = await db.get('SELECT id FROM roles WHERE company_id = ? AND code = ?', [companyId, role.code]);
    for (const permission of role.permissions) {
      await db.run('INSERT INTO role_permissions(role_id, permission_code) VALUES (?, ?) ON CONFLICT DO NOTHING', [row.id, permission]);
    }
    result[role.code] = row.id;
  }
  return result;
}

export async function createCompanyRow(db, { name, slug, status = 'active' }) {
  const id = newId();
  const now = nowIso();
  await db.run('INSERT INTO companies(id, name, slug, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [id, name, slug, status, now, now]);
  const roles = await seedCompanyRoles(db, id);
  return { id, name, slug, status, roles };
}

export async function bootstrapCompany(db, { name, slug, ownerEmail, ownerPassword, ownerName = 'Owner', platformAdmin = false, mustChangePassword = false }) {
  return db.withTransaction(async (tx) => {
    const company = await createCompanyRow(tx, { name, slug });
    const userId = newId();
    const now = nowIso();
    await tx.run(
      'INSERT INTO users(id, company_id, email, display_name, password_hash, status, platform_admin, must_change_password, department_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)',
      [userId, company.id, ownerEmail.toLowerCase(), ownerName, hashPassword(ownerPassword), 'active', Boolean(platformAdmin), Boolean(mustChangePassword), now, now],
    );
    await tx.run('INSERT INTO user_roles(id, user_id, role_id, scope_type, scope_department_id, created_at) VALUES (?, ?, ?, ?, NULL, ?)', [newId(), userId, company.roles.owner, 'company', now]);
    return { company, userId, ownerRoleId: company.roles.owner };
  });
}

export async function execTransaction(db, fn) {
  return db.withTransaction(fn);
}
