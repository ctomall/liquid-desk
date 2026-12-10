#!/usr/bin/env node
// 模块脚手架：从 modules/_template 生成一个 feature/integration 模块。
// 用法：
//   node scripts/create-module.mjs --id feature.reports --name Reports --out modules [--register] [--dry-run]
//   node scripts/create-module.mjs --self-test
// 生成后：npm run modules:validate && npm run gate

import { mkdir, readFile, writeFile, rm, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ROOT, loadTokens } from './build-tokens.mjs';
import { validateSchema } from './lib/schema.mjs';

const ID_RE = /^(feature|integration)\.[a-z][a-z0-9-]*$/;
const KINDS = new Set(['feature', 'integration']);
const TEMPLATE_DIR = join(ROOT, 'modules', '_template');
const TEMPLATE_FILES = [
  ['manifest.json.tmpl', 'manifest.json'],
  ['README.md.tmpl', 'README.md'],
  ['index.ts.tmpl', 'index.ts'],
  ['renderer/main.tsx.tmpl', 'renderer/main.tsx'],
  ['renderer/nav.tsx.tmpl', 'renderer/nav.tsx'],
  ['renderer/command.ts.tmpl', 'renderer/command.ts'],
  ['test.mjs.tmpl', 'test.mjs'],
];

function titleCase(local) {
  return local
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function substitute(text, values) {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`模板占位符未提供: {{${key}}}`);
    return String(values[key]);
  });
}

export async function generateModule({
  id,
  name,
  kind = 'feature',
  version = '0.1.0',
  out = join(ROOT, 'modules'),
  contractVersion,
  register = false,
  dryRun = false,
  templateDir = TEMPLATE_DIR,
}) {
  if (!ID_RE.test(id)) throw new Error(`id 必须匹配 ${ID_RE}`);
  if (!KINDS.has(kind)) throw new Error(`kind 只允许 ${[...KINDS].join('/')}；core 模块由 shell 手工维护`);
  if (!id.startsWith(`${kind}.`)) throw new Error(`id 前缀必须与 kind=${kind} 一致`);
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('version 必须是 semver');

  const local = id.slice(id.indexOf('.') + 1);
  const finalName = name || titleCase(local);
  const targetDir = resolve(out, id);
  if (existsSync(targetDir) && !dryRun) throw new Error(`目标已存在: ${targetDir}`);

  const values = {
    id,
    name: finalName,
    kind,
    local,
    version,
    contractVersion: contractVersion ?? loadTokens().meta.contractVersion,
  };

  const files = [];
  for (const [templateName, outputName] of TEMPLATE_FILES) {
    const template = await readFile(join(templateDir, templateName), 'utf8');
    files.push({ path: outputName, content: substitute(template, values) });
  }
  const manifest = JSON.parse(files.find((file) => file.path === 'manifest.json').content);
  const schema = JSON.parse(await readFile(join(ROOT, 'contracts', 'module-manifest.schema.json'), 'utf8'));
  const schemaErrors = validateSchema(schema, manifest);
  if (schemaErrors.length > 0) {
    throw new Error(`生成 manifest 不符合 schema:\n${schemaErrors.join('\n')}`);
  }

  if (!dryRun) {
    await mkdir(targetDir, { recursive: true });
    for (const file of files) {
      const path = join(targetDir, file.path);
      await mkdir(resolve(path, '..'), { recursive: true });
      await writeFile(path, file.content, 'utf8');
    }
  }

  let registered = false;
  const registryPath = join(ROOT, 'modules', 'registry.json');
  const isRepoModules = resolve(out) === resolve(join(ROOT, 'modules'));
  if (register && isRepoModules && !dryRun) {
    const registry = JSON.parse(await readFile(registryPath, 'utf8'));
    if (!registry.modules.includes(id)) {
      registry.modules.push(id);
      await writeFile(registryPath, JSON.stringify(registry, null, 2) + '\n');
      registered = true;
    }
  }

  return { id, name: finalName, kind, targetDir, files: files.map((file) => file.path), registered, manifest };
}

async function selfTest() {
  const tempRoot = await mkdtemp(join(tmpdir(), 'ld-module-'));
  try {
    const out = join(tempRoot, 'modules');
    const result = await generateModule({ id: 'feature.reports', name: 'Reports', out, contractVersion: 2 });
    const required = ['manifest.json', 'README.md', 'index.ts', 'renderer/main.tsx', 'renderer/nav.tsx', 'renderer/command.ts', 'test.mjs'];
    const missing = required.filter((file) => !existsSync(join(result.targetDir, file)));
    if (missing.length > 0) throw new Error(`缺少生成文件: ${missing.join(', ')}`);
    if (result.manifest.id !== 'feature.reports') throw new Error('manifest id 不正确');
    if (result.manifest.provides[0] !== 'ld.reports') throw new Error('service token 不正确');
    console.log(`MODULE GENERATOR SELF-TEST PASS (${required.length} files, id=${result.id})`);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      id: { type: 'string' },
      name: { type: 'string' },
      kind: { type: 'string' },
      version: { type: 'string' },
      out: { type: 'string' },
      register: { type: 'boolean' },
      'dry-run': { type: 'boolean' },
      'self-test': { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log('node scripts/create-module.mjs --id feature.reports --name Reports --out modules [--register] [--dry-run]');
    return;
  }
  if (values['self-test']) {
    await selfTest();
    return;
  }
  if (!values.id) throw new Error('缺少 --id');
  const result = await generateModule({
    id: values.id,
    name: values.name,
    kind: values.kind ?? 'feature',
    version: values.version ?? '0.1.0',
    out: values.out ?? join(ROOT, 'modules'),
    register: Boolean(values.register),
    dryRun: Boolean(values['dry-run']),
  });
  console.log(JSON.stringify({ id: result.id, name: result.name, kind: result.kind, targetDir: result.targetDir, files: result.files, registered: result.registered, dryRun: Boolean(values['dry-run']) }, null, 2));
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error(error?.stack ?? error?.message ?? error);
    process.exitCode = error?.message?.startsWith('目标已存在') ? 4 : 2;
  });
}
