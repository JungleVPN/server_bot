import { registerStartCommand } from './start.js';
import { registerHelpCommand } from './help.js';
import { registerStatusCommand } from './status.js';

export function registerCommands(bot) {
  registerStartCommand(bot);
  registerHelpCommand(bot);
  registerStatusCommand(bot);
}
