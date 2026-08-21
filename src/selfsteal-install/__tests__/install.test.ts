import { describe, expect, it, vi } from 'vitest';
import type { SshConnection } from '../../ssh/client.js';
import { installSelfsteal } from '../install.js';

function makeExec(
  results: Array<{ stdout: string; stderr: string; exitCode: number }>,
): SshConnection['exec'] {
  let i = 0;
  return vi.fn(async () => results[i++] ?? { stdout: '', stderr: '', exitCode: 0 });
}

function makeConnection(exec: SshConnection['exec']): SshConnection {
  return { exec, disconnect: vi.fn() };
}

const config = { domain: 'reality.example.com', port: 9443 };

function noopProgress() {
  return vi.fn(async (_msg: string) => {});
}

// existing check ✗, download ✓, install ✓, symlink ✓ = 4 calls
function successExec() {
  return makeExec([
    { stdout: '', stderr: '', exitCode: 1 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
  ]);
}

describe('installSelfsteal — already installed', () => {
  it('returns success with skipped when selfsteal.sh already exists', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
    ]);
    const result = await installSelfsteal(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({ success: true, skipped: true });
  });

  it('makes exactly 2 exec calls (existing check + symlink)', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
    ]);
    await installSelfsteal(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(2);
  });

  it('does not re-download or re-run the install script', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
    ]);
    await installSelfsteal(makeConnection(exec), config, noopProgress());
    const commands = vi.mocked(exec).mock.calls.map(([cmd]) => cmd as string);
    expect(commands.some((cmd) => cmd.includes('curl') || cmd.includes(' install'))).toBe(false);
  });

  it('reports that the installation was skipped', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
    ]);
    const onProgress = noopProgress();
    await installSelfsteal(makeConnection(exec), config, onProgress);
    const messages = vi.mocked(onProgress).mock.calls.map(([msg]) => msg);
    expect(messages.some((msg) => msg.toLowerCase().includes('already present'))).toBe(true);
  });
});

describe('installSelfsteal — success', () => {
  it('returns success', async () => {
    const result = await installSelfsteal(makeConnection(successExec()), config, noopProgress());
    expect(result).toEqual({ success: true });
  });

  it('makes exactly 4 exec calls', async () => {
    const exec = successExec();
    await installSelfsteal(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(4);
  });

  it('reports progress 4 times', async () => {
    const onProgress = noopProgress();
    await installSelfsteal(makeConnection(successExec()), config, onProgress);
    expect(onProgress).toHaveBeenCalledTimes(4);
  });
});

describe('installSelfsteal — symlinking the selfsteal command', () => {
  it('symlinks /root/selfsteal.sh to /usr/local/bin/selfsteal', async () => {
    const exec = successExec();
    await installSelfsteal(makeConnection(exec), config, noopProgress());
    const commands = vi.mocked(exec).mock.calls.map(([cmd]) => cmd as string);
    expect(
      commands.some(
        (cmd) => cmd.includes('ln -sf') && cmd.includes('/root/selfsteal.sh') && cmd.includes('/usr/local/bin/selfsteal'),
      ),
    ).toBe(true);
  });

  it('does not fail the overall install when the symlink fails', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: 'Permission denied', exitCode: 1 },
    ]);
    const result = await installSelfsteal(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({ success: true });
  });

  it('reports a warning when the symlink fails', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: 'Permission denied', exitCode: 1 },
    ]);
    const onProgress = noopProgress();
    await installSelfsteal(makeConnection(exec), config, onProgress);
    const messages = vi.mocked(onProgress).mock.calls.map(([msg]) => msg);
    expect(messages.some((msg) => msg.toLowerCase().includes('selfsteal'))).toBe(true);
  });
});

describe('installSelfsteal — download step', () => {
  it('downloads selfsteal.sh from the DigneZzZ scripts repo', async () => {
    const exec = successExec();
    await installSelfsteal(makeConnection(exec), config, noopProgress());
    const commands = vi.mocked(exec).mock.calls.map(([cmd]) => cmd as string);
    expect(
      commands.some((cmd) => cmd.includes('DigneZzZ/remnawave-scripts/raw/main/selfsteal.sh')),
    ).toBe(true);
  });

  it('makes the downloaded script executable', async () => {
    const exec = successExec();
    await installSelfsteal(makeConnection(exec), config, noopProgress());
    const commands = vi.mocked(exec).mock.calls.map(([cmd]) => cmd as string);
    expect(commands.some((cmd) => cmd.includes('chmod +x') && cmd.includes('selfsteal.sh'))).toBe(
      true,
    );
  });

  it('returns download failure when the download fails', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: 'Network unreachable', exitCode: 1 },
    ]);
    const result = await installSelfsteal(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({
      success: false,
      step: 'download',
      error: expect.stringContaining('Network unreachable'),
    });
  });

  it('stops after download failure', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: 'fail', exitCode: 1 },
    ]);
    await installSelfsteal(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(2);
  });

  it('uses a default message when the download fails with no stderr', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: '', exitCode: 1 },
    ]);
    const result = await installSelfsteal(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({
      success: false,
      step: 'download',
      error: expect.stringContaining('Failed to download'),
    });
  });
});

describe('installSelfsteal — install step', () => {
  async function captureInstallCommand(): Promise<string> {
    const exec = successExec();
    await installSelfsteal(makeConnection(exec), config, noopProgress());
    return vi.mocked(exec).mock.calls[2][0] as string;
  }

  it('runs the script in non-interactive force mode', async () => {
    expect(await captureInstallCommand()).toContain('--force');
  });

  it('does not pass a web server flag, letting the script default to Caddy', async () => {
    expect(await captureInstallCommand()).not.toContain('--nginx');
  });

  it('passes the domain from config', async () => {
    expect(await captureInstallCommand()).toContain('--domain reality.example.com');
  });

  it('passes the port from config', async () => {
    expect(await captureInstallCommand()).toContain('--port 9443');
  });

  it('runs the install subcommand', async () => {
    expect(await captureInstallCommand()).toMatch(/\binstall\s*$/);
  });

  it('does not pass a --template flag, letting the script randomize one', async () => {
    expect(await captureInstallCommand()).not.toContain('--template');
  });

  it('returns install failure when the script fails', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: 'DNS validation failed', exitCode: 1 },
    ]);
    const result = await installSelfsteal(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({
      success: false,
      step: 'install',
      error: expect.stringContaining('DNS validation failed'),
    });
  });

  it('uses a default message when the install fails with no stderr', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 1 },
    ]);
    const result = await installSelfsteal(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({
      success: false,
      step: 'install',
      error: expect.stringContaining('selfsteal installation failed'),
    });
  });
});
