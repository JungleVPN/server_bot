import type { Bot, Context } from 'grammy';
import { config } from '../config.js';
import { clearSession, getSession, startSession } from '../setup/state.js';
import { enterWizard } from '../setup/wizard.js';

export function registerSetupCommand(bot: Bot<Context>): void {
  bot.command('setup', async (ctx) => {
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

    startSession(userId);

    await ctx.reply(
      '🚀 <b>Server Setup Wizard</b>\n\n' +
        'This wizard collects all information needed to configure your Remnawave node.\n\n' +
        '<b>Sections:</b>\n' +
        '  1. SSH Connection\n' +
        '  2. Remnawave Panel\n' +
        '  3. Node\n' +
        '  4. Config Profile\n' +
        '  5. Hosts\n' +
        '  6. Squads (optional)\n' +
        '  7. Service User (optional)\n\n' +
        'Send /cancel at any time to abort.\n',
      { parse_mode: 'HTML' },
    );

    await enterWizard(ctx);
  });

  bot.command('cancel', async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    if (getSession(userId)) {
      clearSession(userId);
      await ctx.reply('❌ Setup cancelled. Send /setup to start again.');
    } else {
      await ctx.reply('No active setup session.');
    }
  });
}
