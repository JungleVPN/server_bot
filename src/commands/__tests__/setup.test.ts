import { describe, expect, it, vi } from 'vitest';

vi.mock('../../setup/state.js', () => ({
  getSession: vi.fn(),
  startSession: vi.fn(),
  clearSession: vi.fn(),
}));

vi.mock('../../setup/wizard.js', () => ({
  enterWizard: vi.fn(),
}));

vi.mock('../../config.js', () => ({
  config: { adminIds: [] },
}));

import { registerSetupCommand } from '../setup.js';

type Handler = (ctx: unknown) => unknown;

function fakeBot() {
  const handlers = new Map<string, Handler>();
  return {
    handlers,
    command: (name: string, handler: Handler) => {
      handlers.set(name, handler);
    },
  };
}

describe('setup command', () => {
  it('registers the wizard under /full and the abort under /cancel', () => {
    const bot = fakeBot();

    registerSetupCommand(bot as never);

    expect([...bot.handlers.keys()]).toEqual(['full', 'cancel']);
  });
});
