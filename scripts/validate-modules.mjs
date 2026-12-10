// 模块框架校验器（零依赖）。
// 读 modules/registry.json + 每个 manifest.json，校验 schema、依赖图、服务、扩展点、权限。
// 用法：node --no-warnings scripts/validate-modules.mjs [--self-test] [--no-self-test]
// 退出码：0 PASS；1 FAIL。

import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { validateSchema } from './lib/schema.mjs';
import { ROOT, loadTokens } from './build-tokens.mjs';
import {
  EXTENSION_POINTS,
  MODULE_PERMISSIONS,
  SLOT_IDS,
  contributionKey,
} from '../contracts/module-framework.ts';

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;
const ID_RE = /^(core|feature|theme|integration)\.[a-z][a-z0-9-]*$/;
const LOADER_RE = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
const TOKEN_RE = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/;

function parseVersion(value) {
  const match = SEMVER_RE.exec(String(value));
  if (!match) throw new Error(`invalid semver: ${value}`);
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

function cmpVersion(a, b) {
  for (const key of ['major', 'minor', 'patch']) {
    if (a[key] !== b[key]) return a[key] - b[key];
  }
  return 0;
}

function satisfies(version, range) {
  if (range === '*' || range === 'latest') return true;
  const value = parseVersion(version);
  if (range.startsWith('^')) {
    const base = parseVersion(range.slice(1));
    return value.major === base.major && cmpVersion(value, base) >= 0;
  }
  if (range.startsWith('~')) {
    const base = parseVersion(range.slice(1));
    return value.major === base.major && value.minor === base.minor && cmpVersion(value, base) >= 0;
  }
  if (range.startsWith('>=')) {
    return cmpVersion(value, parseVersion(range.slice(2))) >= 0;
  }
  return cmpVersion(value, parseVersion(range)) === 0;
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function loadSampleData() {
  const tokens = loadTokens();
  const registry = JSON.parse(readFileSync(join(ROOT, 'modules', 'registry.json'), 'utf8'));
  const schema = JSON.parse(readFileSync(join(ROOT, 'contracts', 'module-manifest.schema.json'), 'utf8'));
  const modules = registry.modules.map((id) =>
    JSON.parse(readFileSync(join(ROOT, 'modules', id, 'manifest.json'), 'utf8')),
  );
  return { tokens, registry, schema, modules };
}

export function validateModulesData({ tokens, registry, schema, modules }) {
  const errors = [];
  const warnings = [];
  const expectedContract = tokens.meta.contractVersion;

  if (!Array.isArray(registry.modules)) errors.push('registry.modules 必须是数组');
  if (registry.contractVersion !== expectedContract) {
    errors.push(`registry.contractVersion ${registry.contractVersion} 与 contract ${expectedContract} 不一致`);
  }

  const registryIds = registry.modules ?? [];
  const seenRegistry = new Set();
  for (const id of registryIds) {
    if (seenRegistry.has(id)) errors.push(`registry 重复模块: ${id}`);
    seenRegistry.add(id);
  }

  const byId = new Map();
  for (const manifest of modules) {
    if (byId.has(manifest.id)) errors.push(`manifest 重复模块: ${manifest.id}`);
    byId.set(manifest.id, manifest);
  }
  for (const id of registryIds) {
    if (!byId.has(id)) errors.push(`registry 引用了不存在的 manifest: ${id}`);
  }
  for (const id of byId.keys()) {
    if (!seenRegistry.has(id)) errors.push(`manifest 未注册到 registry: ${id}`);
  }

  for (const manifest of modules) {
    const schemaErrors = validateSchema(schema, manifest);
    errors.push(...schemaErrors.map((error) => `${manifest.id || '?'}: ${error}`));
    if (!ID_RE.test(manifest.id)) errors.push(`${manifest.id}: id 必须匹配 ${ID_RE}`);
    if (!manifest.id.startsWith(`${manifest.kind}.`)) errors.push(`${manifest.id}: id 前缀必须与 kind=${manifest.kind} 一致`);
    if (manifest.contractVersion !== expectedContract) {
      errors.push(`${manifest.id}: contractVersion ${manifest.contractVersion} 与 contract ${expectedContract} 不一致`);
    }
    if (!manifest.entry || Object.keys(manifest.entry).length === 0) {
      errors.push(`${manifest.id}: entry 不能为空`);
    }
    if (manifest.activation.length === 0) errors.push(`${manifest.id}: activation 不能为空`);
    if (manifest.kind === 'core' && !manifest.activation.includes('onStartup')) {
      errors.push(`${manifest.id}: core 模块必须 onStartup 激活`);
    }
    if (manifest.kind === 'core' && manifest.required !== true) {
      errors.push(`${manifest.id}: core 模块必须 required=true`);
    }
    if (manifest.kind !== 'core' && manifest.required === true) {
      errors.push(`${manifest.id}: 非 core 模块不能 required=true`);
    }
    for (const permission of manifest.permissions) {
      if (!MODULE_PERMISSIONS.includes(permission)) errors.push(`${manifest.id}: 未知 permission ${permission}`);
    }
    if (manifest.featureFlag && !/^[a-z][a-z0-9-]{1,31}$/.test(manifest.featureFlag)) {
      errors.push(`${manifest.id}: featureFlag 非法`);
    }
  }

  // dependencies + cycle
  const graph = new Map();
  for (const manifest of modules) {
    graph.set(manifest.id, []);
    for (const dep of manifest.dependsOn ?? []) {
      const target = byId.get(dep.id);
      if (!target) {
        const message = `${manifest.id}: 依赖不存在 ${dep.id}`;
        if (dep.optional) warnings.push(`${message}（optional，已隔离）`);
        else errors.push(message);
        continue;
      }
      try {
        if (!satisfies(target.version, dep.range)) {
          errors.push(`${manifest.id}: 依赖 ${dep.id}@${target.version} 不满足范围 ${dep.range}`);
        }
      } catch (error) {
        errors.push(`${manifest.id}: 依赖范围非法 ${dep.range} (${error.message})`);
      }
      if (manifest.kind === 'feature' && target.kind === 'feature') {
        errors.push(`${manifest.id}: feature 不得依赖另一个 feature (${dep.id})；共享走 service/event`);
      }
      graph.get(manifest.id).push(dep.id);
    }
  }

  const visiting = new Set();
  const visited = new Set();
  const stack = [];
  const visit = (id) => {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      const index = stack.indexOf(id);
      errors.push(`依赖环: ${stack.slice(index).concat(id).join(' → ')}`);
      return;
    }
    visiting.add(id);
    stack.push(id);
    for (const next of graph.get(id) ?? []) {
      if (graph.has(next)) visit(next);
    }
    stack.pop();
    visiting.delete(id);
    visited.add(id);
  };
  for (const id of graph.keys()) visit(id);

  // services
  const providers = new Map();
  for (const manifest of modules) {
    const provided = new Set(manifest.provides ?? []);
    const services = manifest.contributes?.services ?? [];
    for (const service of services) {
      if (!TOKEN_RE.test(service.token)) errors.push(`${manifest.id}: service token 非法 ${service.token}`);
      if (!provided.has(service.token)) {
        errors.push(`${manifest.id}: contributes.services ${service.token} 未在 provides 声明`);
      }
      if (providers.has(service.token)) {
        errors.push(`service 重复提供: ${service.token} (${providers.get(service.token)} / ${manifest.id})`);
      } else {
        providers.set(service.token, manifest.id);
      }
    }
    for (const token of provided) {
      if (!services.some((service) => service.token === token)) {
        errors.push(`${manifest.id}: provides ${token} 缺少 contributes.services 条目`);
      }
    }
    for (const token of manifest.requires ?? []) {
      if (!TOKEN_RE.test(token)) errors.push(`${manifest.id}: requires token 非法 ${token}`);
      if (!providers.has(token)) {
        // provider may appear later; check after loop below
      }
    }
  }
  for (const manifest of modules) {
    for (const token of manifest.requires ?? []) {
      if (!providers.has(token)) errors.push(`${manifest.id}: requires 的服务没有 provider: ${token}`);
    }
  }

  // contributions
  const globalKeys = new Set();
  const shortcuts = new Map();
  for (const manifest of modules) {
    const c = manifest.contributes ?? {};
    const addKey = (kind, localId) => {
      const key = contributionKey(manifest.id, `${kind}:${localId}`);
      if (globalKeys.has(key)) errors.push(`贡献点重复: ${key}`);
      globalKeys.add(key);
    };
    for (const route of c.routes ?? []) {
      addKey('route', route.id);
      if (!LOADER_RE.test(route.loaderId)) errors.push(`${manifest.id}: route loaderId 非法 ${route.loaderId}`);
    }
    for (const slot of c.slots ?? []) {
      addKey('slot', slot.id);
      if (!SLOT_IDS.includes(slot.slot)) errors.push(`${manifest.id}: 未知 slot ${slot.slot}`);
      if (!Number.isInteger(slot.order)) errors.push(`${manifest.id}: slot.order 必须是整数`);
      if (!LOADER_RE.test(slot.loaderId)) errors.push(`${manifest.id}: slot loaderId 非法 ${slot.loaderId}`);
    }
    for (const command of c.commands ?? []) {
      addKey('command', command.id);
      if (!command.title) errors.push(`${manifest.id}: command.title 不能为空`);
      if (!LOADER_RE.test(command.loaderId)) errors.push(`${manifest.id}: command loaderId 非法 ${command.loaderId}`);
      if (command.shortcut) {
        if (shortcuts.has(command.shortcut)) {
          errors.push(`快捷键冲突: ${command.shortcut} (${shortcuts.get(command.shortcut)} / ${manifest.id})`);
        }
        shortcuts.set(command.shortcut, manifest.id);
      }
    }
    const windowIds = new Set((c.windows ?? []).map((window) => window.id));
    const routeIds = new Set((c.routes ?? []).map((route) => route.id));
    for (const panel of c.panels ?? []) {
      addKey('panel', panel.id);
      if (!windowIds.has(panel.windowId)) errors.push(`${manifest.id}: panel ${panel.id} 引用未知 windowId ${panel.windowId}`);
      if (!LOADER_RE.test(panel.loaderId)) errors.push(`${manifest.id}: panel loaderId 非法 ${panel.loaderId}`);
    }
    for (const settings of c.settings ?? []) {
      addKey('settings', settings.id);
      if (!Number.isInteger(settings.order)) errors.push(`${manifest.id}: settings.order 必须是整数`);
      if (!LOADER_RE.test(settings.loaderId)) errors.push(`${manifest.id}: settings loaderId 非法 ${settings.loaderId}`);
    }
    for (const event of c.events ?? []) {
      if (!event.type) errors.push(`${manifest.id}: event.type 不能为空`);
      if (!['subscribe', 'publish'].includes(event.direction)) errors.push(`${manifest.id}: event.direction 非法`);
    }
    for (const window of c.windows ?? []) {
      addKey('window', window.id);
      if (!routeIds.has(window.routeId)) errors.push(`${manifest.id}: window ${window.id} 引用未知 routeId ${window.routeId}`);
      if (!['main', 'panel', 'dialog', 'utility'].includes(window.role)) {
        errors.push(`${manifest.id}: window ${window.id} role 非法`);
      }
    }
  }

  const core = modules.filter((manifest) => manifest.kind === 'core' && manifest.required === true);
  if (core.length === 0) errors.push('缺少 required core 模块');
  if (!modules.some((manifest) => manifest.kind === 'core')) errors.push('缺少 core 模块');

  return { errors, warnings };
}

function clone(value) {
  return structuredClone(value);
}

export function runSelfTest() {
  const base = loadSampleData();
  const results = [];
  const expectFail = (label, data) => {
    const { errors } = validateModulesData(data);
    results.push({ label, ok: errors.length > 0, count: errors.length });
  };

  const duplicateRegistry = clone(base);
  duplicateRegistry.registry.modules.push('feature.sessions');
  expectFail('registry 重复模块被抓', duplicateRegistry);

  const unknownDep = clone(base);
  unknownDep.modules.find((module) => module.id === 'feature.sessions').dependsOn.push({ id: 'feature.missing', range: '*' });
  expectFail('未知依赖被抓', unknownDep);

  const featureDep = clone(base);
  featureDep.modules.find((module) => module.id === 'feature.insights').dependsOn.push({ id: 'feature.sessions', range: '^0.1.0' });
  expectFail('feature→feature 依赖被抓', featureDep);

  const cycle = clone(base);
  cycle.modules.find((module) => module.id === 'feature.sessions').dependsOn.push({ id: 'feature.insights', range: '^0.1.0' });
  cycle.modules.find((module) => module.id === 'feature.insights').dependsOn.push({ id: 'feature.sessions', range: '^0.1.0' });
  expectFail('依赖环被抓', cycle);

  const badPermission = clone(base);
  badPermission.modules.find((module) => module.id === 'feature.insights').permissions.push('root:everything');
  expectFail('未知权限被抓', badPermission);

  const duplicateRoute = clone(base);
  duplicateRoute.modules.find((module) => module.id === 'feature.sessions').contributes.routes.push({ id: 'list', role: 'main', loaderId: 'sessions.list2' });
  expectFail('贡献点重复被抓', duplicateRoute);

  const missingService = clone(base);
  missingService.modules.find((module) => module.id === 'feature.insights').requires.push('ld.missing');
  expectFail('缺失服务 provider 被抓', missingService);

  const badSlot = clone(base);
  badSlot.modules.find((module) => module.id === 'feature.insights').contributes.slots[0].slot = 'hamburger';
  expectFail('未知 slot 被抓', badSlot);

  const badContract = clone(base);
  badContract.modules.find((module) => module.id === 'feature.sessions').contractVersion = 99;
  expectFail('契约版本不匹配被抓', badContract);

  const missingCore = clone(base);
  missingCore.registry.modules = missingCore.registry.modules.filter((id) => id !== 'core.workbench');
  missingCore.modules = missingCore.modules.filter((module) => module.id !== 'core.workbench');
  expectFail('缺少 core 被抓', missingCore);

  const shortcutConflict = clone(base);
  shortcutConflict.modules.find((module) => module.id === 'feature.insights').contributes.commands[0].shortcut = 'Cmd+K';
  expectFail('快捷键冲突被抓', shortcutConflict);

  return results;
}

function printResult(label, errors, warnings, detail) {
  const status = errors.length === 0 ? 'PASS' : 'FAIL';
  console.log(`[${status}] ${label}${detail ? ` ${detail}` : ''}`);
  for (const error of errors) console.log(`  - ${error}`);
  for (const warning of warnings) console.log(`  ! ${warning}`);
}

function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has('--self-test')) {
    const results = runSelfTest();
    let failed = 0;
    for (const result of results) {
      if (!result.ok) failed += 1;
      console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.label}`);
    }
    console.log('');
    console.log(failed === 0 ? `MODULE SELF-TEST PASS (${results.length}/${results.length} mutations blocked)` : `MODULE SELF-TEST FAILED (${failed}/${results.length})`);
    process.exitCode = failed === 0 ? 0 : 1;
    return;
  }

  const data = loadSampleData();
  const { errors, warnings } = validateModulesData(data);
  printResult('module manifests / dependency graph / contributions', errors, warnings, `${data.modules.length} modules`);
  if (!args.has('--no-self-test')) {
    const results = runSelfTest();
    const selfErrors = results.filter((result) => !result.ok).map((result) => `自检未拦截: ${result.label}`);
    printResult('module mutation self-test', selfErrors, [], `${results.filter((result) => result.ok).length}/${results.length}`);
    if (selfErrors.length > 0) process.exitCode = 1;
  }
  if (errors.length > 0) process.exitCode = 1;
  if (process.exitCode !== 1) console.log('MODULE VALIDATION PASS');
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    main();
  } catch (error) {
    console.error(error?.stack ?? error?.message ?? error);
    process.exitCode = 1;
  }
}
