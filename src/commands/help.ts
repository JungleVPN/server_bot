import { Bot } from 'grammy';

export function registerHelpCommand(bot: Bot): void {
  bot.command('help', (ctx) => {
    return ctx.reply(
      `Available commands:\n\n` +
      `/start  — Welcome message\n` +
      `/help   — Show this help\n` +
      `/status — Bot status`
    );
  });
}
