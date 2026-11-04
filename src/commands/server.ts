import type { Bot, Context } from 'grammy';
import { config } from '../config.js';
import { getSession, startSession } from '../setup/state.js';
import { enterServerWizard } from '../setup/wizard.js';

export function registerServerCommand(bot: Bot<Context>): void {
  bot.command('server', async (ctx) => {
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

    startSession(userId, 'server');

    await ctx.reply(
      '🖥️ <b>Server Setup</b>\n\n' +
        'This prepares the server only — nothing is created in the Remnawave panel.\n\n' +
        '<b>Steps:</b>\n' +
        '  1. SSH Connection\n' +
        '  2. Selfsteal domain\n\n' +
        '<b>Runs:</b> master SSH key, DNS record, Remnawave Node, selfsteal, Jungle scripts.\n\n' +
        'Send /cancel at any time to abort.\n',
      { parse_mode: 'HTML' },
    );

    await enterServerWizard(ctx);
  });
}
