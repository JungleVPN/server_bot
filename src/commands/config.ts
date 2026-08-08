import { type Bot, type Context, InlineKeyboard } from 'grammy';
import { getBotConfig, startTokenInput } from '../bot-config/store.js';
import { config } from '../config.js';

function mask(s: string | undefined): string {
  if (!s) return '<i>not set</i>';
  return '•'.repeat(Math.min(s.length, 8));
}

function buildConfigText(): string {
  const bc = getBotConfig();
  return (
    '<b>⚙️ Bot Configuration</b>\n\n' +
    '<b>SSH defaults</b>\n' +
    `  Port: <code>${bc.ssh.port}</code>\n` +
    `  Username: <code>${bc.ssh.username}</code>\n\n` +
    '<b>Remnawave Panel</b>\n' +
    `  URL: <code>${bc.panel.url}</code>\n` +
    `  API Token: <code>${mask(bc.panel.apiToken)}</code>\n\n` +
    '<b>Node defaults</b>\n' +
    `  Port: <code>${bc.node.port}</code>\n`
  );
}

export function registerConfigCommand(bot: Bot<Context>): void {
  bot.command('config', async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    if (config.adminIds.length > 0 && !config.adminIds.includes(userId)) {
      await ctx.reply('❌ Not authorized.');
      return;
    }

    const kb = new InlineKeyboard().text('🔑 Set API token', 'cfg:set_token');
    await ctx.reply(buildConfigText(), { parse_mode: 'HTML', reply_markup: kb });
  });

  bot.callbackQuery('cfg:set_token', async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    if (config.adminIds.length > 0 && !config.adminIds.includes(userId)) {
      await ctx.answerCallbackQuery('Not authorized.');
      return;
    }

    await ctx.answerCallbackQuery();
    startTokenInput(userId);
    await ctx.reply('🔑 Enter the new Remnawave API token:');
  });
}
