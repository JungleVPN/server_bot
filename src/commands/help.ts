import type { Bot, Context } from 'grammy';

export function registerHelpCommand(bot: Bot<Context>): void {
  bot.command('help', (ctx) => {
    return ctx.reply(
      `Available commands:\n\n` +
        `/start  — Welcome message\n` +
        `/help   — Show this help\n` +
        `/status — Bot status`,
    );
  });
}
