import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WizardConfig, WizardSession } from '../types.js';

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
    panel: { url: 'http://panel.local', apiToken: 'tok' },
    node: { port: 2222 },
    cloudflare: { zoneName: 'junglenode.win' },
  })),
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

const mockHostsList = vi.fn();

vi.mock('../../remnawave/client.js', () => ({
  createRemnawaveClient: vi.fn(() => ({
    hosts: { list: mockHostsList },
  })),
}));

import { getBotConfig } from '../../bot-config/store.js';
import { advanceStep, getSession, patchConfig } from '../state.js';
import { handleWizardCallback } from '../wizard.js';

const mockGetSession = vi.mocked(getSession);
const mockPatchConfig = vi.mocked(patchConfig);
const mockAdvanceStep = vi.mocked(advanceStep);
const mockGetBotConfig = vi.mocked(getBotConfig);

const USER_ID = 42;

function makeSession(
  overrides: { step?: WizardSession['step']; config?: Partial<WizardConfig> } = {},
) {
  return {
    mode: 'full',
    step: overrides.step ?? 'host_more',
    config: {
      ssh: { host: '1.2.3.4', port: 22, username: 'root', password: 's3cr3t' },
      panel: { url: 'http://panel.local', apiToken: 'tok' },
      node: {
        name: 'DE_PRIMARY',
        address: '1.2.3.4',
        port: 2222,
        countryCode: 'DE',
        type: 'PRIMARY',
      },
      hosts: [],
      squads: [],
      ...overrides.config,
    },
  } satisfies WizardSession;
}

function makeCtx() {
  return {
    from: { id: USER_ID },
    message: { text: '' },
    answerCallbackQuery: vi.fn(),
    reply: vi.fn(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockHostsList.mockResolvedValue([]);
  mockGetBotConfig.mockReturnValue({
    ssh: { port: 22, username: 'root', newPort: 1702 },
    panel: { url: 'http://panel.local', apiToken: 'tok' },
    node: { port: 2222 },
    cloudflare: { zoneName: 'junglenode.win' },
  });
});

describe('host_more → yes — subdomain construction from node name', () => {
  it('builds an address from the node name and CF_ZONE_NAME', async () => {
    mockGetSession.mockReturnValue(makeSession());
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:yes');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        hosts: [{ remark: 'DE_PRIMARY', address: 'de-primary.junglenode.win' }],
      }),
    );
    expect(mockAdvanceStep).toHaveBeenCalledWith(USER_ID, 'host_more');
  });

  it('appends an incrementing count when the remark already exists on the panel', async () => {
    mockGetSession.mockReturnValue(makeSession());
    mockHostsList.mockResolvedValue([{ remark: 'DE_PRIMARY' }]);
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:yes');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        hosts: [{ remark: 'DE_PRIMARY_2', address: 'de-primary-2.junglenode.win' }],
      }),
    );
  });

  it('also checks against hosts already added earlier in this wizard run', async () => {
    mockGetSession.mockReturnValue(
      makeSession({
        config: { hosts: [{ remark: 'DE_PRIMARY', address: 'de-primary.junglenode.win' }] },
      }),
    );
    mockHostsList.mockResolvedValue([]);
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:yes');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        hosts: [
          { remark: 'DE_PRIMARY', address: 'de-primary.junglenode.win' },
          { remark: 'DE_PRIMARY_2', address: 'de-primary-2.junglenode.win' },
        ],
      }),
    );
  });

  it('falls back to the node name when listing existing hosts fails', async () => {
    mockGetSession.mockReturnValue(makeSession());
    mockHostsList.mockRejectedValue(new Error('panel unreachable'));
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:yes');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        hosts: [{ remark: 'DE_PRIMARY', address: 'de-primary.junglenode.win' }],
      }),
    );
    expect(mockAdvanceStep).toHaveBeenCalledWith(USER_ID, 'host_more');
  });

  it('reports an error and aborts when CF_ZONE_NAME is not configured', async () => {
    mockGetSession.mockReturnValue(makeSession());
    mockGetBotConfig.mockReturnValue({
      ssh: { port: 22, username: 'root', newPort: 1702 },
      panel: { url: 'http://panel.local', apiToken: 'tok' },
      node: { port: 2222 },
      cloudflare: {},
    });
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:yes');

    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('CF_ZONE_NAME'));
    expect(mockPatchConfig).not.toHaveBeenCalled();
  });
});
