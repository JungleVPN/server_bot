import type { Bot, Context } from 'grammy';

export function registerHelpCommand(bot: Bot<Context>): void {
  bot.command('help', (ctx) => {
    return ctx.reply(
      'Available commands:\n\n' +
        '/start  — Welcome message\n' +
        '/help   — Show this help\n' +
        '/status — Bot status\n' +
        '/full   — Run the full server setup wizard\n' +
        '/remna  — Configure the Remnawave panel only (no server work)\n' +
        '/server — Set up the server only (no panel changes)\n' +
        '/cancel — Cancel the running command\n' +
        '/config — View and update bot configuration',
    );
  });
}
