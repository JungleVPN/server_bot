import type { Bot, Context } from 'grammy';
import type { BotCommand } from 'grammy/types';

export const commandMenu: readonly BotCommand[] = [
  { command: 'full', description: 'Run the full server setup wizard' },
  { command: 'remna', description: 'Remnawave-only setup' },
  { command: 'server', description: 'Server-only setup (no panel changes)' },
  { command: 'cancel', description: 'Cancel the running command' },
  { command: 'config', description: 'View the current bot configuration' },
];

export async function setCommandMenu(bot: Bot<Context>): Promise<void> {
  await bot.api.setMyCommands([...commandMenu]);
}
