const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const state = {
  token: localStorage.getItem('ld.identity.token') || '',
  me: null,
  myPermissions: [],
  company: null,
  users: [],
  userTotal: 0,
  userDetails: new Map(),
  roles: [],
  departments: [],
  positions: [],
  permissions: [],
  audit: [],
  sessions: [],
  page: 'overview',
  query: '',
  selectedRoleId: null,
  selectedUser: null,
  roleDraft: null,
  roleDraftRoleId: null,
};

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const fmt = (value) => value ? new Date(value).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
const initials = (name) => String(name || '?').trim().slice(0, 2).toUpperCase();

function can(permission) {
  return Boolean(state.me?.platformAdmin) || state.myPermissions.includes(permission);
}

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, 2400);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(state.token ? { authorization: `Bearer ${state.token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : null;
  if (!response.ok) {
    if (response.status === 401) logout();
    const error = new Error(body?.error?.message || `HTTP ${response.status}`);
    error.code = body?.error?.code;
    throw error;
  }
  return body;
}

function openModal({ title, body, submitLabel = '保存', onSubmit }) {
  const modal = $('#modal');
  const form = $('#modal-form');
  $('#toast').hidden = true;
  $('#modal-title').textContent = title;
  form.innerHTML = `${body}<div class="modal-actions"><button type="button" class="btn ghost" id="modal-cancel">取消</button><button type="submit" class="btn primary">${esc(submitLabel)}</button></div>`;
  $('#modal-error').textContent = '';
  modal.hidden = false;
  const close = () => { modal.hidden = true; form.innerHTML = ''; };
  $('#modal-close').onclick = close;
  $('#modal-cancel').onclick = close;
  form.onsubmit = async (event) => {
    event.preventDefault();
    $('#modal-error').textContent = '';
    try {
      await onSubmit(Object.fromEntries(new FormData(form)), close);
    } catch (error) {
      $('#modal-error').textContent = error.message;
    }
  };
  setTimeout(() => form.querySelector('input, select')?.focus(), 20);
}

function deptOptions(selected = '') {
  return `<option value="">未分配</option>${state.departments.map((department) => `<option value="${esc(department.id)}" ${department.id === selected ? 'selected' : ''}>${'　'.repeat(department.depth)}${esc(department.name)}</option>`).join('')}`;
}

function openInviteUser() {
  const roles = state.roles.map((role) => `<option value="${esc(role.id)}">${esc(role.name)} · ${esc(role.code)}</option>`).join('');
  openModal({
    title: '邀请用户',
    submitLabel: '创建用户',
    body: `<label>姓名<input name="displayName" required maxlength="120" placeholder="例如：张伟" /></label>
      <label>邮箱<input name="email" type="email" required placeholder="name@company.test" /></label>
      <label>初始密码<input name="password" type="password" required minlength="8" placeholder="至少 8 位" /></label>
      <label>部门<select name="departmentId">${deptOptions()}</select></label>
      <label>角色<select name="roleId"><option value="">默认 member（基线只读）</option>${roles}</select></label>`,
    onSubmit: async (data, close) => {
      const payload = { displayName: data.displayName, email: data.email, password: data.password, departmentId: data.departmentId || null };
      if (data.roleId) payload.roleIds = [data.roleId];
      await api('/api/users', { method: 'POST', body: JSON.stringify(payload) });
      close();
      await boot();
      navigate('users');
      toast('用户已创建，审计已记录');
    },
  });
}

function openDepartment() {
  openModal({
    title: '新建部门',
    submitLabel: '创建部门',
    body: `<label>名称<input name="name" required maxlength="80" placeholder="例如：安全" /></label>
      <label>code<input name="code" required placeholder="security" /></label>
      <label>上级部门<select name="parentId"><option value="">根部门</option>${deptOptions()}</select></label>`,
    onSubmit: async (data, close) => {
      await api('/api/departments', { method: 'POST', body: JSON.stringify({ name: data.name, code: data.code, parentId: data.parentId || null }) });
      close();
      await boot();
      navigate('org');
      toast('部门已创建');
    },
  });
}

function openPosition() {
  openModal({
    title: '新建岗位',
    submitLabel: '创建岗位',
    body: `<label>名称<input name="name" required maxlength="80" placeholder="例如：安全工程师" /></label>
      <label>code<input name="code" required placeholder="security-engineer" /></label>
      <label>部门<select name="departmentId" required>${state.departments.map((department) => `<option value="${esc(department.id)}">${'　'.repeat(department.depth)}${esc(department.name)}</option>`).join('')}</select></label>
      <label>级别<input name="level" value="P6" maxlength="20" /></label>`,
    onSubmit: async (data, close) => {
      await api('/api/positions', { method: 'POST', body: JSON.stringify({ name: data.name, code: data.code, departmentId: data.departmentId, level: data.level }) });
      close();
      await boot();
      navigate('positions');
      toast('岗位已创建');
    },
  });
}

function logout() {
  if (state.token) {
    fetch('/api/auth/logout', { method: 'POST', headers: { authorization: `Bearer ${state.token}` } }).catch(() => {});
  }
  state.token = '';
  localStorage.removeItem('ld.identity.token');
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#drawer').hidden = true;
}

async function boot() {
  const [me, company, users, roles, departments, positions, permissions, audit, sessions] = await Promise.all([
    api('/api/auth/me'),
    api('/api/company'),
    api('/api/users?limit=50'),
    api('/api/roles'),
    api('/api/departments'),
    api('/api/positions'),
    api('/api/permissions'),
    api('/api/audit?limit=20'),
    api('/api/sessions').catch(() => ({ items: [], total: 0 })),
  ]);
  state.me = me.user;
  state.myPermissions = me.permissions || [];
  state.company = company;
  state.users = users.items;
  state.userTotal = users.total;
  state.roles = roles;
  state.departments = departments;
  state.positions = positions.items;
  state.permissions = permissions;
  state.audit = audit.items;
  state.sessions = sessions.items;
  state.userDetails = new Map((await Promise.all(users.items.map((user) => api(`/api/users/${user.id}`).catch(() => null)))).filter(Boolean).map((detail) => [detail.user.id, detail]));
  state.selectedRoleId = state.roles.find((role) => role.id === state.selectedRoleId)?.id || state.roles.find((role) => role.code === 'owner')?.id || state.roles[0]?.id || null;
  $('#login').hidden = true;
  $('#app').hidden = false;
  $('#me-name').textContent = state.me.displayName;
  $('#me-email').textContent = state.me.email;
  $('#me-avatar').textContent = initials(state.me.displayName);
  navigate(state.page);
}

function deptName(id) {
  return state.departments.find((department) => department.id === id)?.name ?? '未分配';
}

function roleNames(userId) {
  const detail = state.userDetails.get(userId);
  if (!detail) return [];
  return detail.roles.map((role) => role.code);
}

function positionNames(userId) {
  const detail = state.userDetails.get(userId);
  return detail?.positions.map((position) => position.name) ?? [];
}

function statusPill(status) {
  const map = { active: 'success', disabled: 'warning', suspended: 'danger' };
  return `<span class="pill ${map[status] ?? 'info'}">${esc(status === 'active' ? '正常' : status === 'disabled' ? '停用' : status)}</span>`;
}

const pageMeta = {
  overview: ['概览', '公司身份与权限健康度'],
  users: ['用户', '成员、部门与角色'],
  roles: ['角色', '角色、权限矩阵与 scope'],
  org: ['组织', '部门树、负责人数与岗位'],
  positions: ['岗位', '岗位与在岗人数'],
  audit: ['审计', '登录与写操作审计'],
};

function navigate(page) {
  state.page = page;
  $$('#nav .nav-item').forEach((item) => item.classList.toggle('active', item.dataset.page === page));
  const [title, sub] = pageMeta[page] ?? pageMeta.overview;
  $('#page-title').textContent = title;
  $('#page-sub').textContent = page === 'users' ? `${state.userTotal || 0} 位成员 · 部门与角色` : sub;
  $('#drawer').hidden = true;
  const render = { overview: renderOverview, users: renderUsers, roles: renderRoles, org: renderOrg, positions: renderPositions, audit: renderAudit }[page] ?? renderOverview;
  render();
}

function renderOverview() {
  const byRole = new Map();
  for (const detail of state.userDetails.values()) for (const role of detail.roles) byRole.set(role.code, (byRole.get(role.code) || 0) + 1);
  const activeSessions = state.sessions.filter((session) => session.active).length;
  const auditRows = state.audit.slice(0, 7).map((entry) => `
    <tr><td>${fmt(entry.createdAt)}</td><td>${esc(entry.actorName || entry.actorEmail || '—')}</td><td><code>${esc(entry.action)}</code></td><td>${esc(entry.resourceType)}</td><td>${esc(entry.ip || '—')}</td></tr>
  `).join('');
  const roleRows = [...byRole.entries()].sort((a, b) => b[1] - a[1]).map(([code, count]) => `
    <div class="perm"><span>${esc(code)}</span><span class="muted">${count} 人</span></div>
  `).join('');
  $('#content').innerHTML = `
    <div class="stat-grid">
      ${[['用户', state.userTotal], ['部门', state.departments.length], ['岗位', state.positions.length], ['角色', state.roles.length], ['活跃会话', activeSessions]].map(([label, value]) => `<div class="card"><div class="stat-label">${label}</div><div class="stat-value">${value}</div></div>`).join('')}
    </div>
    <div class="grid-2">
      <div class="card">
        <div class="card-head"><div class="card-title">最近审计</div><span class="muted">${state.company?.name ?? ''}</span></div>
        <table><thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>资源</th><th>IP</th></tr></thead><tbody>${auditRows || '<tr><td colspan="5" class="empty">暂无审计</td></tr>'}</tbody></table>
      </div>
      <div class="card">
        <div class="card-head"><div class="card-title">角色分布</div><span class="muted">按成员</span></div>
        ${roleRows || '<div class="empty">暂无角色</div>'}
      </div>
    </div>
    <div class="card" style="margin-top:var(--ld-space-s5)">
      <div class="card-head"><div class="card-title">权限风险</div><span class="pill warning">需关注</span></div>
      <div class="perm"><span>最后一个 owner 保护</span><span class="pill success">已启用</span></div>
      <div class="perm"><span>部门范围权限</span><span class="pill success">company / department</span></div>
      <div class="perm"><span>停用用户会话</span><span class="pill success">自动撤销</span></div>
    </div>`;
}

function filteredUsers() {
  const query = state.query.trim().toLowerCase();
  return state.users.filter((user) => {
    if (!query) return true;
    return [user.displayName, user.email, deptName(user.departmentId), ...roleNames(user.id)].some((value) => String(value).toLowerCase().includes(query));
  });
}

function renderUsers() {
  const users = filteredUsers();
  const rows = users.map((user) => `
    <tr class="clickable" data-user="${esc(user.id)}">
      <td><div class="user-cell"><span class="avatar">${esc(initials(user.displayName))}</span><div><strong>${esc(user.displayName)}</strong><small>${esc(user.email)}</small></div></div></td>
      <td>${esc(deptName(user.departmentId))}</td>
      <td>${esc(positionNames(user.id)[0] ?? '—')}</td>
      <td><div class="chips">${roleNames(user.id).slice(0, 2).map((role) => `<span class="chip">${esc(role)}</span>`).join('')}${roleNames(user.id).length > 2 ? `<span class="chip">+${roleNames(user.id).length - 2}</span>` : ''}</div></td>
      <td>${statusPill(user.status)}</td>
      <td>${fmt(user.createdAt)}</td>
      <td><button class="btn ghost" data-user="${esc(user.id)}">查看</button></td>
    </tr>`).join('');
  $('#content').innerHTML = `
    <div class="card">
      <div class="card-head"><div class="card-title">用户目录</div><div class="toolbar-actions"><span class="muted">${users.length} / ${state.userTotal} 人</span>${can('user:create') ? '<button id="invite-user" class="btn primary">邀请用户</button>' : ''}</div></div>
      <table><thead><tr><th>用户</th><th>部门</th><th>岗位</th><th>角色</th><th>状态</th><th>创建</th><th></th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7" class="empty">没有匹配用户</td></tr>'}</tbody></table>
    </div>`;
  $('#invite-user')?.addEventListener('click', openInviteUser);
  $$('[data-user]', $('#content')).forEach((element) => element.addEventListener('click', (event) => {
    event.stopPropagation();
    showUser(element.dataset.user);
  }));
}

function showUser(id) {
  const detail = state.userDetails.get(id);
  if (!detail) return;
  const { user, roles, positions } = detail;
  $('#drawer').innerHTML = `
    <div class="card-head"><h2>${esc(user.displayName)}</h2><div class="toolbar-actions">${can('user:disable') && user.id !== state.me.id && user.status === 'active' ? '<button id="disable-user" class="btn ghost">停用</button>' : ''}<button class="btn ghost" id="close-drawer">关闭</button></div></div>
    <div class="muted">${esc(user.email)} · ${statusPill(user.status)}</div>
    <section><h3>组织</h3><div class="kv"><span>部门</span><span>${esc(deptName(user.departmentId))}</span><span>岗位</span><span>${positions.length ? positions.map((p) => esc(p.name)).join('、') : '未分配'}</span></div></section>
    <section><h3>角色与 scope</h3>${roles.length ? roles.map((role) => `<div class="perm"><span>${esc(role.name)} <code>${esc(role.code)}</code></span><span class="pill info">${role.scopeType === 'company' ? '公司' : `部门：${esc(deptName(role.scopeDepartmentId))}`}</span></div>`).join('') : '<div class="empty">未分配角色</div>'}</section>
    <section><h3>权限摘要</h3><div class="chips">${[...new Set(roles.flatMap((role) => state.roles.find((item) => item.id === role.roleId)?.permissions || []))].slice(0, 12).map((p) => `<span class="chip">${esc(p)}</span>`).join('') || '<span class="muted">由角色决定</span>'}</div></section>`;
  $('#drawer').hidden = false;
  $('#close-drawer').addEventListener('click', () => { $('#drawer').hidden = true; });
  $('#disable-user')?.addEventListener('click', async () => {
    try {
      await api(`/api/users/${user.id}/disable`, { method: 'POST', body: '{}' });
      $('#drawer').hidden = true;
      await boot();
      navigate('users');
      toast('用户已停用，会话已撤销');
    } catch (error) { toast(error.message); }
  });
}

function renderRoles() {
  const role = state.roles.find((item) => item.id === state.selectedRoleId) || state.roles[0];
  if (!role) { $('#content').innerHTML = '<div class="empty">暂无角色</div>'; return; }
  state.selectedRoleId = role.id;
  if (!state.roleDraft || state.roleDraftRoleId !== role.id) {
    state.roleDraft = new Set(role.permissions);
    state.roleDraftRoleId = role.id;
  }
  const groups = new Map();
  for (const permission of state.permissions) {
    if (!groups.has(permission.group)) groups.set(permission.group, []);
    groups.get(permission.group).push(permission);
  }
  const active = state.roleDraft;
  const matrix = [...groups.entries()].map(([group, permissions]) => `
    <div class="matrix-group"><h4>${esc(group)}</h4>
      ${permissions.map((permission) => `<div class="perm"><span>${esc(permission.name)} <code>${esc(permission.code)}</code></span><button class="toggle" aria-pressed="${active.has(permission.code)}" ${role.isSystem ? 'disabled' : ''} data-permission="${esc(permission.code)}"></button></div>`).join('')}
    </div>`).join('');
  const list = state.roles.map((item) => `
    <button class="role-item ${item.id === role.id ? 'active' : ''}" data-role="${esc(item.id)}">
      <span><strong>${esc(item.name)}</strong><small>${esc(item.code)} · ${item.permissions.length} 权限</small></span>
      ${item.isSystem ? '<span class="pill info">系统</span>' : ''}
    </button>`).join('');
  $('#content').innerHTML = `
    <div class="grid-3">
      <div class="card"><div class="card-head"><div class="card-title">角色</div><span class="muted">${state.roles.length}</span></div><div class="role-list">${list}</div></div>
      <div class="card" style="grid-column: span 2">
        <div class="card-head"><div><div class="card-title">${esc(role.name)} <code>${esc(role.code)}</code></div><div class="muted">${esc(role.description)}</div></div><div class="toolbar-actions"><span class="pill ${role.isSystem ? 'info' : 'success'}">${role.isSystem ? '系统角色 · 只读' : '自定义角色'}</span>${role.isSystem ? '' : '<button id="save-role" class="btn primary" disabled>保存权限</button>'}</div></div>
        <div class="matrix">${matrix}</div>
      </div>
    </div>`;
  $$('[data-role]', $('#content')).forEach((element) => element.addEventListener('click', () => { state.selectedRoleId = element.dataset.role; state.roleDraft = null; state.roleDraftRoleId = null; renderRoles(); }));
  $$('[data-permission]', $('#content')).forEach((element) => element.addEventListener('click', () => {
    const permission = element.dataset.permission;
    if (state.roleDraft.has(permission)) state.roleDraft.delete(permission); else state.roleDraft.add(permission);
    element.setAttribute('aria-pressed', String(state.roleDraft.has(permission)));
    const save = $('#save-role'); if (save) save.disabled = false;
  }));
  $('#save-role')?.addEventListener('click', async () => {
    try {
      await api(`/api/roles/${role.id}/permissions`, { method: 'PUT', body: JSON.stringify({ permissions: [...state.roleDraft] }) });
      await boot();
      state.selectedRoleId = role.id;
      navigate('roles');
      toast('角色权限已保存，审计已记录');
    } catch (error) { toast(error.message); }
  });
}

function renderOrg() {
  const byParent = new Map();
  for (const department of state.departments) {
    const key = department.parentId || 'root';
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key).push(department);
  }
  const rows = [];
  const walk = (parentId, depth) => {
    for (const department of (byParent.get(parentId) || []).sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
      const members = state.users.filter((user) => user.departmentId === department.id).length;
      const positions = state.positions.filter((position) => position.departmentId === department.id).length;
      rows.push(`<div class="tree-row" style="padding-left:calc(var(--ld-space-s6) * ${depth + 1})"><span class="ico">▸</span><strong>${esc(department.name)}</strong><span class="muted">${esc(department.code)}</span><span class="count">${members} 人 · ${positions} 岗位</span></div>`);
      walk(department.id, depth + 1);
    }
  };
  walk('root', 0);
  $('#content').innerHTML = `
    <div class="grid-2">
      <div class="card"><div class="card-head"><div class="card-title">部门树</div><div class="toolbar-actions"><span class="muted">${state.departments.length} 个部门</span>${can('department:create') ? '<button id="create-department" class="btn primary">新建部门</button>' : ''}</div></div>${rows.join('') || '<div class="empty">暂无部门</div>'}</div>
      <div class="card"><div class="card-head"><div class="card-title">组织规则</div><span class="pill success">已启用</span></div>
        <div class="perm"><span>部门 path 物化</span><span class="muted">支持子树 scope</span></div>
        <div class="perm"><span>移动部门</span><span class="muted">拒绝移动到子树</span></div>
        <div class="perm"><span>删除部门</span><span class="muted">非空拒绝</span></div>
        <div class="perm"><span>岗位归属</span><span class="muted">必须属于部门</span></div>
      </div>
    </div>`;
  $('#create-department')?.addEventListener('click', openDepartment);
}

function renderPositions() {
  const counts = new Map();
  for (const detail of state.userDetails.values()) for (const position of detail.positions) counts.set(position.id, (counts.get(position.id) || 0) + 1);
  const rows = state.positions.map((position) => `
    <tr><td><strong>${esc(position.name)}</strong><small class="muted"> ${esc(position.code)}</small></td><td>${esc(deptName(position.departmentId))}</td><td><span class="chip">${esc(position.level)}</span></td><td>${counts.get(position.id) || 0} 人</td><td>${statusPill(position.status)}</td><td><button class="btn ghost">编辑</button></td></tr>`).join('');
  $('#content').innerHTML = `<div class="card"><div class="card-head"><div class="card-title">岗位目录</div><div class="toolbar-actions"><div class="muted">${state.positions.length} 个岗位</div>${can('position:create') ? '<button id="create-position" class="btn primary">新建岗位</button>' : ''}</div></div><table><thead><tr><th>岗位</th><th>部门</th><th>级别</th><th>在岗</th><th>状态</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="empty">暂无岗位</td></tr>'}</tbody></table></div>`;
  $('#create-position')?.addEventListener('click', openPosition);
}

function renderAudit() {
  const rows = state.audit.map((entry) => `
    <tr class="clickable" data-audit="${esc(entry.id)}"><td>${fmt(entry.createdAt)}</td><td>${esc(entry.actorName || entry.actorEmail || '—')}<small class="muted"> ${esc(entry.actorEmail || '')}</small></td><td><code>${esc(entry.action)}</code></td><td>${esc(entry.resourceType)}${entry.resourceId ? ` · ${esc(entry.resourceId)}` : ''}</td><td>${esc(entry.ip || '—')}</td><td><span class="pill ${entry.action === 'auth.login' ? 'success' : 'info'}">记录</span></td></tr>`).join('');
  $('#content').innerHTML = `<div class="card"><div class="card-head"><div class="card-title">审计日志</div><div class="muted">最近 ${state.audit.length} 条</div></div><table><thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>资源</th><th>IP</th><th>结果</th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="empty">暂无审计</td></tr>'}</tbody></table></div>`;
  $$('[data-audit]', $('#content')).forEach((element) => element.addEventListener('click', () => {
    const entry = state.audit.find((item) => item.id === element.dataset.audit);
    if (!entry) return;
    $('#drawer').innerHTML = `<div class="card-head"><h2>审计详情</h2><button class="btn ghost" id="close-drawer">关闭</button></div><div class="kv"><span>动作</span><span>${esc(entry.action)}</span><span>操作人</span><span>${esc(entry.actorEmail || '—')}</span><span>资源</span><span>${esc(entry.resourceType)} ${esc(entry.resourceId || '')}</span><span>IP</span><span>${esc(entry.ip || '—')}</span></div><section><h3>detail</h3><div class="audit-detail">${esc(JSON.stringify(entry.detail, null, 2))}</div></section>`;
    $('#drawer').hidden = false;
    $('#close-drawer').addEventListener('click', () => { $('#drawer').hidden = true; });
  }));
}

$('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('#login-error').textContent = '';
  try {
    const body = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ companySlug: $('#company').value, email: $('#email').value, password: $('#password').value }) });
    state.token = body.token;
    localStorage.setItem('ld.identity.token', body.token);
    await boot();
  } catch (error) {
    $('#login-error').textContent = error.message;
  }
});
$('#logout').addEventListener('click', logout);
$('#refresh').addEventListener('click', async () => { try { await boot(); toast('已刷新'); } catch (error) { toast(error.message); } });
$('#search').addEventListener('input', (event) => { state.query = event.target.value; if (state.page === 'users') renderUsers(); });
$('#nav').addEventListener('click', (event) => { const button = event.target.closest('[data-page]'); if (button) navigate(button.dataset.page); });
document.documentElement.dataset.theme = new URLSearchParams(location.search).get('theme') || 'light';

if (state.token) boot().catch(() => logout());
else { $('#login').hidden = false; $('#app').hidden = true; }
