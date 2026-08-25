import type { Bot, Context } from 'grammy';

export function registerRemnaCommand(bot: Bot<Context>): void {
  bot.command('remna', async (ctx) => {
    await ctx.reply('🚧 /remna is not available yet. Use /full to run the complete setup.');
  });
}
