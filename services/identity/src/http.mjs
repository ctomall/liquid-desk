// Identity HTTP 适配器：node:http + JSON，无框架。
// 认证：Authorization: Bearer <session token>；平台管理员可用 x-company-id 切公司。
// 本文件只做协议/路由/错误映射；权限与数据规则在 core.mjs。

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import {
  IdentityError,
  assignPosition,
  assignRole,
  changePassword,
  createCompany,
  createDepartment,
  createPosition,
  createRole,
  createUser,
  deleteDepartment,
  disableUser,
  deletePosition,
  deleteRole,
  deleteUser,
  getCompany,
  getRole,
  getSession,
  getUser,
  listAudit,
  listCompanies,
  listDepartments,
  listPermissions,
  listPositions,
  listRoles,
  listSessions,
  listUsers,
  login,
  logout,
  me,
  moveDepartment,
  removeRole,
  revokeSession,
  setRolePermissions,
  updateCompany,
  updateDepartment,
  updatePosition,
  updateRole,
  updateUser,
} from './core.mjs';

import { createAiSession, getAiSession, getAiUsage, listAiModels, listAiSessions, listAiTools, sendAiMessage } from './ai.mjs';

const MAX_BODY = 1024 * 1024;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function send(res, status, body) {
  const payload = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(payload);
}

function sendError(res, error) {
  if (error instanceof IdentityError) {
    send(res, error.status, { error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) } });
    return;
  }
  if (['23505', '23503', '23514'].includes(error?.code) || /duplicate key|violates foreign key|violates check constraint/i.test(String(error?.message))) {
    send(res, 409, { error: { code: 'CONFLICT', message: '资源冲突：唯一键或外键约束不满足' } });
    return;
  }
  console.error(error?.stack ?? error?.message ?? error);
  send(res, 500, { error: { code: 'INTERNAL', message: '服务内部错误' } });
}

function created(body) {
  return { __status: 201, body };
}

function authToken(req) {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
  return header.slice('Bearer '.length).trim();
}

async function readBody(req) {
  if (req.method === 'GET' || req.method === 'DELETE') return {};
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new IdentityError(413, 'PAYLOAD_TOO_LARGE', '请求体超过 1MB');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  const raw = Buffer.concat(chunks).toString('utf8');
  try {
    return JSON.parse(raw);
  } catch {
    throw new IdentityError(400, 'INVALID_JSON', '请求体不是合法 JSON');
  }
}

const routes = [
  { method: 'GET', re: /^\/api\/health$/, public: true, handler: () => ({ ok: true, service: 'identity' }) },
  { method: 'POST', re: /^\/api\/auth\/login$/, public: true, handler: ({ db, body, meta }) => login(db, body, meta) },
  { method: 'POST', re: /^\/api\/auth\/password$/, handler: ({ db, auth, body, meta }) => changePassword(db, auth, body, meta) },
  { method: 'POST', re: /^\/api\/auth\/logout$/, handler: ({ db, auth, meta }) => logout(db, auth, meta) },
  { method: 'GET', re: /^\/api\/auth\/me$/, handler: ({ auth, db }) => me(db, auth) },
  { method: 'GET', re: /^\/api\/companies$/, handler: ({ auth, db }) => listCompanies(db, auth) },
  { method: 'POST', re: /^\/api\/companies$/, handler: async ({ auth, db, body, meta }) => created(await createCompany(db, auth, body, meta)) },
  { method: 'GET', re: /^\/api\/company$/, handler: ({ db, auth, companyId }) => getCompany(db, auth, companyId) },
  { method: 'PATCH', re: /^\/api\/company$/, handler: ({ db, auth, companyId, body, meta }) => updateCompany(db, auth, companyId, body, meta) },

  { method: 'GET', re: /^\/api\/users$/, handler: ({ db, auth, query }) => listUsers(db, auth, query) },
  { method: 'POST', re: /^\/api\/users$/, handler: async ({ db, auth, companyId, body, meta }) => created(await createUser(db, auth, companyId, body, meta)) },
  { method: 'GET', re: /^\/api\/users\/([^/]+)$/, handler: ({ db, auth, params }) => getUser(db, auth, params[0]) },
  { method: 'PATCH', re: /^\/api\/users\/([^/]+)$/, handler: ({ db, auth, companyId, params, body, meta }) => updateUser(db, auth, companyId, params[0], body, meta) },
  { method: 'DELETE', re: /^\/api\/users\/([^/]+)$/, handler: ({ db, auth, companyId, params, meta }) => deleteUser(db, auth, companyId, params[0], meta) },
  { method: 'POST', re: /^\/api\/users\/([^/]+)\/disable$/, handler: ({ db, auth, companyId, params, meta }) => disableUser(db, auth, companyId, params[0], meta) },
  { method: 'POST', re: /^\/api\/users\/([^/]+)\/roles$/, handler: async ({ db, auth, companyId, params, body, meta }) => created(await assignRole(db, auth, companyId, params[0], body, meta)) },
  { method: 'DELETE', re: /^\/api\/users\/([^/]+)\/roles\/([^/]+)$/, handler: ({ db, auth, companyId, params, meta }) => removeRole(db, auth, companyId, params[0], params[1], meta) },
  { method: 'POST', re: /^\/api\/users\/([^/]+)\/positions$/, handler: async ({ db, auth, companyId, params, body, meta }) => created(await assignPosition(db, auth, companyId, params[0], body, meta)) },

  { method: 'GET', re: /^\/api\/roles$/, handler: ({ db, auth }) => listRoles(db, auth) },
  { method: 'POST', re: /^\/api\/roles$/, handler: async ({ db, auth, body, meta }) => created(await createRole(db, auth, body, meta)) },
  { method: 'GET', re: /^\/api\/roles\/([^/]+)$/, handler: ({ db, auth, params }) => getRole(db, auth, params[0]) },
  { method: 'PATCH', re: /^\/api\/roles\/([^/]+)$/, handler: ({ db, auth, params, body, meta }) => updateRole(db, auth, params[0], body, meta) },
  { method: 'PUT', re: /^\/api\/roles\/([^/]+)\/permissions$/, handler: ({ db, auth, params, body, meta }) => setRolePermissions(db, auth, params[0], body, meta) },
  { method: 'DELETE', re: /^\/api\/roles\/([^/]+)$/, handler: ({ db, auth, params, meta }) => deleteRole(db, auth, params[0], meta) },

  { method: 'GET', re: /^\/api\/departments$/, handler: ({ db, auth }) => listDepartments(db, auth) },
  { method: 'POST', re: /^\/api\/departments$/, handler: async ({ db, auth, companyId, body, meta }) => created(await createDepartment(db, auth, companyId, body, meta)) },
  { method: 'PATCH', re: /^\/api\/departments\/([^/]+)$/, handler: ({ db, auth, companyId, params, body, meta }) => updateDepartment(db, auth, companyId, params[0], body, meta) },
  { method: 'POST', re: /^\/api\/departments\/([^/]+)\/move$/, handler: ({ db, auth, companyId, params, body, meta }) => moveDepartment(db, auth, companyId, params[0], body, meta) },
  { method: 'DELETE', re: /^\/api\/departments\/([^/]+)$/, handler: ({ db, auth, companyId, params, meta }) => deleteDepartment(db, auth, companyId, params[0], meta) },

  { method: 'GET', re: /^\/api\/positions$/, handler: ({ db, auth, query }) => listPositions(db, auth, query) },
  { method: 'POST', re: /^\/api\/positions$/, handler: async ({ db, auth, companyId, body, meta }) => created(await createPosition(db, auth, companyId, body, meta)) },
  { method: 'PATCH', re: /^\/api\/positions\/([^/]+)$/, handler: ({ db, auth, companyId, params, body, meta }) => updatePosition(db, auth, companyId, params[0], body, meta) },
  { method: 'DELETE', re: /^\/api\/positions\/([^/]+)$/, handler: ({ db, auth, companyId, params, meta }) => deletePosition(db, auth, companyId, params[0], meta) },

  { method: 'GET', re: /^\/api\/ai\/models$/, handler: ({ db, auth }) => listAiModels(db, auth) },
  { method: 'GET', re: /^\/api\/ai\/tools$/, handler: ({ db, auth }) => listAiTools(db, auth) },
  { method: 'GET', re: /^\/api\/ai\/sessions$/, handler: ({ db, auth }) => listAiSessions(db, auth) },
  { method: 'POST', re: /^\/api\/ai\/sessions$/, handler: async ({ db, auth, body }) => created(await createAiSession(db, auth, body)) },
  { method: 'GET', re: /^\/api\/ai\/sessions\/([^/]+)$/, handler: ({ db, auth, params }) => getAiSession(db, auth, params[0]) },
  { method: 'POST', re: /^\/api\/ai\/sessions\/([^/]+)\/messages$/, handler: ({ db, auth, params, body }) => sendAiMessage(db, auth, params[0], body) },
  { method: 'GET', re: /^\/api\/ai\/usage$/, handler: ({ db, auth }) => getAiUsage(db, auth) },

  { method: 'GET', re: /^\/api\/sessions$/, handler: ({ db, auth, query }) => listSessions(db, auth, query) },
  { method: 'DELETE', re: /^\/api\/sessions\/([^/]+)$/, handler: ({ db, auth, companyId, params, meta }) => revokeSession(db, auth, companyId, params[0], meta) },

  { method: 'GET', re: /^\/api\/permissions$/, handler: ({ db, auth }) => listPermissions(db, auth) },
  { method: 'GET', re: /^\/api\/audit$/, handler: ({ db, auth, query }) => listAudit(db, auth, query) },
];

async function resolveCompany(db, auth, header) {
  if (!header) return auth.companyId;
  if (!auth.platformAdmin) throw new IdentityError(403, 'FORBIDDEN', '只有平台管理员可以切换公司');
  const row = await db.get('SELECT id FROM companies WHERE id = ?', [String(header)]);
  if (!row) throw new IdentityError(404, 'COMPANY_NOT_FOUND', '目标公司不存在');
  return row.id;
}

async function serveStatic(req, res, url, options) {
  if (!options?.staticDir || !['GET', 'HEAD'].includes(req.method)) return false;
  if (url.pathname === '/') {
    res.writeHead(302, { location: '/console/' });
    res.end();
    return true;
  }
  if (url.pathname === '/console' || url.pathname === '/console/') {
    const file = join(options.staticDir, 'index.html');
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      res.end(req.method === 'HEAD' ? undefined : body);
      return true;
    } catch {
      return false;
    }
  }
  if (!url.pathname.startsWith('/console/')) return false;
  let file;
  if (url.pathname === '/console/tokens.css' && options.tokensCss) {
    file = options.tokensCss;
  } else {
    const rel = url.pathname.slice('/console/'.length);
    file = resolve(options.staticDir, rel);
    if (!file.startsWith(`${resolve(options.staticDir)}${sep}`)) return false;
  }
  try {
    const info = await stat(file);
    if (!info.isFile()) return false;
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : body);
    return true;
  } catch {
    return false;
  }
}

export function createApp(db, options = {}) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const route = routes.find((candidate) => candidate.method === req.method && candidate.re.test(url.pathname));
      if (!route) {
        if (await serveStatic(req, res, url, options)) return;
        send(res, 404, { error: { code: 'NOT_FOUND', message: '路由不存在' } });
        return;
      }
      const match = url.pathname.match(route.re);
      const body = await readBody(req);
      const forwarded = req.headers['x-real-ip'] ?? req.headers['cf-connecting-ip'];
      const socketIp = req.socket.remoteAddress ?? null;
      const meta = { ip: socketIp === '127.0.0.1' && forwarded ? String(forwarded).split(',')[0].trim() : socketIp, userAgent: req.headers['user-agent'] ?? null };
      let auth = null;
      let companyId = null;
      if (!route.public) {
        const token = authToken(req);
        auth = await getSession(db, token);
        const headerCompany = req.headers['x-company-id'];
        companyId = await resolveCompany(db, auth, Array.isArray(headerCompany) ? headerCompany[0] : headerCompany);
        auth = { ...auth, companyId };
        const passwordGate = new Set(['/api/auth/me', '/api/auth/logout', '/api/auth/password']);
        if (auth.mustChangePassword && !passwordGate.has(url.pathname)) {
          throw new IdentityError(403, 'PASSWORD_CHANGE_REQUIRED', '请先修改初始密码');
        }
      }
      const result = await route.handler({
        req,
        res,
        db,
        auth,
        companyId,
        body,
        query: Object.fromEntries(url.searchParams.entries()),
        params: match ? match.slice(1) : [],
        meta,
      });
      if (result && result.__status) send(res, result.__status, result.body);
      else send(res, 200, result ?? { ok: true });
    } catch (error) {
      sendError(res, error);
    }
  });
}

export function startServer(db, { port = 4310, host = '127.0.0.1', ...options } = {}) {
  const server = createApp(db, options);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      resolve({ server, url: `http://${host}:${server.address().port}` });
    });
  });
}
