import { Bot } from 'grammy';
import { config } from './config.js';
import { loggerMiddleware } from './middlewares/logger.js';
import { registerCommands } from './commands/index.js';

export function createBot(): Bot {
  const bot = new Bot(config.botToken);

  bot.use(loggerMiddleware);
  registerCommands(bot);

  bot.catch((err) => {
    console.error('Bot error:', err);
  });

  return bot;
}
