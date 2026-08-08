import type { SetupConfig, WizardConfig, WizardSession, WizardStep } from './types.js';

const activeSessions = new Map<number, WizardSession>();
const confirmedConfigs = new Map<number, SetupConfig>();

export function getSession(userId: number): WizardSession | undefined {
  return activeSessions.get(userId);
}

export function startSession(userId: number): WizardSession {
  const session: WizardSession = {
    step: 'ssh_host',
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

export function saveConfirmedConfig(userId: number, config: SetupConfig): void {
  confirmedConfigs.set(userId, config);
}

export function getConfirmedConfig(userId: number): SetupConfig | undefined {
  return confirmedConfigs.get(userId);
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
    !configProfile?.name ||
    !configProfile.xrayConfig ||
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
    },
    configProfile: { name: configProfile.name, xrayConfig: configProfile.xrayConfig },
    hosts,
    squads,
    serviceUser: serviceUser.create
      ? { create: true, username: serviceUser.username }
      : { create: false },
  };
}
