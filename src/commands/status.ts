import type { Bot, Context } from 'grammy';

export function registerStatusCommand(bot: Bot<Context>): void {
  bot.command('status', (ctx) => {
    const uptime = Math.floor(process.uptime());
    return ctx.reply(`Bot is running.\nUptime: ${uptime}s`);
  });
}
