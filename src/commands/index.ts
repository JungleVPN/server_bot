import type { Bot, Context } from 'grammy';
import { registerHelpCommand } from './help.js';
import { registerStartCommand } from './start.js';
import { registerStatusCommand } from './status.js';

export function registerCommands(bot: Bot<Context>): void {
  registerStartCommand(bot);
  registerHelpCommand(bot);
  registerStatusCommand(bot);
}
