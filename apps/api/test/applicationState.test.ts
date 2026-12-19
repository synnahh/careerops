import { describe, expect, it } from 'vitest';
import { APPLICATION_STATES, TERMINAL_STATES, canTransition } from '../src/applicationState.js';

describe('application state machine', () => {
  it('allows forward skips and the one backward step', () => {
    expect(canTransition('DISCOVERED', 'REVIEWING')).toBe(true);
    expect(canTransition('READY_FOR_REVIEW', 'PREPARING')).toBe(true);
  });

  it('blocks other backward moves and skipping the review checkpoint', () => {
    expect(canTransition('SUBMITTED', 'PREPARING')).toBe(false);
    expect(canTransition('PREPARING', 'SUBMITTED')).toBe(false);
  });

  it('has no exits from terminal states', () => {
    for (const t of TERMINAL_STATES) {
      for (const s of APPLICATION_STATES) expect(canTransition(t, s)).toBe(false);
    }
  });
});
