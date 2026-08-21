import { beforeEach, describe, expect, it } from 'vitest';
import { hasJungleSetupRun, markJungleSetupRun } from '../state.js';

describe('jungle setup memory', () => {
  beforeEach(() => {
    // no explicit reset API exists; use a fresh host per test to avoid cross-test bleed
  });

  it('reports jungle setup as not run for a host that has never been marked', () => {
    expect(hasJungleSetupRun('1.2.3.4-unmarked')).toBe(false);
  });

  it('reports jungle setup as run after it has been marked', () => {
    markJungleSetupRun('1.2.3.4-marked');

    expect(hasJungleSetupRun('1.2.3.4-marked')).toBe(true);
  });

  it('tracks hosts independently', () => {
    markJungleSetupRun('host-a');

    expect(hasJungleSetupRun('host-a')).toBe(true);
    expect(hasJungleSetupRun('host-b')).toBe(false);
  });
});
