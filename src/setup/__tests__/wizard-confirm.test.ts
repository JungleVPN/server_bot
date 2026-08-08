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

import { connectSsh } from '../../ssh/client.js';
import { buildFinalConfig, getSession, saveConfirmedConfig } from '../state.js';

const mockConnectSsh = vi.mocked(connectSsh);
const mockGetSession = vi.mocked(getSession);
const mockBuildFinalConfig = vi.mocked(buildFinalConfig);

const USER_ID = 42;

function makeSetupConfig(): SetupConfig {
  return {
    ssh: { host: '1.2.3.4', port: 22, username: 'root', password: 's3cr3t' },
    panel: { url: 'http://panel.local', apiToken: 'tok' },
    node: { name: 'node-1', address: '1.2.3.4', port: 2222, countryCode: 'DE' },
    configProfile: { name: 'default', xrayConfig: {} },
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
