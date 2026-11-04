import { type Context, InlineKeyboard } from 'grammy';
import { getBotConfig, setPanelApiToken } from '../bot-config/store.js';
import { ensureDnsRecord } from '../cloudflare/dns.js';
import { config as botConfig } from '../config.js';
import { installRemnawaveNode } from '../node-install/install.js';
import { createRemnawaveClient } from '../remnawave/client.js';
import { getCountryLabel } from '../remnawave/country.js';
import { RemnawaveApiError } from '../remnawave/errors.js';
import { installSelfsteal } from '../selfsteal-install/install.js';
import { runJungleSetup } from '../server-scripts/jungle-setup.js';
import { connectSsh } from '../ssh/client.js';
import { copyMasterKey } from '../ssh/copy-master-key.js';
import { fitTelegramMessage } from '../telegram/message-length.js';
import { getXrayBalancerTemplate } from '../xray-template/balancer-template.js';
import {
  buildHostAddress,
  type NodeType,
  resolveNodeName,
  resolveUniqueName,
} from './node-naming.js';
import {
  advanceStep,
  buildFinalConfig,
  buildPanelConfig,
  buildServerConfig,
  clearConfirmProgress,
  clearSession,
  getConfirmedConfig,
  getConfirmedPanelConfig,
  getConfirmedServerConfig,
  getSession,
  hasJungleSetupRun,
  isPhaseComplete,
  markJungleSetupRun,
  markPhaseComplete,
  patchConfig,
  saveConfirmedConfig,
  saveConfirmedPanelConfig,
  saveConfirmedServerConfig,
} from './state.js';
import type {
  HostConfig,
  PanelSetupConfig,
  ProfileTransport,
  ServerSetupConfig,
  SetupConfig,
  SshConfig,
  WizardSession,
} from './types.js';

const SELFSTEAL_PORT = 9443;

const BRIDGE_SERVICE_USER_EXPIRE_AT = new Date('2099-12-31T23:59:59.000Z');
const BRIDGE_SERVICE_USER_HWID_DEVICE_LIMIT = 0;
const BRIDGE_SERVICE_USER_TAG = 'SERVICE';
const BRIDGE_SERVICE_USER_INTERNAL_SQUADS = [
  '6f40164a-51d0-432a-8fa3-3e1311e13757',
  'a81873ad-d9ed-492d-adee-1fa5a25263a7',
  '255bc730-3953-476d-a6b9-aeed91f79df7',
];

// ---- Validation ----

function isValidHost(value: string): boolean {
  return value.length > 0 && !/\s/.test(value);
}

function hasPrimary(countryCode: string, names: readonly string[]): boolean {
  const prefix = `${countryCode}_PRIMARY`.toUpperCase();
  return names.some((name) => name.toUpperCase().startsWith(prefix));
}

function isValidDomain(value: string): boolean {
  return /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(value);
}

function isValidCountryCode(value: string): boolean {
  return /^[A-Za-z]{2}$/.test(value);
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

async function sendNodeAddressPrompt(ctx: Context): Promise<void> {
  const bc = getBotConfig();
  await sendPrompt(
    ctx,
    '📡 <b>Node address</b>\n\n' +
      `Port: <code>${bc.node.port}</code>\n\n` +
      'Enter the IP address or hostname of the server the node runs on:',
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

async function sendNodeTransportPrompt(ctx: Context): Promise<void> {
  const kb = new InlineKeyboard().text('gRPC', 'wz:grpc').text('Raw (Reality)', 'wz:raw');
  await sendPrompt(
    ctx,
    '📡 <b>Transport</b>\n\nSelect the transport for the client-facing inbound:',
    kb,
  );
}

async function sendSelfstealDomainPrompt(ctx: Context): Promise<void> {
  await sendPrompt(
    ctx,
    '🕵️ <b>Selfsteal domain</b>\n\n' +
      'Enter the full domain Caddy will mask as (e.g. <code>nl-fallback.example.com</code>).\n\n' +
      '<i>A DNS A record pointing at this server will be created for it.</i>',
  );
}

async function sendHostMorePrompt(ctx: Context): Promise<void> {
  const kb = new InlineKeyboard().text('Add another host', 'wz:yes').text('Done', 'wz:no');
  await sendPrompt(ctx, '🌐 <b>Hosts</b>\n\nAdd another host?', kb);
}

const mask = (value: string | undefined) => (value ? '•'.repeat(Math.min(value.length, 8)) : '—');

function buildPanelSummary(config: WizardSession['config']): string {
  const { panel, node, configProfile, hosts } = config;

  const hostsText =
    hosts.length === 0
      ? '  <i>None</i>'
      : hosts.map((h) => `  • <b>${h.remark}</b>: <code>${h.address}</code>`).join('\n');

  return (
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
    `<b>🌐 Hosts (${hosts.length})</b>\n${hostsText}`
  );
}

function buildRemnaSummary(session: WizardSession): string {
  return (
    '<b>📋 Setup Summary</b>\n\n' +
    '<i>Panel-only setup — no server work will be performed.</i>\n\n' +
    `${buildPanelSummary(session.config)}\n\nConfirm the setup?`
  );
}

function buildSshSummary(ssh: WizardSession['config']['ssh']): string {
  return (
    '<b>🖥️ SSH Connection</b>\n' +
    `  Host: <code>${ssh?.host ?? '—'}</code>\n` +
    `  Port: <code>${ssh?.port ?? '—'}</code>\n` +
    `  User: <code>${ssh?.username ?? '—'}</code>\n` +
    `  Pass: <code>${mask(ssh?.password)}</code>`
  );
}

function buildServerSummary(session: WizardSession): string {
  const { ssh, node, selfstealDomain } = session.config;
  return (
    '<b>📋 Setup Summary</b>\n\n' +
    '<i>Server-only setup — nothing will be created in the Remnawave panel.</i>\n\n' +
    `${buildSshSummary(ssh)}\n\n` +
    '<b>📡 Remnawave Node</b>\n' +
    `  Port: <code>${node?.port ?? '—'}</code>\n\n` +
    '<b>🕵️ Selfsteal</b>\n' +
    `  Domain: <code>${selfstealDomain ?? '—'}</code>\n\n` +
    'Confirm the setup?'
  );
}

function buildSummary(session: WizardSession): string {
  if (session.mode === 'remna') return buildRemnaSummary(session);
  if (session.mode === 'server') return buildServerSummary(session);

  const { config } = session;
  const { ssh, squads, serviceUser } = config;

  const squadsText =
    squads.length === 0 ? '  <i>None</i>' : squads.map((s) => `  • ${s.name}`).join('\n');

  return (
    '<b>📋 Setup Summary</b>\n\n' +
    `${buildSshSummary(ssh)}\n\n` +
    `${buildPanelSummary(config)}\n\n` +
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

async function finalizeHost(userId: number, baseRemark: string, ctx: Context): Promise<void> {
  const session = getSession(userId);
  if (!session) return;

  const zoneName = getBotConfig().cloudflare.zoneName;
  if (!zoneName) {
    await ctx.reply(
      '❌ CF_ZONE_NAME is not configured. Set it and use /full or /remna to restart.',
    );
    clearSession(userId);
    return;
  }

  let remark = baseRemark;
  const panel = session.config.panel;
  if (panel?.url && panel.apiToken) {
    try {
      const remnawave = createRemnawaveClient({ baseUrl: panel.url, apiToken: panel.apiToken });
      const existingHosts = await remnawave.hosts.list();
      remark = resolveUniqueName(baseRemark, [
        ...existingHosts.map((h) => h.remark),
        ...session.config.hosts.map((h) => h.remark),
      ]);
    } catch (err) {
      console.error('[finalizeHost] failed to list existing hosts:', err);
    }
  }

  const host: HostConfig = { remark, address: buildHostAddress(remark, zoneName) };

  const hosts = [...session.config.hosts, host];
  patchConfig(userId, { hosts });
  advanceStep(userId, 'host_more');
  const adjustedNote = remark !== baseRemark ? ' (adjusted to avoid a duplicate)' : '';
  await ctx.reply(`✓ Host: <code>${remark}</code> → <code>${host.address}</code>${adjustedNote}`, {
    parse_mode: 'HTML',
  });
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

      if (session.mode === 'server') {
        patchConfig(userId, {
          panel: {
            url: bc.panel.url,
            ...(bc.panel.apiToken ? { apiToken: bc.panel.apiToken } : {}),
          },
          node: { address, port: bc.node.port },
        });
        if (bc.panel.apiToken) {
          advanceStep(userId, 'selfsteal_domain');
          await sendSelfstealDomainPrompt(ctx);
        } else {
          advanceStep(userId, 'panel_token');
          await sendPanelTokenPrompt(ctx);
        }
        break;
      }

      if (bc.panel.apiToken) {
        patchConfig(userId, {
          panel: { url: bc.panel.url, apiToken: bc.panel.apiToken },
          node: { address, port: bc.node.port },
        });
        advanceStep(userId, 'node_country');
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
      if (session.mode === 'server') {
        advanceStep(userId, 'selfsteal_domain');
        await sendSelfstealDomainPrompt(ctx);
        break;
      }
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

    case 'selfsteal_domain': {
      if (!isValidDomain(text)) {
        await ctx.reply(
          '❌ Invalid domain. Enter a full domain, e.g. <code>nl-fallback.example.com</code>.',
          {
            parse_mode: 'HTML',
          },
        );
        return;
      }
      patchConfig(userId, { selfstealDomain: text.toLowerCase() });
      await finalizeWizard(userId, ctx);
      break;
    }

    case 'host_more':
    case 'node_type':
    case 'node_transport': {
      await ctx.reply('👆 Please use the buttons to answer.');
      break;
    }

    case 'complete': {
      await ctx.reply('The setup is already complete. Use the buttons above to confirm or cancel.');
      break;
    }

    case 'node_address': {
      if (!isValidHost(text)) {
        await ctx.reply('❌ Invalid address. Enter a valid IP address or hostname.');
        return;
      }
      const bc = getBotConfig();

      if (bc.panel.apiToken) {
        patchConfig(userId, {
          panel: { url: bc.panel.url, apiToken: bc.panel.apiToken },
          node: { address: text, port: bc.node.port },
        });
        advanceStep(userId, 'node_country');
        await sendNodeCountryPrompt(ctx, text);
      } else {
        patchConfig(userId, {
          panel: { url: bc.panel.url },
          node: { address: text, port: bc.node.port },
        });
        advanceStep(userId, 'panel_token');
        await sendPanelTokenPrompt(ctx);
      }
      break;
    }

    // These steps are never reached — auto-filled from bot config
    case 'ssh_port':
    case 'ssh_username':
    case 'panel_url':
    case 'node_port':
      break;
  }
}

// ---- Callback query handler ----

export async function handleWizardCallback(ctx: Context, data: string): Promise<void> {
  const userId = ctx.from?.id;
  if (!userId) return;

  if (data === 'wz:retry') {
    await ctx.answerCallbackQuery();
    await handleRetry(userId, ctx);
    return;
  }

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

  if (data === 'wz:grpc' || data === 'wz:raw') {
    const transport: ProfileTransport = data === 'wz:grpc' ? 'grpc' : 'raw';
    await handleNodeTransport(userId, session, ctx, transport);
    return;
  }

  if (data === 'wz:confirm') {
    if (session.mode === 'remna') {
      const panelConfig = buildPanelConfig(session);
      if (!panelConfig) {
        await ctx.reply('❌ Setup data is incomplete. Use /remna to start again.');
        clearSession(userId);
        return;
      }
      saveConfirmedPanelConfig(userId, panelConfig);
      clearSession(userId);
      await handleRemnaConfirm(panelConfig, ctx);
      return;
    }

    if (session.mode === 'server') {
      const serverConfig = buildServerConfig(session);
      if (!serverConfig) {
        await ctx.reply('❌ Setup data is incomplete. Use /server to start again.');
        clearSession(userId);
        return;
      }
      saveConfirmedServerConfig(userId, serverConfig);
      clearSession(userId);
      await handleServerConfirm(userId, serverConfig, ctx);
      return;
    }

    const config = buildFinalConfig(session);
    if (!config) {
      await ctx.reply('❌ Setup data is incomplete. Use /full to start again.');
      clearSession(userId);
      return;
    }
    saveConfirmedConfig(userId, config);
    clearSession(userId);
    await handleConfirm(userId, config, ctx);
    return;
  }

  if (data === 'wz:cancel') {
    clearSession(userId);
    await ctx.reply('❌ Setup cancelled. Use /full, /remna or /server to start again.');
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
    await ctx.reply('❌ Setup data is incomplete. Use /full to start again.');
    return;
  }

  let resolvedType = nodeType;
  let name = `${countryCode}_${nodeType}`;
  let downgradedFromPrimary = false;

  try {
    const remnawave = createRemnawaveClient({ baseUrl: panel.url, apiToken: panel.apiToken });
    const [nodesResult, profilesResult, hostsResult] = await Promise.allSettled([
      remnawave.nodes.list(),
      remnawave.configProfiles.listAll(),
      remnawave.hosts.list(),
    ]);
    [nodesResult, profilesResult, hostsResult]
      .filter((result) => result.status === 'rejected')
      .map((result) =>
        console.error('[handleNodeType] failed to list existing names:', result.reason),
      );

    const takenNames = [
      ...(nodesResult.status === 'fulfilled' ? nodesResult.value.map((n) => n.name) : []),
      ...(profilesResult.status === 'fulfilled' ? profilesResult.value.map((p) => p.name) : []),
      ...(hostsResult.status === 'fulfilled' ? hostsResult.value.map((h) => h.remark) : []),
    ];

    if (nodeType === 'PRIMARY' && hasPrimary(countryCode, takenNames)) {
      resolvedType = 'FALLBACK';
      downgradedFromPrimary = true;
    }

    name = resolveNodeName(countryCode, resolvedType, takenNames);
  } catch (err) {
    console.error('[handleNodeType] failed to list existing nodes/profiles:', err);
  }

  patchConfig(userId, {
    node: { ...session.config.node, name, type: resolvedType },
    configProfile: { name },
  });

  if (downgradedFromPrimary) {
    await ctx.reply(
      `⚠️ <code>${countryCode}</code> already has a PRIMARY node, profile or host — using role <b>FALLBACK</b> instead.`,
      { parse_mode: 'HTML' },
    );
  }

  await ctx.reply(`✓ Node name: <code>${name}</code>\n✓ Config profile: <code>${name}</code>`, {
    parse_mode: 'HTML',
  });
  advanceStep(userId, 'node_transport');
  await sendNodeTransportPrompt(ctx);
}

async function handleNodeTransport(
  userId: number,
  session: WizardSession,
  ctx: Context,
  transport: ProfileTransport,
): Promise<void> {
  const name = session.config.node?.name;
  if (!name) {
    await ctx.reply('❌ Setup data is incomplete. Use /full to start again.');
    return;
  }

  patchConfig(userId, {
    configProfile: { ...session.config.configProfile, transport },
  });

  await ctx.reply(`✓ Transport: <code>${transport}</code>`, { parse_mode: 'HTML' });
  await finalizeHost(userId, name, ctx);
}

async function handleYes(userId: number, session: WizardSession, ctx: Context): Promise<void> {
  switch (session.step) {
    case 'host_more': {
      const name = session.config.node?.name;
      if (!name) {
        await ctx.reply('❌ Setup data is incomplete. Use /full to start again.');
        return;
      }
      await finalizeHost(userId, name, ctx);
      break;
    }
    default:
      break;
  }
}

async function handleNo(userId: number, session: WizardSession, ctx: Context): Promise<void> {
  switch (session.step) {
    case 'host_more': {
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
  config: PanelSetupConfig,
  reply: Reply,
  options: { createNode: boolean } = { createNode: true },
): Promise<{ success: boolean }> {
  let bridgeServiceUser: Awaited<ReturnType<typeof remnawave.users.ensureServiceUser>> | null =
    null;
  if (config.node.type === 'BRIDGE') {
    const serviceUserUsername = `RU_${config.node.countryCode.toUpperCase()}`;
    try {
      bridgeServiceUser = await remnawave.users.ensureServiceUser({
        username: serviceUserUsername,
        expireAt: BRIDGE_SERVICE_USER_EXPIRE_AT,
        hwidDeviceLimit: BRIDGE_SERVICE_USER_HWID_DEVICE_LIMIT,
        activeInternalSquads: BRIDGE_SERVICE_USER_INTERNAL_SQUADS,
        tag: BRIDGE_SERVICE_USER_TAG,
      });
      await reply(`✅ <b>Service user ready:</b> <code>${serviceUserUsername}</code>`);
    } catch (err) {
      await reply(
        `⚠️ <b>Failed to ensure service user:</b> ${logApiError('users.ensureServiceUser', err)}`,
      );
    }
  }

  let profile: Awaited<ReturnType<typeof remnawave.configProfiles.createFromTemplate>>;
  if (config.node.type === 'BRIDGE' && bridgeServiceUser) {
    try {
      const countryCode = config.node.countryCode;
      const primaryName = `${countryCode.toUpperCase()}_PRIMARY`;
      const existingProfiles = await remnawave.configProfiles.listAll();
      const primaryProfile = existingProfiles.find((p) => p.name.toUpperCase() === primaryName);
      if (!primaryProfile) {
        throw new Error(`No PRIMARY config profile found for country code "${countryCode}"`);
      }

      profile = await remnawave.configProfiles.ensureBridgeProfile({
        countryCode,
        nodeAddress: config.node.address,
        serverNames: config.hosts.map((h) => h.address),
        primaryConfig: primaryProfile.config,
        vlessId: bridgeServiceUser.vlessUuid,
      });
    } catch (err) {
      await reply(`❌ <b>Create profile failed:</b> ${logApiError('ensureBridgeProfile', err)}`);
      return { success: false };
    }
  } else {
    try {
      profile = await remnawave.configProfiles.createFromTemplate({
        profileName: config.configProfile.name,
        nodeAddress: config.node.address,
        serverNames: config.hosts.map((h) => h.address),
        transport: config.configProfile.transport,
      });
    } catch (err) {
      await reply(`❌ <b>Create profile failed:</b> ${logApiError('createFromTemplate', err)}`);
      return { success: false };
    }
  }

  let virtualProfile: Awaited<
    ReturnType<typeof remnawave.configProfiles.ensureVirtualProfile>
  > | null = null;
  try {
    virtualProfile = await remnawave.configProfiles.ensureVirtualProfile(config.node.countryCode);
    await reply(`✅ <b>Virtual profile ready:</b> <code>${virtualProfile.name}</code>`);
  } catch (err) {
    await reply(
      `⚠️ <b>Failed to ensure virtual profile:</b> ${logApiError('ensureVirtualProfile', err)}`,
    );
  }

  let inboundUuids: string[];
  try {
    inboundUuids = await remnawave.configProfiles.getInboundUuids(profile.uuid);
  } catch (err) {
    await reply(`❌ <b>Fetch inbounds failed:</b> ${logApiError('getInboundUuids', err)}`);
    return { success: false };
  }

  if (options.createNode) {
    try {
      await remnawave.nodes.ensureNode({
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
      return { success: false };
    }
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

  if (virtualProfile) {
    try {
      const virtualInboundUuids = await remnawave.configProfiles.getInboundUuids(
        virtualProfile.uuid,
      );
      const virtualInboundUuid = virtualInboundUuids[0];
      if (!virtualInboundUuid) {
        await reply(
          `⚠️ <b>No inbounds found for virtual profile "${virtualProfile.name}" — skipping virtual host.</b>`,
        );
      } else {
        const virtualHost = await remnawave.hosts.ensureVirtualHost({
          countryCode,
          remark: getCountryLabel(countryCode),
          address: 'virt.host.com',
          inbound: {
            configProfileUuid: virtualProfile.uuid,
            configProfileInboundUuid: virtualInboundUuid,
          },
          xrayJsonTemplateUuid: templateUuid,
        });
        await reply(`✅ <b>Virtual host ready:</b> <code>${virtualHost.remark}</code>`);

        if (adminSquadUuid) {
          try {
            const existingUuids = await remnawave.internalSquads.getInboundUuids(adminSquadUuid);
            const merged = [...new Set([...existingUuids, virtualInboundUuid])];
            await remnawave.internalSquads.updateInbounds(adminSquadUuid, merged);
          } catch (err) {
            await reply(
              `⚠️ <b>Failed to add virtual host to admin squad:</b> ${logApiError('internalSquads', err)}`,
            );
          }
        }
      }
    } catch (err) {
      await reply(
        `⚠️ <b>Failed to ensure virtual host:</b> ${logApiError('ensureVirtualHost', err)}`,
      );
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
          fingerprint: 'firefox',
          tags: [`${countryCode}_${config.node.type}`, countryCode],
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

  await reply(`✅ <b>Profile configured!</b>\n\n` + `Profile: <code>${profile.name}</code>`);
  return { success: true };
}

async function handleRemnaConfirm(config: PanelSetupConfig, ctx: Context): Promise<void> {
  const reply: Reply = async (msg) => {
    await ctx.reply(fitTelegramMessage(msg), { parse_mode: 'HTML' });
  };

  const remnawave = createRemnawaveClient({
    baseUrl: config.panel.url,
    apiToken: config.panel.apiToken,
  });

  await reply('⚙️ <b>Configuring Remnawave panel…</b>');
  const result = await runPanelSetup(remnawave, config, reply, { createNode: false });

  if (result.success) {
    await reply(
      '✅ <b>Panel setup complete.</b>\n\n' +
        '<i>No node was created and no server work was performed — use /full to create the node ' +
        'and install it on a server.</i>',
    );
    return;
  }

  const retryKeyboard = new InlineKeyboard().text('🔁 Retry', 'wz:retry');
  await ctx.reply('❌ <b>Panel configuration failed.</b>', {
    parse_mode: 'HTML',
    reply_markup: retryKeyboard,
  });
}

async function ensureSelfstealDns(domain: string, ip: string, reply: Reply): Promise<string> {
  const { cloudflare } = getBotConfig();
  if (!cloudflare.apiToken || !cloudflare.zoneName) {
    await reply(
      'ℹ️ Cloudflare credentials not configured (CF_API_TOKEN / CF_ZONE_NAME) — skipping automatic DNS setup.',
    );
    return domain;
  }

  await reply(`🌐 <b>Configuring DNS for <code>${domain}</code>…</b>`);
  const dnsResult = await ensureDnsRecord(
    { apiToken: cloudflare.apiToken, zoneName: cloudflare.zoneName },
    { name: domain, content: ip },
  );

  if (dnsResult.status === 'error') {
    await reply(`⚠️ <b>DNS setup failed:</b> ${dnsResult.error}\n\nContinuing with installation.`);
    return domain;
  }

  if (dnsResult.name !== domain) {
    await reply(
      `ℹ️ <code>${domain}</code> is already taken by another IP — using <code>${dnsResult.name}</code> instead.`,
    );
  }
  await reply(
    dnsResult.status === 'created'
      ? `✅ DNS A record created: <code>${dnsResult.name}</code> → <code>${ip}</code>`
      : `ℹ️ DNS record <code>${dnsResult.name}</code> already points to <code>${dnsResult.existingContent}</code> — skipping and continuing.`,
  );
  return dnsResult.name;
}

async function runDnsPhase(
  userId: number,
  config: SetupConfig,
  reply: Reply,
): Promise<SetupConfig> {
  const selfstealDomain = config.hosts[0]?.address;
  if (!selfstealDomain) {
    markPhaseComplete(userId, 'dns');
    return config;
  }

  const resolvedDomain = await ensureSelfstealDns(selfstealDomain, config.ssh.host, reply);
  const updated: SetupConfig = {
    ...config,
    hosts: config.hosts.map((host, index) =>
      index === 0 ? { ...host, address: resolvedDomain } : host,
    ),
  };
  saveConfirmedConfig(userId, updated);
  markPhaseComplete(userId, 'dns');
  return updated;
}

type ServerWork = {
  ssh: SshConfig;
  nodePort: number;
  secretKey: string;
  selfstealDomain: string | undefined;
};

async function runServerWork(
  userId: number,
  work: ServerWork,
  reply: Reply,
  replyWithRetry: Reply,
): Promise<void> {
  await reply('🔌 <b>Connecting to server…</b>');

  try {
    const connection = await connectSsh(work.ssh, {
      privateKeyPath: botConfig.masterSshKeyPath,
      fallbackPort: getBotConfig().ssh.newPort,
    });
    try {
      const { stdout } = await connection.exec('hostname');
      await reply(`✅ <b>SSH connected!</b> Server: <code>${stdout.trim()}</code>`);

      if (!isPhaseComplete(userId, 'sshKey')) {
        const keyResult = await copyMasterKey(connection, botConfig.masterSshKeyPath);
        if (keyResult.success) {
          await reply('🔑 Master SSH key installed on server.');
          markPhaseComplete(userId, 'sshKey');
        } else {
          await reply(`⚠️ <b>Key copy failed:</b> ${keyResult.error}`);
        }
      }

      if (!isPhaseComplete(userId, 'node')) {
        await reply('📡 <b>Installing Remnawave Node…</b>');
        const installResult = await installRemnawaveNode(
          connection,
          { nodePort: work.nodePort, secretKey: work.secretKey },
          reply,
        );

        if (installResult.success) {
          await reply('✅ <b>Remnawave Node installed and running!</b>\n\n');
          markPhaseComplete(userId, 'node');
        } else {
          await replyWithRetry(
            `❌ <b>Node installation failed at step "${installResult.step}":</b>\n${installResult.error}`,
          );
          return;
        }
      }

      const { selfstealDomain } = work;
      if (selfstealDomain && !isPhaseComplete(userId, 'selfsteal')) {
        await reply('🕵️ <b>Installing selfsteal (Reality masking)…</b>');
        const selfstealResult = await installSelfsteal(
          connection,
          { domain: selfstealDomain, port: SELFSTEAL_PORT },
          reply,
        );

        if (selfstealResult.success) {
          await reply(
            '✅ <b>Selfsteal installed!</b>\n\n' +
              `Caddy is masking as <code>${selfstealDomain}</code>.\n`,
          );
          markPhaseComplete(userId, 'selfsteal');
        } else {
          await reply(
            `⚠️ <b>Selfsteal installation failed at step "${selfstealResult.step}":</b>\n${selfstealResult.error}`,
          );
        }
      }

      if (hasJungleSetupRun(work.ssh.host)) {
        await reply('🌿 <b>Jungle server scripts already ran for this host — skipping.</b>');
      } else {
        await reply('🌿 <b>Running Jungle server scripts…</b>');
        const bc = getBotConfig();
        try {
          const jungleResult = await runJungleSetup(connection, work.ssh, bc.ssh.newPort, reply);
          if (jungleResult.success) {
            markJungleSetupRun(work.ssh.host);
            await reply(
              `✅ <b>All done!</b>\n\nServer <code>${work.ssh.host}</code> scripts complete.\n` +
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
      }

      clearConfirmProgress(userId);
    } finally {
      connection.disconnect();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await replyWithRetry(`❌ <b>SSH connection failed:</b> ${message}`);
  }
}

async function handleConfirm(
  userId: number,
  confirmedConfig: SetupConfig,
  ctx: Context,
): Promise<void> {
  const reply: Reply = async (msg) => {
    await ctx.reply(fitTelegramMessage(msg), { parse_mode: 'HTML' });
  };

  const retryKeyboard = new InlineKeyboard().text('🔁 Retry', 'wz:retry');
  const replyWithRetry = async (msg: string) => {
    await ctx.reply(fitTelegramMessage(msg), { parse_mode: 'HTML', reply_markup: retryKeyboard });
  };

  const remnawave = createRemnawaveClient({
    baseUrl: confirmedConfig.panel.url,
    apiToken: confirmedConfig.panel.apiToken,
  });

  // ── Phase 0: DNS (must land before any server installation begins) ────────

  const config =
    process.env.NODE_ENV !== 'development' && !isPhaseComplete(userId, 'dns')
      ? await runDnsPhase(userId, confirmedConfig, reply)
      : confirmedConfig;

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
    await replyWithRetry(`❌ <b>Failed to get node secret key:</b> ${message}`);
    return;
  }

  if (!isPhaseComplete(userId, 'panel')) {
    await reply('⚙️ <b>Configuring Remnawave panel…</b>');
    const panelResult = await runPanelSetup(remnawave, config, reply);
    if (!panelResult.success) {
      await replyWithRetry('❌ <b>Panel configuration failed.</b>');
      return;
    }
    markPhaseComplete(userId, 'panel');
  }

  // ── Phase 2: SSH work ─────────────────────────────────────────────────────

  await runServerWork(
    userId,
    {
      ssh: config.ssh,
      nodePort: config.node.port,
      secretKey,
      selfstealDomain: config.hosts[0]?.address,
    },
    reply,
    replyWithRetry,
  );
}

async function handleServerConfirm(
  userId: number,
  confirmedConfig: ServerSetupConfig,
  ctx: Context,
): Promise<void> {
  const reply: Reply = async (msg) => {
    await ctx.reply(fitTelegramMessage(msg), { parse_mode: 'HTML' });
  };
  const retryKeyboard = new InlineKeyboard().text('🔁 Retry', 'wz:retry');
  const replyWithRetry: Reply = async (msg) => {
    await ctx.reply(fitTelegramMessage(msg), { parse_mode: 'HTML', reply_markup: retryKeyboard });
  };

  const config = isPhaseComplete(userId, 'dns')
    ? confirmedConfig
    : {
        ...confirmedConfig,
        selfstealDomain: await ensureSelfstealDns(
          confirmedConfig.selfstealDomain,
          confirmedConfig.ssh.host,
          reply,
        ),
      };
  saveConfirmedServerConfig(userId, config);
  markPhaseComplete(userId, 'dns');

  const remnawave = createRemnawaveClient({
    baseUrl: config.panel.url,
    apiToken: config.panel.apiToken,
  });
  let secretKey: string;
  try {
    secretKey = await remnawave.keygen.getPubKey();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await replyWithRetry(`❌ <b>Failed to get node secret key:</b> ${message}`);
    return;
  }

  await runServerWork(
    userId,
    {
      ssh: config.ssh,
      nodePort: config.nodePort,
      secretKey,
      selfstealDomain: config.selfstealDomain,
    },
    reply,
    replyWithRetry,
  );
}

async function handleRetry(userId: number, ctx: Context): Promise<void> {
  const config = getConfirmedConfig(userId);
  if (config) {
    await handleConfirm(userId, config, ctx);
    return;
  }

  const panelConfig = getConfirmedPanelConfig(userId);
  if (panelConfig) {
    await handleRemnaConfirm(panelConfig, ctx);
    return;
  }

  const serverConfig = getConfirmedServerConfig(userId);
  if (serverConfig) {
    await handleServerConfirm(userId, serverConfig, ctx);
    return;
  }

  await ctx.reply('❌ No confirmed setup to retry. Use /full, /remna or /server to start again.');
}

export async function enterWizard(ctx: Context): Promise<void> {
  await sendSshHostPrompt(ctx);
}

export async function enterRemnaWizard(ctx: Context): Promise<void> {
  await sendNodeAddressPrompt(ctx);
}

export async function enterServerWizard(ctx: Context): Promise<void> {
  await sendSshHostPrompt(ctx);
}
