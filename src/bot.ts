import { Bot } from 'grammy';
import { clearTokenInput, isAwaitingToken, setPanelApiToken } from './bot-config/store.js';
import { registerCommands } from './commands/index.js';
import { config } from './config.js';
import { loggerMiddleware } from './middlewares/logger.js';
import { getSession } from './setup/state.js';
import { handleWizardCallback, handleWizardText } from './setup/wizard.js';

export function createBot(): Bot {
  const bot = new Bot(config.botToken);

  bot.use(loggerMiddleware);
  registerCommands(bot);

  bot.on('message:text', async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    if (isAwaitingToken(userId)) {
      const token = ctx.message.text.trim();
      clearTokenInput(userId);
      setPanelApiToken(token);
      await ctx.reply('✅ API token saved.');
      return;
    }

    if (getSession(userId)) {
      await handleWizardText(ctx);
    }
  });

  bot.on('callback_query:data', async (ctx) => {
    const { data } = ctx.callbackQuery;
    if (data.startsWith('wz:')) {
      await handleWizardCallback(ctx, data);
    } else {
      await ctx.answerCallbackQuery();
    }
  });

  bot.catch(async (err) => {
    console.error('Bot error:', err);
    try {
      await err.ctx.reply('❌ An unexpected error occurred. Check the server logs.');
    } catch {
      // ignore secondary send failure
    }
  });

  return bot;
}
