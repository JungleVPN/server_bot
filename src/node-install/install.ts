import type { SshConnection } from '../ssh/client.js';

export type NodeInstallConfig = {
  nodePort: number;
  secretKey: string;
};

export type InstallStep = 'docker' | 'directory' | 'compose' | 'env' | 'start' | 'verify';

export type InstallResult =
  | { success: true; skipped?: boolean }
  | { success: false; step: InstallStep; error: string };

export type ProgressReporter = (message: string) => Promise<void>;

const DOCKER_COMPOSE = `services:
  remnanode:
    container_name: remnanode
    hostname: remnanode
    image: remnawave/node:latest
    network_mode: host
    restart: always
    cap_add:
      - NET_ADMIN
    ulimits:
      nofile:
        soft: 1048576
        hard: 1048576
    env_file:
      - .env`;

function buildEnvFile(config: NodeInstallConfig): string {
  return [`NODE_PORT=${config.nodePort}`, `SECRET_KEY=${config.secretKey}`].join('\n');
}

function heredoc(dest: string, content: string, marker: string): string {
  return [`cat > ${dest} << '${marker}'`, content, marker].join('\n');
}

export async function installRemnawaveNode(
  connection: SshConnection,
  config: NodeInstallConfig,
  onProgress: ProgressReporter,
): Promise<InstallResult> {
  await onProgress('🔍 Checking for an existing Remnawave Node installation…');
  const existingCheck = await connection.exec("docker inspect -f '{{.State.Running}}' remnanode");
  if (existingCheck.exitCode === 0) {
    await onProgress('✅ Remnawave Node is already installed — skipping installation.');
    return { success: true, skipped: true };
  }

  await onProgress('🐳 Checking Docker installation…');
  const dockerCheck = await connection.exec('which docker');

  if (dockerCheck.exitCode !== 0) {
    await onProgress('📦 Installing Docker (this may take a few minutes)…');
    const dockerInstall = await connection.exec('curl -fsSL https://get.docker.com | sh');
    if (dockerInstall.exitCode !== 0) {
      return {
        success: false,
        step: 'docker',
        error: dockerInstall.stderr || 'Docker installation failed',
      };
    }
  }

  await onProgress('📁 Creating /opt/remnanode directory…');
  const mkdirResult = await connection.exec('mkdir -p /opt/remnanode');
  if (mkdirResult.exitCode !== 0) {
    return {
      success: false,
      step: 'directory',
      error: mkdirResult.stderr || 'Failed to create /opt/remnanode',
    };
  }

  await onProgress('📝 Writing docker-compose.yml…');
  const composeResult = await connection.exec(
    heredoc('/opt/remnanode/docker-compose.yml', DOCKER_COMPOSE, 'REMNANODE_COMPOSE_EOF'),
  );
  if (composeResult.exitCode !== 0) {
    return {
      success: false,
      step: 'compose',
      error: composeResult.stderr || 'Failed to write docker-compose.yml',
    };
  }

  await onProgress('🔑 Writing .env file…');
  const envResult = await connection.exec(
    heredoc('/opt/remnanode/.env', buildEnvFile(config), 'REMNANODE_ENV_EOF'),
  );
  if (envResult.exitCode !== 0) {
    return {
      success: false,
      step: 'env',
      error: envResult.stderr || 'Failed to write .env',
    };
  }

  await onProgress('🚀 Starting the container…');
  const startResult = await connection.exec(
    'docker compose -f /opt/remnanode/docker-compose.yml up -d',
  );
  if (startResult.exitCode !== 0) {
    return {
      success: false,
      step: 'start',
      error: startResult.stderr || 'Failed to start the container',
    };
  }

  await onProgress('🔍 Verifying the container is running…');
  const verifyResult = await connection.exec("docker inspect -f '{{.State.Running}}' remnanode");
  if (verifyResult.exitCode !== 0) {
    return {
      success: false,
      step: 'verify',
      error: verifyResult.stderr || 'Failed to verify the container is running',
    };
  }
  if (verifyResult.stdout.trim() !== 'true') {
    return {
      success: false,
      step: 'verify',
      error: 'Container is not running',
    };
  }

  const scriptCheck = await connection.exec('test -f /root/remnanode.sh');
  let scriptFetched = scriptCheck.exitCode === 0;
  if (scriptFetched) {
    await onProgress('✅ remnanode.sh already present — skipping download.');
  } else {
    await onProgress('📥 Fetching remnanode.sh management script for manual use…');
    const scriptResult = await connection.exec(
      'curl -Ls https://github.com/DigneZzZ/remnawave-scripts/raw/main/remnanode.sh -o /root/remnanode.sh && chmod +x /root/remnanode.sh',
    );
    if (scriptResult.exitCode !== 0) {
      await onProgress(
        `⚠️ Could not fetch remnanode.sh for manual use: ${scriptResult.stderr || 'unknown error'}`,
      );
    } else {
      scriptFetched = true;
    }
  }

  if (scriptFetched) {
    await onProgress('🔗 Linking remnanode command…');
    const symlinkResult = await connection.exec('ln -sf /root/remnanode.sh /usr/local/bin/remnanode');
    if (symlinkResult.exitCode !== 0) {
      await onProgress(
        `⚠️ Could not link the remnanode command: ${symlinkResult.stderr || 'unknown error'}`,
      );
    }
  }

  return { success: true };
}
