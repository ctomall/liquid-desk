// 由 contracts/window-fsm.ts 的 WINDOW_TRANSITIONS 驱动，不复制转移表。
import { WINDOW_TRANSITIONS } from './generated/window-fsm.mjs';

export function createWindowMachine(initial = 'declared') {
  let status = initial;
  let revision = 0;
  return {
    get status() { return status; },
    get revision() { return revision; },
    dispatch(event, context = {}) {
      const transition = WINDOW_TRANSITIONS.find((item) => item.from === status && item.event === event);
      if (!transition) return { ok: false, code: 'LD-WIN-10-004', from: status, event, revision };
      if (event === 'RETRY' && !(context.retryable && context.attempt < context.maxRetries)) {
        return { ok: false, code: 'LD-WIN-10-005', from: status, event, revision };
      }
      const from = status;
      status = transition.to;
      revision += 1;
      return { ok: true, from, to: transition.to, effects: transition.effects ?? [], revision };
    },
  };
}
