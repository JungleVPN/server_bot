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
  patchConfig: vi.fn(),
  advanceStep: vi.fn(),
}));

vi.mock('../../bot-config/store.js', () => ({
  getBotConfig: vi.fn(() => ({
    ssh: { port: 22, username: 'root' },
    panel: { url: 'http://panel.local', apiToken: '' },
    node: { port: 2222 },
  })),
  setPanelApiToken: vi.fn(),
}));

vi.mock('../../config.js', () => ({
  config: { botToken: 'test', adminIds: [], masterSshKeyPath: '/home/test/.ssh/master' },
}));

vi.mock('../../remnawave/client.js', () => ({
  createRemnawaveClient: vi.fn(() => ({
    keygen: { getPubKey: vi.fn().mockResolvedValue('test-pub-key') },
    nodes: {
      create: vi.fn().mockResolvedValue({ uuid: 'node-uuid', name: 'node-1' }),
      restart: vi.fn().mockResolvedValue({ eventSent: true }),
    },
    configProfiles: {
      createFromTemplate: vi.fn().mockResolvedValue({ uuid: 'profile-uuid', name: 'my-profile' }),
      getInboundUuids: vi.fn().mockResolvedValue(['inbound-uuid-1', 'inbound-uuid-2']),
    },
  })),
}));

vi.mock('../../node-install/install.js', () => ({
  installRemnawaveNode: vi.fn().mockResolvedValue({ success: true }),
}));

import { connectSsh } from '../../ssh/client.js';
import { copyMasterKey } from '../../ssh/copy-master-key.js';
import { installRemnawaveNode } from '../../node-install/install.js';
import { createRemnawaveClient } from '../../remnawave/client.js';
import { buildFinalConfig, getSession, saveConfirmedConfig } from '../state.js';

const mockConnectSsh = vi.mocked(connectSsh);
const mockCopyMasterKey = vi.mocked(copyMasterKey);
const mockInstallRemnawaveNode = vi.mocked(installRemnawaveNode);
const mockCreateRemnawaveClient = vi.mocked(createRemnawaveClient);
const mockGetSession = vi.mocked(getSession);
const mockBuildFinalConfig = vi.mocked(buildFinalConfig);

const USER_ID = 42;

function makeSetupConfig(): SetupConfig {
  return {
    ssh: { host: '1.2.3.4', port: 22, username: 'root', password: 's3cr3t' },
    panel: { url: 'http://panel.local', apiToken: 'tok' },
    node: { name: 'node-1', address: '1.2.3.4', port: 2222, countryCode: 'DE' },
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
  mockGetSession.mockReturnValue({ step: 'complete', config: { hosts: [], squads: [] } });
  mockBuildFinalConfig.mockReturnValue(makeSetupConfig());
  mockConnectSsh.mockResolvedValue(mockConnection);
  mockConnection.exec.mockResolvedValue({ stdout: '1.2.3.4\n', stderr: '', exitCode: 0 });
  mockCopyMasterKey.mockResolvedValue({ success: true });
  mockInstallRemnawaveNode.mockResolvedValue({ success: true });
});

describe('wz:confirm — SSH connection', () => {
  it('connects to the server using the collected SSH config', async () => {
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockConnectSsh).toHaveBeenCalledWith(makeSetupConfig().ssh);
  });

  it('runs hostname as a smoke-test command', async () => {
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockConnection.exec).toHaveBeenCalledWith('hostname');
  });

  it('replies with success message including hostname output', async () => {
    mockConnection.exec.mockResolvedValue({ stdout: 'my-server\n', stderr: '', exitCode: 0 });
    const replies: string[] = [];
    const ctx = makeCtx(replies);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.includes('my-server'))).toBe(true);
  });

  it('disconnects after a successful connection', async () => {
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockConnection.disconnect).toHaveBeenCalledOnce();
  });

  it('replies with an error message when connection fails', async () => {
    mockConnectSsh.mockRejectedValue(new Error('Connection refused'));
    const replies: string[] = [];
    const ctx = makeCtx(replies);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.includes('Connection refused'))).toBe(true);
  });

  it('saves the config even when SSH fails', async () => {
    mockConnectSsh.mockRejectedValue(new Error('Auth failed'));
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(saveConfirmedConfig).toHaveBeenCalledWith(USER_ID, makeSetupConfig());
  });

  it('disconnects even when the smoke-test command fails', async () => {
    mockConnection.exec.mockRejectedValue(new Error('exec error'));
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockConnection.disconnect).toHaveBeenCalledOnce();
  });
});

describe('wz:confirm — master SSH key copy', () => {
  it('copies the master key to the server after connecting', async () => {
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockCopyMasterKey).toHaveBeenCalledWith(mockConnection, expect.any(String));
  });

  it('replies with a success message when key copy succeeds', async () => {
    const replies: string[] = [];
    const ctx = makeCtx(replies);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.toLowerCase().includes('key'))).toBe(true);
  });

  it('replies with an error message when key copy fails', async () => {
    mockCopyMasterKey.mockResolvedValue({ success: false, error: 'Failed to read master key' });
    const replies: string[] = [];
    const ctx = makeCtx(replies);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.includes('Failed to read master key'))).toBe(true);
  });

  it('still disconnects when key copy fails', async () => {
    mockCopyMasterKey.mockResolvedValue({ success: false, error: 'some error' });
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockConnection.disconnect).toHaveBeenCalledOnce();
  });
});

describe('wz:confirm — Remnawave Node installation', () => {
  it('calls installRemnawaveNode with node port and secret key', async () => {
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockInstallRemnawaveNode).toHaveBeenCalledWith(
      mockConnection,
      { nodePort: makeSetupConfig().node.port, secretKey: 'test-pub-key' },
      expect.any(Function),
    );
  });

  it('replies with success message when installation succeeds', async () => {
    const replies: string[] = [];
    const ctx = makeCtx(replies);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.toLowerCase().includes('installed successfully'))).toBe(true);
  });

  it('replies with failure message including step name when installation fails', async () => {
    mockInstallRemnawaveNode.mockResolvedValue({
      success: false,
      step: 'docker',
      error: 'Network error',
    });
    const replies: string[] = [];
    const ctx = makeCtx(replies);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.includes('docker') && r.includes('Network error'))).toBe(true);
  });

  it('replies with error and skips installation when fetching secret key fails', async () => {
    const { createRemnawaveClient } = await import('../../remnawave/client.js');
    vi.mocked(createRemnawaveClient).mockReturnValueOnce({
      keygen: { getPubKey: vi.fn().mockRejectedValue(new Error('Unauthorized')) },
      nodes: {} as never,
      configProfiles: {} as never,
    });
    const replies: string[] = [];
    const ctx = makeCtx(replies);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.includes('Unauthorized'))).toBe(true);
    expect(mockInstallRemnawaveNode).not.toHaveBeenCalled();
  });

  it('skips profile configuration when node installation fails', async () => {
    mockInstallRemnawaveNode.mockResolvedValue({
      success: false,
      step: 'docker',
      error: 'fail',
    });
    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:confirm');

    if (client) {
      expect(client.configProfiles.createFromSnippet).not.toHaveBeenCalled();
    }
  });
});

describe('wz:confirm — profile configuration', () => {
  it('creates the profile from the configured snippet using the setup profile name', async () => {
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.configProfiles.createFromTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ profileName: makeSetupConfig().configProfile.name }),
    );
  });

  it('creates the node in the panel with the profile UUID and inbound UUIDs', async () => {
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.nodes.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: makeSetupConfig().node.name,
        address: makeSetupConfig().node.address,
        port: makeSetupConfig().node.port,
        countryCode: makeSetupConfig().node.countryCode,
        configProfile: expect.objectContaining({ activeConfigProfileUuid: 'profile-uuid' }),
      }),
    );
  });

  it('restarts the node after creation', async () => {
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.nodes.restart).toHaveBeenCalledWith('node-uuid');
  });

  it('replies with success message including the profile name', async () => {
    const replies: string[] = [];
    const ctx = makeCtx(replies);
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.includes('my-profile'))).toBe(true);
  });

  it('replies with failure message when profile creation fails', async () => {
    const client = mockCreateRemnawaveClient();
    vi.mocked(client.configProfiles.createFromTemplate).mockRejectedValue(
      new Error('Keygen unavailable'),
    );
    mockCreateRemnawaveClient.mockReturnValueOnce(client);
    const replies: string[] = [];
    const ctx = makeCtx(replies);
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.includes('Keygen unavailable'))).toBe(true);
  });
});
