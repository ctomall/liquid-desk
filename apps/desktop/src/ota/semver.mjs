// 零依赖 semver：解析、比较、OS 版本比较。
// 仅支持 OTA 需要的子集：major.minor.patch、可选 prerelease、可选 build。
const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

export function parseSemver(input) {
  if (typeof input !== 'string') throw new TypeError('version must be a string');
  const match = SEMVER_RE.exec(input.trim());
  if (!match) throw new Error(`invalid semver: ${input}`);
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split('.') : [],
  };
}

function compareIdentifier(a, b) {
  const aNum = /^\d+$/.test(a);
  const bNum = /^\d+$/.test(b);
  if (aNum && bNum) return Number(a) - Number(b);
  if (aNum) return -1; // numeric identifiers have lower precedence
  if (bNum) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareSemver(a, b) {
  const left = parseSemver(a);
  const right = parseSemver(b);
  for (const key of ['major', 'minor', 'patch']) {
    if (left[key] !== right[key]) return left[key] - right[key];
  }
  if (left.prerelease.length === 0 && right.prerelease.length === 0) return 0;
  if (left.prerelease.length === 0) return 1; // stable > prerelease
  if (right.prerelease.length === 0) return -1;
  const length = Math.max(left.prerelease.length, right.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    const l = left.prerelease[index];
    const r = right.prerelease[index];
    if (l === undefined) return -1;
    if (r === undefined) return 1;
    const diff = compareIdentifier(l, r);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function isNewer(candidate, current) {
  return compareSemver(candidate, current) > 0;
}

export function normalizeOsVersion(input) {
  if (typeof input !== 'string' || !/^\d+(?:\.\d+){0,2}$/.test(input.trim())) {
    throw new Error(`invalid OS version: ${input}`);
  }
  const [major, minor = '0', patch = '0'] = input.trim().split('.');
  return `${Number(major)}.${Number(minor)}.${Number(patch)}`;
}

export function compareOsVersion(a, b) {
  return compareSemver(normalizeOsVersion(a), normalizeOsVersion(b));
}
