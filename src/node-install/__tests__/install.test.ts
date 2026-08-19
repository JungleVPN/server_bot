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

// When docker is installed: which docker ✓, mkdir ✓, compose ✓, .env ✓ = 4 calls
function dockerInstalledExec() {
  return makeExec([
    { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
  ]);
}

// When docker is missing: which docker ✗, install ✓, mkdir ✓, compose ✓, .env ✓ = 5 calls
function dockerNotInstalledExec() {
  return makeExec([
    { stdout: '', stderr: '', exitCode: 1 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
    { stdout: '', stderr: '', exitCode: 0 },
  ]);
}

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

  it('makes exactly 4 exec calls', async () => {
    const exec = dockerInstalledExec();
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(4);
  });

  it('reports progress 4 times', async () => {
    const onProgress = noopProgress();
    await installRemnawaveNode(makeConnection(dockerInstalledExec()), config, onProgress);
    expect(onProgress).toHaveBeenCalledTimes(4);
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

  it('makes exactly 5 exec calls', async () => {
    const exec = dockerNotInstalledExec();
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(5);
  });

  it('reports progress 5 times', async () => {
    const onProgress = noopProgress();
    await installRemnawaveNode(makeConnection(dockerNotInstalledExec()), config, onProgress);
    expect(onProgress).toHaveBeenCalledTimes(5);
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
    // compose is the 3rd call (index 2): which docker, mkdir, compose, .env
    return vi.mocked(exec).mock.calls[2][0] as string;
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
    // .env is the 4th call (index 3)
    return vi.mocked(exec).mock.calls[3][0] as string;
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

describe('installRemnawaveNode — failures', () => {
  it('returns docker failure when docker install fails', async () => {
    const exec = makeExec([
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
      { stdout: '', stderr: 'fail', exitCode: 1 },
    ]);
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(2);
  });

  it('returns directory failure when mkdir fails', async () => {
    const exec = makeExec([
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
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: 'fail', exitCode: 1 },
    ]);
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(2);
  });

  it('returns compose failure when writing docker-compose.yml fails', async () => {
    const exec = makeExec([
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
      { stdout: '/usr/bin/docker', stderr: '', exitCode: 0 },
      { stdout: '', stderr: '', exitCode: 0 },
      { stdout: '', stderr: 'fail', exitCode: 1 },
    ]);
    await installRemnawaveNode(makeConnection(exec), config, noopProgress());
    expect(exec).toHaveBeenCalledTimes(3);
  });

  it('returns env failure when writing .env fails', async () => {
    const exec = makeExec([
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
});
