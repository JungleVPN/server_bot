import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SshConfig } from '../../setup/types.js';
import type { SshConnection } from '../../ssh/client.js';
import { connectSsh } from '../../ssh/client.js';
import { runJungleSetup } from '../jungle-setup.js';

vi.mock('../../ssh/client.js', () => ({
  connectSsh: vi.fn(),
}));

vi.mock('../../config.js', () => ({
  config: {
    botToken: 'test',
    adminIds: [],
    masterSshKeyPath: '/home/test/.ssh/master',
    adminSquadUuid: null,
  },
}));

function makeSshConfig(): SshConfig {
  return { host: '1.2.3.4', port: 22, username: 'root', password: 'pass' };
}

function makeConnection(exec: SshConnection['exec']): SshConnection {
  return { exec, disconnect: vi.fn() };
}

// Returns success for every exec call.
function allSuccessExec(): SshConnection['exec'] {
  return vi.fn(async () => ({ stdout: '', stderr: '', exitCode: 0 }));
}

// Fails at the given 0-based call index; succeeds elsewhere.
function execWithFailAt(callIndex: number, stderr = 'command failed'): SshConnection['exec'] {
  let i = 0;
  return vi.fn(async () => {
    const idx = i++;
    return idx === callIndex
      ? { stdout: '', stderr, exitCode: 1 }
      : { stdout: '', stderr: '', exitCode: 0 };
  });
}

// A fresh connection returned by the mocked connectSsh for the reconnect poll.
function makeReconnectConnection(): SshConnection {
  return {
    exec: vi.fn(async () => ({ stdout: 'server-1', stderr: '', exitCode: 0 })),
    disconnect: vi.fn(),
  };
}

// execScript issues 3 exec calls per step: write (printf | base64), run (bash), cleanup (rm).
// Node setup has 7 steps (indices 0–20); kernel tuning has 6 steps (indices 21–38).
// "run" is the 2nd call of each triplet, so run index = step * 3 + 1.
const NODE_SETUP_STEPS = 7;
const SAVE_ENV_RUN = 1; // first  node step run
const UFW_RUN = 19; // last   node step run (step 6: 6*3+1)
const NODE_SETUP_CALLS = NODE_SETUP_STEPS * 3; // 21
const XANMOD_RUN = NODE_SETUP_CALLS + 1; // 22 — first kernel step run
const SYSCTL_RUN = NODE_SETUP_CALLS + 4; // 25 — second kernel step run

describe('runJungleSetup', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  describe('happy path', () => {
    it('returns success with the configured new SSH port', async () => {
      vi.mocked(connectSsh).mockResolvedValue(makeReconnectConnection());

      const promise = runJungleSetup(
        makeConnection(allSuccessExec()),
        makeSshConfig(),
        1702,
        vi.fn(),
      );
      await vi.runAllTimersAsync();

      expect(await promise).toEqual({ success: true, newSshPort: 1702 });
    });

    it('sends more than 10 progress messages across both setup phases', async () => {
      vi.mocked(connectSsh).mockResolvedValue(makeReconnectConnection());
      const onProgress = vi.fn(async () => {});

      const promise = runJungleSetup(
        makeConnection(allSuccessExec()),
        makeSshConfig(),
        1702,
        onProgress,
      );
      await vi.runAllTimersAsync();
      await promise;

      expect(onProgress.mock.calls.length).toBeGreaterThan(10);
    });

    it('reconnects on the given new SSH port', async () => {
      vi.mocked(connectSsh).mockResolvedValue(makeReconnectConnection());

      const promise = runJungleSetup(
        makeConnection(allSuccessExec()),
        makeSshConfig(),
        1702,
        vi.fn(),
      );
      await vi.runAllTimersAsync();
      await promise;

      const calledConfig = vi.mocked(connectSsh).mock.calls[0][0];
      expect(calledConfig.port).toBe(1702);
    });
  });

  describe('node setup failures', () => {
    it('returns node_setup failure when the first step (save env) fails', async () => {
      const promise = runJungleSetup(
        makeConnection(execWithFailAt(SAVE_ENV_RUN, 'disk full')),
        makeSshConfig(),
        1702,
        vi.fn(),
      );
      await vi.runAllTimersAsync();

      expect(await promise).toEqual({
        success: false,
        step: 'node_setup',
        error: expect.stringContaining('disk full'),
      });
    });

    it('returns node_setup failure when the last step (UFW) fails', async () => {
      const promise = runJungleSetup(
        makeConnection(execWithFailAt(UFW_RUN, 'UFW error')),
        makeSshConfig(),
        1702,
        vi.fn(),
      );
      await vi.runAllTimersAsync();

      expect(await promise).toEqual({
        success: false,
        step: 'node_setup',
        error: expect.stringContaining('UFW error'),
      });
    });

    it('stops issuing exec calls after the first failing node step', async () => {
      const exec = execWithFailAt(SAVE_ENV_RUN);
      const promise = runJungleSetup(makeConnection(exec), makeSshConfig(), 1702, vi.fn());
      await vi.runAllTimersAsync();
      await promise;

      // SAVE_ENV: write(0), run(1=fail), cleanup(2) → exactly 3 calls
      expect(exec).toHaveBeenCalledTimes(3);
    });
  });

  describe('XanMod handling', () => {
    it('does not return a kernel_tuning failure when XanMod exits non-zero', async () => {
      vi.mocked(connectSsh).mockResolvedValue(makeReconnectConnection());
      const exec = execWithFailAt(XANMOD_RUN, 'not x86_64');

      const promise = runJungleSetup(makeConnection(exec), makeSshConfig(), 1702, vi.fn());
      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result).not.toEqual(expect.objectContaining({ step: 'kernel_tuning' }));
    });

    it('emits a warning progress message when XanMod exits non-zero', async () => {
      vi.mocked(connectSsh).mockResolvedValue(makeReconnectConnection());
      const onProgress = vi.fn(async () => {});

      const promise = runJungleSetup(
        makeConnection(execWithFailAt(XANMOD_RUN)),
        makeSshConfig(),
        1702,
        onProgress,
      );
      await vi.runAllTimersAsync();
      await promise;

      const messages = onProgress.mock.calls.map(([msg]) => msg as string);
      expect(messages.some((m) => m.includes('⚠️'))).toBe(true);
    });

    it('continues to the sysctl step after a XanMod warning', async () => {
      vi.mocked(connectSsh).mockResolvedValue(makeReconnectConnection());
      const onProgress = vi.fn(async () => {});

      const promise = runJungleSetup(
        makeConnection(execWithFailAt(XANMOD_RUN)),
        makeSshConfig(),
        1702,
        onProgress,
      );
      await vi.runAllTimersAsync();
      await promise;

      const messages = onProgress.mock.calls.map(([msg]) => msg as string);
      expect(messages.some((m) => m.includes('sysctl'))).toBe(true);
    });
  });

  describe('kernel tuning failures', () => {
    it('returns kernel_tuning failure when the sysctl step fails', async () => {
      const promise = runJungleSetup(
        makeConnection(execWithFailAt(SYSCTL_RUN, 'sysctl error')),
        makeSshConfig(),
        1702,
        vi.fn(),
      );
      await vi.runAllTimersAsync();

      expect(await promise).toEqual({
        success: false,
        step: 'kernel_tuning',
        error: expect.stringContaining('sysctl error'),
      });
    });
  });

  describe('reconnect failure', () => {
    it('returns reconnect failure when the server never comes back online', async () => {
      vi.mocked(connectSsh).mockRejectedValue(new Error('Connection refused'));

      const promise = runJungleSetup(
        makeConnection(allSuccessExec()),
        makeSshConfig(),
        1702,
        vi.fn(),
      );
      await vi.runAllTimersAsync();

      expect(await promise).toEqual({
        success: false,
        step: 'reconnect',
        error: expect.stringContaining('1702'),
      });
    });

    it('polls connectSsh multiple times before giving up', async () => {
      vi.mocked(connectSsh).mockRejectedValue(new Error('Connection refused'));

      const promise = runJungleSetup(
        makeConnection(allSuccessExec()),
        makeSshConfig(),
        1702,
        vi.fn(),
      );
      await vi.runAllTimersAsync();
      await promise;

      expect(vi.mocked(connectSsh).mock.calls.length).toBeGreaterThan(1);
    });
  });
});
