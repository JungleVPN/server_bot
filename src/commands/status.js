export function registerStatusCommand(bot) {
  bot.command('status', (ctx) => {
    const uptime = Math.floor(process.uptime());
    return ctx.reply(`Bot is running.\nUptime: ${uptime}s`);
  });
}
