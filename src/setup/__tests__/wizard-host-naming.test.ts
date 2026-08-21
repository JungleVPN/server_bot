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

import { advanceStep, getSession, patchConfig } from '../state.js';
import { handleWizardText } from '../wizard.js';

const mockGetSession = vi.mocked(getSession);
const mockPatchConfig = vi.mocked(patchConfig);
const mockAdvanceStep = vi.mocked(advanceStep);

const USER_ID = 42;

function makeSession(
  overrides: { step?: WizardSession['step']; config?: Partial<WizardConfig> } = {},
): WizardSession {
  return {
    step: overrides.step ?? 'host_address',
    config: {
      ssh: { host: '1.2.3.4', port: 22, username: 'root', password: 's3cr3t' },
      panel: { url: 'http://panel.local', apiToken: 'tok' },
      hosts: [],
      squads: [],
      currentHost: { remark: 'DE Host' },
      ...overrides.config,
    },
  };
}

function makeCtx() {
  return {
    from: { id: USER_ID },
    message: { text: 'de.example.com' },
    answerCallbackQuery: vi.fn(),
    reply: vi.fn(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockHostsList.mockResolvedValue([]);
});

describe('host_address step — host name uniqueness', () => {
  it('keeps the entered remark when it does not collide with existing hosts', async () => {
    mockGetSession.mockReturnValue(
      makeSession({ config: { currentHost: { remark: 'DE Host', address: 'de.example.com' } } }),
    );
    mockHostsList.mockResolvedValue([{ remark: 'NL Host' }]);
    const ctx = makeCtx();

    await handleWizardText(ctx as never);

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ hosts: [{ remark: 'DE Host', address: 'de.example.com' }] }),
    );
    expect(mockAdvanceStep).toHaveBeenCalledWith(USER_ID, 'host_more');
  });

  it('appends an incrementing count when the remark already exists on the panel', async () => {
    mockGetSession.mockReturnValue(
      makeSession({ config: { currentHost: { remark: 'DE Host', address: 'de.example.com' } } }),
    );
    mockHostsList.mockResolvedValue([{ remark: 'DE Host' }]);
    const ctx = makeCtx();

    await handleWizardText(ctx as never);

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ hosts: [{ remark: 'DE Host_2', address: 'de.example.com' }] }),
    );
  });

  it('also checks against hosts already added earlier in this wizard run', async () => {
    mockGetSession.mockReturnValue(
      makeSession({
        config: {
          currentHost: { remark: 'DE Host', address: 'de2.example.com' },
          hosts: [{ remark: 'DE Host', address: 'de1.example.com' }],
        },
      }),
    );
    mockHostsList.mockResolvedValue([]);
    const ctx = makeCtx();

    await handleWizardText(ctx as never);

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        hosts: [
          { remark: 'DE Host', address: 'de1.example.com' },
          { remark: 'DE Host_2', address: 'de2.example.com' },
        ],
      }),
    );
  });

  it('falls back to the entered remark when listing existing hosts fails', async () => {
    mockGetSession.mockReturnValue(
      makeSession({ config: { currentHost: { remark: 'DE Host', address: 'de.example.com' } } }),
    );
    mockHostsList.mockRejectedValue(new Error('panel unreachable'));
    const ctx = makeCtx();

    await handleWizardText(ctx as never);

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ hosts: [{ remark: 'DE Host', address: 'de.example.com' }] }),
    );
    expect(mockAdvanceStep).toHaveBeenCalledWith(USER_ID, 'host_more');
  });
});
