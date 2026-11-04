import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SetupConfig } from '../types.js';
import { handleWizardCallback } from '../wizard.js';

const mockConnection = {
  exec: vi.fn(),
  disconnect: vi.fn(),
};

vi.mock('../../ssh/client.js', () => ({
  connectSsh: vi.fn(),
}));

vi.mock('../../ssh/copy-master-key.js', () => ({
  copyMasterKey: vi.fn(),
}));

vi.mock('../state.js', () => ({
  getSession: vi.fn(),
  clearSession: vi.fn(),
  buildFinalConfig: vi.fn(),
  saveConfirmedConfig: vi.fn(),
  getConfirmedConfig: vi.fn(),
  getConfirmedPanelConfig: vi.fn(),
  getConfirmedServerConfig: vi.fn(),
  patchConfig: vi.fn(),
  advanceStep: vi.fn(),
  hasJungleSetupRun: vi.fn(),
  markJungleSetupRun: vi.fn(),
  isPhaseComplete: vi.fn(),
  markPhaseComplete: vi.fn(),
  clearConfirmProgress: vi.fn(),
}));

vi.mock('../../bot-config/store.js', () => ({
  getBotConfig: vi.fn(() => ({
    ssh: { port: 22, username: 'root', newPort: 1702 },
    panel: { url: 'http://panel.local', apiToken: '' },
    node: { port: 2222 },
    cloudflare: {},
  })),
  setPanelApiToken: vi.fn(),
}));

vi.mock('../../config.js', () => ({
  config: {
    botToken: 'test',
    adminIds: [],
    masterSshKeyPath: '/home/test/.ssh/master',
    adminSquadUuid: '255bc730-3953-476d-a6b9-aeed91f79df7',
  },
}));

vi.mock('../../remnawave/client.js', () => ({
  createRemnawaveClient: vi.fn(() => ({
    keygen: { getPubKey: vi.fn().mockResolvedValue('test-pub-key') },
    nodes: {
      create: vi.fn().mockResolvedValue({ uuid: 'node-uuid', name: 'node-1' }),
      ensureNode: vi.fn().mockResolvedValue({ uuid: 'node-uuid', name: 'node-1' }),
      restart: vi.fn().mockResolvedValue({ eventSent: true }),
    },
    configProfiles: {
      createFromTemplate: vi.fn().mockResolvedValue({ uuid: 'profile-uuid', name: 'my-profile' }),
      getInboundUuids: vi.fn().mockResolvedValue(['inbound-uuid-1', 'inbound-uuid-2']),
    },
    hosts: {
      create: vi.fn().mockResolvedValue({}),
    },
    subscriptionTemplates: {
      findUuidByName: vi.fn().mockResolvedValue('550e8400-e29b-41d4-a716-446655440099'),
      create: vi.fn().mockResolvedValue('550e8400-e29b-41d4-a716-446655440099'),
      updateJson: vi.fn().mockResolvedValue(undefined),
    },
    internalSquads: {
      getInboundUuids: vi.fn().mockResolvedValue([]),
      updateInbounds: vi.fn().mockResolvedValue(undefined),
    },
    users: {
      ensureServiceUser: vi.fn().mockResolvedValue({ username: 'RU_RU' }),
    },
  })),
}));

vi.mock('../../node-install/install.js', () => ({
  installRemnawaveNode: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('../../server-scripts/jungle-setup.js', () => ({
  runJungleSetup: vi.fn().mockResolvedValue({ success: true, newSshPort: 1702 }),
}));

import { installRemnawaveNode } from '../../node-install/install.js';
import { createRemnawaveClient } from '../../remnawave/client.js';
import { connectSsh } from '../../ssh/client.js';
import { copyMasterKey } from '../../ssh/copy-master-key.js';
import {
  buildFinalConfig,
  getConfirmedConfig,
  getSession,
  hasJungleSetupRun,
  isPhaseComplete,
  markPhaseComplete,
} from '../state.js';

const mockConnectSsh = vi.mocked(connectSsh);
const mockCopyMasterKey = vi.mocked(copyMasterKey);
const mockInstallRemnawaveNode = vi.mocked(installRemnawaveNode);
const mockCreateRemnawaveClient = vi.mocked(createRemnawaveClient);
const mockGetSession = vi.mocked(getSession);
const mockBuildFinalConfig = vi.mocked(buildFinalConfig);
const mockGetConfirmedConfig = vi.mocked(getConfirmedConfig);
const mockHasJungleSetupRun = vi.mocked(hasJungleSetupRun);
const mockIsPhaseComplete = vi.mocked(isPhaseComplete);
const mockMarkPhaseComplete = vi.mocked(markPhaseComplete);

const USER_ID = 42;

function makeSetupConfig(): SetupConfig {
  return {
    ssh: { host: '1.2.3.4', port: 22, username: 'root', password: 's3cr3t' },
    panel: { url: 'http://panel.local', apiToken: 'tok' },
    node: { name: 'node-1', address: '1.2.3.4', port: 2222, countryCode: 'DE', type: 'PRIMARY' },
    configProfile: { name: 'my-profile' },
    hosts: [],
    squads: [],
    serviceUser: { create: false },
  };
}

function makeCtx(replies: string[] = []) {
  return {
    from: { id: USER_ID },
    answerCallbackQuery: vi.fn(),
    reply: vi.fn(async (text: string) => {
      replies.push(text);
    }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetSession.mockReturnValue({
    mode: 'full',
    step: 'complete',
    config: { hosts: [], squads: [] },
  });
  mockBuildFinalConfig.mockReturnValue(makeSetupConfig());
  mockConnectSsh.mockResolvedValue(mockConnection);
  mockConnection.exec.mockResolvedValue({ stdout: '1.2.3.4\n', stderr: '', exitCode: 0 });
  mockCopyMasterKey.mockResolvedValue({ success: true });
  mockInstallRemnawaveNode.mockResolvedValue({ success: true });
  mockHasJungleSetupRun.mockReturnValue(false);
  mockIsPhaseComplete.mockReturnValue(false);
});

describe('wz:retry', () => {
  it('replies with an error when there is no confirmed config to retry', async () => {
    mockGetConfirmedConfig.mockReturnValue(undefined);
    const replies: string[] = [];
    const ctx = makeCtx(replies);

    await handleWizardCallback(ctx as never, 'wz:retry');

    expect(replies.some((r) => r.includes('No confirmed setup'))).toBe(true);
  });

  it('resumes using the previously confirmed config without an active wizard session', async () => {
    mockGetSession.mockReturnValue(undefined);
    mockGetConfirmedConfig.mockReturnValue(makeSetupConfig());
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:retry');

    expect(mockConnectSsh).toHaveBeenCalledWith(makeSetupConfig().ssh, expect.any(Object));
  });
});

describe('wz:confirm — phase skipping on resume', () => {
  it('skips SSH key copy when the sshKey phase is already marked complete', async () => {
    mockIsPhaseComplete.mockImplementation((_userId, phase) => phase === 'sshKey');
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockCopyMasterKey).not.toHaveBeenCalled();
  });

  it('skips node installation when the node phase is already marked complete', async () => {
    mockIsPhaseComplete.mockImplementation((_userId, phase) => phase === 'node');
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockInstallRemnawaveNode).not.toHaveBeenCalled();
  });

  it('skips panel configuration when the panel phase is already marked complete', async () => {
    mockIsPhaseComplete.mockImplementation((_userId, phase) => phase === 'panel');
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.configProfiles.createFromTemplate).not.toHaveBeenCalled();
  });
});

describe('wz:confirm — phase marking', () => {
  it('marks the sshKey phase complete after key copy succeeds', async () => {
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockMarkPhaseComplete).toHaveBeenCalledWith(USER_ID, 'sshKey');
  });

  it('does not mark the sshKey phase complete when key copy fails', async () => {
    mockCopyMasterKey.mockResolvedValue({ success: false, error: 'nope' });
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockMarkPhaseComplete).not.toHaveBeenCalledWith(USER_ID, 'sshKey');
  });

  it('marks the node phase complete after installation succeeds', async () => {
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockMarkPhaseComplete).toHaveBeenCalledWith(USER_ID, 'node');
  });

  it('does not mark the node phase complete when installation fails', async () => {
    mockInstallRemnawaveNode.mockResolvedValue({ success: false, step: 'docker', error: 'boom' });
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockMarkPhaseComplete).not.toHaveBeenCalledWith(USER_ID, 'node');
  });
});
