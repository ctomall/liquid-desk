// LiquidDesk 契约门禁（零依赖）。
// 校验：tokens schema、token 形状/命名/单位、尺度单调性、生成物漂移、
// 半透明玻璃对比度、UI 契约、窗口契约、视觉字面量，并执行变异自检。
// 用法：node scripts/validate-contracts.mjs [--no-self-test]
// 退出码：0 = 全部通过；1 = 有失败。

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { validateSchema } from './lib/schema.mjs';
import { parseHex, parseColor, composite, composeStack, contrastRatio } from './lib/color.mjs';
import {
  ROOT,
  loadTokens,
  flattenTokens,
  buildArtifacts,
  checkArtifacts,
  checkContractArtifacts,
  themed,
  UNITS,
  cssVarName,
} from './build-tokens.mjs';
import { uiContract } from '../contracts/ui-contract.ts';
import { windowContract } from '../contracts/window-contract.ts';
import {
  GLASS_PRIORITY,
  WINDOW_EVENTS,
  WINDOW_INVARIANTS,
  WINDOW_STATUSES,
  WINDOW_TRANSITIONS,
  resolveGlassTier,
} from '../contracts/window-fsm.ts';

const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = (code, text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);
const colors = {
  red: (text) => paint(31, text),
  green: (text) => paint(32, text),
  yellow: (text) => paint(33, text),
  dim: (text) => paint(2, text),
};

const THRESHOLD_TOKEN = {
  body: 'ld.a11y.minContrastBody',
  large: 'ld.a11y.minContrastLargeText',
  'non-text': 'ld.a11y.minContrastNonText',
};

const TOKEN_NAME_RE = /^ld\.[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)+$/;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const VISUAL_LITERAL_RE = /(?:#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(|\b\d+(?:\.\d+)?(?:px|pt|rem|em|ms|%|deg)\b|\b\d+(?:\.\d+)?s\b)/;

const REQUIRED_COMPONENTS = [
  'windowFrame',
  'glassPanel',
  'toolbar',
  'sidebar',
  'commandPalette',
  'dataCard',
  'chart',
  'table',
  'button',
  'statusPill',
  'textField',
  'dialog',
  'emptyState',
  'toast',
];

const REQUIRED_TOKENS = [
  'ld.color.glass.scrim',
  'ld.color.glass.fill',
  'ld.color.glass.raised',
  'ld.color.glass.overlay',
  'ld.color.glass.stroke',
  'ld.color.glass.specular',
  'ld.color.surface.opaque',
  'ld.color.text.primary',
  'ld.color.text.secondary',
  'ld.color.text.tertiary',
  'ld.color.text.link',
  'ld.color.accent.fill',
  'ld.color.accent.on',
  'ld.color.accent.focusRing',
  'ld.color.status.success',
  'ld.color.status.warning',
  'ld.color.status.danger',
  'ld.color.status.info',
  'ld.material.glassMaxLayers',
  'ld.radius.window',
  'ld.radius.panel',
  'ld.radius.card',
  'ld.radius.control',
  'ld.size.titlebarHeight',
  'ld.size.trafficLight.insetX',
  'ld.size.trafficLight.insetY',
  'ld.size.trafficLight.diameter',
  'ld.size.window.minWidth',
  'ld.size.window.minHeight',
  'ld.size.window.defaultWidth',
  'ld.size.window.defaultHeight',
  'ld.size.panel.minWidth',
  'ld.size.panel.minHeight',
  'ld.size.dialog.minWidth',
  'ld.size.dialog.minHeight',
  'ld.size.dialog.width',
  'ld.size.dialog.defaultHeight',
  'ld.size.utility.minWidth',
  'ld.size.utility.minHeight',
  'ld.shadow.window',
  'ld.shadow.panel',
  'ld.shadow.popover',
  'ld.a11y.minContrastBody',
  'ld.a11y.minContrastLargeText',
  'ld.a11y.minContrastNonText',
  'ld.a11y.minTargetSize',
  'ld.motion.duration.fast',
  'ld.motion.duration.base',
  'ld.motion.duration.slow',
];

const A11Y_ROLES = new Set([
  'region',
  'toolbar',
  'complementary',
  'navigation',
  'dialog',
  'alertdialog',
  'group',
  'button',
  'textbox',
  'status',
  'table',
  'list',
  'listitem',
  'main',
]);

const COMPONENT_LAYERS = new Set(['chrome', 'content', 'overlay']);
const STATES = new Set([
  'default',
  'hover',
  'active',
  'focus-visible',
  'selected',
  'disabled',
  'loading',
  'error',
  'empty',
  'inactive',
]);
const PROP_TYPES = new Set(['string', 'number', 'boolean', 'enum', 'slot', 'callback', 'token']);

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function numberValue(flat, name) {
  const entry = flat.get(name);
  return entry?.token.$type === 'number' ? entry.token.value : undefined;
}

// ---------------------------------------------------------------- schema

export function checkSchema(tokens, schema) {
  return validateSchema(schema, tokens);
}

// ---------------------------------------------------------------- token shape

export function checkTokenShapes(tokens, flat = flattenTokens(tokens)) {
  const errors = [];
  const cssNames = new Map();

  for (const [name, { token }] of flat) {
    if (!TOKEN_NAME_RE.test(name)) errors.push(`命名不合法: ${name}`);
    const type = token.$type;
    if (!['color', 'number', 'string', 'fontFamily', 'shadow'].includes(type)) {
      errors.push(`${name}: 未知 $type=${type}`);
      continue;
    }

    if (themed(token)) {
      if (token.value !== undefined) errors.push(`${name}: themed token 不允许 value`);
      for (const theme of ['light', 'dark']) {
        const value = token[theme];
        if (value === undefined) {
          errors.push(`${name}: 缺少 ${theme} 值`);
          continue;
        }
        if (type === 'color') {
          if (!isObject(value) || typeof value.hex !== 'string' || !HEX_RE.test(value.hex)) {
            errors.push(`${name}.${theme}: hex 非法`);
          } else if (typeof value.alpha !== 'number' || value.alpha < 0 || value.alpha > 1) {
            errors.push(`${name}.${theme}: alpha 必须在 0..1`);
          }
        } else if (type === 'shadow') {
          if (!isObject(value)) {
            errors.push(`${name}.${theme}: shadow 必须是对象`);
            continue;
          }
          if (!isObject(value.color) || !HEX_RE.test(value.color.hex ?? '')) {
            errors.push(`${name}.${theme}: shadow.color.hex 非法`);
          } else if (typeof value.color.alpha !== 'number' || value.color.alpha < 0 || value.color.alpha > 1) {
            errors.push(`${name}.${theme}: shadow.color.alpha 必须在 0..1`);
          }
          for (const key of ['x', 'y', 'blur', 'spread']) {
            if (typeof value[key] !== 'number' || !Number.isFinite(value[key])) {
              errors.push(`${name}.${theme}: shadow.${key} 必须是有限数字`);
            }
          }
        }
      }
    } else {
      if (token.light !== undefined || token.dark !== undefined) {
        errors.push(`${name}: 非 themed token 不允许 light/dark`);
      }
      if (token.value === undefined) {
        errors.push(`${name}: 缺少 value`);
      } else if (type === 'number') {
        if (typeof token.value !== 'number' || !Number.isFinite(token.value)) {
          errors.push(`${name}: value 必须是有限数字`);
        }
        if (typeof token.unit !== 'string' || !UNITS.has(token.unit)) {
          errors.push(`${name}: unit 非法（允许 ${[...UNITS].join('/')}）`);
        }
      } else if (type === 'string') {
        if (typeof token.value !== 'string' || token.value.length === 0) {
          errors.push(`${name}: value 必须是非空字符串`);
        }
      } else if (type === 'fontFamily') {
        if (
          !Array.isArray(token.value) ||
          token.value.length === 0 ||
          token.value.some((item) => typeof item !== 'string' || item.length === 0)
        ) {
          errors.push(`${name}: fontFamily 必须是非空字符串数组`);
        }
      }
    }

    const cssName = cssVarName(name);
    if (cssNames.has(cssName)) errors.push(`CSS 变量名冲突: ${cssName} (${cssNames.get(cssName)} / ${name})`);
    cssNames.set(cssName, name);
  }

  for (const name of REQUIRED_TOKENS) {
    if (!flat.has(name)) errors.push(`缺少必需 token: ${name}`);
  }

  return errors;
}

// ---------------------------------------------------------------- scales

export function checkScales(tokens) {
  const errors = [];
  const ascending = (group, label, values) => {
    for (let index = 1; index < values.length; index += 1) {
      if (!(values[index] > values[index - 1])) {
        errors.push(`${label}: ${values[index - 1]} → ${values[index]} 不是严格递增`);
      }
    }
    if (values.length < 2) errors.push(`${label}: 少于 2 个档位`);
  };

  const spaceKeys = Object.keys(tokens.space).sort((a, b) => parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10));
  ascending('space', 'space 尺度', spaceKeys.map((key) => tokens.space[key].value));

  const radiusKeys = ['none', 'control', 'field', 'card', 'panel', 'modal', 'full'];
  for (let index = 1; index < radiusKeys.length; index += 1) {
    const prev = tokens.radius[radiusKeys[index - 1]]?.value;
    const next = tokens.radius[radiusKeys[index]]?.value;
    if (typeof prev !== 'number' || typeof next !== 'number' || next <= prev) {
      errors.push(`radius: ${radiusKeys[index - 1]}(${prev}) → ${radiusKeys[index]}(${next}) 不是递增`);
    }
  }
  if (!(tokens.radius.window?.value > 0)) errors.push('radius.window 必须为正数');

  ascending('type-size', '字号尺度', Object.values(tokens.typography.size).map((token) => token.value));
  ascending('line-height', '行高尺度', Object.values(tokens.typography.lineHeight).map((token) => token.value));
  ascending('motion', '动效时长', Object.values(tokens.motion.duration).map((token) => token.value));
  ascending('layer', 'z-index 层级', Object.values(tokens.layer).map((token) => token.value));

  if (!(tokens.shadow.window.light.blur > tokens.shadow.panel.light.blur)) {
    errors.push('shadow: window.blur 必须大于 panel.blur');
  }
  if (!(tokens.shadow.popover.light.blur > tokens.shadow.panel.light.blur)) {
    errors.push('shadow: popover.blur 必须大于 panel.blur');
  }
  if (!(tokens.a11y.minContrastBody.value > tokens.a11y.minContrastLargeText.value)) {
    errors.push('a11y: body 对比度下限必须高于大字号下限');
  }
  if (!(tokens.a11y.minContrastLargeText.value >= 3)) {
    errors.push('a11y: 大字号对比度下限不得低于 3.0');
  }
  if (!(tokens.material.glassMaxLayers.value <= 3)) {
    errors.push('material: glassMaxLayers 不得超过 3');
  }
  for (const [name, token] of Object.entries(tokens.material.blur)) {
    if (!(token.value > 0)) errors.push(`material.blur.${name} 必须为正数`);
  }
  return errors;
}

// ---------------------------------------------------------------- contrast

const COVERAGE_TOKEN_RE = /^ld\.color\.(text\.[a-zA-Z0-9]+|status\.[a-zA-Z0-9]+|accent\.(on|focusRing)|chart\.[a-zA-Z0-9]+)$/;
const COVERAGE_SLOT_RE = /(text|placeholder|focus|label|status|tone|success|warning|danger|info|neutral|destructive)/i;

export function checkContrastCoverage(ui, tokens, flat, contrastContract) {
  const errors = [];
  const warnings = [];
  const pairs = Array.isArray(contrastContract.pairs) ? contrastContract.pairs : [];
  const fgCovered = new Set(pairs.map((pair) => pair.fg));
  const exemptions = new Map();

  for (const exemption of contrastContract.exemptions ?? []) {
    const entry = flat.get(exemption.token);
    if (!entry || entry.token.$type !== 'color') {
      errors.push(`contrast.exemptions: ${exemption.token} 不是 color token`);
      continue;
    }
    if (!exemption.reason || !exemption.owner) {
      errors.push(`contrast.exemptions: ${exemption.token} 缺少 reason/owner`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exemption.expires ?? '')) {
      errors.push(`contrast.exemptions: ${exemption.token} expires 必须是 ISO 日期`);
    } else if (exemption.expires < tokens.meta.updatedAt) {
      errors.push(`contrast.exemptions: ${exemption.token} 已过期 (${exemption.expires})`);
    }
    exemptions.set(exemption.token, exemption);
  }

  const required = new Set();
  for (const [name, { token }] of flat) {
    if (token.$type === 'color' && COVERAGE_TOKEN_RE.test(name)) required.add(name);
  }
  for (const component of Object.values(ui.components ?? {})) {
    for (const [slot, tokenName] of Object.entries(component.tokenSlots ?? {})) {
      const entry = flat.get(tokenName);
      if (!entry || entry.token.$type !== 'color') continue;
      if (COVERAGE_SLOT_RE.test(slot)) required.add(tokenName);
    }
  }

  for (const name of required) {
    if (exemptions.has(name)) continue;
    if (!fgCovered.has(name)) {
      errors.push(`contrast 覆盖缺口: ${name} 被契约使用/属于语义色，但没有作为 fg 出现在任何 pair`);
    }
  }
  for (const [name, exemption] of exemptions) {
    if (!fgCovered.has(name)) warnings.push(`contrast exemption: ${name} (${exemption.scope}) 未入 pair`);
  }

  return { errors, warnings, required: required.size, exempt: exemptions.size, covered: fgCovered.size };
}

export function checkContrast(tokens, flat, contrastContract) {
  const errors = [];
  const rows = [];

  if (!Array.isArray(contrastContract.wallpapers) || contrastContract.wallpapers.length < 1) {
    return { errors: ['contrast: wallpapers 必须是非空数组'], rows };
  }
  for (const wallpaper of contrastContract.wallpapers) {
    try {
      parseHex(wallpaper.hex);
    } catch {
      errors.push(`contrast: 非法壁纸 hex ${wallpaper.hex}`);
    }
  }
  const seen = new Set();
  const pairs = Array.isArray(contrastContract.pairs) ? contrastContract.pairs : [];
  if (pairs.length === 0) errors.push('contrast: pairs 为空');

  for (const pair of pairs) {
    if (seen.has(pair.id)) errors.push(`contrast: pair id 重复 ${pair.id}`);
    seen.add(pair.id);

    const fgEntry = flat.get(pair.fg);
    if (!fgEntry || fgEntry.token.$type !== 'color') {
      errors.push(`contrast ${pair.id}: fg 不是 color token (${pair.fg})`);
      continue;
    }
    const thresholdName = THRESHOLD_TOKEN[pair.use];
    if (!thresholdName) {
      errors.push(`contrast ${pair.id}: 未知 use=${pair.use}`);
      continue;
    }
    const threshold = tokens.a11y?.[thresholdName.split('.')[2]]?.value;
    if (typeof threshold !== 'number') {
      errors.push(`contrast ${pair.id}: 无法读取阈值 ${thresholdName}`);
      continue;
    }
    if (!Array.isArray(pair.stack) || pair.stack.length === 0) {
      errors.push(`contrast ${pair.id}: stack 为空`);
      continue;
    }
    const stackTokens = [];
    let stackOk = true;
    for (const name of pair.stack) {
      const entry = flat.get(name);
      if (!entry || entry.token.$type !== 'color') {
        errors.push(`contrast ${pair.id}: stack token 不是 color (${name})`);
        stackOk = false;
        continue;
      }
      stackTokens.push(entry.token);
    }
    if (!stackOk) continue;
    if (pair.stack[pair.stack.length - 1] !== pair.surface) {
      errors.push(`contrast ${pair.id}: surface 必须等于 stack 最后一层`);
      continue;
    }

    const perTheme = {};
    let pairFailed = false;
    for (const theme of ['light', 'dark']) {
      let min = Infinity;
      let minWallpaper = '';
      for (const wallpaper of contrastContract.wallpapers) {
        const background = composeStack(
          stackTokens.map((token) => parseColor(token[theme], `${pair.id}.stack.${theme}`)),
          parseHex(wallpaper.hex),
        );
        const foreground = composite(
          parseColor(fgEntry.token[theme], `${pair.id}.fg.${theme}`),
          background,
        );
        const ratio = contrastRatio(foreground, background);
        if (ratio < min) {
          min = ratio;
          minWallpaper = wallpaper.id;
        }
      }
      perTheme[theme] = Math.round(min * 100) / 100;
      if (min + 1e-9 < threshold) {
        pairFailed = true;
        errors.push(
          `contrast ${pair.id}: ${theme} 最低 ${perTheme[theme]}:1 (${minWallpaper}) < ${threshold}:1`,
        );
      }
    }
    rows.push({
      id: pair.id,
      use: pair.use,
      threshold,
      light: perTheme.light,
      dark: perTheme.dark,
      ok: !pairFailed,
    });
  }

  return { errors, rows };
}

// ---------------------------------------------------------------- visual literals

export function findVisualLiterals(value, path = '$', errors = []) {
  if (typeof value === 'string') {
    if (VISUAL_LITERAL_RE.test(value)) errors.push(`${path}: 不允许视觉字面量 ${JSON.stringify(value)}`);
    return errors;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => findVisualLiterals(item, `${path}[${index}]`, errors));
    return errors;
  }
  if (isObject(value)) {
    for (const [key, child] of Object.entries(value)) findVisualLiterals(child, `${path}.${key}`, errors);
  }
  return errors;
}

// ---------------------------------------------------------------- UI contract

export function checkUiContract(ui, flat, tokens) {
  const errors = [];
  if (ui.contractVersion !== tokens.meta.contractVersion) {
    errors.push(`ui: contractVersion ${ui.contractVersion} 与 tokens ${tokens.meta.contractVersion} 不一致`);
  }
  if (ui.tokensVersion !== tokens.meta.version) {
    errors.push(`ui: tokensVersion ${ui.tokensVersion} 与 tokens ${tokens.meta.version} 不一致`);
  }
  const maxDepth = tokens.material.glassMaxLayers.value;
  if (ui.maxGlassDepth !== maxDepth) {
    errors.push(`ui: maxGlassDepth ${ui.maxGlassDepth} 与 token ${maxDepth} 不一致`);
  }

  const ids = Object.keys(ui.components ?? {});
  for (const required of REQUIRED_COMPONENTS) {
    if (!ids.includes(required)) errors.push(`ui: 缺少组件契约 ${required}`);
  }
  if (ids.length < 10) errors.push(`ui: 组件数量 ${ids.length} < 10`);

  for (const [key, component] of Object.entries(ui.components ?? {})) {
    const where = `ui.${key}`;
    if (component.id !== key) errors.push(`${where}: id 与 key 不一致`);
    if (!COMPONENT_LAYERS.has(component.layer)) errors.push(`${where}: layer 非法 ${component.layer}`);

    if (!Number.isInteger(component.glassDepth) || component.glassDepth < 0 || component.glassDepth > maxDepth) {
      errors.push(`${where}: glassDepth 必须在 0..${maxDepth}`);
    }
    if (!Array.isArray(component.variants) || component.variants.length === 0) {
      errors.push(`${where}: variants 为空`);
    } else if (new Set(component.variants).size !== component.variants.length) {
      errors.push(`${where}: variants 有重复`);
    }
    if (!Array.isArray(component.states) || !component.states.includes('default')) {
      errors.push(`${where}: states 必须包含 default`);
    }
    for (const state of component.states ?? []) {
      if (!STATES.has(state)) errors.push(`${where}: 未知 state ${state}`);
    }
    if (component.interactive) {
      for (const state of ['hover', 'active', 'focus-visible', 'disabled']) {
        if (!component.states?.includes(state)) errors.push(`${where}: 交互组件缺少 state ${state}`);
      }
    }

    const slots = Object.entries(component.tokenSlots ?? {});
    if (slots.length < 3) errors.push(`${where}: tokenSlots 少于 3 个`);
    for (const [slot, tokenName] of slots) {
      if (typeof tokenName !== 'string' || !flat.has(tokenName)) {
        errors.push(`${where}.tokenSlots.${slot}: 未知 token ${tokenName}`);
      }
    }

    const props = component.props ?? [];
    const propNames = new Set();
    for (const prop of props) {
      if (!prop || typeof prop.name !== 'string' || prop.name.length === 0) {
        errors.push(`${where}: prop 缺少 name`);
        continue;
      }
      if (propNames.has(prop.name)) errors.push(`${where}: prop 重复 ${prop.name}`);
      propNames.add(prop.name);
      if (!PROP_TYPES.has(prop.type)) errors.push(`${where}.props.${prop.name}: 未知 type ${prop.type}`);
      if (typeof prop.required !== 'boolean') errors.push(`${where}.props.${prop.name}: required 必须是布尔`);
      if (prop.type === 'enum' && (!Array.isArray(prop.values) || prop.values.length === 0)) {
        errors.push(`${where}.props.${prop.name}: enum 必须给出 values`);
      }
    }

    const a11y = component.a11y ?? {};
    if (!A11Y_ROLES.has(a11y.role)) errors.push(`${where}: a11y.role 非法 ${a11y.role}`);
    if (!Array.isArray(a11y.keyboard)) errors.push(`${where}: a11y.keyboard 必须是数组`);
    if (component.interactive && a11y.keyboard.length === 0) {
      errors.push(`${where}: 交互组件必须声明键盘行为`);
    }
    if (['dialog', 'alertdialog'].includes(a11y.role) && a11y.focusTrap !== true) {
      errors.push(`${where}: dialog 必须启用 focusTrap`);
    }
    if (!['dialog', 'alertdialog'].includes(a11y.role) && a11y.focusTrap === true) {
      errors.push(`${where}: 非 dialog 不应启用 focusTrap`);
    }
    if (typeof a11y.targetSizeToken !== 'string' || !flat.has(a11y.targetSizeToken)) {
      errors.push(`${where}: targetSizeToken 未指向有效 token`);
    } else {
      const value = numberValue(flat, a11y.targetSizeToken);
      if (typeof value === 'number' && value < tokens.a11y.minTargetSize.value) {
        errors.push(`${where}: targetSizeToken ${value} < a11y 下限 ${tokens.a11y.minTargetSize.value}`);
      }
    }
  }
  errors.push(...findVisualLiterals(ui, 'uiContract'));
  return errors;
}

// ---------------------------------------------------------------- window contract

export function checkWindowContract(contract, flat, tokens) {
  const errors = [];
  if (contract.contractVersion !== tokens.meta.contractVersion) {
    errors.push(`window: contractVersion 与 tokens 不一致`);
  }
  if (contract.tokensVersion !== tokens.meta.version) {
    errors.push(`window: tokensVersion 与 tokens 不一致`);
  }
  if (contract.maxGlassDepth !== tokens.material.glassMaxLayers.value) {
    errors.push('window: maxGlassDepth 与 token 不一致');
  }

  const roles = Object.keys(contract.roles ?? {});
  for (const expected of ['main', 'panel', 'dialog', 'utility']) {
    if (!roles.includes(expected)) errors.push(`window: 缺少窗口角色 ${expected}`);
  }
  const requireNumber = (where, name, unit = null) => {
    if (!flat.has(name)) {
      errors.push(`${where}: 未知 token ${name}`);
      return;
    }
    const entry = flat.get(name);
    if (entry.token.$type !== 'number') {
      errors.push(`${where}: ${name} 必须是数字 token`);
      return;
    }
    if (unit !== null && entry.token.unit !== unit) {
      errors.push(`${where}: ${name} 必须是 ${unit} token`);
    }
  };
  const requirePx = (where, name) => {
    if (!flat.has(name)) {
      errors.push(`${where}: 未知 token ${name}`);
      return;
    }
    const entry = flat.get(name);
    if (entry.token.$type !== 'number' || entry.token.unit !== 'px') {
      errors.push(`${where}: ${name} 必须是 px 数字 token`);
    }
  };
  for (const [role, spec] of Object.entries(contract.roles ?? {})) {
    const where = `window.roles.${role}`;
    if (spec.role !== role) errors.push(`${where}: role 字段不一致`);
    if (typeof spec.singleton !== 'boolean') errors.push(`${where}: singleton 必须是布尔`);
    if (typeof spec.resizable !== 'boolean') errors.push(`${where}: resizable 必须是布尔`);
    if (typeof spec.modal !== 'boolean') errors.push(`${where}: modal 必须是布尔`);
    if (typeof spec.attachable !== 'boolean') errors.push(`${where}: attachable 必须是布尔`);
    if (!['hiddenInset', 'hidden', 'default'].includes(spec.chrome)) errors.push(`${where}: chrome 非法`);
    if (!['L0', 'L1', 'L2'].includes(spec.defaultGlassTier)) errors.push(`${where}: glass tier 非法`);
    if (!['exact', 'clamp', 'default'].includes(spec.restore)) errors.push(`${where}: restore 非法`);
    for (const key of ['minWidth', 'minHeight', 'defaultWidth', 'defaultHeight']) {
      requirePx(`${where}.${key}`, spec[key]);
    }
    const minW = numberValue(flat, spec.minWidth);
    const defW = numberValue(flat, spec.defaultWidth);
    const minH = numberValue(flat, spec.minHeight);
    const defH = numberValue(flat, spec.defaultHeight);
    if (typeof minW === 'number' && typeof defW === 'number' && minW > defW) {
      errors.push(`${where}: minWidth 大于 defaultWidth`);
    }
    if (typeof minH === 'number' && typeof defH === 'number' && minH > defH) {
      errors.push(`${where}: minHeight 大于 defaultHeight`);
    }
  }

  const titlebar = contract.titlebar ?? {};
  requirePx('window.titlebar.height', titlebar.height);
  requireNumber('window.titlebar.inactiveOpacity', titlebar.inactiveOpacity, 'x');
  for (const key of ['insetX', 'insetY', 'diameter', 'gap']) {
    requirePx(`window.titlebar.trafficLights.${key}`, titlebar.trafficLights?.[key]);
  }
  if (JSON.stringify(titlebar.trafficLights?.order) !== JSON.stringify(['close', 'miniaturize', 'zoom'])) {
    errors.push('window.titlebar: traffic light 顺序必须是 close/miniaturize/zoom');
  }
  if (!['zoom', 'minimize'].includes(titlebar.dragRegion?.doubleClick)) {
    errors.push('window.titlebar.dragRegion: doubleClick 非法');
  }
  if (titlebar.dragRegion?.height !== titlebar.height) {
    errors.push('window.titlebar.dragRegion.height 必须等于 titlebar.height');
  }
  const inactiveOpacity = numberValue(flat, titlebar.inactiveOpacity);
  if (typeof inactiveOpacity !== 'number' || inactiveOpacity <= 0 || inactiveOpacity > 1) {
    errors.push('window.titlebar.inactiveOpacity 必须在 (0,1]');
  }
  if (!Array.isArray(titlebar.dragRegion?.interactiveSelectors) || titlebar.dragRegion.interactiveSelectors.length === 0) {
    errors.push('window.titlebar.dragRegion: 必须声明交互排除选择器');
  }

  for (const key of ['chrome', 'panel', 'overlay', 'popover']) {
    requirePx(`window.glass.blur.${key}`, contract.glass?.blur?.[key]);
  }
  for (const key of ['maxLayers', 'scrim', 'surface', 'tint', 'stroke', 'specular']) {
    if (!flat.has(contract.glass?.[key])) errors.push(`window.glass.${key}: 未知 token ${contract.glass?.[key]}`);
  }
  for (const key of ['scrim', 'surface', 'tint', 'stroke', 'specular']) {
    const entry = flat.get(contract.glass?.[key]);
    if (entry && entry.token.$type !== 'color') errors.push(`window.glass.${key}: 必须是 color token`);
  }
  const scrimToken = flat.get(contract.glass?.scrim)?.token;
  if (scrimToken && (scrimToken.light?.alpha ?? 0) <= 0) errors.push('window.glass.scrim: light alpha 必须 > 0');
  if (scrimToken && (scrimToken.dark?.alpha ?? 0) <= 0) errors.push('window.glass.scrim: dark alpha 必须 > 0');
  if (contract.glass?.maxLayers && numberValue(flat, contract.glass.maxLayers) !== 3) {
    errors.push('window.glass: maxLayers 必须为 3');
  }
  if (contract.glass?.rootSurfacePerWindow !== 1) errors.push('window.glass: rootSurfacePerWindow 必须为 1');
  if (contract.glass?.allowNestedBackdropFilter !== false) {
    errors.push('window.glass: 禁止嵌套 backdrop-filter');
  }

  const zoom = contract.zoom ?? {};
  if (
    typeof zoom.min !== 'number' || typeof zoom.max !== 'number' || typeof zoom.reset !== 'number' ||
    typeof zoom.step !== 'number' || !(zoom.min > 0) || !(zoom.max > zoom.min) ||
    zoom.reset < zoom.min || zoom.reset > zoom.max || !(zoom.step > 0)
  ) {
    errors.push('window.zoom: min/max/reset/step 约束不合法');
  }

  const focus = contract.focus ?? {};
  if (JSON.stringify(focus.trap) !== JSON.stringify(['dialog', 'commandPalette'])) {
    errors.push('window.focus: trap 必须覆盖 dialog 与 commandPalette');
  }
  for (const key of ['color', 'width', 'offset']) {
    if (!flat.has(focus.ring?.[key])) errors.push(`window.focus.ring.${key}: 未知 token`);
  }

  const lifecycle = contract.lifecycle ?? {};
  const requiredStatuses = ['declared', 'materializing', 'loading', 'ready', 'hidden', 'closing', 'closed', 'failed'];
  if (JSON.stringify(lifecycle.statuses) !== JSON.stringify(requiredStatuses)) {
    errors.push('window.lifecycle: statuses 与契约不一致');
  }
  if (lifecycle.terminal !== 'closed') errors.push('window.lifecycle: 终态必须是 closed');
  if (lifecycle.requireRendererReady !== true) errors.push('window.lifecycle: 必须要求 renderer-ready');
  if (lifecycle.focusIsMetadata !== true) errors.push('window.lifecycle: 焦点必须是元数据');

  const shortcutIds = new Set();
  const accelerators = new Set();
  if (!Array.isArray(contract.shortcuts) || contract.shortcuts.length < 10) {
    errors.push('window.shortcuts: 少于 10 个快捷键');
  }
  for (const shortcut of contract.shortcuts ?? []) {
    if (shortcutIds.has(shortcut.id)) errors.push(`window.shortcuts: id 重复 ${shortcut.id}`);
    shortcutIds.add(shortcut.id);
    if (!['app', 'window', 'panel', 'list', 'overlay'].includes(shortcut.scope)) {
      errors.push(`window.shortcuts.${shortcut.id}: scope 非法`);
    }
    const key = `${shortcut.scope}|${shortcut.accelerator}`;
    if (accelerators.has(key)) errors.push(`window.shortcuts: 同 scope 快捷键冲突 ${key}`);
    accelerators.add(key);
    if (typeof shortcut.accelerator !== 'string' || shortcut.accelerator.length === 0) {
      errors.push(`window.shortcuts.${shortcut.id}: accelerator 为空`);
    }
  }
  for (const key of ['app', 'file', 'edit', 'view', 'window', 'help']) {
    if (!Array.isArray(contract.menu?.[key]) || contract.menu[key].length === 0) {
      errors.push(`window.menu.${key}: 菜单不能为空`);
    }
  }

  const tiers = contract.degradation ?? [];
  if (JSON.stringify(tiers.map((tier) => tier.tier)) !== JSON.stringify(['L2', 'L1', 'L0'])) {
    errors.push('window.degradation: 层级顺序必须是 L2/L1/L0');
  }
  const byTier = Object.fromEntries(tiers.map((tier) => [tier.tier, tier]));
  if (!byTier.L0) errors.push('window.degradation: 缺少 L0');
  if (!byTier.L1) errors.push('window.degradation: 缺少 L1');
  if (!byTier.L2) errors.push('window.degradation: 缺少 L2');

  if (byTier.L0) {
    if (byTier.L0.material !== 'opaque') errors.push('window.degradation.L0: material 必须是 opaque');
    if (byTier.L0.opacity !== 'opaque') errors.push('window.degradation.L0: opacity 必须是 opaque');
    if (byTier.L0.blurToken !== null) errors.push('window.degradation.L0: blurToken 必须为 null');
    if (byTier.L0.requiresNativeBridge !== false) errors.push('window.degradation.L0: 不得依赖 native bridge');
  }
  if (byTier.L2) {
    if (byTier.L2.material !== 'native-liquid-glass') errors.push('window.degradation.L2: material 非法');
    if (byTier.L2.requiresNativeBridge !== true) errors.push('window.degradation.L2: 必须标记 native bridge');
    if ((byTier.L2.fallbackTriggers ?? []).length !== 0) errors.push('window.degradation.L2: 最高层级不应有 fallbackTriggers');
  }
  const allTriggers = new Set(tiers.flatMap((tier) => tier.fallbackTriggers ?? []));
  const requiredTriggers = [
    'os-too-old',
    'reduce-transparency',
    'increase-contrast',
    'low-power',
    'software-rendering',
    'gpu-blacklist',
    'native-bridge-missing',
    'native-bridge-crashed',
    'native-bridge-timeout',
    'policy-disallows-native',
    'user-preference',
  ];
  for (const trigger of requiredTriggers) {
    if (!allTriggers.has(trigger)) errors.push(`window.degradation: 缺少降级触发 ${trigger}`);
  }
  for (const tier of tiers) {
    if (!Array.isArray(tier.evidence) || tier.evidence.length === 0) {
      errors.push(`window.degradation.${tier.tier}: evidence 不能为空`);
    }
    if (!flat.has(tier.surfaceToken)) errors.push(`window.degradation.${tier.tier}: 未知 surfaceToken`);
    if (tier.blurToken !== null && !flat.has(tier.blurToken)) {
      errors.push(`window.degradation.${tier.tier}: 未知 blurToken`);
    }
  }
  if (byTier.L1 && !['native-bridge-missing', 'native-bridge-crashed', 'native-bridge-timeout'].every((trigger) =>
    byTier.L1.fallbackTriggers?.includes(trigger),
  )) {
    errors.push('window.degradation.L1: 必须覆盖 native bridge 失败触发');
  }
  if (byTier.L0) {
    for (const trigger of ['reduce-transparency', 'increase-contrast', 'low-power', 'software-rendering', 'os-too-old', 'gpu-blacklist', 'user-preference']) {
      if (!byTier.L0.fallbackTriggers?.includes(trigger)) {
        errors.push(`window.degradation.L0: 缺少触发 ${trigger}`);
      }
    }
  }

  errors.push(...findVisualLiterals(contract, 'windowContract'));
  return errors;
}

// ---------------------------------------------------------------- window fsm

export function checkWindowFsm(fsm, windowSpec, tokens) {
  const errors = [];
  const statuses = ['declared', 'materializing', 'loading', 'ready', 'hidden', 'closing', 'closed', 'failed'];
  const events = [
    'CREATE',
    'MATERIALIZED',
    'MATERIALIZE_FAILED',
    'RENDERER_READY',
    'LOAD_FAILED',
    'HIDE',
    'SHOW',
    'CLOSE_REQUEST',
    'CLOSED',
    'CLOSE_TIMEOUT',
    'CRASH',
    'RETRY',
    'DISMISS',
    'FOCUS_CHANGED',
  ];
  if (JSON.stringify(fsm.WINDOW_STATUSES) !== JSON.stringify(statuses)) {
    errors.push('window-fsm: statuses 与契约不一致');
  }
  if (JSON.stringify(fsm.WINDOW_EVENTS) !== JSON.stringify(events)) {
    errors.push('window-fsm: events 与契约不一致');
  }

  const seen = new Set();
  for (const transition of fsm.WINDOW_TRANSITIONS ?? []) {
    const key = `${transition.from}|${transition.event}`;
    if (seen.has(key)) errors.push(`window-fsm: 转移重复 ${key}`);
    seen.add(key);
    if (!statuses.includes(transition.from)) errors.push(`window-fsm: 未知 from ${transition.from}`);
    if (!statuses.includes(transition.to)) errors.push(`window-fsm: 未知 to ${transition.to}`);
    if (!events.includes(transition.event)) errors.push(`window-fsm: 未知 event ${transition.event}`);
  }

  const outgoing = new Set(fsm.WINDOW_TRANSITIONS.map((transition) => transition.from));
  for (const status of statuses) {
    if (status !== 'closed' && !outgoing.has(status)) errors.push(`window-fsm: ${status} 没有出边`);
  }
  for (const transition of fsm.WINDOW_TRANSITIONS) {
    if (transition.from === 'closed') errors.push('window-fsm: closed 不允许出边');
    if (transition.from === 'declared' && !['CREATE', 'DISMISS'].includes(transition.event)) {
      errors.push(`window-fsm: declared 只允许 CREATE/DISMISS，发现 ${transition.event}`);
    }
    if (transition.event === 'RETRY') {
      if (transition.from !== 'failed') errors.push('window-fsm: RETRY 只能从 failed');
      if (!transition.guard || !transition.guard.includes('retryable')) {
        errors.push('window-fsm: RETRY 必须带 retryable/attempt guard');
      }
    }
    if (['CLOSED', 'CLOSE_TIMEOUT'].includes(transition.event) && transition.from !== 'closing') {
      errors.push(`window-fsm: ${transition.event} 只能从 closing`);
    }
    if (['CLOSED', 'CLOSE_TIMEOUT'].includes(transition.event) && transition.to !== 'closed') {
      errors.push(`window-fsm: ${transition.event} 必须到 closed`);
    }
    if (transition.event === 'CRASH' && transition.from === 'materializing' && transition.to !== 'failed') {
      errors.push('window-fsm: materializing CRASH 必须到 failed');
    }
    if (transition.event === 'CRASH' && transition.from === 'closing' && transition.to !== 'closed') {
      errors.push('window-fsm: closing CRASH 必须到 closed');
    }
    if (transition.event === 'FOCUS_CHANGED' && transition.to !== transition.from) {
      errors.push('window-fsm: FOCUS_CHANGED 是元数据，不得改变状态');
    }
  }
  for (const event of events) {
    if (!fsm.WINDOW_TRANSITIONS.some((transition) => transition.event === event)) {
      errors.push(`window-fsm: event ${event} 没有任何合法转移`);
    }
  }
  if ((fsm.WINDOW_INVARIANTS ?? []).length < 8) errors.push('window-fsm: invariants 少于 8 条');
  if (!fsm.WINDOW_INVARIANTS.some((text) => text.includes('closed 是终态'))) {
    errors.push('window-fsm: 缺少 closed 终态不变量');
  }
  if (JSON.stringify(fsm.GLASS_PRIORITY) !== JSON.stringify(['L0', 'L1', 'L2'])) {
    errors.push('window-fsm: GLASS_PRIORITY 必须是 L0/L1/L2');
  }

  const base = {
    osSupportsGlass: true,
    reduceTransparency: false,
    increaseContrast: false,
    lowPower: false,
    softwareRendering: false,
    gpuBlacklisted: false,
    bridge: 'ready',
  };
  const cases = [
    ['L2', { ...base }],
    ['L0', { ...base, reduceTransparency: true }],
    ['L0', { ...base, osSupportsGlass: false }],
    ['L0', { ...base, lowPower: true }],
    ['L1', { ...base, bridge: 'crashed' }],
    ['L1', { ...base, bridge: 'policy-blocked' }],
    ['L1', { ...base, userPreference: 'L1' }],
  ];
  for (const [expected, signals] of cases) {
    const result = fsm.resolveGlassTier(signals);
    if (result.tier !== expected) {
      errors.push(`window-fsm.resolveGlassTier: 期望 ${expected}，实际 ${result.tier}`);
    }
    if (result.reason !== 'supported' && !(windowSpec.__triggers ?? []).includes(result.reason)) {
      // 由下方统一收集触发集合后校验
    }
  }
  const triggers = new Set(windowSpec.degradation.flatMap((tier) => tier.fallbackTriggers ?? []));
  for (const [, signals] of cases) {
    const result = fsm.resolveGlassTier(signals);
    if (result.reason !== 'supported' && !triggers.has(result.reason)) {
      errors.push(`window-fsm.resolveGlassTier: 返回未登记触发 ${result.reason}`);
    }
    for (const trigger of result.triggers) {
      if (!triggers.has(trigger)) errors.push(`window-fsm.resolveGlassTier: 返回未登记触发 ${trigger}`);
    }
  }
  return errors;
}

// ---------------------------------------------------------------- self test

function clone(value) {
  return structuredClone(value);
}

export function runSelfTest(tokens, flat, schema, contrastContract) {
  const results = [];
  const expectFail = (label, errors) => {
    results.push({ label, ok: errors.length > 0, count: errors.length });
  };

  const badSchema = clone(tokens);
  delete badSchema.meta.contractVersion;
  expectFail('schema 缺必填属性被抓', checkSchema(badSchema, schema));

  const badAlpha = clone(tokens);
  badAlpha.color.glass.fill.light.alpha = 1.5;
  expectFail('非法 alpha 被抓', checkTokenShapes(badAlpha, flattenTokens(badAlpha)));

  const badContrast = clone(tokens);
  badContrast.color.text.primary.light.alpha = 0.2;
  expectFail(
    '低对比度被抓',
    checkContrast(badContrast, flattenTokens(badContrast), contrastContract).errors,
  );

  const badUi = clone(uiContract);
  badUi.components.button.tokenSlots.label = 'ld.color.does.not.exist';
  expectFail('未知 token 引用被抓', checkUiContract(badUi, flat, tokens));

  const badDepth = clone(uiContract);
  badDepth.components.dataCard.glassDepth = 4;
  expectFail('玻璃层级超限被抓', checkUiContract(badDepth, flat, tokens));

  const badWindow = clone(windowContract);
  badWindow.degradation.find((tier) => tier.tier === 'L0').fallbackTriggers =
    badWindow.degradation.find((tier) => tier.tier === 'L0').fallbackTriggers.filter(
      (trigger) => trigger !== 'reduce-transparency',
    );
  expectFail('降级触发缺失被抓', checkWindowContract(badWindow, flat, tokens));

  const badShortcut = clone(windowContract);
  badShortcut.shortcuts.push({ ...badShortcut.shortcuts[0] });
  expectFail('快捷键冲突被抓', checkWindowContract(badShortcut, flat, tokens));

  const badLiteral = clone(windowContract);
  badLiteral.titlebar.height = '#FFFFFF';
  expectFail('视觉字面量被抓', checkWindowContract(badLiteral, flat, tokens));

  const badFsm = {
    WINDOW_STATUSES,
    WINDOW_EVENTS,
    WINDOW_TRANSITIONS: WINDOW_TRANSITIONS.map((transition) =>
      transition.event === 'RETRY' ? { ...transition, guard: undefined } : transition,
    ),
    WINDOW_INVARIANTS,
    GLASS_PRIORITY,
    resolveGlassTier,
  };
  expectFail('FSM 无守卫 RETRY 被抓', checkWindowFsm(badFsm, windowContract, tokens));

  const noPair = clone(contrastContract);
  noPair.pairs = noPair.pairs.filter((pair) => pair.id !== 'text-link-on-fill');
  expectFail('对比度覆盖缺口被抓', checkContrastCoverage(uiContract, tokens, flat, noPair).errors);

  const { files, contractFiles } = buildArtifacts(tokens);
  const driftFiles = { ...files, 'tokens.css': `${files['tokens.css']}\n/* drift */\n` };
  expectFail('生成物漂移被抓', checkArtifacts(driftFiles));
  const driftContracts = { ...contractFiles, 'token-names.ts': `${contractFiles['token-names.ts']}\n// drift\n` };
  expectFail('契约生成物漂移被抓', checkContractArtifacts(driftContracts));

  return results;
}

// ---------------------------------------------------------------- main

function pad(value, length) {
  return String(value).padEnd(length);
}

function printSection(index, total, label, errors, okDetail = '') {
  const status = errors.length === 0 ? colors.green('PASS') : colors.red('FAIL');
  console.log(`[${index}/${total}] ${label} ... ${status}${okDetail ? ` ${colors.dim(okDetail)}` : ''}`);
  for (const error of errors) console.log(`  ${colors.red('-')} ${error}`);
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const tokens = loadTokens();
  const flat = flattenTokens(tokens);
  const schema = JSON.parse(readFileSync(join(ROOT, 'contracts', 'tokens.schema.json'), 'utf8'));
  const contrastContract = JSON.parse(readFileSync(join(ROOT, 'contracts', 'contrast.contract.json'), 'utf8'));
  const { entries, files, contractFiles } = buildArtifacts(tokens);

  let failed = 0;
  const sections = [];

  const schemaErrors = checkSchema(tokens, schema);
  sections.push(['tokens.schema.json', schemaErrors, `${entries.length} tokens`]);

  const shapeErrors = checkTokenShapes(tokens, flat);
  sections.push(['token 形状/命名/单位', shapeErrors, `${flat.size} tokens`]);

  const scaleErrors = checkScales(tokens);
  sections.push(['尺度单调性与阈值', scaleErrors, 'space/radius/type/motion/layer']);

  const driftErrors = [...checkArtifacts(files), ...checkContractArtifacts(contractFiles)];
  sections.push(['生成物漂移（tokens.css/ts/native + contracts/generated）', driftErrors, 'node scripts/build-tokens.mjs']);

  const contrast = checkContrast(tokens, flat, contrastContract);
  sections.push(['半透明对比度门禁', contrast.errors, `${contrast.rows.length} pairs × ${contrastContract.wallpapers.length} wallpapers × 2 themes`]);

  const coverage = checkContrastCoverage(uiContract, tokens, flat, contrastContract);
  sections.push(['对比度覆盖（token ↔ pair ↔ slot）', coverage.errors, `${coverage.required} required / ${coverage.exempt} exempt`]);

  const uiErrors = checkUiContract(uiContract, flat, tokens);
  sections.push(['UI 组件契约', uiErrors, `${Object.keys(uiContract.components).length} components`]);

  const windowErrors = checkWindowContract(windowContract, flat, tokens);
  sections.push(['窗口/降级契约', windowErrors, `${windowContract.roles ? Object.keys(windowContract.roles).length : 0} roles`]);

  const fsmErrors = checkWindowFsm(
    { WINDOW_STATUSES, WINDOW_EVENTS, WINDOW_TRANSITIONS, WINDOW_INVARIANTS, GLASS_PRIORITY, resolveGlassTier },
    windowContract,
    tokens,
  );
  sections.push(['窗口状态机（FSM/玻璃解析）', fsmErrors, `${WINDOW_TRANSITIONS.length} transitions`]);

  const selfTest = args.has('--no-self-test') ? [] : runSelfTest(tokens, flat, schema, contrastContract);
  const selfTestErrors = selfTest.filter((result) => !result.ok).map(
    (result) => `自检未拦截: ${result.label}`,
  );
  sections.push(['变异自检', selfTestErrors, `${selfTest.filter((r) => r.ok).length}/${selfTest.length} mutations blocked`]);

  const total = sections.length;
  sections.forEach(([label, errors, detail], index) => {
    if (errors.length > 0) failed += 1;
    printSection(index + 1, total, label, errors, detail);
  });

  console.log('');
  console.log('── 对比度明细（最差壁纸） ─────────────────────────────');
  console.log(
    `${pad('pair', 28)}${pad('use', 9)}${pad('light', 8)}${pad('dark', 8)}${pad('min', 6)}结果`,
  );
  for (const row of contrast.rows) {
    const status = row.ok ? colors.green('PASS') : colors.red('FAIL');
    console.log(
      `${pad(row.id, 28)}${pad(row.use, 9)}${pad(row.light, 8)}${pad(row.dark, 8)}${pad(row.threshold, 6)}${status}`,
    );
  }

  console.log('');
  console.log('── 覆盖摘要 ───────────────────────────────────────');
  console.log(`tokens: ${flat.size} | components: ${Object.keys(uiContract.components).length} | roles: ${Object.keys(windowContract.roles).length} | shortcuts: ${windowContract.shortcuts.length}`);
  console.log(`light/dark: ${tokens.meta.themes.join(' / ')} | contractVersion: ${tokens.meta.contractVersion}`);

  if (failed > 0) {
    console.log('');
    console.log(colors.red(`CONTRACT VALIDATION FAILED (${failed} section(s))`));
    process.exitCode = 1;
    return;
  }

  console.log('');
  console.log(colors.green(`CONTRACT VALIDATION PASS — ${entries.length} tokens, ${contrast.rows.length} contrast pairs, ${selfTest.length}/${selfTest.length} mutations blocked`));
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error(colors.red(error.stack ?? error.message));
    process.exitCode = 1;
  });
}
