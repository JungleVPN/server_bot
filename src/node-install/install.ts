import type { SshConnection } from '../ssh/client.js';

export type NodeInstallConfig = {
  nodePort: number;
  secretKey: string;
};

export type InstallStep = 'docker' | 'directory' | 'compose' | 'env';

export type InstallResult =
  | { success: true }
  | { success: false; step: InstallStep; error: string };

export type ProgressReporter = (message: string) => Promise<void>;

const DOCKER_COMPOSE = `services:
  remnanode:
    container_name: remnanode
    hostname: remnanode
    image: remnawave/node:latest
    network_mode: host
    restart: always
    volumes:
      - /var/lib/remnanode/xray:/usr/local/bin/xray
      - /var/lib/remnanode/geoip.dat:/usr/local/share/xray/geoip.dat
      - /var/lib/remnanode/geosite.dat:/usr/local/share/xray/geosite.dat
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

  return { success: true };
}
