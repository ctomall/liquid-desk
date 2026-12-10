// sRGB 颜色工具：解析、alpha 合成、WCAG 相对亮度与对比度。
// 合成在 0-255 的 sRGB 数值空间进行（与浏览器 rgba 叠加一致），
// 对比度使用 WCAG 2.x 相对亮度公式。

const HEX_RE = /^#([0-9a-fA-F]{6})$/;

export function parseHex(hex) {
  const match = HEX_RE.exec(hex);
  if (!match) throw new Error(`invalid hex color: ${hex}`);
  const value = parseInt(match[1], 16);
  return {
    r: (value >> 16) & 0xff,
    g: (value >> 8) & 0xff,
    b: value & 0xff,
  };
}

export function parseColor(value, context = 'color') {
  if (!value || typeof value !== 'object') throw new Error(`${context}: 必须是 {hex, alpha}`);
  if (typeof value.hex !== 'string' || !HEX_RE.test(value.hex)) {
    throw new Error(`${context}: 非法 hex ${value.hex}`);
  }
  const alpha = value.alpha ?? 1;
  if (typeof alpha !== 'number' || alpha < 0 || alpha > 1) {
    throw new Error(`${context}: alpha 必须在 0..1`);
  }
  return { ...parseHex(value.hex), a: alpha };
}

// top over bottom；bottom 是 {r,g,b}（不透明）
export function composite(top, bottom) {
  const a = top.a ?? 1;
  return {
    r: Math.round(top.r * a + bottom.r * (1 - a)),
    g: Math.round(top.g * a + bottom.g * (1 - a)),
    b: Math.round(top.b * a + bottom.b * (1 - a)),
  };
}

function channelLuminance(channel) {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance({ r, g, b }) {
  return (
    0.2126 * channelLuminance(r) +
    0.7152 * channelLuminance(g) +
    0.0722 * channelLuminance(b)
  );
}

export function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

// 对一组自底向上的颜色与给定壁纸求最终表面颜色。
export function composeStack(stack, wallpaper) {
  return stack.reduce((bottom, layer) => composite(layer, bottom), wallpaper);
}

export function toCssRgba(color) {
  const alpha = color.a ?? 1;
  const alphaText = Number.isInteger(alpha) ? alpha.toFixed(1) : String(Math.round(alpha * 1000) / 1000);
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${alphaText})`;
}

export function contrastRatioValues(a, b) {
  return Math.round(contrastRatio(a, b) * 100) / 100;
}
