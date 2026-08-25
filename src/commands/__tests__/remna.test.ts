import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../setup/state.js', () => ({
  getSession: vi.fn(),
  startSession: vi.fn(),
}));

vi.mock('../../setup/wizard.js', () => ({
  enterRemnaWizard: vi.fn(),
}));

vi.mock('../../config.js', () => ({
  config: { adminIds: [] },
}));

import { config } from '../../config.js';
import { getSession, startSession } from '../../setup/state.js';
import { enterRemnaWizard } from '../../setup/wizard.js';
import { registerRemnaCommand } from '../remna.js';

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

function runRemna(ctx: unknown) {
  const bot = fakeBot();
  registerRemnaCommand(bot as never);
  return bot.handlers.get('remna')?.(ctx);
}

const USER_ID = 7;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('remna command', () => {
  it('starts a panel-only session and enters the wizard', async () => {
    vi.mocked(getSession).mockReturnValue(undefined);
    const ctx = { from: { id: USER_ID }, reply: vi.fn() };

    await runRemna(ctx);

    expect(startSession).toHaveBeenCalledWith(USER_ID, 'remna');
    expect(enterRemnaWizard).toHaveBeenCalledWith(ctx);
  });

  it('refuses to start when another session is already running', async () => {
    vi.mocked(getSession).mockReturnValue({
      mode: 'full',
      step: 'ssh_host',
      config: { hosts: [], squads: [] },
    });
    const reply = vi.fn();

    await runRemna({ from: { id: USER_ID }, reply });

    expect(startSession).not.toHaveBeenCalled();
    expect(reply).toHaveBeenCalledWith(expect.stringContaining('/cancel'));
  });

  it('rejects users who are not admins', async () => {
    vi.mocked(config).adminIds = [999];
    vi.mocked(getSession).mockReturnValue(undefined);
    const reply = vi.fn();

    await runRemna({ from: { id: USER_ID }, reply });

    expect(startSession).not.toHaveBeenCalled();
    expect(reply).toHaveBeenCalledWith(expect.stringContaining('not authorized'));
    vi.mocked(config).adminIds = [];
  });
});
