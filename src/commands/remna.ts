import type { Bot, Context } from 'grammy';
import { config } from '../config.js';
import { getSession, startSession } from '../setup/state.js';
import { enterRemnaWizard } from '../setup/wizard.js';

export function registerRemnaCommand(bot: Bot<Context>): void {
  bot.command('remna', async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    if (config.adminIds.length > 0 && !config.adminIds.includes(userId)) {
      await ctx.reply('❌ You are not authorized to use the setup wizard.');
      return;
    }

    if (getSession(userId)) {
      await ctx.reply(
        '⚠️ A setup session is already in progress.\n\nContinue answering, or send /cancel to abort.',
      );
      return;
    }

    startSession(userId, 'remna');

    await ctx.reply(
      '🌐 <b>Remnawave Setup</b>\n\n' +
        'This configures the Remnawave panel only — no SSH connection and no server installation.\n\n' +
        '<b>Sections:</b>\n' +
        '  1. Node\n' +
        '  2. Config Profile\n' +
        '  3. Hosts\n\n' +
        'Send /cancel at any time to abort.\n',
      { parse_mode: 'HTML' },
    );

    await enterRemnaWizard(ctx);
  });
}
