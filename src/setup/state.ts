import type {
  ConfirmPhase,
  ConfirmProgress,
  PanelSetupConfig,
  ServerSetupConfig,
  SetupConfig,
  WizardConfig,
  WizardMode,
  WizardSession,
  WizardStep,
} from './types.js';

const activeSessions = new Map<number, WizardSession>();
const confirmedConfigs = new Map<number, SetupConfig>();
const confirmedPanelConfigs = new Map<number, PanelSetupConfig>();
const confirmedServerConfigs = new Map<number, ServerSetupConfig>();
const confirmProgress = new Map<number, ConfirmProgress>();
const jungleSetupHosts = new Set<string>();

export function getSession(userId: number): WizardSession | undefined {
  return activeSessions.get(userId);
}

export function startSession(userId: number, mode: WizardMode = 'full'): WizardSession {
  const session: WizardSession = {
    mode,
    step: mode === 'remna' ? 'node_address' : 'ssh_host',
    config: { hosts: [], squads: [] },
  };
  activeSessions.set(userId, session);
  return session;
}

export function advanceStep(userId: number, step: WizardStep): void {
  const s = activeSessions.get(userId);
  if (s) activeSessions.set(userId, { ...s, step });
}

export function patchConfig(userId: number, patch: Partial<WizardConfig>): void {
  const s = activeSessions.get(userId);
  if (!s) return;
  activeSessions.set(userId, { ...s, config: { ...s.config, ...patch } });
}

export function clearSession(userId: number): void {
  activeSessions.delete(userId);
}

export function saveConfirmedPanelConfig(userId: number, config: PanelSetupConfig): void {
  confirmedPanelConfigs.set(userId, config);
}

export function getConfirmedPanelConfig(userId: number): PanelSetupConfig | undefined {
  return confirmedPanelConfigs.get(userId);
}

export function saveConfirmedServerConfig(userId: number, config: ServerSetupConfig): void {
  confirmedServerConfigs.set(userId, config);
}

export function getConfirmedServerConfig(userId: number): ServerSetupConfig | undefined {
  return confirmedServerConfigs.get(userId);
}

export function saveConfirmedConfig(userId: number, config: SetupConfig): void {
  confirmedConfigs.set(userId, config);
}

export function getConfirmedConfig(userId: number): SetupConfig | undefined {
  return confirmedConfigs.get(userId);
}

export function isPhaseComplete(userId: number, phase: ConfirmPhase): boolean {
  return confirmProgress.get(userId)?.[phase] ?? false;
}

export function markPhaseComplete(userId: number, phase: ConfirmPhase): void {
  const progress = confirmProgress.get(userId) ?? {};
  confirmProgress.set(userId, { ...progress, [phase]: true });
}

export function clearConfirmProgress(userId: number): void {
  confirmProgress.delete(userId);
}

export function hasJungleSetupRun(host: string): boolean {
  return jungleSetupHosts.has(host);
}

export function markJungleSetupRun(host: string): void {
  jungleSetupHosts.add(host);
}

export function buildFinalConfig(session: WizardSession): SetupConfig | null {
  const { config } = session;
  const { ssh, panel, node, configProfile, hosts, squads, serviceUser } = config;

  if (
    !ssh?.host ||
    ssh.port == null ||
    !ssh.username ||
    !ssh.password ||
    !panel?.url ||
    !panel.apiToken ||
    !node?.name ||
    !node.address ||
    node.port == null ||
    !node.countryCode ||
    !node.type ||
    !configProfile?.name ||
    !serviceUser ||
    serviceUser.create == null
  ) {
    return null;
  }

  return {
    ssh: { host: ssh.host, port: ssh.port, username: ssh.username, password: ssh.password },
    panel: { url: panel.url, apiToken: panel.apiToken },
    node: {
      name: node.name,
      address: node.address,
      port: node.port,
      countryCode: node.countryCode,
      type: node.type,
    },
    configProfile: { name: configProfile.name, transport: configProfile.transport },
    hosts,
    squads,
    serviceUser: serviceUser.create
      ? { create: true, username: serviceUser.username }
      : { create: false },
  };
}

export function buildPanelConfig(session: WizardSession): PanelSetupConfig | null {
  const { panel, node, configProfile, hosts } = session.config;

  if (
    !panel?.url ||
    !panel.apiToken ||
    !node?.name ||
    !node.address ||
    node.port == null ||
    !node.countryCode ||
    !node.type ||
    !configProfile?.name
  ) {
    return null;
  }

  return {
    panel: { url: panel.url, apiToken: panel.apiToken },
    node: {
      name: node.name,
      address: node.address,
      port: node.port,
      countryCode: node.countryCode,
      type: node.type,
    },
    configProfile: { name: configProfile.name, transport: configProfile.transport },
    hosts,
  };
}

export function buildServerConfig(session: WizardSession): ServerSetupConfig | null {
  const { ssh, panel, node, selfstealDomain } = session.config;

  if (
    !ssh?.host ||
    ssh.port == null ||
    !ssh.username ||
    !ssh.password ||
    !panel?.url ||
    !panel.apiToken ||
    node?.port == null ||
    !selfstealDomain
  ) {
    return null;
  }

  return {
    ssh: { host: ssh.host, port: ssh.port, username: ssh.username, password: ssh.password },
    panel: { url: panel.url, apiToken: panel.apiToken },
    nodePort: node.port,
    selfstealDomain,
  };
}
