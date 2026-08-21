import { type Context, InlineKeyboard } from 'grammy';
import { getBotConfig, setPanelApiToken } from '../bot-config/store.js';
import { config as botConfig } from '../config.js';
import { installRemnawaveNode } from '../node-install/install.js';
import { createRemnawaveClient } from '../remnawave/client.js';
import { RemnawaveApiError } from '../remnawave/errors.js';
import { runJungleSetup } from '../server-scripts/jungle-setup.js';
import { connectSsh } from '../ssh/client.js';
import { copyMasterKey } from '../ssh/copy-master-key.js';
import { getXrayBalancerTemplate } from '../xray-template/balancer-template.js';
import { type NodeType, resolveNodeName } from './node-naming.js';
import {
  advanceStep,
  buildFinalConfig,
  clearSession,
  getSession,
  patchConfig,
  saveConfirmedConfig,
} from './state.js';
import type { HostConfig, WizardSession } from './types.js';

// ---- Validation ----

function isValidHost(value: string): boolean {
  return value.length > 0 && !/\s/.test(value);
}

function isValidCountryCode(value: string): boolean {
  return /^[A-Za-z]{2}$/.test(value);
}

function isValidProfileName(value: string): boolean {
  return /^[A-Za-z0-9_\s-]{2,30}$/.test(value);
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

async function sendNodeCountryPrompt(ctx: Context, address: string): Promise<void> {
  const bc = getBotConfig();
  const kb = new InlineKeyboard().text('Use default (XX)', 'wz:def');
  await sendPrompt(
    ctx,
    '📡 <b>Node [1/2]</b>\n\n' +
      `Address: <code>${address}</code> (same as server)\n` +
      `Port: <code>${bc.node.port}</code>\n\n` +
      'Enter the 2-letter country code (e.g. <code>DE</code>, <code>NL</code>), or use the default:',
    kb,
  );
}

async function sendNodeTypePrompt(ctx: Context, countryCode: string): Promise<void> {
  const kb = new InlineKeyboard()
    .text('Primary', 'wz:primary')
    .text('Fallback', 'wz:fallback')
    .text('Bridge', 'wz:bridge');
  await sendPrompt(
    ctx,
    '📡 <b>Node [2/2]</b>\n\n' +
      `Country: <code>${countryCode}</code>\n\n` +
      'Select the node role — this determines the node name (e.g. <code>DE_PRIMARY</code>):',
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

async function sendHostRemarkPrompt(ctx: Context, index: number): Promise<void> {
  await sendPrompt(
    ctx,
    `🌐 <b>Host ${index + 1} [1/2]</b>\n\nEnter the host display name (1–100 chars):`,
  );
}

async function sendHostAddressPrompt(ctx: Context, index: number): Promise<void> {
  await sendPrompt(
    ctx,
    `🌐 <b>Host ${index + 1} [2/2]</b>\n\nEnter the host address (IP or domain):`,
  );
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
      : hosts.map((h) => `  • <b>${h.remark}</b>: <code>${h.address}</code>`).join('\n');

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
    `  Country: <code>${node?.countryCode ?? '—'}</code>\n` +
    `  Role: <code>${node?.type ?? '—'}</code>\n\n` +
    '<b>📋 Config Profile</b>\n' +
    `  Name: <code>${configProfile?.name ?? '—'}</code>\n\n` +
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
  if (!current?.remark || !current.address) {
    await ctx.reply('❌ Host data is incomplete. Use /setup to restart.');
    clearSession(userId);
    return;
  }

  const host: HostConfig = { remark: current.remark, address: current.address };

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

      const address = session.config.ssh?.host ?? '';

      if (bc.panel.apiToken) {
        patchConfig(userId, {
          panel: { url: bc.panel.url, apiToken: bc.panel.apiToken },
          node: { address, port: bc.node.port },
        });
        advanceStep(userId, 'node_country');
        await ctx.reply(`✓ Panel: <code>${bc.panel.url}</code> (token configured)`, {
          parse_mode: 'HTML',
        });
        await sendNodeCountryPrompt(ctx, address);
      } else {
        patchConfig(userId, {
          panel: { url: bc.panel.url },
          node: { address, port: bc.node.port },
        });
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
      advanceStep(userId, 'node_country');
      await sendNodeCountryPrompt(ctx, session.config.node?.address ?? '');
      break;
    }

    case 'node_country': {
      if (!isValidCountryCode(text)) {
        await ctx.reply('❌ Invalid country code. Must be exactly 2 letters (e.g. DE, NL, US).');
        return;
      }
      const countryCode = text.toUpperCase();
      patchConfig(userId, { node: { ...session.config.node, countryCode } });
      advanceStep(userId, 'node_type');
      await sendNodeTypePrompt(ctx, countryCode);
      break;
    }

    case 'config_profile_name': {
      if (!isValidProfileName(text)) {
        await ctx.reply(
          '❌ Invalid name. 2–30 chars, letters/numbers/underscores/dashes/spaces only.',
        );
        return;
      }
      patchConfig(userId, { configProfile: { name: text }, currentHost: {} });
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
      await finalizeCurrentHost(userId, ctx);
      break;
    }

    case 'host_more':
    case 'squad_prompt':
    case 'squad_more':
    case 'service_user_prompt':
    case 'node_type': {
      await ctx.reply('👆 Please use the buttons to answer.');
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

  if (data === 'wz:yes') {
    await handleYes(userId, session, ctx);
    return;
  }

  if (data === 'wz:no') {
    await handleNo(userId, session, ctx);
    return;
  }

  if (data === 'wz:primary' || data === 'wz:fallback' || data === 'wz:bridge') {
    const nodeType: NodeType =
      data === 'wz:primary' ? 'PRIMARY' : data === 'wz:fallback' ? 'FALLBACK' : 'BRIDGE';
    await handleNodeType(userId, session, ctx, nodeType);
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
      advanceStep(userId, 'node_type');
      await sendNodeTypePrompt(ctx, 'XX');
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

async function handleNodeType(
  userId: number,
  session: WizardSession,
  ctx: Context,
  nodeType: NodeType,
): Promise<void> {
  const countryCode = session.config.node?.countryCode;
  const panel = session.config.panel;
  if (!countryCode || !panel?.url || !panel.apiToken) {
    await ctx.reply('❌ Setup data is incomplete. Use /setup to start again.');
    return;
  }

  let name = `${countryCode}_${nodeType}`;
  try {
    const remnawave = createRemnawaveClient({ baseUrl: panel.url, apiToken: panel.apiToken });
    const existingNodes = await remnawave.nodes.list();
    name = resolveNodeName(
      countryCode,
      nodeType,
      existingNodes.map((n) => n.name),
    );
  } catch (err) {
    console.error('[handleNodeType] failed to list existing nodes:', err);
  }

  patchConfig(userId, { node: { ...session.config.node, name, type: nodeType } });
  advanceStep(userId, 'config_profile_name');
  await ctx.reply(`✓ Node name: <code>${name}</code>`, { parse_mode: 'HTML' });
  await sendConfigProfileNamePrompt(ctx);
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

type Reply = (msg: string) => Promise<void>;

function logApiError(label: string, err: unknown): string {
  if (err instanceof RemnawaveApiError) {
    console.error(err);
    console.error(`[${label}] status=${err.status} body=`, JSON.stringify(err.body, null, 2));
  } else {
    console.error(`[${label}]`, err);
  }
  return err instanceof Error ? err.message : String(err);
}

async function runPanelSetup(
  remnawave: ReturnType<typeof createRemnawaveClient>,
  config: ReturnType<typeof buildFinalConfig> & object,
  reply: Reply,
): Promise<void> {
  let profile: Awaited<ReturnType<typeof remnawave.configProfiles.createFromTemplate>>;
  try {
    profile = await remnawave.configProfiles.createFromTemplate({
      profileName: config.configProfile.name,
      nodeAddress: config.node.address,
      serverNames: config.hosts.map((h) => h.address),
    });
  } catch (err) {
    await reply(`❌ <b>Create profile failed:</b> ${logApiError('createFromTemplate', err)}`);
    return;
  }

  let inboundUuids: string[];
  try {
    inboundUuids = await remnawave.configProfiles.getInboundUuids(profile.uuid);
  } catch (err) {
    await reply(`❌ <b>Fetch inbounds failed:</b> ${logApiError('getInboundUuids', err)}`);
    return;
  }

  let node: Awaited<ReturnType<typeof remnawave.nodes.create>>;
  try {
    node = await remnawave.nodes.create({
      name: config.node.name,
      address: config.node.address,
      port: config.node.port,
      countryCode: config.node.countryCode,
      isTrafficTrackingActive: false,
      configProfile: {
        activeConfigProfileUuid: profile.uuid,
        activeInbounds: inboundUuids,
      },
    });
  } catch (err) {
    await reply(`❌ <b>Create node failed:</b> ${logApiError('nodes.create', err)}`);
    return;
  }

  // try {
  //   await remnawave.nodes.restart(node.uuid);
  // } catch (err) {
  //   await reply(`❌ <b>Restart node failed:</b> ${logApiError('nodes.restart', err)}`);
  //   return;
  // }

  const adminSquadUuid = botConfig.adminSquadUuid;
  if (adminSquadUuid) {
    try {
      const existingUuids = await remnawave.internalSquads.getInboundUuids(adminSquadUuid);
      const merged = [...new Set([...existingUuids, ...inboundUuids])];
      await remnawave.internalSquads.updateInbounds(adminSquadUuid, merged);
      await reply('✅ <b>Admin squad updated with new profile inbounds.</b>');
    } catch (err) {
      await reply(`⚠️ <b>Failed to update admin squad:</b> ${logApiError('internalSquads', err)}`);
    }
  }

  const countryCode = config.node.countryCode.toUpperCase();
  const templateName = `${countryCode}_Balancer`;
  let templateUuid = await remnawave.subscriptionTemplates.findUuidByName(templateName);

  if (!templateUuid) {
    try {
      await reply(`📄 <b>Creating Xray JSON Template "${templateName}"…</b>`);
      templateUuid = await remnawave.subscriptionTemplates.create(templateName, 'XRAY_JSON');
      await remnawave.subscriptionTemplates.updateJson(
        templateUuid,
        getXrayBalancerTemplate({ countryCode }),
      );
      await reply(`✅ <b>Xray JSON Template "${templateName}" created.</b>`);
    } catch (err) {
      await reply(
        `⚠️ <b>Failed to create Xray JSON Template "${templateName}":</b> ${logApiError('subscriptionTemplates', err)} — hosts will be created without it.`,
      );
      templateUuid = null;
    }
  }

  const inboundUuid = inboundUuids[0];
  if (!inboundUuid) {
    await reply(
      `⚠️ <b>No inbounds found for profile "${profile.name}" — skipping host configuration.</b>`,
    );
  } else {
    await reply('🌐 <b>Configuring hosts…</b>');
    for (const host of config.hosts) {
      try {
        await remnawave.hosts.create({
          remark: host.remark,
          address: host.address,
          port: 443,
          inbound: {
            configProfileUuid: profile.uuid,
            configProfileInboundUuid: inboundUuid,
          },
          sni: host.address,
          tags: [`${countryCode}_${config.node.type}`],
          isHidden: true,
          overrideSniFromAddress: true,
          isDisabled: false,
          ...(templateUuid ? { xrayJsonTemplateUuid: templateUuid } : {}),
        });
        await reply(`✅ <b>Host configured:</b> <code>${host.remark}</code>`);
      } catch (err) {
        await reply(`❌ <b>Host "${host.remark}" failed:</b> ${logApiError('hosts.create', err)}`);
      }
    }
  }

  return await reply(
    `✅ <b>Profile configured!</b>\n\n` +
      `Profile: <code>${profile.name}</code>\n` +
      `Start the node when ready:\n` +
      `<code>cd /opt/remnanode && docker compose up -d</code>`,
  );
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

  const reply: Reply = async (msg) => {
    await ctx.reply(msg, { parse_mode: 'HTML' });
  };

  const remnawave = createRemnawaveClient({
    baseUrl: config.panel.url,
    apiToken: config.panel.apiToken,
  });

  if (process.env.NODE_ENV === 'development') {
    await reply('🔧 <b>Dev mode — skipping SSH, key copy, and node installation.</b>');
    await runPanelSetup(remnawave, config, reply);
    return;
  }

  // ── Phase 1: Panel API (no SSH needed) ────────────────────────────────────

  let secretKey: string;
  try {
    secretKey = await remnawave.keygen.getPubKey();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await reply(`❌ <b>Failed to get node secret key:</b> ${message}`);
    return;
  }

  await reply('⚙️ <b>Configuring Remnawave panel…</b>');
  await runPanelSetup(remnawave, config, reply);

  // ── Phase 2: SSH work ─────────────────────────────────────────────────────

  await reply('🔌 <b>Connecting to server…</b>');

  try {
    const connection = await connectSsh(config.ssh);
    try {
      const { stdout } = await connection.exec('hostname');
      await reply(`✅ <b>SSH connected!</b> Server: <code>${stdout.trim()}</code>`);

      const keyResult = await copyMasterKey(connection, botConfig.masterSshKeyPath);
      if (keyResult.success) {
        await reply('🔑 Master SSH key installed on server.');
      } else {
        await reply(`⚠️ <b>Key copy failed:</b> ${keyResult.error}`);
      }

      await reply('📡 <b>Installing Remnawave Node…</b>');
      const installResult = await installRemnawaveNode(
        connection,
        { nodePort: config.node.port, secretKey },
        reply,
      );

      if (installResult.success) {
        await reply(
          '✅ <b>Remnawave Node installed successfully!</b>\n\n' +
            'docker-compose.yml written to <code>/opt/remnanode/</code>.',
        );
      } else {
        await reply(
          `❌ <b>Node installation failed at step "${installResult.step}":</b>\n${installResult.error}`,
        );
        return;
      }

      await reply('🌿 <b>Running Jungle server scripts…</b>');
      const bc = getBotConfig();
      try {
        const jungleResult = await runJungleSetup(connection, config.ssh, bc.ssh.newPort, reply);
        if (jungleResult.success) {
          await reply(
            `✅ <b>All done!</b>\n\nServer scripts complete.\n` +
              `SSH port is now <code>${jungleResult.newSshPort}</code>.`,
          );
        } else {
          await reply(
            `❌ <b>Jungle setup failed at step "${jungleResult.step}":</b>\n${jungleResult.error}`,
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error('[jungle-setup] unexpected throw:', err);
        await reply(`❌ <b>Jungle setup error:</b> ${message}`);
      }
    } finally {
      connection.disconnect();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await reply(`❌ <b>SSH connection failed:</b> ${message}`);
  }
}

export async function enterWizard(ctx: Context): Promise<void> {
  await sendSshHostPrompt(ctx);
}
