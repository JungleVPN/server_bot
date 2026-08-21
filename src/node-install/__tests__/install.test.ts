import { describe, expect, it, vi } from 'vitest';
import type { SshConnection } from '../../ssh/client.js';
import { installRemnawaveNode } from '../install.js';

function makeExec(
  results: Array<{ stdout: string; stderr: string; exitCode: number }>,
): SshConnection['exec'] {
  let i = 0;
  return vi.fn(async () => results[i++] ?? { stdout: '', stderr: '', exitCode: 0 });
}

function makeConnection(exec: SshConnection['exec']): SshConnection {
  return { exec, disconnect: vi.fn() };
}

const config = { nodePort: 2222, secretKey: 'test-secret-key' };

function noopProgress() {
  return vi.fn(async (_msg: string) => {});
}

// existing check ✗, which docker ✓, mkdir ✓, compose ✓, .env ✓, up -d ✓, verify running ✓,
// script check ✗, fetch script ✓, symlink ✓ = 10 calls
function dockerInstalledExec() {
  return makeExec([
    { stdout: '', stderr: '', exitCode: 1 },
    { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: 'true', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 1 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
  ]);
}

// existing check ✗, which docker ✗, install ✓, mkdir ✓, compose ✓, .env ✓, up -d ✓, verify running ✓,
// script check ✗, fetch script ✓, symlink ✓ = 11 calls
function dockerNotInstalledExec() {
  return makeExec([
    { stdout: '', stderr: '', exitCode: 1 },
    { stdout: '', stderr: '', exitCode: 1 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: 'true', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 1 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
  ]);
}

describe('installRemnawaveNode — already installed', () => {
  it('returns success with skipped when the remnanode container already exists', async () => {
    const exec = makeExec([{ stdout: 'true', stderr: '', exitCode: 0 }]);
    const result = await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({ success: true, skipped: true });
  });

  it('makes exactly 1 exec call', async () => {
    const exec = makeExec([{ stdout: 'true', stderr: '', exitCode: 0 }]);
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it('reports that the installation was skipped', async () => {
    const exec = makeExec([{ stdout: 'true', stderr: '', exitCode: 0 }]);
    const onProgress = noopProgress();
    await installRemnawaveNode(makeConnection(exec), config, onProgress);
    const messages = vi.mocked(onProgress).mock.calls.map(([msg]) => msg);
    expect(messages.some((msg) => msg.toLowerCase().includes('already installed'))).toBe(true);
  });

  it('treats a stopped-but-existing container as already installed', async () => {
    const exec = makeExec([{ stdout: 'false', stderr: '', exitCode: 0 }]);
    const result = await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({ success: true, skipped: true });
  });
});

describe('installRemnawaveNode — Docker already installed', () => {
  it('returns success', async () => {
    const result = await installRemnawaveNode(makeConnection(dockerInstalledExec()), config, noopProgress());
    expect(result).toEqual({ success: true });
  });

  it('skips the Docker install step', async () => {
    const exec = dockerInstalledExec();
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    const commands = vi.mocked(exec).mock.calls.map(([cmd]) => cmd as string);
    expect(commands.every((cmd) => !cmd.includes('get.docker.com'))).toBe(true);
  });

  it('makes exactly 10 exec calls', async () => {
    const exec = dockerInstalledExec();
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(10);
  });

  it('reports progress 9 times', async () => {
    const onProgress = noopProgress();
    await installRemnawaveNode(makeConnection(dockerInstalledExec()), config, onProgress);
    expect(onProgress).toHaveBeenCalledTimes(9);
  });
});

describe('installRemnawaveNode — Docker not installed', () => {
  it('returns success', async () => {
    const result = await installRemnawaveNode(makeConnection(dockerNotInstalledExec()), config, noopProgress());
    expect(result).toEqual({ success: true });
  });

  it('installs Docker via the official script', async () => {
    const exec = dockerNotInstalledExec();
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    const commands = vi.mocked(exec).mock.calls.map(([cmd]) => cmd as string);
    expect(commands.some((cmd) => cmd.includes('get.docker.com'))).toBe(true);
  });

  it('makes exactly 11 exec calls', async () => {
    const exec = dockerNotInstalledExec();
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(11);
  });

  it('reports progress 10 times', async () => {
    const onProgress = noopProgress();
    await installRemnawaveNode(makeConnection(dockerNotInstalledExec()), config, onProgress);
    expect(onProgress).toHaveBeenCalledTimes(10);
  });
});

describe('installRemnawaveNode — directory creation', () => {
  it('creates the /opt/remnanode directory', async () => {
    const exec = dockerInstalledExec();
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    const commands = vi.mocked(exec).mock.calls.map(([cmd]) => cmd as string);
    expect(commands.some((cmd) => cmd.includes('/opt/remnanode'))).toBe(true);
  });
});

describe('installRemnawaveNode — docker-compose.yml content', () => {
  async function captureComposeCommand(): Promise<string> {
    const exec = dockerInstalledExec();
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    // compose is the 3rd real call (index 3): existing check, which docker, mkdir, compose, .env
    return vi.mocked(exec).mock.calls[3][0] as string;
  }

  it('writes to /opt/remnanode/docker-compose.yml', async () => {
    expect(await captureComposeCommand()).toContain('/opt/remnanode/docker-compose.yml');
  });

  it('uses the remnawave/node:latest image', async () => {
    expect(await captureComposeCommand()).toContain('remnawave/node:latest');
  });

  it('uses host network mode', async () => {
    expect(await captureComposeCommand()).toContain('network_mode: host');
  });

  it('mounts the xray binary volume', async () => {
    expect(await captureComposeCommand()).toContain('/var/lib/remnanode/xray:/usr/local/bin/xray');
  });

  it('mounts the geoip volume', async () => {
    expect(await captureComposeCommand()).toContain(
      '/var/lib/remnanode/geoip.dat:/usr/local/share/xray/geoip.dat',
    );
  });

  it('mounts the geosite volume', async () => {
    expect(await captureComposeCommand()).toContain(
      '/var/lib/remnanode/geosite.dat:/usr/local/share/xray/geosite.dat',
    );
  });

  it('adds NET_ADMIN capability', async () => {
    expect(await captureComposeCommand()).toContain('NET_ADMIN');
  });

  it('sets nofile ulimits', async () => {
    const cmd = await captureComposeCommand();
    expect(cmd).toContain('nofile');
    expect(cmd).toContain('1048576');
  });

  it('references .env via env_file', async () => {
    expect(await captureComposeCommand()).toContain('env_file');
    expect(await captureComposeCommand()).toContain('.env');
  });

  it('does not embed NODE_PORT or SECRET_KEY inline', async () => {
    const cmd = await captureComposeCommand();
    expect(cmd).not.toContain('NODE_PORT');
    expect(cmd).not.toContain('SECRET_KEY');
  });
});

describe('installRemnawaveNode — .env file content', () => {
  async function captureEnvCommand(nodePort: number, secretKey: string): Promise<string> {
    const exec = dockerInstalledExec();
    await installRemnawaveNode(makeConnection(exec), { nodePort, secretKey }, noopProgress());
    // .env is the 4th real call (index 4)
    return vi.mocked(exec).mock.calls[4][0] as string;
  }

  it('writes to /opt/remnanode/.env', async () => {
    expect(await captureEnvCommand(2222, 'key')).toContain('/opt/remnanode/.env');
  });

  it('includes NODE_PORT with the configured port', async () => {
    expect(await captureEnvCommand(3333, 'key')).toContain('NODE_PORT=3333');
  });

  it('includes SECRET_KEY with the configured key', async () => {
    expect(await captureEnvCommand(2222, 'mysecret')).toContain('SECRET_KEY=mysecret');
  });
});

describe('installRemnawaveNode — starting the container', () => {
  it('runs docker compose up -d in /opt/remnanode', async () => {
    const exec = dockerInstalledExec();
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    const commands = vi.mocked(exec).mock.calls.map(([cmd]) => cmd as string);
    expect(
      commands.some(
        (cmd) => cmd.includes('docker compose') && cmd.includes('up -d') && cmd.includes('/opt/remnanode'),
      ),
    ).toBe(true);
  });

  it('verifies the container is running after starting it', async () => {
    const exec = dockerInstalledExec();
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    const commands = vi.mocked(exec).mock.calls.map(([cmd]) => cmd as string);
    expect(commands.some((cmd) => cmd.includes('remnanode') && cmd.includes('State.Running'))).toBe(true);
  });
});

describe('installRemnawaveNode — fetching the management script for manual use', () => {
  it('downloads the remnanode.sh script without executing it', async () => {
    const exec = dockerInstalledExec();
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    const commands = vi.mocked(exec).mock.calls.map(([cmd]) => cmd as string);
    const fetchCommand = commands.find((cmd) =>
      cmd.includes('DigneZzZ/remnawave-scripts/raw/main/remnanode.sh'),
    );
    expect(fetchCommand).toBeDefined();
    expect(fetchCommand).not.toContain('@ install');
    expect(fetchCommand).not.toMatch(/bash\s*<\(/);
  });

  it('makes the downloaded script executable', async () => {
    const exec = dockerInstalledExec();
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    const commands = vi.mocked(exec).mock.calls.map(([cmd]) => cmd as string);
    expect(commands.some((cmd) => cmd.includes('chmod +x') && cmd.includes('remnanode.sh'))).toBe(
      true,
    );
  });

  it('does not fail the overall install when the script download fails', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: 'true', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: 'Network unreachable', exitCode: 1 },
    ]);
    const result = await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({ success: true });
  });

  it('reports a default warning when the script download fails with no stderr', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: 'true', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: '', exitCode: 1 },
    ]);
    const onProgress = noopProgress();
    await installRemnawaveNode(makeConnection(exec), config, onProgress);
    const messages = vi.mocked(onProgress).mock.calls.map(([msg]) => msg);
    expect(messages.some((msg) => msg.includes('unknown error'))).toBe(true);
  });

  it('reports a warning when the script download fails', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: 'true', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: 'Network unreachable', exitCode: 1 },
    ]);
    const onProgress = noopProgress();
    await installRemnawaveNode(makeConnection(exec), config, onProgress);
    const messages = vi.mocked(onProgress).mock.calls.map(([msg]) => msg);
    expect(messages.some((msg) => msg.toLowerCase().includes('remnanode.sh'))).toBe(true);
  });

  it('does not attempt to symlink the command when the script download fails', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: 'true', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: 'Network unreachable', exitCode: 1 },
    ]);
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(9);
  });
});

describe('installRemnawaveNode — remnanode.sh already present', () => {
  it('skips the download when remnanode.sh already exists', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: 'true', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
    ]);
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    const commands = vi.mocked(exec).mock.calls.map(([cmd]) => cmd as string);
    expect(commands.some((cmd) => cmd.includes('curl') && cmd.includes('remnanode.sh'))).toBe(false);
  });

  it('reports that the script was already present', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: 'true', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
    ]);
    const onProgress = noopProgress();
    await installRemnawaveNode(makeConnection(exec), config, onProgress);
    const messages = vi.mocked(onProgress).mock.calls.map(([msg]) => msg);
    expect(
      messages.some((msg) => msg.toLowerCase().includes('remnanode.sh') && msg.toLowerCase().includes('already')),
    ).toBe(true);
  });

  it('still symlinks the command when the script was already present', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: 'true', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
    ]);
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    const commands = vi.mocked(exec).mock.calls.map(([cmd]) => cmd as string);
    expect(commands.some((cmd) => cmd.includes('ln -sf') && cmd.includes('remnanode'))).toBe(true);
  });

  it('makes exactly 9 exec calls', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: 'true', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
    ]);
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(9);
  });
});

describe('installRemnawaveNode — symlinking the remnanode command', () => {
  it('symlinks /root/remnanode.sh to /usr/local/bin/remnanode', async () => {
    const exec = dockerInstalledExec();
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    const commands = vi.mocked(exec).mock.calls.map(([cmd]) => cmd as string);
    expect(
      commands.some(
        (cmd) => cmd.includes('ln -sf') && cmd.includes('/root/remnanode.sh') && cmd.includes('/usr/local/bin/remnanode'),
      ),
    ).toBe(true);
  });

  it('does not fail the overall install when the symlink fails', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: 'true', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: 'Permission denied', exitCode: 1 },
    ]);
    const result = await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({ success: true });
  });

  it('reports a warning when the symlink fails', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: 'true', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: 'Permission denied', exitCode: 1 },
    ]);
    const onProgress = noopProgress();
    await installRemnawaveNode(makeConnection(exec), config, onProgress);
    const messages = vi.mocked(onProgress).mock.calls.map(([msg]) => msg);
    expect(messages.some((msg) => msg.toLowerCase().includes('remnanode'))).toBe(true);
  });
});

describe('installRemnawaveNode — failures', () => {
  it('returns docker failure when docker install fails', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: 'Network error', exitCode: 1 },
    ]);
    const result = await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({
      success: false,
      step: 'docker',
      error: expect.stringContaining('Network error'),
    });
  });

  it('stops after docker failure', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '', stderr: 'fail', exitCode: 1 },
    ]);
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(3);
  });

  it('returns directory failure when mkdir fails', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: 'Permission denied', exitCode: 1 },
    ]);
    const result = await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({
      success: false,
      step: 'directory',
      error: expect.stringContaining('Permission denied'),
    });
  });

  it('stops after directory failure', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: 'fail', exitCode: 1 },
    ]);
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(3);
  });

  it('returns compose failure when writing docker-compose.yml fails', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: 'Read-only filesystem', exitCode: 1 },
    ]);
    const result = await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({
      success: false,
      step: 'compose',
      error: expect.stringContaining('Read-only filesystem'),
    });
  });

  it('stops after compose failure', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: 'fail', exitCode: 1 },
    ]);
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(4);
  });

  it('returns env failure when writing .env fails', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: 'Disk full', exitCode: 1 },
    ]);
    const result = await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({
      success: false,
      step: 'env',
      error: expect.stringContaining('Disk full'),
    });
  });

  it('returns start failure when docker compose up fails', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: 'Port already in use', exitCode: 1 },
    ]);
    const result = await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({
      success: false,
      step: 'start',
      error: expect.stringContaining('Port already in use'),
    });
  });

  it('stops after start failure', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: 'fail', exitCode: 1 },
    ]);
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(6);
  });

  it('returns verify failure when the container is not running', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: 'false', stderr: '', exitCode: 0 },
    ]);
    const result = await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({
      success: false,
      step: 'verify',
      error: expect.stringContaining('not running'),
    });
  });

  it('uses a default message when docker compose up fails with no stderr', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 1 },
    ]);
    const result = await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({
      success: false,
      step: 'start',
      error: expect.stringContaining('Failed to start the container'),
    });
  });

  it('uses a default message when the inspect command fails with no stderr', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 1 },
    ]);
    const result = await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({
      success: false,
      step: 'verify',
      error: expect.stringContaining('Failed to verify the container is running'),
    });
  });

  it('returns verify failure when the inspect command itself fails', async () => {
    const exec = makeExec([
      { stdout: '', stderr: '', exitCode: 1 },
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: 'No such container', exitCode: 1 },
    ]);
    const result = await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(result).toEqual({
      success: false,
      step: 'verify',
      error: expect.stringContaining('No such container'),
    });
  });
});
