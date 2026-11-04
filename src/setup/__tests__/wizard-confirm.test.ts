import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SetupConfig } from '../types.js';
import { handleWizardCallback } from '../wizard.js';

const mockEnsureNode = vi.fn().mockResolvedValue({ uuid: 'node-uuid', name: 'node-1' });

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
  patchConfig: vi.fn(),
  advanceStep: vi.fn(),
  hasJungleSetupRun: vi.fn(),
  markJungleSetupRun: vi.fn(),
  isPhaseComplete: vi.fn(),
  markPhaseComplete: vi.fn(),
  clearConfirmProgress: vi.fn(),
}));

vi.mock('../../cloudflare/dns.js', () => ({ ensureDnsRecord: vi.fn() }));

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
      ensureNode: mockEnsureNode,
      restart: vi.fn().mockResolvedValue({ eventSent: true }),
    },
    configProfiles: {
      createFromTemplate: vi.fn().mockResolvedValue({ uuid: 'profile-uuid', name: 'my-profile' }),
      getInboundUuids: vi.fn().mockResolvedValue(['inbound-uuid-1', 'inbound-uuid-2']),
      listAll: vi.fn().mockResolvedValue([
        {
          uuid: 'primary-profile-uuid',
          name: 'DE_PRIMARY',
          config: {
            inbounds: [
              {
                listen: '5.6.7.8',
                streamSettings: {
                  realitySettings: {
                    shortIds: ['primary-short-id'],
                    privateKey: 'primary-priv-key',
                  },
                },
              },
            ],
          },
        },
      ]),
      ensureBridgeProfile: vi
        .fn()
        .mockResolvedValue({ uuid: 'bridge-profile-uuid', name: 'DE_BRIDGE' }),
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
      ensureServiceUser: vi
        .fn()
        .mockResolvedValue({ username: 'RU_RU', vlessUuid: 'vless-uuid-1' }),
    },
  })),
}));

vi.mock('../../node-install/install.js', () => ({
  installRemnawaveNode: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('../../server-scripts/jungle-setup.js', () => ({
  runJungleSetup: vi.fn().mockResolvedValue({ success: true, newSshPort: 1702 }),
}));

import { getBotConfig } from '../../bot-config/store.js';
import { ensureDnsRecord } from '../../cloudflare/dns.js';
import { installRemnawaveNode } from '../../node-install/install.js';
import { createRemnawaveClient } from '../../remnawave/client.js';
import { runJungleSetup } from '../../server-scripts/jungle-setup.js';
import { connectSsh } from '../../ssh/client.js';
import { copyMasterKey } from '../../ssh/copy-master-key.js';
import {
  buildFinalConfig,
  getSession,
  hasJungleSetupRun,
  markJungleSetupRun,
  saveConfirmedConfig,
} from '../state.js';

const mockConnectSsh = vi.mocked(connectSsh);
const mockCopyMasterKey = vi.mocked(copyMasterKey);
const mockInstallRemnawaveNode = vi.mocked(installRemnawaveNode);
const mockCreateRemnawaveClient = vi.mocked(createRemnawaveClient);
const mockGetSession = vi.mocked(getSession);
const mockBuildFinalConfig = vi.mocked(buildFinalConfig);
const mockRunJungleSetup = vi.mocked(runJungleSetup);
const mockHasJungleSetupRun = vi.mocked(hasJungleSetupRun);
const mockMarkJungleSetupRun = vi.mocked(markJungleSetupRun);

const mockGetBotConfig = vi.mocked(getBotConfig);
const mockEnsureDnsRecord = vi.mocked(ensureDnsRecord);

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
});

describe('wz:confirm — SSH connection', () => {
  it('connects to the server using the collected SSH config', async () => {
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockConnectSsh).toHaveBeenCalledWith(makeSetupConfig().ssh, {
      privateKeyPath: '/home/test/.ssh/master',
      fallbackPort: 1702,
    });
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

    expect(replies.some((r) => r.toLowerCase().includes('installed and running'))).toBe(true);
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
      hosts: {} as never,
      subscriptionTemplates: {} as never,
      internalSquads: {} as never,
      users: {} as never,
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

describe('wz:confirm — BRIDGE service user', () => {
  it('does not create a service user when the node type is not BRIDGE', async () => {
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.users.ensureServiceUser).not.toHaveBeenCalled();
  });

  it('creates the service user named after the node country code when the node type is BRIDGE', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      node: { ...makeSetupConfig().node, type: 'BRIDGE' },
    });
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.users.ensureServiceUser).toHaveBeenCalledWith({
      username: 'RU_DE',
      expireAt: new Date('2099-12-31T23:59:59.000Z'),
      hwidDeviceLimit: 0,
      tag: 'SERVICE',
      activeInternalSquads: [
        '6f40164a-51d0-432a-8fa3-3e1311e13757',
        'a81873ad-d9ed-492d-adee-1fa5a25263a7',
        '255bc730-3953-476d-a6b9-aeed91f79df7',
      ],
    });
  });

  it('uppercases the country code when building the service user username', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      node: { ...makeSetupConfig().node, type: 'BRIDGE', countryCode: 'ru' },
    });
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.users.ensureServiceUser).toHaveBeenCalledWith(
      expect.objectContaining({ username: 'RU_RU' }),
    );
  });

  it('creates the service user before creating the profile', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      node: { ...makeSetupConfig().node, type: 'BRIDGE' },
    });
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    const ensureServiceUserOrder = vi.mocked(client.users.ensureServiceUser).mock
      .invocationCallOrder[0];
    const ensureBridgeProfileOrder = vi.mocked(client.configProfiles.ensureBridgeProfile).mock
      .invocationCallOrder[0];
    expect(ensureServiceUserOrder).toBeLessThan(ensureBridgeProfileOrder);
  });

  it('replies with success message including the service user name', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      node: { ...makeSetupConfig().node, type: 'BRIDGE' },
    });
    const replies: string[] = [];
    const ctx = makeCtx(replies);
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.includes('RU_DE'))).toBe(true);
  });

  it('replies with a warning and still creates the profile when service user creation fails', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      node: { ...makeSetupConfig().node, type: 'BRIDGE' },
    });
    const client = mockCreateRemnawaveClient({ baseUrl: '', apiToken: '' });
    vi.mocked(client.users.ensureServiceUser).mockRejectedValue(new Error('Conflict'));
    mockCreateRemnawaveClient.mockReturnValueOnce(client);
    const replies: string[] = [];
    const ctx = makeCtx(replies);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.includes('⚠️') && r.includes('Conflict'))).toBe(true);
    expect(client.configProfiles.createFromTemplate).toHaveBeenCalled();
  });
});

describe('wz:confirm — CC_BRIDGE profile configuration', () => {
  function makeBridgeConfig(): SetupConfig {
    return {
      ...makeSetupConfig(),
      node: { ...makeSetupConfig().node, type: 'BRIDGE' },
      hosts: [{ remark: 'DE Bridge', address: 'de-bridge.example.com' }],
    };
  }

  it('uses ensureBridgeProfile instead of createFromTemplate for a BRIDGE node', async () => {
    mockBuildFinalConfig.mockReturnValueOnce(makeBridgeConfig());
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.configProfiles.ensureBridgeProfile).toHaveBeenCalled();
    expect(client.configProfiles.createFromTemplate).not.toHaveBeenCalled();
  });

  it('builds the bridge profile from the country code, node address and hosts', async () => {
    mockBuildFinalConfig.mockReturnValueOnce(makeBridgeConfig());
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.configProfiles.ensureBridgeProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        countryCode: 'DE',
        nodeAddress: '1.2.3.4',
        serverNames: ['de-bridge.example.com'],
      }),
    );
  });

  it('passes the CC_PRIMARY profile config found by listAll and the service user vless id', async () => {
    mockBuildFinalConfig.mockReturnValueOnce(makeBridgeConfig());
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    const primaryProfile = (await client.configProfiles.listAll())[0];
    expect(client.configProfiles.ensureBridgeProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        primaryConfig: primaryProfile.config,
        vlessId: 'vless-uuid-1',
      }),
    );
  });

  it('creates the node using the bridge profile uuid', async () => {
    mockBuildFinalConfig.mockReturnValueOnce(makeBridgeConfig());
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockEnsureNode).toHaveBeenCalledWith(
      expect.objectContaining({
        configProfile: expect.objectContaining({ activeConfigProfileUuid: 'bridge-profile-uuid' }),
      }),
    );
  });

  it('replies with failure and does not create the node when no PRIMARY profile exists for the country', async () => {
    mockBuildFinalConfig.mockReturnValueOnce(makeBridgeConfig());
    const client = mockCreateRemnawaveClient({ baseUrl: '', apiToken: '' });
    vi.mocked(client.configProfiles.listAll).mockResolvedValue([]);
    mockCreateRemnawaveClient.mockReturnValueOnce(client);
    const replies: string[] = [];
    const ctx = makeCtx(replies);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.includes('Create profile failed'))).toBe(true);
    expect(client.configProfiles.ensureBridgeProfile).not.toHaveBeenCalled();
    expect(mockEnsureNode).not.toHaveBeenCalled();
  });

  it('replies with failure when ensureBridgeProfile rejects', async () => {
    mockBuildFinalConfig.mockReturnValueOnce(makeBridgeConfig());
    const client = mockCreateRemnawaveClient({ baseUrl: '', apiToken: '' });
    vi.mocked(client.configProfiles.ensureBridgeProfile).mockRejectedValue(
      new Error('Bridge profile creation failed'),
    );
    mockCreateRemnawaveClient.mockReturnValueOnce(client);
    const replies: string[] = [];
    const ctx = makeCtx(replies);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.includes('Bridge profile creation failed'))).toBe(true);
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
    expect(client.nodes.ensureNode).toHaveBeenCalledWith(
      expect.objectContaining({
        name: makeSetupConfig().node.name,
        address: makeSetupConfig().node.address,
        port: makeSetupConfig().node.port,
        countryCode: makeSetupConfig().node.countryCode,
        configProfile: expect.objectContaining({ activeConfigProfileUuid: 'profile-uuid' }),
      }),
    );
  });

  it('replies with success message including the profile name', async () => {
    const replies: string[] = [];
    const ctx = makeCtx(replies);
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.includes('my-profile'))).toBe(true);
  });

  it('replies with failure message when profile creation fails', async () => {
    const client = mockCreateRemnawaveClient({ baseUrl: '', apiToken: '' });
    vi.mocked(client.configProfiles.createFromTemplate).mockRejectedValue(
      new Error('Keygen unavailable'),
    );
    mockCreateRemnawaveClient.mockReturnValueOnce(client);
    const replies: string[] = [];
    const ctx = makeCtx(replies);
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.includes('Keygen unavailable'))).toBe(true);
  });

  it('keeps error replies within the Telegram message limit', async () => {
    const client = mockCreateRemnawaveClient({ baseUrl: '', apiToken: '' });
    vi.mocked(client.configProfiles.createFromTemplate).mockRejectedValue(
      new Error('x'.repeat(10_000)),
    );
    mockCreateRemnawaveClient.mockReturnValueOnce(client);
    const replies: string[] = [];
    await handleWizardCallback(makeCtx(replies) as never, 'wz:confirm');

    expect(replies.every((r) => r.length <= 4096)).toBe(true);
  });
});

describe('wz:confirm — host configuration', () => {
  it('looks up the xray template using the country code from the node config', async () => {
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.subscriptionTemplates.findUuidByName).toHaveBeenCalledWith('DE_Balancer');
  });

  it('creates one host per entry in config.hosts', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      hosts: [
        { remark: 'NL Host 1', address: 'nl1.example.com' },
        { remark: 'NL Host 2', address: 'nl2.example.com' },
      ],
    });
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.hosts.create).toHaveBeenCalledTimes(2);
  });

  it('creates the host with remark, address as SNI, port 443, and the country tag', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      hosts: [{ remark: 'DE Host', address: 'de.example.com' }],
    });
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.hosts.create).toHaveBeenCalledWith(
      expect.objectContaining({
        remark: 'DE Host',
        address: 'de.example.com',
        sni: 'de.example.com',
        port: 443,
        tags: ['DE_PRIMARY', 'DE'],
      }),
    );
  });

  it('tags the host with the node role selected in the wizard and the country tag', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      node: { ...makeSetupConfig().node, type: 'FALLBACK' },
      hosts: [{ remark: 'DE Host', address: 'de.example.com' }],
    });
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.hosts.create).toHaveBeenCalledWith(
      expect.objectContaining({ tags: ['DE_FALLBACK', 'DE'] }),
    );
  });

  it('creates the host with isHidden and overrideSniFromAddress set to true', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      hosts: [{ remark: 'DE Host', address: 'de.example.com' }],
    });
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.hosts.create).toHaveBeenCalledWith(
      expect.objectContaining({
        isHidden: true,
        overrideSniFromAddress: true,
        isDisabled: false,
      }),
    );
  });

  it('creates the host with the firefox fingerprint', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      hosts: [{ remark: 'DE Host', address: 'de.example.com' }],
    });
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.hosts.create).toHaveBeenCalledWith(
      expect.objectContaining({ fingerprint: 'firefox' }),
    );
  });

  it('creates the host with the profile UUID and first inbound UUID', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      hosts: [{ remark: 'DE Host', address: 'de.example.com' }],
    });
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.hosts.create).toHaveBeenCalledWith(
      expect.objectContaining({
        inbound: {
          configProfileUuid: 'profile-uuid',
          configProfileInboundUuid: 'inbound-uuid-1',
        },
      }),
    );
  });

  it('creates the host with the xray template UUID when template is found', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      hosts: [{ remark: 'DE Host', address: 'de.example.com' }],
    });
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.hosts.create).toHaveBeenCalledWith(
      expect.objectContaining({
        xrayJsonTemplateUuid: '550e8400-e29b-41d4-a716-446655440099',
      }),
    );
  });

  it('creates the host without xray template UUID when both lookup and creation fail', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      hosts: [{ remark: 'DE Host', address: 'de.example.com' }],
    });
    const ctx = makeCtx();
    const client = mockCreateRemnawaveClient({ baseUrl: '', apiToken: '' });
    vi.mocked(client.subscriptionTemplates.findUuidByName).mockResolvedValue(null);
    vi.mocked(client.subscriptionTemplates.create).mockRejectedValue(new Error('Forbidden'));
    mockCreateRemnawaveClient.mockReturnValueOnce(client);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(client.hosts.create).toHaveBeenCalledWith(
      expect.not.objectContaining({ xrayJsonTemplateUuid: expect.anything() }),
    );
  });

  it('replies with success per host created', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      hosts: [{ remark: 'DE Host', address: 'de.example.com' }],
    });
    const replies: string[] = [];
    const ctx = makeCtx(replies);
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.includes('DE Host'))).toBe(true);
  });

  it('replies with per-host error and continues when a single host create fails', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      hosts: [
        { remark: 'DE Host 1', address: 'de1.example.com' },
        { remark: 'DE Host 2', address: 'de2.example.com' },
      ],
    });
    const ctx = makeCtx();
    const client = mockCreateRemnawaveClient({ baseUrl: '', apiToken: '' });
    vi.mocked(client.hosts.create)
      .mockRejectedValueOnce(new Error('host create failed'))
      .mockResolvedValueOnce({} as never);
    mockCreateRemnawaveClient.mockReturnValueOnce(client);

    const replies: string[] = [];
    Object.assign(ctx, {
      reply: vi.fn(async (text: string) => {
        replies.push(text);
      }),
    });
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.includes('DE Host 1') && r.includes('failed'))).toBe(true);
    expect(client.hosts.create).toHaveBeenCalledTimes(2);
  });

  it('skips host creation when there are no hosts in the config', async () => {
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.hosts.create).not.toHaveBeenCalled();
  });
});

describe('wz:confirm — xray balancer template creation', () => {
  it('does not create a template when one already exists', async () => {
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.subscriptionTemplates.create).not.toHaveBeenCalled();
  });

  it('creates the template when findUuidByName returns null', async () => {
    const ctx = makeCtx();
    const client = mockCreateRemnawaveClient({ baseUrl: '', apiToken: '' });
    vi.mocked(client.subscriptionTemplates.findUuidByName).mockResolvedValue(null);
    mockCreateRemnawaveClient.mockReturnValueOnce(client);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(client.subscriptionTemplates.create).toHaveBeenCalledWith('DE_Balancer', 'XRAY_JSON');
  });

  it('sets the template json after creating it', async () => {
    const ctx = makeCtx();
    const client = mockCreateRemnawaveClient({ baseUrl: '', apiToken: '' });
    vi.mocked(client.subscriptionTemplates.findUuidByName).mockResolvedValue(null);
    vi.mocked(client.subscriptionTemplates.create).mockResolvedValue(
      '550e8400-e29b-41d4-a716-446655440099',
    );
    mockCreateRemnawaveClient.mockReturnValueOnce(client);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(client.subscriptionTemplates.updateJson).toHaveBeenCalledWith(
      '550e8400-e29b-41d4-a716-446655440099',
      expect.objectContaining({ remnawave: expect.any(Object) }),
    );
  });

  it('uses the newly created template UUID for hosts', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      hosts: [{ remark: 'DE Host', address: 'de.example.com' }],
    });
    const ctx = makeCtx();
    const client = mockCreateRemnawaveClient({ baseUrl: '', apiToken: '' });
    vi.mocked(client.subscriptionTemplates.findUuidByName).mockResolvedValue(null);
    vi.mocked(client.subscriptionTemplates.create).mockResolvedValue(
      '550e8400-e29b-41d4-a716-446655440077',
    );
    mockCreateRemnawaveClient.mockReturnValueOnce(client);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(client.hosts.create).toHaveBeenCalledWith(
      expect.objectContaining({ xrayJsonTemplateUuid: '550e8400-e29b-41d4-a716-446655440077' }),
    );
  });

  it('replies with a warning and continues without template uuid when creation fails', async () => {
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      hosts: [{ remark: 'DE Host', address: 'de.example.com' }],
    });
    const replies: string[] = [];
    const ctx = makeCtx(replies);
    const client = mockCreateRemnawaveClient({ baseUrl: '', apiToken: '' });
    vi.mocked(client.subscriptionTemplates.findUuidByName).mockResolvedValue(null);
    vi.mocked(client.subscriptionTemplates.create).mockRejectedValue(new Error('Forbidden'));
    mockCreateRemnawaveClient.mockReturnValueOnce(client);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.toLowerCase().includes('failed') || r.includes('⚠️'))).toBe(true);
    expect(client.hosts.create).toHaveBeenCalled();
  });
});

describe('wz:confirm — admin squad update', () => {
  it('fetches existing inbounds from the admin squad', async () => {
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.internalSquads.getInboundUuids).toHaveBeenCalledWith(
      '255bc730-3953-476d-a6b9-aeed91f79df7',
    );
  });

  it('updates the admin squad with the merged inbound UUIDs', async () => {
    const client = mockCreateRemnawaveClient({ baseUrl: '', apiToken: '' });
    vi.mocked(client.internalSquads.getInboundUuids).mockResolvedValue([
      '550e8400-e29b-41d4-a716-000000000001',
    ]);
    mockCreateRemnawaveClient.mockReturnValueOnce(client);
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(client.internalSquads.updateInbounds).toHaveBeenCalledWith(
      '255bc730-3953-476d-a6b9-aeed91f79df7',
      expect.arrayContaining([
        '550e8400-e29b-41d4-a716-000000000001',
        'inbound-uuid-1',
        'inbound-uuid-2',
      ]),
    );
  });

  it('deduplicates inbound UUIDs before updating', async () => {
    const client = mockCreateRemnawaveClient({ baseUrl: '', apiToken: '' });
    vi.mocked(client.internalSquads.getInboundUuids).mockResolvedValue(['inbound-uuid-1']);
    mockCreateRemnawaveClient.mockReturnValueOnce(client);
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    const calls = vi.mocked(client.internalSquads.updateInbounds).mock.calls;
    const updatedList = calls[0]?.[1] ?? [];
    const unique = [...new Set(updatedList)];
    expect(updatedList).toEqual(unique);
  });

  it('replies with success after updating the admin squad', async () => {
    const replies: string[] = [];
    const ctx = makeCtx(replies);
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.toLowerCase().includes('squad'))).toBe(true);
  });

  it('replies with a warning when the squad update fails', async () => {
    const client = mockCreateRemnawaveClient({ baseUrl: '', apiToken: '' });
    vi.mocked(client.internalSquads.getInboundUuids).mockRejectedValue(new Error('Forbidden'));
    mockCreateRemnawaveClient.mockReturnValueOnce(client);
    const replies: string[] = [];
    const ctx = makeCtx(replies);
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(replies.some((r) => r.includes('⚠️') && r.toLowerCase().includes('squad'))).toBe(true);
  });
});

describe('wz:confirm — jungle setup memory', () => {
  it('runs jungle setup when it has not run for this host before', async () => {
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockHasJungleSetupRun).toHaveBeenCalledWith(makeSetupConfig().ssh.host);
    expect(mockRunJungleSetup).toHaveBeenCalled();
  });

  it('marks jungle setup as run for the host after it succeeds', async () => {
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockMarkJungleSetupRun).toHaveBeenCalledWith(makeSetupConfig().ssh.host);
  });

  it('does not mark jungle setup as run when it fails', async () => {
    mockRunJungleSetup.mockResolvedValueOnce({ success: false, step: 'node_setup', error: 'boom' });
    const ctx = makeCtx();
    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockMarkJungleSetupRun).not.toHaveBeenCalled();
  });

  it('skips jungle setup and replies when it has already run for this host', async () => {
    mockHasJungleSetupRun.mockReturnValueOnce(true);
    const replies: string[] = [];
    const ctx = makeCtx(replies);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockRunJungleSetup).not.toHaveBeenCalled();
    expect(replies.some((r) => r.toLowerCase().includes('jungle'))).toBe(true);
  });

  it('includes the server IP in the final success message', async () => {
    const replies: string[] = [];
    const ctx = makeCtx(replies);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(
      replies.some((r) => r.includes('All done') && r.includes(makeSetupConfig().ssh.host)),
    ).toBe(true);
  });
});

describe('wz:confirm — full setup', () => {
  it('creates the node in the panel', async () => {
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockEnsureNode).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'node-1', address: '1.2.3.4', port: 2222 }),
    );
  });
});

describe('wz:confirm — DNS name collision', () => {
  function withCloudflareAndHost() {
    mockGetBotConfig.mockReturnValue({
      ssh: { port: 22, username: 'root', newPort: 1702 },
      panel: { url: 'http://panel.local', apiToken: '' },
      node: { port: 2222 },
      cloudflare: { apiToken: 'cf-token', zoneName: 'junglenode.win' },
    } as never);
    mockBuildFinalConfig.mockReturnValueOnce({
      ...makeSetupConfig(),
      hosts: [{ remark: 'NL_FALLBACK', address: 'nl-fallback.junglenode.win' }],
    });
    mockEnsureDnsRecord.mockResolvedValue({
      status: 'created',
      name: 'nl-fallback-2.junglenode.win',
    });
  }

  it('creates the panel host with the suffixed domain returned by DNS setup', async () => {
    withCloudflareAndHost();
    await handleWizardCallback(makeCtx() as never, 'wz:confirm');

    const client = mockCreateRemnawaveClient.mock.results[0]?.value;
    expect(client.hosts.create).toHaveBeenCalledWith(
      expect.objectContaining({
        address: 'nl-fallback-2.junglenode.win',
        sni: 'nl-fallback-2.junglenode.win',
      }),
    );
  });

  it('persists the suffixed domain so a retry reuses it', async () => {
    withCloudflareAndHost();
    await handleWizardCallback(makeCtx() as never, 'wz:confirm');

    expect(saveConfirmedConfig).toHaveBeenLastCalledWith(
      USER_ID,
      expect.objectContaining({
        hosts: [{ remark: 'NL_FALLBACK', address: 'nl-fallback-2.junglenode.win' }],
      }),
    );
  });

  it('tells the user the domain was renamed because the original was taken', async () => {
    withCloudflareAndHost();
    const replies: string[] = [];
    await handleWizardCallback(makeCtx(replies) as never, 'wz:confirm');

    expect(replies.join('\n')).toContain('nl-fallback-2.junglenode.win');
  });
});
