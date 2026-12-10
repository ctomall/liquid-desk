// AI 内核控制面：provider/model/session/message/run/usage + tool registry。
// 当前只有 mock adapter；不发起任何外部模型请求。真实 provider 需在此边界后追加 adapter。
import { newId, nowIso } from './security.mjs';
import { assertAnyPermission, audit } from './core.mjs';

export const AI_TOOLS = [
  { code: 'identity.user.list', name: '列用户', permission: 'user:read', kind: 'read' },
  { code: 'identity.role.list', name: '列角色', permission: 'role:read', kind: 'read' },
  { code: 'identity.audit.list', name: '列审计', permission: 'audit:read', kind: 'read' },
];

function fail(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  throw error;
}

function publicModel(row) {
  return {
    id: row.id,
    code: row.code,
    displayName: row.display_name,
    contextWindow: row.context_window,
    provider: { code: row.provider_code, name: row.provider_name, kind: row.provider_kind },
    status: row.status,
  };
}

function publicSession(row) {
  return {
    id: row.id,
    title: row.title,
    modelId: row.model_id,
    modelCode: row.model_code ?? null,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listAiModels(db, auth) {
  await assertAnyPermission(db, auth, 'ai:read');
  const rows = await db.all(`
    SELECT m.*, p.code AS provider_code, p.name AS provider_name, p.kind AS provider_kind
    FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id
    WHERE m.status = 'active' AND p.status = 'active'
    ORDER BY p.code, m.code
  `);
  return rows.map(publicModel);
}

export async function listAiTools(db, auth) {
  await assertAnyPermission(db, auth, 'ai:read');
  return AI_TOOLS.map((tool) => ({ ...tool }));
}

export async function listAiSessions(db, auth) {
  await assertAnyPermission(db, auth, 'ai:read');
  const rows = await db.all(`
    SELECT s.*, m.code AS model_code FROM ai_sessions s JOIN ai_models m ON m.id = s.model_id
    WHERE s.company_id = ? AND s.user_id = ? ORDER BY s.updated_at DESC
  `, [auth.companyId, auth.userId]);
  return rows.map(publicSession);
}

export async function createAiSession(db, auth, { title, modelId } = {}) {
  await assertAnyPermission(db, auth, 'ai:use');
  const model = await db.get("SELECT * FROM ai_models WHERE id = ? AND status = 'active'", [String(modelId ?? 'ai-model-mock-echo')]);
  if (!model) fail(404, 'AI_MODEL_NOT_FOUND', 'AI 模型不存在');
  const id = newId();
  const now = nowIso();
  const sessionTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : '新会话';
  await db.run('INSERT INTO ai_sessions(id, company_id, user_id, title, model_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [id, auth.companyId, auth.userId, sessionTitle, model.id, 'active', now, now]);
  await audit(db, auth.companyId, auth.userId, 'ai.session.create', 'ai_session', id, { modelId: model.id }, {});
  return publicSession(await db.get('SELECT s.*, m.code AS model_code FROM ai_sessions s JOIN ai_models m ON m.id = s.model_id WHERE s.id = ?', [id]));
}

export async function getAiSession(db, auth, id) {
  await assertAnyPermission(db, auth, 'ai:read');
  const row = await db.get('SELECT s.*, m.code AS model_code FROM ai_sessions s JOIN ai_models m ON m.id = s.model_id WHERE s.id = ? AND s.company_id = ?', [id, auth.companyId]);
  if (!row) fail(404, 'AI_SESSION_NOT_FOUND', 'AI 会话不存在');
  const canManage = (await db.get(`
    SELECT 1 AS ok FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    JOIN role_permissions rp ON rp.role_id = r.id
    WHERE ur.user_id = ? AND r.company_id = ? AND rp.permission_code = 'ai:manage' LIMIT 1
  `, [auth.userId, auth.companyId])) || auth.platformAdmin;
  if (!canManage && row.user_id !== auth.userId) fail(403, 'FORBIDDEN', '不能查看其他用户的 AI 会话');
  const messages = (await db.all('SELECT id, role, content, tokens_in, tokens_out, created_at FROM ai_messages WHERE session_id = ? ORDER BY created_at', [id])).map((message) => ({
    id: message.id,
    role: message.role,
    content: message.content,
    tokensIn: message.tokens_in,
    tokensOut: message.tokens_out,
    createdAt: message.created_at,
  }));
  return { session: publicSession(row), messages };
}

export async function sendAiMessage(db, auth, sessionId, { content } = {}) {
  await assertAnyPermission(db, auth, 'ai:use');
  const text = typeof content === 'string' ? content.trim() : '';
  if (!text) fail(400, 'VALIDATION', '消息不能为空');
  if (text.length > 8000) fail(400, 'VALIDATION', '消息不能超过 8000 字');
  const session = await db.get('SELECT * FROM ai_sessions WHERE id = ? AND company_id = ? AND user_id = ?', [sessionId, auth.companyId, auth.userId]);
  if (!session) fail(404, 'AI_SESSION_NOT_FOUND', 'AI 会话不存在');
  return db.withTransaction(async (tx) => {
    const now = nowIso();
    const userMessageId = newId();
    const promptTokens = Math.ceil(text.length / 4);
    await tx.run('INSERT INTO ai_messages(id, session_id, role, content, tokens_in, tokens_out, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)', [userMessageId, sessionId, 'user', text, promptTokens, now]);
    const runId = newId();
    const started = Date.now();
    const reply = `Mock AI（${session.model_id}）：已收到你的请求。当前是内核 mock adapter，未调用外部模型。你输入了 ${text.length} 个字符。`;
    const completionTokens = Math.ceil(reply.length / 4);
    const latency = Date.now() - started;
    const assistantId = newId();
    await tx.run('INSERT INTO ai_messages(id, session_id, role, content, tokens_in, tokens_out, created_at) VALUES (?, ?, ?, ?, 0, ?, ?)', [assistantId, sessionId, 'assistant', reply, completionTokens, nowIso()]);
    await tx.run('INSERT INTO ai_runs(id, session_id, company_id, model_id, status, prompt_tokens, completion_tokens, latency_ms, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)', [runId, sessionId, auth.companyId, session.model_id, 'completed', promptTokens, completionTokens, latency, nowIso()]);
    await tx.run('INSERT INTO ai_usage(id, company_id, user_id, session_id, prompt_tokens, completion_tokens, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [newId(), auth.companyId, auth.userId, sessionId, promptTokens, completionTokens, nowIso()]);
    await tx.run('UPDATE ai_sessions SET updated_at = ? WHERE id = ?', [nowIso(), sessionId]);
    await audit(tx, auth.companyId, auth.userId, 'ai.run.completed', 'ai_run', runId, { sessionId, promptTokens, completionTokens, modelId: session.model_id }, {});
    return {
      runId,
      assistant: { id: assistantId, role: 'assistant', content: reply, tokensOut: completionTokens },
      usage: { promptTokens, completionTokens, latencyMs: latency },
    };
  });
}

export async function getAiUsage(db, auth) {
  await assertAnyPermission(db, auth, 'ai:read');
  const row = await db.get(`
    SELECT COALESCE(SUM(prompt_tokens),0) AS prompt_tokens, COALESCE(SUM(completion_tokens),0) AS completion_tokens, COUNT(*) AS runs
    FROM ai_usage WHERE company_id = ? AND user_id = ?
  `, [auth.companyId, auth.userId]);
  return { promptTokens: Number(row.prompt_tokens), completionTokens: Number(row.completion_tokens), runs: Number(row.runs) };
}
