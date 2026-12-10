// stitch 交付验收器（零依赖）。
// 校验 stitch 交付物是否满足 docs/stitch/handoff.json：
//   - 每个屏幕/状态的 @2x PNG 是否存在且像素尺寸正确（PNG IHDR）；
//   - 每个组件的状态图是否存在；
//   - token-map.json 的颜色是否与 contracts/tokens.json 逐项一致；
//   - 标注文件引用的 token id 是否全部存在。
// 用法：
//   node scripts/check-stitch-handoff.mjs                  # 校验真实交付（未交付会失败，属预期）
//   node scripts/check-stitch-handoff.mjs --self-test      # 生成临时 fixture 并验证拦截能力
//   node scripts/check-stitch-handoff.mjs --root /path     # 指定仓库根

import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { loadTokens, flattenTokens, ROOT } from './build-tokens.mjs';
import { handoffShots, uiContract } from '../contracts/ui-contract.ts';

const HERE = dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------- PNG helpers

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

export function makePng(width, height) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const row = width * 3;
  const raw = Buffer.alloc((row + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (row + 1)] = 0; // filter none
    for (let x = 0; x < width; x += 1) {
      const offset = y * (row + 1) + 1 + x * 3;
      raw[offset] = 34;
      raw[offset + 1] = 34;
      raw[offset + 2] = 38;
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function pngSize(path) {
  const buffer = readFileSync(path);
  if (buffer.length < 24 || buffer.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error(`不是有效 PNG: ${path}`);
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

// ---------------------------------------------------------------- checks

function expectedColorMap(tokens) {
  const flat = flattenTokens(tokens);
  const map = new Map();
  for (const [name, { token }] of flat) {
    if (token.$type !== 'color') continue;
    map.set(name, {
      light: token.light,
      dark: token.dark,
    });
  }
  return map;
}

function sameColor(actual, expected) {
  if (!actual || typeof actual !== 'object') return false;
  const hex = String(actual.hex ?? '').toUpperCase();
  return (
    hex === expected.hex.toUpperCase() &&
    typeof actual.alpha === 'number' &&
    Math.abs(actual.alpha - expected.alpha) < 0.001
  );
}

function isSvgFile(name) {
  return name.toLowerCase().endsWith('.svg');
}

function checkIcon(path, relative) {
  const errors = [];
  const text = readFileSync(path, 'utf8');
  if (!/<svg[\s>]/i.test(text)) errors.push(`${relative}: 不是有效 SVG`);
  if (!/viewBox\s*=\s*["'][^"']+["']/i.test(text)) errors.push(`${relative}: 缺少 viewBox`);
  if (!/currentColor/.test(text)) errors.push(`${relative}: 未使用 currentColor`);
  if (/fill\s*=\s*["']#[0-9a-fA-F]{3,8}["']/i.test(text)) errors.push(`${relative}: 内联 fill 颜色`);
  if (/stroke\s*=\s*["']#[0-9a-fA-F]{3,8}["']/i.test(text)) errors.push(`${relative}: 内联 stroke 颜色`);
  return errors;
}

export function runHandoffCheck({ root, manifest, tokens }) {
  const errors = [];
  const base = join(root, manifest.root ?? 'stitch');
  let fileCount = 0;

  if (manifest.contractVersion !== tokens.meta.contractVersion) {
    errors.push(`handoff contractVersion ${manifest.contractVersion} 与 contract ${tokens.meta.contractVersion} 不一致`);
  }

  for (const screen of manifest.screens ?? []) {
    for (const state of screen.states ?? []) {
      const path = join(base, 'screens', screen.id, `${state}@2x.png`);
      if (!existsSync(path)) {
        errors.push(`缺少屏幕图: ${path}`);
        continue;
      }
      fileCount += 1;
      try {
        const size = pngSize(path);
        const expected = { width: screen.width * 2, height: screen.height * 2 };
        if (size.width !== expected.width || size.height !== expected.height) {
          errors.push(
            `屏幕尺寸不符: ${path} 实际 ${size.width}×${size.height}，期望 ${expected.width}×${expected.height}`,
          );
        }
      } catch (error) {
        errors.push(error.message);
      }
    }
  }

  const contractIds = Object.keys(uiContract.components);
  const manifestComponents = new Map((manifest.components ?? []).map((component) => [component.id, component]));
  for (const id of contractIds) {
    if (!manifestComponents.has(id)) errors.push(`handoff 缺少组件契约: ${id}`);
  }
  for (const id of manifestComponents.keys()) {
    if (!uiContract.components[id]) errors.push(`handoff 多出未知组件: ${id}`);
  }

  for (const id of contractIds) {
    const component = manifestComponents.get(id);
    if (!component) continue;
    const required = handoffShots[id] ?? [];
    const shots = component.shots ?? component.states ?? [];
    for (const shot of required) {
      if (!shots.includes(shot)) errors.push(`组件 ${id} 缺少必交 shot: ${shot}`);
    }
    const contract = uiContract.components[id];
    const allowed = new Set([...(contract.states ?? []), ...(contract.variants ?? []), ...required]);
    for (const shot of shots) {
      if (!allowed.has(shot)) errors.push(`组件 ${id} 的 shot 不在 contract states/variants: ${shot}`);
      const path = join(base, 'components', id, `${shot}@2x.png`);
      if (!existsSync(path)) {
        errors.push(`缺少组件状态图: ${path}`);
        continue;
      }
      fileCount += 1;
      try {
        const size = pngSize(path);
        if (size.width < 64 || size.height < 24) {
          errors.push(`组件图尺寸过小: ${path} 为 ${size.width}×${size.height}，至少 64×24`);
        }
      } catch (error) {
        errors.push(error.message);
      }
    }
  }

  const iconsDir = join(base, manifest.icons ?? 'assets/icons');
  const iconNames = existsSync(iconsDir) ? readdirSync(iconsDir).filter(isSvgFile) : [];
  const minIcons = manifest.minIcons ?? 6;
  if (iconNames.length < minIcons) {
    errors.push(`图标不足: ${iconsDir} 只有 ${iconNames.length} 个 SVG，至少 ${minIcons}`);
  }
  for (const name of iconNames) {
    fileCount += 1;
    errors.push(...checkIcon(join(iconsDir, name), `${manifest.icons ?? 'assets/icons'}/${name}`));
  }

  const tokenMapPath = join(base, manifest.tokens ?? 'tokens/token-map.json');
  const expectedColors = expectedColorMap(tokens);
  if (!existsSync(tokenMapPath)) {
    errors.push(`缺少 token map: ${tokenMapPath}`);
  } else {
    fileCount += 1;
    try {
      const tokenMap = JSON.parse(readFileSync(tokenMapPath, 'utf8'));
      if (tokenMap.contractVersion !== tokens.meta.contractVersion) {
        errors.push(`token map contractVersion ${tokenMap.contractVersion} 与 contract ${tokens.meta.contractVersion} 不一致`);
      }
      const colors = tokenMap.colors ?? {};
      for (const [name, expected] of expectedColors) {
        const actual = colors[name];
        if (!actual) {
          errors.push(`token map 缺少颜色: ${name}`);
          continue;
        }
        for (const theme of ['light', 'dark']) {
          if (!sameColor(actual[theme], expected[theme])) {
            errors.push(`token map 颜色漂移: ${name}.${theme}`);
          }
        }
      }
      for (const name of Object.keys(colors)) {
        if (!expectedColors.has(name)) errors.push(`token map 多出未知颜色: ${name}`);
      }
    } catch (error) {
      errors.push(`token map 解析失败: ${error.message}`);
    }
  }

  const tokenNames = new Set(flattenTokens(tokens).keys());
  for (const annotation of manifest.annotations ?? []) {
    const path = join(base, annotation);
    if (!existsSync(path)) {
      errors.push(`缺少标注文件: ${path}`);
      continue;
    }
    fileCount += 1;
    const text = readFileSync(path, 'utf8');
    for (const reference of text.match(/ld\.[a-zA-Z0-9]+(?:\.[a-zA-Z0-9]+)*/g) ?? []) {
      if (!tokenNames.has(reference)) errors.push(`标注 ${annotation} 引用了未知 token: ${reference}`);
    }
    if (!/ld\./.test(text)) errors.push(`标注 ${annotation} 未引用任何 token`);
  }

  return { errors, fileCount };
}

// ---------------------------------------------------------------- self test

function writeFixture(root) {
  const tokens = loadTokens();
  const manifest = {
    version: 1,
    contractVersion: tokens.meta.contractVersion,
    root: 'stitch',
    tokens: 'tokens/token-map.json',
    icons: 'assets/icons',
    minIcons: 6,
    screens: [
      { id: 'command-center', width: 10, height: 10, states: ['light', 'dark'] },
      { id: 'overlays', width: 8, height: 8, states: ['light'] },
    ],
    components: Object.entries(handoffShots).map(([id, shots]) => ({ id, shots: [...shots] })),
    annotations: ['annotations/command-center.md', 'annotations/overlays.md'],
  };
  const stitch = join(root, 'stitch');
  for (const dir of ['screens/command-center', 'screens/overlays', 'tokens', 'annotations', 'assets/icons']) {
    mkdirSync(join(stitch, dir), { recursive: true });
  }
  for (const component of manifest.components) {
    mkdirSync(join(stitch, 'components', component.id), { recursive: true });
  }
  for (const screen of manifest.screens) {
    for (const state of screen.states) {
      writeFileSync(join(stitch, 'screens', screen.id, `${state}@2x.png`), makePng(screen.width * 2, screen.height * 2));
    }
  }
  for (const component of manifest.components) {
    for (const shot of component.shots) {
      writeFileSync(join(stitch, 'components', component.id, `${shot}@2x.png`), makePng(128, 64));
    }
  }
  for (let index = 0; index < 6; index += 1) {
    writeFileSync(
      join(stitch, 'assets', 'icons', `icon-${index}.svg`),
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M2 2h${index + 1}v${index + 1}H2z"/></svg>\n`,
    );
  }
  const colors = {};
  for (const [name, expected] of expectedColorMap(tokens)) colors[name] = expected;
  writeFileSync(
    join(stitch, 'tokens', 'token-map.json'),
    JSON.stringify({ contractVersion: tokens.meta.contractVersion, colors }, null, 2),
  );
  writeFileSync(
    join(stitch, 'annotations', 'command-center.md'),
    '侧栏背景使用 ld.color.glass.fill；正文使用 ld.color.text.primary。\n',
  );
  writeFileSync(
    join(stitch, 'annotations', 'overlays.md'),
    '命令面板表面使用 ld.color.glass.overlay；焦点环使用 ld.color.accent.focusRing。\n',
  );
  return { manifest, tokens, stitch };
}

export function selfTest() {
  const root = mkdtempSync(join(tmpdir(), 'ld-handoff-'));
  try {
    const { manifest, tokens, stitch } = writeFixture(root);
    const results = [];
    const good = runHandoffCheck({ root, manifest, tokens });
    results.push({ label: '合法交付通过', ok: good.errors.length === 0, errors: good.errors });

    const mapPath = join(stitch, 'tokens', 'token-map.json');
    const map = JSON.parse(readFileSync(mapPath, 'utf8'));
    map.colors['ld.color.glass.fill'].light.hex = '#123456';
    writeFileSync(mapPath, JSON.stringify(map, null, 2));
    const badToken = runHandoffCheck({ root, manifest, tokens });
    results.push({
      label: 'token 漂移被抓',
      ok: badToken.errors.some((error) => error.includes('颜色漂移')),
      errors: badToken.errors,
    });

    writeFileSync(join(stitch, 'annotations', 'overlays.md'), '使用 ld.color.notARealToken 作为背景。\n');
    const badAnnotation = runHandoffCheck({ root, manifest, tokens });
    results.push({
      label: '未知 token 标注被抓',
      ok: badAnnotation.errors.some((error) => error.includes('未知 token')),
      errors: badAnnotation.errors,
    });

    rmSync(join(stitch, 'assets', 'icons'), { recursive: true, force: true });
    const badIcons = runHandoffCheck({ root, manifest, tokens });
    results.push({
      label: '图标缺失被抓',
      ok: badIcons.errors.some((error) => error.includes('图标不足')),
      errors: badIcons.errors,
    });

    const fakeShot = JSON.parse(JSON.stringify(manifest));
    const button = fakeShot.components.find((component) => component.id === 'button');
    button.shots = [...button.shots, 'totally-fake'];
    const badShot = runHandoffCheck({ root, manifest: fakeShot, tokens });
    results.push({
      label: '伪造状态图被抓',
      ok: badShot.errors.some((error) => error.includes('不在 contract states/variants')),
      errors: badShot.errors,
    });

    writeFileSync(join(stitch, 'components', 'button', 'default@2x.png'), makePng(4, 4));
    const badSmall = runHandoffCheck({ root, manifest, tokens });
    results.push({
      label: '4×4 占位组件图被抓',
      ok: badSmall.errors.some((error) => error.includes('组件图尺寸过小')),
      errors: badSmall.errors,
    });

    const missingComponent = JSON.parse(JSON.stringify(manifest));
    missingComponent.components = missingComponent.components.filter((component) => component.id !== 'chart');
    const badComponent = runHandoffCheck({ root, manifest: missingComponent, tokens });
    results.push({
      label: '组件契约缺失被抓',
      ok: badComponent.errors.some((error) => error.includes('handoff 缺少组件契约')),
      errors: badComponent.errors,
    });

    return results;
  } finally {
    if (root.startsWith(tmpdir())) rmSync(root, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- main

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has('--self-test')) {
    const results = selfTest();
    let failed = 0;
    for (const result of results) {
      console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.label}`);
      if (!result.ok) {
        failed += 1;
        for (const error of result.errors.slice(0, 5)) console.log(`  - ${error}`);
      }
    }
    console.log('');
    if (failed > 0) {
      console.log(`STITCH HANDOFF SELF-TEST FAILED (${failed}/${results.length})`);
      process.exitCode = 1;
      return;
    }
    console.log(`STITCH HANDOFF SELF-TEST PASS (${results.length}/${results.length} mutations blocked)`);
    return;
  }

  const rootArg = process.argv.indexOf('--root');
  const repoRoot = rootArg !== -1 ? resolve(process.argv[rootArg + 1]) : ROOT;
  const manifestPath = join(repoRoot, 'docs', 'stitch', 'handoff.json');
  if (!existsSync(manifestPath)) {
    console.error(`缺少 handoff 清单: ${manifestPath}`);
    process.exitCode = 1;
    return;
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const tokens = loadTokens(join(repoRoot, 'contracts', 'tokens.json'));
  const { errors, fileCount } = runHandoffCheck({ root: repoRoot, manifest, tokens });
  console.log(`stitch handoff: ${fileCount} files checked, ${errors.length} problem(s)`);
  for (const error of errors.slice(0, 50)) console.log(`  - ${error}`);
  if (errors.length > 0) {
    console.log('');
    console.log('STITCH HANDOFF PENDING / FAILED');
    process.exitCode = 1;
    return;
  }
  console.log('STITCH HANDOFF PASS');
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error(error.stack ?? error.message);
    process.exitCode = 1;
  });
}
