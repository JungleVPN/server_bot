import { describe, expect, it, vi } from 'vitest';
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

describe('remna command', () => {
  it('registers under /remna', () => {
    const bot = fakeBot();

    registerRemnaCommand(bot as never);

    expect(bot.handlers.has('remna')).toBe(true);
  });

  it('tells the user the command is not implemented yet', async () => {
    const bot = fakeBot();
    const reply = vi.fn();

    registerRemnaCommand(bot as never);
    await bot.handlers.get('remna')?.({ from: { id: 1 }, reply });

    expect(reply).toHaveBeenCalledWith(expect.stringContaining('not available yet'));
  });
});
