import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SshConnection } from '../client.js';
import { copyMasterKey } from '../copy-master-key.js';

const MASTER_KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA master@bot';
const KEY_PATH = '/home/test/.ssh/master';

vi.mock('node:fs/promises', () => ({
  readFile: vi.fn(),
}));

import { readFile } from 'node:fs/promises';

function makeExec(
  results: Array<{ stdout: string; stderr: string; exitCode: number }>,
): SshConnection['exec'] {
  let i = 0;
  return vi.fn(async () => results[i++] ?? { stdout: '', stderr: '', exitCode: 0 });
}

function makeConnection(exec: SshConnection['exec']): SshConnection {
  return { exec, disconnect: vi.fn() };
}

beforeEach(() => {
  vi.mocked(readFile).mockImplementation(async (path) => {
    if (String(path).endsWith('.pub')) return MASTER_KEY;
    throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('copyMasterKey — key resolution', () => {
  it('prefers the .pub variant of the given path', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
    ]);
    await copyMasterKey(makeConnection(exec), KEY_PATH);
    expect(readFile).toHaveBeenCalledWith(`${KEY_PATH}.pub`, 'utf8');
  });

  it('falls back to the base path when the .pub file is absent', async () => {
    vi.mocked(readFile).mockImplementation(async (path) => {
      if (String(path).endsWith('.pub'))
        throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
      return MASTER_KEY;
    });
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
    ]);
    const result = await copyMasterKey(makeConnection(exec), KEY_PATH);
    expect(result).toEqual({ success: true });
    expect(readFile).toHaveBeenCalledWith(KEY_PATH, 'utf8');
  });

  it('returns failure when the resolved content looks like a private key', async () => {
    vi.mocked(readFile).mockResolvedValue('-----BEGIN OPENSSH PRIVATE KEY-----');
    const exec = makeExec([]);
    const result = await copyMasterKey(makeConnection(exec), KEY_PATH);
    expect(result).toEqual({ success: false, error: expect.stringContaining('private key') });
    expect(exec).not.toHaveBeenCalled();
  });

  it('returns failure when neither the .pub nor base path can be read', async () => {
    vi.mocked(readFile).mockRejectedValue(Object.assign(new Error('ENOENT'), { code: 'ENOENT' }));
    const exec = makeExec([]);
    const result = await copyMasterKey(makeConnection(exec), KEY_PATH);
    expect(result).toEqual({ success: false, error: expect.stringContaining('ENOENT') });
    expect(exec).not.toHaveBeenCalled();
  });
});

describe('copyMasterKey — fresh install (key not yet on server)', () => {
  function freshInstallExec() {
    return makeExec([
      { stdout: '', stderr: '', exitCode: 0 }, // setup .ssh dir
      { stdout: '', stderr: '', exitCode: 1 }, // check: key absent
      { stdout: '', stderr: '', exitCode: 0 }, // append key
      { stdout: '', stderr: '', exitCode: 0 }, // verify
    ]);
  }

  it('returns success', async () => {
    expect(await copyMasterKey(makeConnection(freshInstallExec()), KEY_PATH)).toEqual({
      success: true,
    });
  });

  it('creates the .ssh directory with safe permissions', async () => {
    const exec = freshInstallExec();
    await copyMasterKey(makeConnection(exec), KEY_PATH);
    expect(exec).toHaveBeenNthCalledWith(1, 'mkdir -p ~/.ssh && chmod 700 ~/.ssh');
  });

  it('checks whether the key is already present before appending', async () => {
    const exec = freshInstallExec();
    await copyMasterKey(makeConnection(exec), KEY_PATH);
    const checkCmd = vi.mocked(exec).mock.calls[1][0] as string;
    expect(checkCmd).toMatch(/grep -qF/);
    expect(checkCmd).toMatch(/authorized_keys/);
  });

  it('writes the key via heredoc (no base64 encoding)', async () => {
    const exec = freshInstallExec();
    await copyMasterKey(makeConnection(exec), KEY_PATH);
    const appendCmd = vi.mocked(exec).mock.calls[2][0] as string;
    expect(appendCmd).toContain(MASTER_KEY);
    expect(appendCmd).toContain('authorized_keys');
    expect(appendCmd).toContain('chmod 600');
  });

  it('verifies the key is present after appending', async () => {
    const exec = freshInstallExec();
    await copyMasterKey(makeConnection(exec), KEY_PATH);
    const verifyCmd = vi.mocked(exec).mock.calls[3][0] as string;
    expect(verifyCmd).toMatch(/grep -qF/);
    expect(verifyCmd).toMatch(/authorized_keys/);
  });

  it('makes exactly 4 exec calls', async () => {
    const exec = freshInstallExec();
    await copyMasterKey(makeConnection(exec), KEY_PATH);
    expect(exec).toHaveBeenCalledTimes(4);
  });
});

describe('copyMasterKey — key already on server', () => {
  function alreadyPresentExec() {
    return makeExec([
      { stdout: '', stderr: '', exitCode: 0 }, // setup .ssh dir
      { stdout: '', stderr: '', exitCode: 0 }, // check: key present
      { stdout: '', stderr: '', exitCode: 0 }, // verify
    ]);
  }

  it('returns success', async () => {
    expect(await copyMasterKey(makeConnection(alreadyPresentExec()), KEY_PATH)).toEqual({
      success: true,
    });
  });

  it('skips the append step and makes only 3 exec calls', async () => {
    const exec = alreadyPresentExec();
    await copyMasterKey(makeConnection(exec), KEY_PATH);
    expect(exec).toHaveBeenCalledTimes(3);
  });
});

describe('copyMasterKey — failures', () => {
  it('returns failure and stops after one call when .ssh setup fails', async () => {
    const exec = makeExec([{ stdout: '', stderr: 'Permission denied', exitCode: 1 }]);
    const result = await copyMasterKey(makeConnection(exec), KEY_PATH);
    expect(result).toEqual({
      success: false,
      error: expect.stringContaining('Permission denied'),
    });
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it('returns failure when key append fails', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: 'Read-only filesystem', exitCode: 1 },
    ]);
    const result = await copyMasterKey(makeConnection(exec), KEY_PATH);
    expect(result).toEqual({
      success: false,
      error: expect.stringContaining('Read-only filesystem'),
    });
  });

  it('returns failure when verification fails after append', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 1 },
    ]);
    const result = await copyMasterKey(makeConnection(exec), KEY_PATH);
    expect(result).toEqual({ success: false, error: expect.stringContaining('verification') });
  });

  it('returns failure when verification fails for already-present key', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 1 },
    ]);
    const result = await copyMasterKey(makeConnection(exec), KEY_PATH);
    expect(result).toEqual({ success: false, error: expect.stringContaining('verification') });
  });
});
