import { beforeEach, describe, expect, it, vi } from 'vitest';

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
  buildServerConfig: vi.fn(),
  saveConfirmedServerConfig: vi.fn(),
  getConfirmedServerConfig: vi.fn(),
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
const mockHostsCreate = vi.fn();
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
    hosts: { list: vi.fn().mockResolvedValue([]), create: mockHostsCreate },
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
import { installRemnawaveNode } from '../../node-install/install.js';
import { installSelfsteal } from '../../selfsteal-install/install.js';
import { runJungleSetup } from '../../server-scripts/jungle-setup.js';
import { connectSsh } from '../../ssh/client.js';
import { copyMasterKey } from '../../ssh/copy-master-key.js';
import {
  advanceStep,
  buildServerConfig,
  getConfirmedConfig,
  getConfirmedPanelConfig,
  getConfirmedServerConfig,
  getSession,
  patchConfig,
  saveConfirmedServerConfig,
} from '../state.js';
import type { ServerSetupConfig, WizardSession } from '../types.js';
import { enterServerWizard, handleWizardCallback, handleWizardText } from '../wizard.js';

const mockGetSession = vi.mocked(getSession);
const mockPatchConfig = vi.mocked(patchConfig);
const mockAdvanceStep = vi.mocked(advanceStep);
const mockBuildServerConfig = vi.mocked(buildServerConfig);
const mockEnsureDnsRecord = vi.mocked(ensureDnsRecord);
const mockConnectSsh = vi.mocked(connectSsh);
const mockInstallNode = vi.mocked(installRemnawaveNode);
const mockInstallSelfsteal = vi.mocked(installSelfsteal);
const mockRunJungleSetup = vi.mocked(runJungleSetup);

const USER_ID = 42;

const connection = { exec: vi.fn(), disconnect: vi.fn() };

function makeSession(overrides: Partial<WizardSession> = {}): WizardSession {
  return {
    mode: 'server',
    step: 'ssh_host',
    config: { hosts: [], squads: [] },
    ...overrides,
  };
}

function makeServerConfig(): ServerSetupConfig {
  return {
    ssh: { host: '1.2.3.4', port: 22, username: 'root', password: 's3cr3t' },
    panel: { url: 'http://panel.local', apiToken: 'tok' },
    nodePort: 2222,
    selfstealDomain: 'nl-fallback.junglenode.win',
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
  mockBuildServerConfig.mockReturnValue(makeServerConfig());
  mockConnectSsh.mockResolvedValue(connection as never);
  connection.exec.mockResolvedValue({ stdout: 'srv\n', stderr: '', exitCode: 0 });
  vi.mocked(copyMasterKey).mockResolvedValue({ success: true });
  mockInstallNode.mockResolvedValue({ success: true });
  mockInstallSelfsteal.mockResolvedValue({ success: true } as never);
  mockRunJungleSetup.mockResolvedValue({ success: true, newSshPort: 1702 } as never);
  mockEnsureDnsRecord.mockResolvedValue({ status: 'created', name: 'nl-fallback.junglenode.win' });
});

describe('server wizard entry', () => {
  it('asks for the server address first', async () => {
    const replies: string[] = [];

    await enterServerWizard(makeCtx(replies) as never);

    expect(replies[0]).toContain('SSH');
  });
});

describe('server wizard — SSH password step', () => {
  it('goes straight to the selfsteal domain when a panel token is configured', async () => {
    mockGetSession.mockReturnValue(
      makeSession({
        step: 'ssh_password',
        config: { hosts: [], squads: [], ssh: { host: '1.2.3.4' } },
      }),
    );
    const replies: string[] = [];
    const ctx = makeCtx(replies);
    ctx.message.text = 's3cr3t';

    await handleWizardText(ctx as never);

    expect(mockAdvanceStep).toHaveBeenCalledWith(USER_ID, 'selfsteal_domain');
    expect(replies.at(-1)).toContain('domain');
  });

  it('asks for the panel token when none is configured, then for the domain', async () => {
    botConfigValue.panel.apiToken = '';
    mockGetSession.mockReturnValue(
      makeSession({
        step: 'ssh_password',
        config: { hosts: [], squads: [], ssh: { host: '1.2.3.4' } },
      }),
    );
    const ctx = makeCtx();
    ctx.message.text = 's3cr3t';
    await handleWizardText(ctx as never);
    expect(mockAdvanceStep).toHaveBeenLastCalledWith(USER_ID, 'panel_token');

    mockGetSession.mockReturnValue(makeSession({ step: 'panel_token' }));
    ctx.message.text = 'new-token';
    await handleWizardText(ctx as never);
    expect(mockAdvanceStep).toHaveBeenLastCalledWith(USER_ID, 'selfsteal_domain');
  });
});

describe('server wizard — selfsteal domain step', () => {
  it('rejects an invalid domain', async () => {
    mockGetSession.mockReturnValue(makeSession({ step: 'selfsteal_domain' }));
    const replies: string[] = [];
    const ctx = makeCtx(replies);
    ctx.message.text = 'not a domain';

    await handleWizardText(ctx as never);

    expect(mockPatchConfig).not.toHaveBeenCalled();
    expect(replies[0]).toContain('Invalid');
  });

  it('stores the lowercased domain and shows a server-only summary', async () => {
    mockGetSession.mockReturnValue(
      makeSession({
        step: 'selfsteal_domain',
        config: {
          hosts: [],
          squads: [],
          ssh: { host: '1.2.3.4', port: 22, username: 'root', password: 's3cr3t' },
        },
      }),
    );
    const replies: string[] = [];
    const ctx = makeCtx(replies);
    ctx.message.text = 'NL-Fallback.junglenode.win';

    await handleWizardText(ctx as never);

    expect(mockPatchConfig).toHaveBeenCalledWith(USER_ID, {
      selfstealDomain: 'nl-fallback.junglenode.win',
    });
    expect(mockAdvanceStep).toHaveBeenCalledWith(USER_ID, 'complete');
    const summary = replies.at(-1) ?? '';
    expect(summary).toContain('Setup Summary');
    expect(summary).toContain('SSH');
    expect(summary).not.toContain('Config Profile');
  });
});

describe('server wizard — confirm', () => {
  async function confirm(replies: string[] = []) {
    mockGetSession.mockReturnValue(makeSession({ step: 'complete' }));
    await handleWizardCallback(makeCtx(replies) as never, 'wz:confirm');
  }

  it('saves the server config so a retry can resume', async () => {
    await confirm();

    expect(saveConfirmedServerConfig).toHaveBeenCalledWith(USER_ID, makeServerConfig());
  });

  it('creates the DNS record for the selfsteal domain pointing at the server', async () => {
    await confirm();

    expect(mockEnsureDnsRecord).toHaveBeenCalledWith(
      { apiToken: 'cf-tok', zoneName: 'junglenode.win' },
      { name: 'nl-fallback.junglenode.win', content: '1.2.3.4' },
    );
  });

  it('installs the node with the panel secret key, selfsteal and jungle scripts', async () => {
    await confirm();

    expect(mockInstallNode).toHaveBeenCalledWith(
      connection,
      { nodePort: 2222, secretKey: 'pub-key' },
      expect.any(Function),
    );
    expect(mockInstallSelfsteal).toHaveBeenCalledWith(
      connection,
      { domain: 'nl-fallback.junglenode.win', port: 9443 },
      expect.any(Function),
    );
    expect(mockRunJungleSetup).toHaveBeenCalled();
  });

  it('uses the suffixed domain for selfsteal when DNS had to rename it', async () => {
    mockEnsureDnsRecord.mockResolvedValue({
      status: 'created',
      name: 'nl-fallback-2.junglenode.win',
    });

    await confirm();

    expect(mockInstallSelfsteal).toHaveBeenCalledWith(
      connection,
      { domain: 'nl-fallback-2.junglenode.win', port: 9443 },
      expect.any(Function),
    );
  });

  it('creates nothing in the Remnawave panel', async () => {
    await confirm();

    expect(mockCreateFromTemplate).not.toHaveBeenCalled();
    expect(mockEnsureNode).not.toHaveBeenCalled();
    expect(mockHostsCreate).not.toHaveBeenCalled();
  });
});

describe('server wizard — retry', () => {
  it('resumes from the saved server config', async () => {
    vi.mocked(getConfirmedConfig).mockReturnValue(undefined);
    vi.mocked(getConfirmedPanelConfig).mockReturnValue(undefined);
    vi.mocked(getConfirmedServerConfig).mockReturnValue(makeServerConfig());

    await handleWizardCallback(makeCtx() as never, 'wz:retry');

    expect(mockInstallNode).toHaveBeenCalled();
    expect(mockEnsureNode).not.toHaveBeenCalled();
  });
});
