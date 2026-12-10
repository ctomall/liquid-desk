// 最小 JSON Schema 子集校验器（无依赖）。
// 支持：$ref（本地 JSON Pointer）、type、required、properties、
// additionalProperties（布尔或 schema）、items、minItems、minProperties、
// oneOf、enum、const、pattern、minLength、minimum、maximum。
// 足以校验 contracts/tokens.schema.json；不追求完整 2020-12 语义。

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

function resolveRef(ref, root) {
  if (!ref.startsWith('#/')) throw new Error(`unsupported $ref: ${ref}`);
  return ref
    .slice(2)
    .split('/')
    .reduce((node, token) => {
      const key = token.replace(/~1/g, '/').replace(/~0/g, '~');
      return node?.[key];
    }, root);
}

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  return typeof value;
}

export function validateSchema(schema, data, options = {}) {
  const root = options.root ?? schema;
  const errors = [];
  walk(schema, data, root, '$', errors);
  return errors;
}

function walk(schema, data, root, path, errors) {
  if (schema === true || schema === undefined) return;
  if (schema === false) {
    errors.push(`${path}: 被 schema 禁止`);
    return;
  }
  if (typeof schema !== 'object' || schema === null) {
    errors.push(`${path}: 非法 schema 节点`);
    return;
  }

  if (typeof schema.$ref === 'string') {
    const target = resolveRef(schema.$ref, root);
    if (target === undefined) {
      errors.push(`${path}: 无法解析 $ref ${schema.$ref}`);
      return;
    }
    walk(target, data, root, path, errors);
    return;
  }

  if (Array.isArray(schema.oneOf)) {
    const matched = [];
    for (const branch of schema.oneOf) {
      const branchErrors = [];
      walk(branch, data, root, path, branchErrors);
      if (branchErrors.length === 0) matched.push(branch);
    }
    if (matched.length !== 1) {
      errors.push(`${path}: oneOf 命中 ${matched.length} 个分支（必须恰好 1 个）`);
    }
  }

  if (Array.isArray(schema.anyOf)) {
    const ok = schema.anyOf.some((branch) => {
      const branchErrors = [];
      walk(branch, data, root, path, branchErrors);
      return branchErrors.length === 0;
    });
    if (!ok) errors.push(`${path}: anyOf 无分支命中`);
  }

  if (schema.const !== undefined && data !== schema.const) {
    errors.push(`${path}: 必须等于 ${JSON.stringify(schema.const)}`);
  }

  if (Array.isArray(schema.enum) && !schema.enum.includes(data)) {
    errors.push(`${path}: 值 ${JSON.stringify(data)} 不在枚举 ${JSON.stringify(schema.enum)}`);
  }

  if (schema.type !== undefined) {
    const expected = Array.isArray(schema.type) ? schema.type : [schema.type];
    const actual = typeOf(data);
    if (!expected.includes(actual)) {
      errors.push(`${path}: 类型应为 ${expected.join('|')}，实际为 ${actual}`);
      return;
    }
  }

  if (typeof data === 'string') {
    if (typeof schema.minLength === 'number' && data.length < schema.minLength) {
      errors.push(`${path}: 长度 ${data.length} < ${schema.minLength}`);
    }
    if (typeof schema.pattern === 'string' && !new RegExp(schema.pattern).test(data)) {
      errors.push(`${path}: 不匹配 pattern ${schema.pattern}`);
    }
  }

  if (typeof data === 'number') {
    if (typeof schema.minimum === 'number' && data < schema.minimum) {
      errors.push(`${path}: 值 ${data} < minimum ${schema.minimum}`);
    }
    if (typeof schema.maximum === 'number' && data > schema.maximum) {
      errors.push(`${path}: 值 ${data} > maximum ${schema.maximum}`);
    }
  }

  if (Array.isArray(data)) {
    if (typeof schema.minItems === 'number' && data.length < schema.minItems) {
      errors.push(`${path}: 数组长度 ${data.length} < ${schema.minItems}`);
    }
    if (schema.items !== undefined) {
      data.forEach((item, index) => walk(schema.items, item, root, `${path}[${index}]`, errors));
    }
  }

  if (typeOf(data) === 'object') {
    const keys = Object.keys(data);
    if (typeof schema.minProperties === 'number' && keys.length < schema.minProperties) {
      errors.push(`${path}: 属性数 ${keys.length} < ${schema.minProperties}`);
    }
    for (const required of schema.required ?? []) {
      if (!hasOwn(data, required)) errors.push(`${path}: 缺少必填属性 ${required}`);
    }
    const properties = schema.properties ?? {};
    const additional = schema.additionalProperties;
    for (const key of keys) {
      const childPath = `${path}.${key}`;
      if (hasOwn(properties, key)) {
        walk(properties[key], data[key], root, childPath, errors);
      } else if (additional === false) {
        errors.push(`${childPath}: 不允许的额外属性`);
      } else if (typeof additional === 'object' && additional !== null) {
        walk(additional, data[key], root, childPath, errors);
      }
    }
  }
}
