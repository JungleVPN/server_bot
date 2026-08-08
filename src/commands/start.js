export function registerStartCommand(bot) {
  bot.command('start', (ctx) => {
    const name = ctx.from?.first_name ?? 'there';
    return ctx.reply(
      `👋 Hello, ${name}!\n\n` +
      `I'm the JungleVPN Server Bot. I help automate server and Remnawave Node setup.\n\n` +
      `Use /help to see available commands.`
    );
  });
}
