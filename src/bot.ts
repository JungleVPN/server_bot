import { Bot } from 'grammy';
import { registerCommands } from './commands/index.js';
import { config } from './config.js';
import { loggerMiddleware } from './middlewares/logger.js';

export function createBot(): Bot {
  const bot = new Bot(config.botToken);

  bot.use(loggerMiddleware);
  registerCommands(bot);

  bot.catch((err) => {
    console.error('Bot error:', err);
  });

  return bot;
}
