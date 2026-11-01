import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WizardSession } from '../types.js';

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

const mockNodesList = vi.fn();
const mockConfigProfilesListAll = vi.fn();
const mockHostsList = vi.fn();

vi.mock('../../remnawave/client.js', () => ({
  createRemnawaveClient: vi.fn(() => ({
    nodes: { list: mockNodesList },
    configProfiles: { listAll: mockConfigProfilesListAll },
    hosts: { list: mockHostsList },
  })),
}));

import { advanceStep, getSession, patchConfig } from '../state.js';
import { handleWizardCallback, handleWizardText } from '../wizard.js';

const mockGetSession = vi.mocked(getSession);
const mockPatchConfig = vi.mocked(patchConfig);
const mockAdvanceStep = vi.mocked(advanceStep);

const USER_ID = 42;

function makeSession(overrides: Partial<WizardSession> = {}): WizardSession {
  return {
    mode: 'full',
    step: 'node_country',
    config: {
      ssh: { host: '1.2.3.4', port: 22, username: 'root', password: 's3cr3t' },
      panel: { url: 'http://panel.local', apiToken: 'tok' },
      hosts: [],
      squads: [],
      ...overrides.config,
    },
    ...overrides,
  };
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
  mockNodesList.mockResolvedValue([]);
  mockConfigProfilesListAll.mockResolvedValue([]);
  mockHostsList.mockResolvedValue([]);
});

describe('node_country step', () => {
  it('rejects an invalid country code', async () => {
    mockGetSession.mockReturnValue(makeSession());
    const ctx = makeCtx();
    ctx.message.text = 'DEU';

    await handleWizardText(ctx as never);

    expect(mockAdvanceStep).not.toHaveBeenCalled();
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Invalid country code'));
  });

  it('stores the uppercased country code and advances to node_type', async () => {
    mockGetSession.mockReturnValue(makeSession());
    const ctx = makeCtx();
    ctx.message.text = 'de';

    await handleWizardText(ctx as never);

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ node: expect.objectContaining({ countryCode: 'DE' }) }),
    );
    expect(mockAdvanceStep).toHaveBeenCalledWith(USER_ID, 'node_type');
  });

  it('wz:def sets the default country code XX and advances to node_type', async () => {
    mockGetSession.mockReturnValue(makeSession());
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:def');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ node: expect.objectContaining({ countryCode: 'XX' }) }),
    );
    expect(mockAdvanceStep).toHaveBeenCalledWith(USER_ID, 'node_type');
  });
});

describe('node_type step', () => {
  function makeTypeSession() {
    return makeSession({
      step: 'node_type',
      config: {
        ssh: { host: '1.2.3.4', port: 22, username: 'root', password: 's3cr3t' },
        panel: { url: 'http://panel.local', apiToken: 'tok' },
        node: { address: '1.2.3.4', port: 2222, countryCode: 'DE' },
        hosts: [],
        squads: [],
      },
    });
  }

  it('wz:primary builds the name from country code and role when no collision exists', async () => {
    mockGetSession.mockReturnValue(makeTypeSession());
    mockNodesList.mockResolvedValue([]);
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:primary');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        node: expect.objectContaining({ name: 'DE_PRIMARY', type: 'PRIMARY' }),
        configProfile: { name: 'DE_PRIMARY' },
      }),
    );
    expect(mockAdvanceStep).toHaveBeenCalledWith(USER_ID, 'node_transport');
  });

  it('wz:fallback and wz:bridge use the matching role suffix and store the role', async () => {
    mockGetSession.mockReturnValue(makeTypeSession());
    mockNodesList.mockResolvedValue([]);
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:fallback');
    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        node: expect.objectContaining({ name: 'DE_FALLBACK', type: 'FALLBACK' }),
      }),
    );

    vi.clearAllMocks();
    mockGetSession.mockReturnValue(makeTypeSession());
    mockNodesList.mockResolvedValue([]);
    await handleWizardCallback(ctx as never, 'wz:bridge');
    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        node: expect.objectContaining({ name: 'DE_BRIDGE', type: 'BRIDGE' }),
      }),
    );
  });

  it('appends an incrementing count when the base name already exists among nodes', async () => {
    mockGetSession.mockReturnValue(makeTypeSession());
    mockNodesList.mockResolvedValue([{ name: 'DE_FALLBACK' }, { name: 'DE_FALLBACK_2' }]);
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:fallback');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        node: expect.objectContaining({ name: 'DE_FALLBACK_3' }),
        configProfile: { name: 'DE_FALLBACK_3' },
      }),
    );
  });

  it('falls back to FALLBACK when the country already has a primary node', async () => {
    mockGetSession.mockReturnValue(makeTypeSession());
    mockNodesList.mockResolvedValue([{ name: 'DE_PRIMARY' }]);
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:primary');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        node: expect.objectContaining({ name: 'DE_FALLBACK', type: 'FALLBACK' }),
        configProfile: { name: 'DE_FALLBACK' },
      }),
    );
  });

  it('tells the user why the role was changed to FALLBACK', async () => {
    mockGetSession.mockReturnValue(makeTypeSession());
    mockNodesList.mockResolvedValue([{ name: 'DE_PRIMARY' }]);
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:primary');

    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('FALLBACK'), expect.anything());
  });

  it('keeps PRIMARY when only another country has primaries', async () => {
    mockGetSession.mockReturnValue(makeTypeSession());
    mockNodesList.mockResolvedValue([{ name: 'NL_PRIMARY' }]);
    mockConfigProfilesListAll.mockResolvedValue([{ name: 'NL_PRIMARY' }]);
    mockHostsList.mockResolvedValue([{ remark: 'NL_PRIMARY' }]);
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:primary');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        node: expect.objectContaining({ name: 'DE_PRIMARY', type: 'PRIMARY' }),
      }),
    );
  });

  it('falls back to FALLBACK when the country already has a primary config profile', async () => {
    mockGetSession.mockReturnValue(makeTypeSession());
    mockConfigProfilesListAll.mockResolvedValue([{ name: 'DE_PRIMARY' }]);
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:primary');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        node: expect.objectContaining({ name: 'DE_FALLBACK', type: 'FALLBACK' }),
        configProfile: { name: 'DE_FALLBACK' },
      }),
    );
  });

  it('falls back to FALLBACK when the country already has a primary host', async () => {
    mockGetSession.mockReturnValue(makeTypeSession());
    mockHostsList.mockResolvedValue([{ remark: 'DE_PRIMARY' }]);
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:primary');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        node: expect.objectContaining({ name: 'DE_FALLBACK', type: 'FALLBACK' }),
        configProfile: { name: 'DE_FALLBACK' },
      }),
    );
  });

  it('appends an incrementing count when the base name already exists among config profiles', async () => {
    mockGetSession.mockReturnValue(makeTypeSession());
    mockConfigProfilesListAll.mockResolvedValue([{ name: 'DE_FALLBACK' }]);
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:fallback');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        node: expect.objectContaining({ name: 'DE_FALLBACK_2' }),
        configProfile: { name: 'DE_FALLBACK_2' },
      }),
    );
  });

  it('avoids a name already taken by an existing host', async () => {
    mockGetSession.mockReturnValue(makeTypeSession());
    mockHostsList.mockResolvedValue([{ remark: 'DE_FALLBACK' }]);
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:fallback');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        node: expect.objectContaining({ name: 'DE_FALLBACK_2' }),
        configProfile: { name: 'DE_FALLBACK_2' },
      }),
    );
  });

  it('picks a name free in both node and config profile namespaces', async () => {
    mockGetSession.mockReturnValue(makeTypeSession());
    mockNodesList.mockResolvedValue([{ name: 'DE_FALLBACK' }]);
    mockConfigProfilesListAll.mockResolvedValue([{ name: 'DE_FALLBACK_2' }]);
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:fallback');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        node: expect.objectContaining({ name: 'DE_FALLBACK_3' }),
        configProfile: { name: 'DE_FALLBACK_3' },
      }),
    );
  });

  it('still avoids taken names when only the hosts listing fails', async () => {
    mockGetSession.mockReturnValue(makeTypeSession());
    mockNodesList.mockResolvedValue([{ name: 'DE_FALLBACK' }]);
    mockConfigProfilesListAll.mockResolvedValue([{ name: 'DE_FALLBACK' }]);
    mockHostsList.mockRejectedValue(new Error('invalid host schema'));
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:fallback');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        node: expect.objectContaining({ name: 'DE_FALLBACK_2' }),
        configProfile: { name: 'DE_FALLBACK_2' },
      }),
    );
  });

  it('still detects an existing primary when only the nodes listing fails', async () => {
    mockGetSession.mockReturnValue(makeTypeSession());
    mockNodesList.mockRejectedValue(new Error('panel hiccup'));
    mockConfigProfilesListAll.mockResolvedValue([{ name: 'DE_PRIMARY' }]);
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:primary');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        node: expect.objectContaining({ name: 'DE_FALLBACK', type: 'FALLBACK' }),
      }),
    );
  });

  it('falls back to the base name when listing existing nodes fails', async () => {
    mockGetSession.mockReturnValue(makeTypeSession());
    mockNodesList.mockRejectedValue(new Error('panel unreachable'));
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:primary');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        node: expect.objectContaining({ name: 'DE_PRIMARY' }),
        configProfile: { name: 'DE_PRIMARY' },
      }),
    );
    expect(mockAdvanceStep).toHaveBeenCalledWith(USER_ID, 'node_transport');
  });
});

describe('node_transport step', () => {
  function makeTransportSession() {
    return makeSession({
      step: 'node_transport',
      config: {
        ssh: { host: '1.2.3.4', port: 22, username: 'root', password: 's3cr3t' },
        panel: { url: 'http://panel.local', apiToken: 'tok' },
        node: { address: '1.2.3.4', port: 2222, countryCode: 'DE', name: 'DE_PRIMARY' },
        configProfile: { name: 'DE_PRIMARY' },
        hosts: [],
        squads: [],
      },
    });
  }

  it('wz:grpc stores the grpc transport and advances to host_more', async () => {
    mockGetSession.mockReturnValue(makeTransportSession());
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:grpc');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ configProfile: expect.objectContaining({ transport: 'grpc' }) }),
    );
    expect(mockAdvanceStep).toHaveBeenCalledWith(USER_ID, 'host_more');
  });

  it('wz:raw stores the raw transport and advances to host_more', async () => {
    mockGetSession.mockReturnValue(makeTransportSession());
    const ctx = makeCtx();

    await handleWizardCallback(ctx as never, 'wz:raw');

    expect(mockPatchConfig).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ configProfile: expect.objectContaining({ transport: 'raw' }) }),
    );
    expect(mockAdvanceStep).toHaveBeenCalledWith(USER_ID, 'host_more');
  });
});
