// 为截图/演示 seed 一个真实 demo 公司；只用于测试数据库。
export async function seedIdentityDemo(base) {
  async function api(method, path, token, body) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${path} -> ${response.status} ${text}`);
    return text ? JSON.parse(text) : null;
  }
  const login = await api('POST', '/api/auth/login', null, { companySlug: 'demo', email: 'owner@demo.test', password: 'DemoPass!123' });
  const token = login.token;
  const departments = {};
  for (const [key, name, code, parent] of [
    ['eng', '研发', 'eng', null], ['platform', '平台组', 'platform', 'eng'],
    ['product', '产品', 'product', null], ['design', '设计', 'design', null],
    ['hr', '人力', 'hr', null], ['finance', '财务', 'finance', null],
    ['marketing', '市场', 'marketing', null], ['sales', '销售', 'sales', null],
  ]) {
    departments[key] = await api('POST', '/api/departments', token, { name, code, ...(parent ? { parentId: departments[parent].id } : {}) });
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
    positions[key] = await api('POST', '/api/positions', token, { name, code, departmentId: departments[dept].id, level });
  }
  const deptRole = await api('POST', '/api/roles', token, { name: '部门 HR', code: 'dept-hr', permissions: ['user:read', 'user:create', 'department:read'] });
  const tempRole = await api('POST', '/api/roles', token, { name: '临时角色', code: 'temp-role', permissions: ['user:read'] });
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
    const user = await api('POST', '/api/users', token, payload);
    await api('POST', `/api/users/${user.id}/positions`, token, { positionId: positions[position].id, isPrimary: true });
  }
  const disabled = await api('GET', '/api/users?q=wu.hao', token);
  if (disabled.items[0]) await api('PATCH', `/api/users/${disabled.items[0].id}`, token, { status: 'disabled' });
  return { token, departments, positions, deptRole, tempRole };
}
