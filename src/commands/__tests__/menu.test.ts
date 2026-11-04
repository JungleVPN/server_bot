import { describe, expect, it, vi } from 'vitest';
import { commandMenu, setCommandMenu } from '../menu.js';

describe('command menu', () => {
  it('lists the commands shown in the Telegram input menu', () => {
    expect(commandMenu.map((entry) => entry.command)).toEqual([
      'full',
      'remna',
      'server',
      'cancel',
      'config',
    ]);
  });

  it('gives every command a non-empty description', () => {
    for (const entry of commandMenu) {
      expect(entry.description.length).toBeGreaterThan(0);
    }
  });

  it('publishes the menu to Telegram', async () => {
    const setMyCommands = vi.fn().mockResolvedValue(true);

    await setCommandMenu({ api: { setMyCommands } } as never);

    expect(setMyCommands).toHaveBeenCalledWith([...commandMenu]);
  });
});
