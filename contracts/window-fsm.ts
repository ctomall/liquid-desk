// LiquidDesk 窗口状态机契约（v0.2.0）
// 与 window-contract.ts 的 lifecycle 元数据互补：本文件是“可执行”的转移表与守卫。
// 运行时 reducer 必须由本表生成为纯函数；CI 校验表本身，P2 用单测覆盖全矩阵。
// 校验：node scripts/validate-contracts.mjs

import type {
  DegradationTrigger,
  GlassCapability,
  GlassTier,
  WindowEventType,
  WindowStatus,
} from './window-contract';

export interface WindowTransition {
  readonly from: WindowStatus;
  readonly event: WindowEventType;
  readonly to: WindowStatus;
  readonly guard?: string;
  readonly effects?: readonly string[];
}

export const WINDOW_STATUSES = [
  'declared',
  'materializing',
  'loading',
  'ready',
  'hidden',
  'closing',
  'closed',
  'failed',
] as const;

export const WINDOW_EVENTS = [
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
] as const;

// 未列出的 (status, event) 组合一律非法：状态不变，返回 LD-WIN-10-004。
export const WINDOW_TRANSITIONS: readonly WindowTransition[] = [
  { from: 'declared', event: 'CREATE', to: 'materializing', effects: ['materialize'] },
  { from: 'declared', event: 'DISMISS', to: 'closed' },

  { from: 'materializing', event: 'MATERIALIZED', to: 'loading', effects: ['load'] },
  { from: 'materializing', event: 'MATERIALIZE_FAILED', to: 'failed', effects: ['broadcast'] },
  { from: 'materializing', event: 'CLOSE_REQUEST', to: 'closing', effects: ['close:force'] },
  { from: 'materializing', event: 'CRASH', to: 'failed', effects: ['broadcast'] },
  { from: 'materializing', event: 'DISMISS', to: 'closed', effects: ['destroy'] },
  { from: 'materializing', event: 'FOCUS_CHANGED', to: 'materializing' },

  { from: 'loading', event: 'RENDERER_READY', to: 'ready', effects: ['show', 'focus'] },
  { from: 'loading', event: 'LOAD_FAILED', to: 'failed', effects: ['broadcast'] },
  { from: 'loading', event: 'CLOSE_REQUEST', to: 'closing', effects: ['close:force'] },
  { from: 'loading', event: 'CRASH', to: 'failed', effects: ['broadcast'] },
  { from: 'loading', event: 'DISMISS', to: 'closed', effects: ['destroy'] },
  { from: 'loading', event: 'FOCUS_CHANGED', to: 'loading' },

  { from: 'ready', event: 'HIDE', to: 'hidden', effects: ['hide', 'persist-session'] },
  { from: 'ready', event: 'SHOW', to: 'ready', effects: ['show'] },
  { from: 'ready', event: 'CLOSE_REQUEST', to: 'closing', effects: ['close'] },
  { from: 'ready', event: 'CRASH', to: 'failed', effects: ['broadcast'] },
  { from: 'ready', event: 'FOCUS_CHANGED', to: 'ready' },

  { from: 'hidden', event: 'SHOW', to: 'ready', effects: ['show', 'focus'] },
  { from: 'hidden', event: 'HIDE', to: 'hidden', effects: ['hide'] },
  { from: 'hidden', event: 'CLOSE_REQUEST', to: 'closing', effects: ['close'] },
  { from: 'hidden', event: 'CRASH', to: 'failed', effects: ['broadcast'] },
  { from: 'hidden', event: 'FOCUS_CHANGED', to: 'hidden' },

  { from: 'closing', event: 'CLOSED', to: 'closed', effects: ['persist-session', 'destroy'] },
  { from: 'closing', event: 'CLOSE_TIMEOUT', to: 'closed', effects: ['close:force', 'destroy'] },
  { from: 'closing', event: 'CRASH', to: 'closed', effects: ['destroy'] },
  { from: 'closing', event: 'FOCUS_CHANGED', to: 'closing' },

  { from: 'failed', event: 'RETRY', to: 'materializing', guard: 'retryable && attempt < maxRetries', effects: ['materialize'] },
  { from: 'failed', event: 'DISMISS', to: 'closed', effects: ['destroy'] },
  { from: 'failed', event: 'CLOSE_REQUEST', to: 'closing', effects: ['close:force'] },
  { from: 'failed', event: 'FOCUS_CHANGED', to: 'failed' },
] as const;

export const WINDOW_INVARIANTS = [
  'closed 是终态；任何事件都不改变它，资源释放必须幂等',
  '没有 RENDERER_READY 不得进入 ready；只有 ready 可可见',
  'failed 必须携带 ErrorEnvelope 与 retryable；retryable=false 时只允许 DISMISS/CLOSE_REQUEST',
  'RETRY 仅在 failed 且 retryable && attempt < maxRetries 时合法',
  'materializing/loading 收到 CLOSE_REQUEST 时必须强制销毁，并忽略迟到的 MATERIALIZED/RENDERER_READY',
  '同一 singleton spec 在任一时刻最多一个非 closed 实例',
  '焦点/z-order 是元数据，不是生命周期状态',
  '每次状态变化递增 revision；广播与持久化都带 revision，消费方拒绝旧 revision',
  '焦点事件在 closed 之外的所有状态合法，但不改变状态',
] as const;

export interface GlassSignals {
  readonly osSupportsGlass: boolean;
  readonly reduceTransparency: boolean;
  readonly increaseContrast: boolean;
  readonly lowPower: boolean;
  readonly softwareRendering: boolean;
  readonly gpuBlacklisted: boolean;
  readonly bridge: 'ready' | 'missing' | 'crashed' | 'timeout' | 'policy-blocked';
  readonly userPreference?: GlassTier;
}

// 优先级：L0（可读性/无障碍优先）> L1（系统兼容兜底）> L2（真材质）。
// 返回的 triggers 是“为什么不是 L2”的可解释列表；UI 只展示 userMessage，不展示原始错误。
export function resolveGlassTier(signals: GlassSignals): GlassCapability {
  const l0Triggers: DegradationTrigger[] = [];
  if (!signals.osSupportsGlass) l0Triggers.push('os-too-old');
  if (signals.reduceTransparency) l0Triggers.push('reduce-transparency');
  if (signals.increaseContrast) l0Triggers.push('increase-contrast');
  if (signals.lowPower) l0Triggers.push('low-power');
  if (signals.softwareRendering) l0Triggers.push('software-rendering');
  if (signals.gpuBlacklisted) l0Triggers.push('gpu-blacklist');
  if (signals.userPreference === 'L0') l0Triggers.push('user-preference');

  if (l0Triggers.length > 0) {
    return { tier: 'L0', reason: l0Triggers[0], triggers: l0Triggers };
  }

  if (signals.userPreference === 'L1') {
    return { tier: 'L1', reason: 'user-preference', triggers: ['user-preference'] };
  }

  if (signals.bridge === 'ready') {
    return { tier: 'L2', reason: 'supported', triggers: [] };
  }

  const bridgeTrigger: DegradationTrigger =
    signals.bridge === 'crashed'
      ? 'native-bridge-crashed'
      : signals.bridge === 'timeout'
        ? 'native-bridge-timeout'
        : signals.bridge === 'policy-blocked'
          ? 'policy-disallows-native'
          : 'native-bridge-missing';

  return { tier: 'L1', reason: bridgeTrigger, triggers: [bridgeTrigger] };
}

export const GLASS_PRIORITY: readonly GlassTier[] = ['L0', 'L1', 'L2'];
