import { describe, expect, it } from 'vitest';
import { clearConfirmProgress, isPhaseComplete, markPhaseComplete } from '../state.js';

describe('confirm progress tracking', () => {
  it('reports a phase as not complete for a user who has none recorded', () => {
    expect(isPhaseComplete(111, 'dns')).toBe(false);
  });

  it('reports a phase as complete after it has been marked', () => {
    markPhaseComplete(222, 'panel');

    expect(isPhaseComplete(222, 'panel')).toBe(true);
  });

  it('tracks phases independently per user', () => {
    markPhaseComplete(333, 'sshKey');

    expect(isPhaseComplete(333, 'sshKey')).toBe(true);
    expect(isPhaseComplete(444, 'sshKey')).toBe(false);
  });

  it('tracks phases independently per phase for the same user', () => {
    markPhaseComplete(555, 'node');

    expect(isPhaseComplete(555, 'node')).toBe(true);
    expect(isPhaseComplete(555, 'selfsteal')).toBe(false);
  });

  it('keeps previously marked phases when marking another phase', () => {
    markPhaseComplete(777, 'dns');
    markPhaseComplete(777, 'panel');

    expect(isPhaseComplete(777, 'dns')).toBe(true);
    expect(isPhaseComplete(777, 'panel')).toBe(true);
  });

  it('clears all recorded progress for a user', () => {
    markPhaseComplete(666, 'dns');
    markPhaseComplete(666, 'panel');

    clearConfirmProgress(666);

    expect(isPhaseComplete(666, 'dns')).toBe(false);
    expect(isPhaseComplete(666, 'panel')).toBe(false);
  });
});
