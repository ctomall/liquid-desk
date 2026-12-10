import assert from 'node:assert/strict';
import test from 'node:test';
import { createWindowMachine } from '../src/window-runtime.mjs';

test('window FSM: create → materialize → loading → ready', () => {
  const machine = createWindowMachine();
  assert.equal(machine.dispatch('CREATE').to, 'materializing');
  assert.equal(machine.dispatch('MATERIALIZED').to, 'loading');
  assert.equal(machine.dispatch('RENDERER_READY').to, 'ready');
  assert.equal(machine.status, 'ready');
});

test('window FSM: invalid event is rejected and status does not change', () => {
  const machine = createWindowMachine('ready');
  const result = machine.dispatch('CREATE');
  assert.equal(result.ok, false);
  assert.equal(result.code, 'LD-WIN-10-004');
  assert.equal(machine.status, 'ready');
});

test('window FSM: hide/show revisions increase and preserve invariants', () => {
  const machine = createWindowMachine('ready');
  const hidden = machine.dispatch('HIDE');
  assert.equal(hidden.to, 'hidden');
  assert.equal(hidden.revision, 1);
  const shown = machine.dispatch('SHOW');
  assert.equal(shown.to, 'ready');
  assert.equal(shown.revision, 2);
});

test('window FSM: close path reaches closed; retry guard is enforced', () => {
  const machine = createWindowMachine('ready');
  assert.equal(machine.dispatch('CLOSE_REQUEST').to, 'closing');
  assert.equal(machine.dispatch('CLOSED').to, 'closed');
  const failed = createWindowMachine('failed');
  assert.equal(failed.dispatch('RETRY', { retryable: false, attempt: 0, maxRetries: 3 }).ok, false);
  assert.equal(failed.dispatch('RETRY', { retryable: true, attempt: 3, maxRetries: 3 }).ok, false);
  assert.equal(failed.dispatch('RETRY', { retryable: true, attempt: 1, maxRetries: 3 }).to, 'materializing');
});
