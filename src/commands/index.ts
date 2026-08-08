import type { Bot, Context } from 'grammy';
import { registerStartCommand } from './start.js';
import { registerHelpCommand } from './help.js';
import { registerStatusCommand } from './status.js';

export function registerCommands(bot: Bot<Context>): void {
  registerStartCommand(bot);
  registerHelpCommand(bot);
  registerStatusCommand(bot);
}
