import type { Bot, Context } from 'grammy';
import { registerConfigCommand } from './config.js';
import { registerHelpCommand } from './help.js';
import { registerRemnaCommand } from './remna.js';
import { registerServerCommand } from './server.js';
import { registerSetupCommand } from './setup.js';
import { registerStartCommand } from './start.js';
import { registerStatusCommand } from './status.js';

export function registerCommands(bot: Bot<Context>): void {
  registerStartCommand(bot);
  registerHelpCommand(bot);
  registerStatusCommand(bot);
  registerSetupCommand(bot);
  registerConfigCommand(bot);
  registerRemnaCommand(bot);
  registerServerCommand(bot);
}
