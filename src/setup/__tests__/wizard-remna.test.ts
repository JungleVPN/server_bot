import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelSetupConfig, WizardSession } from '../types.js';

vi.mock('../../ssh/client.js', () => ({ connectSsh: vi.fn() }));
vi.mock('../../ssh/copy-master-key.js', () => ({ copyMasterKey: vi.fn() }));
vi.mock('../../cloudflare/dns.js', () => ({ ensureDnsRecord: vi.fn() }));
vi.mock('../../node-install/install.js', () => ({ installRemnawaveNode: vi.fn() }));
vi.mock('../../selfsteal-install/install.js', () => ({ installSelfsteal: vi.fn() }));
vi.mock('../../server-scripts/jungle-setup.js', () => ({ runJungleSetup: vi.fn() }));

vi.mock('../state.js', () => ({
  getSession: vi.fn(),
  clearSession: vi.fn(),
  buildFinalConfig: vi.fn(),
  buildPanelConfig: vi.fn(),
  saveConfirmedConfig: vi.fn(),
  saveConfirmedPanelConfig: vi.fn(),
  getConfirmedConfig: vi.fn(),
  getConfirmedPanelConfig: vi.fn(),
  patchConfig: vi.fn(),
  advanceStep: vi.fn(),
  hasJungleSetupRun: vi.fn(),
  markJungleSetupRun: vi.fn(),
  isPhaseComplete: vi.fn(() => false),
  markPhaseComplete: vi.fn(),
  clearConfirmProgress: vi.fn(),
}));

const botConfigValue = {
  ssh: { port: 22, username: 'root', newPort: 1702 },
  panel: { url: 'http://panel.local', apiToken: 'tok' },
  node: { port: 2222 },
  cloudflare: { zoneName: 'junglenode.win', apiToken: 'cf-tok' },
};

vi.mock('../../bot-config/store.js', () => ({
  getBotConfig: vi.fn(() => botConfigValue),
  setPanelApiToken: vi.fn(),
}));

vi.mock('../../config.js', () => ({
  config: {
    botToken: 'test',
    adminIds: [],
    masterSshKeyPath: '/home/test/.ssh/master',
    adminSquadUuid: null,
  },
}));

const mockCreateFromTemplate = vi.fn();
const mockEnsureNode = vi.fn();

vi.mock('../../remnawave/client.js', () => ({
  createRemnawaveClient: vi.fn(() => ({
    keygen: { getPubKey: vi.fn().mockResolvedValue('pub-key') },
    nodes: {
      list: vi.fn().mockResolvedValue([]),
      ensureNode: mockEnsureNode,
    },
    configProfiles: {
      listAll: vi.fn().mockResolvedValue([]),
      createFromTemplate: mockCreateFromTemplate,
      ensureVirtualProfile: vi.fn().mockRejectedValue(new Error('no virtual profile')),
      getInboundUuids: vi.fn().mockResolvedValue(['inbound-uuid']),
    },
    hosts: { list: vi.fn().mockResolvedValue([]), create: vi.fn().mockResolvedValue({}) },
    subscriptionTemplates: {
      findUuidByName: vi.fn().mockResolvedValue('tpl-uuid'),
      create: vi.fn(),
      updateJson: vi.fn(),
    },
    internalSquads: { getInboundUuids: vi.fn(), updateInbounds: vi.fn() },
    users: {
      ensureServiceUser: vi.fn().mockResolvedValue({ username: 'RU_RU' }),
    },
  })),
}));

import { ensureDnsRecord } from '../../cloudflare/dns.js';
import { connectSsh } from '../../ssh/client.js';
import {
  advanceStep,
  buildPanelConfig,
  getSession,
  patchConfig,
  saveConfirmedPanelConfig,
} from '../state.js';
import { enterRemnaWizard, handleWizardCallback, handleWizardText } from '../wizard.js';

const mockGetSession = vi.mocked(getSession);
const mockPatchConfig = vi.mocked(patchConfig);
const mockAdvanceStep = vi.mocked(advanceStep);
const mockBuildPanelConfig = vi.mocked(buildPanelConfig);
const mockConnectSsh = vi.mocked(connectSsh);
const mockEnsureDnsRecord = vi.mocked(ensureDnsRecord);

const USER_ID = 42;

function makeSession(overrides: Partial<WizardSession> = {}): WizardSession {
  return {
    mode: 'remna',
    step: 'node_address',
    config: { hosts: [], squads: [] },
    ...overrides,
  };
}

function makePanelConfig(): PanelSetupConfig {
  return {
    panel: { url: 'http://panel.local', apiToken: 'tok' },
    node: {
      name: 'DE_PRIMARY',
      address: '1.2.3.4',
      port: 2222,
      countryCode: 'DE',
      type: 'PRIMARY',
    },
    configProfile: { name: 'DE_PRIMARY' },
    hosts: [{ remark: 'DE_PRIMARY', address: 'de-primary.junglenode.win' }],
  };
}

function makeCtx(replies: string[] = []) {
  return {
    from: { id: USER_ID },
    message: { text: '' },
    answerCallbackQuery: vi.fn(),
    reply: vi.fn(async (text: string) => {
      replies.push(text);
    }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  botConfigValue.panel.apiToken = 'tok';
  mockCreateFromTemplate.mockResolvedValue({ uuid: 'profile-uuid', name: 'DE_PRIMARY' });
  mockEnsureNode.mockResolvedValue({ uuid: 'node-uuid' });
  mockBuildPanelConfig.mockReturnValue(makePanelConfig());
});

describe('remna wizard entry', () => {
  it('asks for the node address instead of SSH credentials', async () => {
    const replies: string[] = [];
    const ctx = makeCtx(replies);

    await enterRemnaWizard(ctx as never);

    expect(replies[0]).toContain('address');
    expect(replies[0]?.toLowerCase()).not.toContain('password');
  });
});

describe('remna wizard — node address step', () => {
  it('rejects an invalid address', async () => {
    mockGetSession.mockReturnValue(makeSession());
    const replies: string[] = [];
    const ctx = makeCtx(replies);
    ctx.message.text = 'not a host';

    await handleWizardText(ctx as never);

    expect(mockAdvanceStep).not.toHaveBeenCalled();
    expect(replies[0]).toContain('Invalid');
  });

  it('stores the address with the default node port and moves to the country step', async () => {
    mockGetSession.mockReturnValue(makeSession());
    const ctx = makeCtx();
    ctx.message.text = '1.2.3.4';

    await handleWizardText(ctx as never);

    expect(mockPatchConfig).toHaveBeenCalledWith(USER_ID, {
      panel: { url: 'http://panel.local', apiToken: 'tok' },
      node: { address: '1.2.3.4', port: 2222 },
    });
    expect(mockAdvanceStep).toHaveBeenCalledWith(USER_ID, 'node_country');
  });

  it('asks for the panel token first when none is configured', async () => {
    botConfigValue.panel.apiToken = '';
    mockGetSession.mockReturnValue(makeSession());
    const ctx = makeCtx();
    ctx.message.text = '1.2.3.4';

    await handleWizardText(ctx as never);

    expect(mockAdvanceStep).toHaveBeenCalledWith(USER_ID, 'panel_token');
  });
});

describe('remna wizard — summary', () => {
  it('omits the SSH section from the summary', async () => {
    mockGetSession.mockReturnValue(
      makeSession({ step: 'host_more', config: { ...makePanelConfig(), squads: [] } }),
    );
    const replies: string[] = [];
    const ctx = makeCtx(replies);

    await handleWizardCallback(ctx as never, 'wz:no');

    const summary = replies.at(-1) ?? '';
    expect(summary).toContain('Setup Summary');
    expect(summary).not.toContain('SSH');
    expect(summary).toContain('DE_PRIMARY');
  });
});

describe('remna wizard — confirm', () => {
  it('configures the panel without connecting over SSH or touching DNS', async () => {
    mockGetSession.mockReturnValue(makeSession({ step: 'complete' }));
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockCreateFromTemplate).toHaveBeenCalledWith({
      profileName: 'DE_PRIMARY',
      nodeAddress: '1.2.3.4',
      serverNames: ['de-primary.junglenode.win'],
    });
    expect(mockConnectSsh).not.toHaveBeenCalled();
    expect(mockEnsureDnsRecord).not.toHaveBeenCalled();
  });

  it('does not create the node in the panel', async () => {
    mockGetSession.mockReturnValue(makeSession({ step: 'complete' }));
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockEnsureNode).not.toHaveBeenCalled();
  });

  it('saves the confirmed panel config so it can be retried', async () => {
    mockGetSession.mockReturnValue(makeSession({ step: 'complete' }));
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(saveConfirmedPanelConfig).toHaveBeenCalledWith(USER_ID, makePanelConfig());
  });

  it('reports incomplete data instead of calling the panel', async () => {
    mockBuildPanelConfig.mockReturnValue(null);
    mockGetSession.mockReturnValue(makeSession({ step: 'complete' }));
    const replies: string[] = [];
    const ctx = makeCtx(replies);

    await handleWizardCallback(ctx as never, 'wz:confirm');

    expect(mockCreateFromTemplate).not.toHaveBeenCalled();
    expect(replies.some((r) => r.includes('incomplete'))).toBe(true);
  });
});
