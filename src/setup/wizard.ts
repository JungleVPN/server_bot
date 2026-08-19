import { type Context, InlineKeyboard } from 'grammy';
import { config as botConfig } from '../config.js';
import { getBotConfig, setPanelApiToken } from '../bot-config/store.js';
import { installRemnawaveNode } from '../node-install/install.js';
import { createRemnawaveClient } from '../remnawave/client.js';
import { connectSsh } from '../ssh/client.js';
import { copyMasterKey } from '../ssh/copy-master-key.js';
import {
  advanceStep,
  buildFinalConfig,
  clearSession,
  getSession,
  patchConfig,
  saveConfirmedConfig,
} from './state.js';
import type { HostConfig, SecurityLayer, WizardSession } from './types.js';

// ---- Validation ----

function isValidHost(value: string): boolean {
  return value.length > 0 && !/\s/.test(value);
}

function isValidPort(value: string): boolean {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 65535;
}

function isValidCountryCode(value: string): boolean {
  return /^[A-Za-z]{2}$/.test(value);
}

function isValidProfileName(value: string): boolean {
  return /^[A-Za-z0-9_\s-]{2,30}$/.test(value);
}

function isValidNodeName(value: string): boolean {
  return value.length >= 3 && value.length <= 30;
}

function isValidSquadName(value: string): boolean {
  return /^[A-Za-z0-9_\s-]{2,30}$/.test(value);
}

// ---- Prompt senders ----

async function sendPrompt(ctx: Context, text: string, keyboard?: InlineKeyboard): Promise<void> {
  await ctx.reply(text, { parse_mode: 'HTML', reply_markup: keyboard });
}

async function sendSshHostPrompt(ctx: Context): Promise<void> {
  await sendPrompt(
    ctx,
    '🖥️ <b>SSH Connection [1/2]</b>\n\nEnter the server IP address or hostname:',
  );
}

async function sendSshPasswordPrompt(ctx: Context, host: string): Promise<void> {
  const bc = getBotConfig();
  await sendPrompt(
    ctx,
    '🖥️ <b>SSH Connection [2/2]</b>\n\n' +
      `Host: <code>${host}</code>\n` +
      `Port: <code>${bc.ssh.port}</code> · User: <code>${bc.ssh.username}</code>\n\n` +
      'Enter the SSH password:\n\n' +
      '<i>⚠️ Stored in bot memory during setup only.</i>',
  );
}

async function sendPanelTokenPrompt(ctx: Context): Promise<void> {
  const bc = getBotConfig();
  await sendPrompt(
    ctx,
    '🌐 <b>Remnawave Panel</b>\n\n' +
      `URL: <code>${bc.panel.url}</code>\n\n` +
      'Enter the API token.\n\n<i>Find it in panel → Settings → API Tokens.</i>',
  );
}

async function sendNodeNamePrompt(ctx: Context): Promise<void> {
  await sendPrompt(ctx, '📡 <b>Node [1/2]</b>\n\nEnter the node display name (3–30 characters):');
}

async function sendNodeCountryPrompt(ctx: Context, address: string): Promise<void> {
  const bc = getBotConfig();
  const kb = new InlineKeyboard().text('Use default (XX)', 'wz:def');
  await sendPrompt(
    ctx,
    '📡 <b>Node [2/2]</b>\n\n' +
      `Address: <code>${address}</code> (same as server)\n` +
      `Port: <code>${bc.node.port}</code>\n\n` +
      'Enter the 2-letter country code (e.g. <code>DE</code>, <code>NL</code>), or use the default:',
    kb,
  );
}

async function sendConfigProfileNamePrompt(ctx: Context): Promise<void> {
  await sendPrompt(
    ctx,
    '📋 <b>Config Profile [1/2]</b>\n\n' +
      'Enter the config profile name (2–30 chars, letters/numbers/underscores/dashes/spaces):',
  );
}

async function sendConfigProfileJsonPrompt(ctx: Context): Promise<void> {
  await sendPrompt(
    ctx,
    '📋 <b>Config Profile [2/2]</b>\n\n' +
      'Paste the Xray JSON configuration.\n\n' +
      '<i>Must be a valid JSON object with at least one inbound defined.</i>',
  );
}

async function sendHostRemarkPrompt(ctx: Context, index: number): Promise<void> {
  await sendPrompt(
    ctx,
    `🌐 <b>Host ${index + 1} [1/3]</b>\n\nEnter the host display name (1–100 chars):`,
  );
}

async function sendHostAddressPrompt(ctx: Context, index: number): Promise<void> {
  await sendPrompt(
    ctx,
    `🌐 <b>Host ${index + 1} [2/3]</b>\n\nEnter the host address (IP or domain):`,
  );
}

async function sendHostPortPrompt(ctx: Context, index: number): Promise<void> {
  await sendPrompt(ctx, `🌐 <b>Host ${index + 1} [3/3]</b>\n\nEnter the host port (e.g. 443, 80):`);
}

async function sendHostSecurityPrompt(ctx: Context, index: number): Promise<void> {
  const kb = new InlineKeyboard()
    .text('None', 'wz:sec:DEFAULT')
    .text('TLS', 'wz:sec:TLS')
    .text('REALITY', 'wz:sec:REALITY');
  await sendPrompt(
    ctx,
    `🌐 <b>Host ${index + 1}: Security Layer</b>\n\nSelect the security layer:`,
    kb,
  );
}

async function sendHostSniPrompt(ctx: Context): Promise<void> {
  await sendPrompt(ctx, '🌐 <b>Host: SNI</b>\n\nEnter the SNI (Server Name Indication):');
}

async function sendHostMorePrompt(ctx: Context): Promise<void> {
  const kb = new InlineKeyboard().text('Add another host', 'wz:yes').text('Done', 'wz:no');
  await sendPrompt(ctx, '🌐 <b>Hosts</b>\n\nAdd another host?', kb);
}

async function sendSquadPrompt(ctx: Context): Promise<void> {
  const kb = new InlineKeyboard().text('Yes', 'wz:yes').text('Skip', 'wz:no');
  await sendPrompt(ctx, '👥 <b>Squads (optional)</b>\n\nDo you want to configure squads?', kb);
}

async function sendSquadNamePrompt(ctx: Context, index: number): Promise<void> {
  await sendPrompt(ctx, `👥 <b>Squad ${index + 1}</b>\n\nEnter the squad name (2–30 chars):`);
}

async function sendSquadMorePrompt(ctx: Context): Promise<void> {
  const kb = new InlineKeyboard().text('Add another squad', 'wz:yes').text('Done', 'wz:no');
  await sendPrompt(ctx, '👥 <b>Squads</b>\n\nAdd another squad?', kb);
}

async function sendServiceUserPrompt(ctx: Context): Promise<void> {
  const kb = new InlineKeyboard().text('Yes', 'wz:yes').text('No', 'wz:no');
  await sendPrompt(
    ctx,
    '👤 <b>Service User (optional)</b>\n\nCreate a dedicated service user on the server?',
    kb,
  );
}

async function sendServiceUserNamePrompt(ctx: Context): Promise<void> {
  const kb = new InlineKeyboard().text('Use default (remnawave)', 'wz:def');
  await sendPrompt(ctx, '👤 <b>Service User</b>\n\nEnter the username, or use the default:', kb);
}

function buildSummary(session: WizardSession): string {
  const { config } = session;
  const { ssh, panel, node, configProfile, hosts, squads, serviceUser } = config;

  const mask = (s: string | undefined) => (s ? '•'.repeat(Math.min(s.length, 8)) : '—');

  const hostsText =
    hosts.length === 0
      ? '  <i>None</i>'
      : hosts
          .map((h) => {
            const sni = h.sni ? `, SNI: ${h.sni}` : '';
            return `  • <b>${h.remark}</b>: <code>${h.address}:${h.port}</code> [${h.securityLayer}${sni}]`;
          })
          .join('\n');

  const squadsText =
    squads.length === 0 ? '  <i>None</i>' : squads.map((s) => `  • ${s.name}`).join('\n');

  return (
    '<b>📋 Setup Summary</b>\n\n' +
    '<b>🖥️ SSH Connection</b>\n' +
    `  Host: <code>${ssh?.host ?? '—'}</code>\n` +
    `  Port: <code>${ssh?.port ?? '—'}</code>\n` +
    `  User: <code>${ssh?.username ?? '—'}</code>\n` +
    `  Pass: <code>${mask(ssh?.password)}</code>\n\n` +
    '<b>🌐 Remnawave Panel</b>\n' +
    `  URL: <code>${panel?.url ?? '—'}</code>\n` +
    `  Token: <code>${mask(panel?.apiToken)}</code>\n\n` +
    '<b>📡 Node</b>\n' +
    `  Name: <code>${node?.name ?? '—'}</code>\n` +
    `  Address: <code>${node?.address ?? '—'}</code>\n` +
    `  Port: <code>${node?.port ?? '—'}</code>\n` +
    `  Country: <code>${node?.countryCode ?? '—'}</code>\n\n` +
    '<b>📋 Config Profile</b>\n' +
    `  Name: <code>${configProfile?.name ?? '—'}</code>\n` +
    `  Config: ${configProfile?.xrayConfig ? '✓ provided' : '—'}\n\n` +
    `<b>🌐 Hosts (${hosts.length})</b>\n${hostsText}\n\n` +
    `<b>👥 Squads (${squads.length})</b>\n${squadsText}\n\n` +
    '<b>👤 Service User</b>\n' +
    `  Create: ${serviceUser?.create ? 'Yes' : 'No'}` +
    (serviceUser?.username ? `\n  Username: <code>${serviceUser.username}</code>` : '') +
    '\n\nConfirm the setup?'
  );
}

async function sendSummary(ctx: Context, session: WizardSession): Promise<void> {
  const kb = new InlineKeyboard().text('✅ Confirm', 'wz:confirm').text('❌ Cancel', 'wz:cancel');
  await sendPrompt(ctx, buildSummary(session), kb);
}

// ---- Finalizers ----

async function finalizeCurrentHost(userId: number, ctx: Context): Promise<void> {
  const session = getSession(userId);
  if (!session) return;

  const current = session.config.currentHost;
  if (!current?.remark || !current.address || current.port == null || !current.securityLayer) {
    await ctx.reply('❌ Host data is incomplete. Use /setup to restart.');
    clearSession(userId);
    return;
  }

  const host: HostConfig = {
    remark: current.remark,
    address: current.address,
    port: current.port,
    securityLayer: current.securityLayer,
    ...(current.sni ? { sni: current.sni } : {}),
  };

  const hosts = [...session.config.hosts, host];
  patchConfig(userId, { hosts, currentHost: undefined });
  advanceStep(userId, 'host_more');
  await sendHostMorePrompt(ctx);
}

async function finalizeWizard(userId: number, ctx: Context): Promise<void> {
  advanceStep(userId, 'complete');
  const session = getSession(userId);
  if (!session) return;
  await sendSummary(ctx, session);
}

// ---- Text input handler ----

export async function handleWizardText(ctx: Context): Promise<void> {
  const userId = ctx.from?.id;
  if (!userId) return;

  const session = getSession(userId);
  if (!session) return;

  const text = ctx.message?.text?.trim() ?? '';
  if (!text) return;

  switch (session.step) {
    case 'ssh_host': {
      if (!isValidHost(text)) {
        await ctx.reply('❌ Invalid host. Enter a valid IP address or hostname.');
        return;
      }
      const bc = getBotConfig();
      patchConfig(userId, {
        ssh: { host: text, port: bc.ssh.port, username: bc.ssh.username },
      });
      advanceStep(userId, 'ssh_password');
      await sendSshPasswordPrompt(ctx, text);
      break;
    }

    case 'ssh_password': {
      const bc = getBotConfig();
      patchConfig(userId, { ssh: { ...session.config.ssh, password: text } });

      if (bc.panel.apiToken) {
        patchConfig(userId, {
          panel: { url: bc.panel.url, apiToken: bc.panel.apiToken },
        });
        advanceStep(userId, 'node_name');
        await ctx.reply(`✓ Panel: <code>${bc.panel.url}</code> (token configured)`, {
          parse_mode: 'HTML',
        });
        await sendNodeNamePrompt(ctx);
      } else {
        patchConfig(userId, { panel: { url: bc.panel.url } });
        advanceStep(userId, 'panel_token');
        await sendPanelTokenPrompt(ctx);
      }
      break;
    }

    case 'panel_token': {
      if (!text) {
        await ctx.reply('❌ API token cannot be empty.');
        return;
      }
      patchConfig(userId, { panel: { ...session.config.panel, apiToken: text } });
      setPanelApiToken(text);
      advanceStep(userId, 'node_name');
      await sendNodeNamePrompt(ctx);
      break;
    }

    case 'node_name': {
      if (!isValidNodeName(text)) {
        await ctx.reply('❌ Node name must be 3–30 characters.');
        return;
      }
      const bc = getBotConfig();
      const address = session.config.ssh?.host ?? '';
      patchConfig(userId, {
        node: { name: text, address, port: bc.node.port },
      });
      advanceStep(userId, 'node_country');
      await sendNodeCountryPrompt(ctx, address);
      break;
    }

    case 'node_country': {
      if (!isValidCountryCode(text)) {
        await ctx.reply('❌ Invalid country code. Must be exactly 2 letters (e.g. DE, NL, US).');
        return;
      }
      patchConfig(userId, { node: { ...session.config.node, countryCode: text.toUpperCase() } });
      advanceStep(userId, 'config_profile_name');
      await sendConfigProfileNamePrompt(ctx);
      break;
    }

    case 'config_profile_name': {
      if (!isValidProfileName(text)) {
        await ctx.reply(
          '❌ Invalid name. 2–30 chars, letters/numbers/underscores/dashes/spaces only.',
        );
        return;
      }
      patchConfig(userId, { configProfile: { name: text } });
      advanceStep(userId, 'config_profile_json');
      await sendConfigProfileJsonPrompt(ctx);
      break;
    }

    case 'config_profile_json': {
      let parsed: Record<string, unknown>;
      try {
        const raw = JSON.parse(text);
        if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
          throw new Error('not an object');
        }
        parsed = raw as Record<string, unknown>;
      } catch {
        await ctx.reply('❌ Invalid JSON. Paste a valid Xray JSON configuration object.');
        return;
      }
      patchConfig(userId, {
        configProfile: { ...session.config.configProfile, xrayConfig: parsed },
        currentHost: {},
      });
      advanceStep(userId, 'host_remark');
      await sendHostRemarkPrompt(ctx, 0);
      break;
    }

    case 'host_remark': {
      if (!text || text.length > 100) {
        await ctx.reply('❌ Display name must be 1–100 characters.');
        return;
      }
      patchConfig(userId, { currentHost: { remark: text } });
      advanceStep(userId, 'host_address');
      await sendHostAddressPrompt(ctx, session.config.hosts.length);
      break;
    }

    case 'host_address': {
      if (!isValidHost(text)) {
        await ctx.reply('❌ Invalid address. Enter a valid IP or domain.');
        return;
      }
      patchConfig(userId, { currentHost: { ...session.config.currentHost, address: text } });
      advanceStep(userId, 'host_port');
      await sendHostPortPrompt(ctx, session.config.hosts.length);
      break;
    }

    case 'host_port': {
      if (!isValidPort(text)) {
        await ctx.reply('❌ Invalid port. Enter a number between 1 and 65535.');
        return;
      }
      patchConfig(userId, { currentHost: { ...session.config.currentHost, port: Number(text) } });
      advanceStep(userId, 'host_security');
      await sendHostSecurityPrompt(ctx, session.config.hosts.length);
      break;
    }

    case 'host_security':
    case 'host_more':
    case 'squad_prompt':
    case 'squad_more':
    case 'service_user_prompt': {
      await ctx.reply('👆 Please use the buttons to answer.');
      break;
    }

    case 'host_sni': {
      if (!isValidHost(text)) {
        await ctx.reply('❌ Invalid SNI. Enter a valid domain name.');
        return;
      }
      patchConfig(userId, { currentHost: { ...session.config.currentHost, sni: text } });
      await finalizeCurrentHost(userId, ctx);
      break;
    }

    case 'squad_name': {
      if (!isValidSquadName(text)) {
        await ctx.reply(
          '❌ Invalid name. 2–30 chars, letters/numbers/underscores/dashes/spaces only.',
        );
        return;
      }
      const squads = [...session.config.squads, { name: text }];
      patchConfig(userId, { squads });
      advanceStep(userId, 'squad_more');
      await sendSquadMorePrompt(ctx);
      break;
    }

    case 'service_user_name': {
      if (!text || /\s/.test(text)) {
        await ctx.reply('❌ Invalid username. No spaces allowed.');
        return;
      }
      patchConfig(userId, { serviceUser: { create: true, username: text } });
      await finalizeWizard(userId, ctx);
      break;
    }

    case 'complete': {
      await ctx.reply('The setup is already complete. Use the buttons above to confirm or cancel.');
      break;
    }

    // These steps are never reached — auto-filled from bot config
    case 'ssh_port':
    case 'ssh_username':
    case 'panel_url':
    case 'node_address':
    case 'node_port':
      break;
  }
}

// ---- Callback query handler ----

export async function handleWizardCallback(ctx: Context, data: string): Promise<void> {
  const userId = ctx.from?.id;
  if (!userId) return;

  const session = getSession(userId);
  if (!session) {
    await ctx.answerCallbackQuery('No active setup session.');
    return;
  }

  await ctx.answerCallbackQuery();

  if (data === 'wz:def') {
    await handleDefault(userId, session, ctx);
    return;
  }

  if (data.startsWith('wz:sec:')) {
    const layer = data.slice('wz:sec:'.length) as SecurityLayer;
    await handleSecurityChoice(userId, session, layer, ctx);
    return;
  }

  if (data === 'wz:yes') {
    await handleYes(userId, session, ctx);
    return;
  }

  if (data === 'wz:no') {
    await handleNo(userId, session, ctx);
    return;
  }

  if (data === 'wz:confirm') {
    await handleConfirm(userId, session, ctx);
    return;
  }

  if (data === 'wz:cancel') {
    clearSession(userId);
    await ctx.reply('❌ Setup cancelled. Use /setup to start again.');
  }
}

async function handleDefault(userId: number, session: WizardSession, ctx: Context): Promise<void> {
  switch (session.step) {
    case 'node_country': {
      patchConfig(userId, { node: { ...session.config.node, countryCode: 'XX' } });
      advanceStep(userId, 'config_profile_name');
      await sendConfigProfileNamePrompt(ctx);
      break;
    }
    case 'service_user_name': {
      patchConfig(userId, { serviceUser: { create: true, username: 'remnawave' } });
      await finalizeWizard(userId, ctx);
      break;
    }
    default: {
      await ctx.reply('❌ No default available for this step.');
    }
  }
}

async function handleSecurityChoice(
  userId: number,
  session: WizardSession,
  layer: SecurityLayer,
  ctx: Context,
): Promise<void> {
  if (session.step !== 'host_security') return;

  patchConfig(userId, { currentHost: { ...session.config.currentHost, securityLayer: layer } });

  if (layer === 'TLS' || layer === 'REALITY') {
    advanceStep(userId, 'host_sni');
    await sendHostSniPrompt(ctx);
  } else {
    await finalizeCurrentHost(userId, ctx);
  }
}

async function handleYes(userId: number, session: WizardSession, ctx: Context): Promise<void> {
  switch (session.step) {
    case 'host_more': {
      patchConfig(userId, { currentHost: {} });
      advanceStep(userId, 'host_remark');
      await sendHostRemarkPrompt(ctx, session.config.hosts.length);
      break;
    }
    case 'squad_prompt': {
      advanceStep(userId, 'squad_name');
      await sendSquadNamePrompt(ctx, 0);
      break;
    }
    case 'squad_more': {
      advanceStep(userId, 'squad_name');
      await sendSquadNamePrompt(ctx, session.config.squads.length);
      break;
    }
    case 'service_user_prompt': {
      advanceStep(userId, 'service_user_name');
      await sendServiceUserNamePrompt(ctx);
      break;
    }
    default:
      break;
  }
}

async function handleNo(userId: number, session: WizardSession, ctx: Context): Promise<void> {
  switch (session.step) {
    case 'host_more': {
      advanceStep(userId, 'squad_prompt');
      await sendSquadPrompt(ctx);
      break;
    }
    case 'squad_prompt':
    case 'squad_more': {
      advanceStep(userId, 'service_user_prompt');
      await sendServiceUserPrompt(ctx);
      break;
    }
    case 'service_user_prompt': {
      patchConfig(userId, { serviceUser: { create: false } });
      await finalizeWizard(userId, ctx);
      break;
    }
    default:
      break;
  }
}

async function handleConfirm(userId: number, session: WizardSession, ctx: Context): Promise<void> {
  const config = buildFinalConfig(session);
  if (!config) {
    await ctx.reply('❌ Setup data is incomplete. Use /setup to start again.');
    clearSession(userId);
    return;
  }
  saveConfirmedConfig(userId, config);
  clearSession(userId);

  await ctx.reply('🔌 Connecting to server…', { parse_mode: 'HTML' });

  try {
    const connection = await connectSsh(config.ssh);
    try {
      const { stdout } = await connection.exec('hostname');
      await ctx.reply(
        `✅ <b>SSH connection established!</b>\n\nServer: <code>${stdout.trim()}</code>`,
        { parse_mode: 'HTML' },
      );

      const keyResult = await copyMasterKey(connection, botConfig.masterSshKeyPath);
      if (keyResult.success) {
        await ctx.reply('🔑 Master SSH key installed on server.', { parse_mode: 'HTML' });
      } else {
        await ctx.reply(`⚠️ <b>Key copy failed:</b> ${keyResult.error}`, { parse_mode: 'HTML' });
      }

      await ctx.reply('📡 <b>Installing Remnawave Node…</b>', { parse_mode: 'HTML' });

      let secretKey: string;
      try {
        const remnawave = createRemnawaveClient({
          baseUrl: config.panel.url,
          apiToken: config.panel.apiToken,
        });
        secretKey = await remnawave.keygen.getPubKey();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await ctx.reply(`❌ <b>Failed to get node secret key:</b> ${message}`, {
          parse_mode: 'HTML',
        });
        return;
      }

      const installResult = await installRemnawaveNode(
        connection,
        { nodePort: config.node.port, secretKey },
        async (msg) => {
          await ctx.reply(msg, { parse_mode: 'HTML' });
        },
      );

      if (installResult.success) {
        await ctx.reply(
          '✅ <b>Remnawave Node installed successfully!</b>\n\n' +
            'The docker-compose.yml has been written to <code>/opt/remnanode/docker-compose.yml</code>.\n' +
            'Start the node manually when ready:\n' +
            '<code>cd /opt/remnanode && docker compose up -d</code>',
          { parse_mode: 'HTML' },
        );
      } else {
        await ctx.reply(
          `❌ <b>Node installation failed at step "${installResult.step}":</b>\n${installResult.error}`,
          { parse_mode: 'HTML' },
        );
      }
    } finally {
      connection.disconnect();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await ctx.reply(`❌ <b>SSH connection failed:</b> ${message}`, { parse_mode: 'HTML' });
  }
}

export async function enterWizard(ctx: Context): Promise<void> {
  await sendSshHostPrompt(ctx);
}
