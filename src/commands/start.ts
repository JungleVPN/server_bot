import type { Bot, Context } from 'grammy';

export function registerStartCommand(bot: Bot<Context>): void {
  bot.command('start', (ctx) => {
    const name = ctx.from?.first_name ?? 'there';
    return ctx.reply(
      `👋 Hello, ${name}!\n\n` +
        `I'm the JungleVPN Server Bot. I help automate server and Remnawave Node setup.\n\n` +
        `Use /help to see available commands.`,
    );
  });
}
