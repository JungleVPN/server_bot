import type { SshConnection } from '../ssh/client.js';

export type SelfstealInstallConfig = {
  domain: string;
  port: number;
};

export type SelfstealInstallStep = 'download' | 'install';

export type SelfstealInstallResult =
  | { success: true; skipped?: boolean }
  | { success: false; step: SelfstealInstallStep; error: string };

export type ProgressReporter = (message: string) => Promise<void>;

const SELFSTEAL_SCRIPT_URL =
  'https://github.com/DigneZzZ/remnawave-scripts/raw/main/selfsteal.sh';
const SELFSTEAL_SCRIPT_PATH = '/root/selfsteal.sh';

export async function installSelfsteal(
  connection: SshConnection,
  config: SelfstealInstallConfig,
  onProgress: ProgressReporter,
): Promise<SelfstealInstallResult> {
  await onProgress('🔍 Checking for an existing selfsteal installation…');
  const existingCheck = await connection.exec(`test -f ${SELFSTEAL_SCRIPT_PATH}`);
  if (existingCheck.exitCode === 0) {
    await onProgress('✅ selfsteal.sh already present — skipping installation.');
    await onProgress('🔗 Linking selfsteal command…');
    const symlinkResult = await connection.exec('ln -sf /root/selfsteal.sh /usr/local/bin/selfsteal');
    if (symlinkResult.exitCode !== 0) {
      await onProgress(
        `⚠️ Could not link the selfsteal command: ${symlinkResult.stderr || 'unknown error'}`,
      );
    }
    return { success: true, skipped: true };
  }

  await onProgress('📥 Downloading selfsteal.sh…');
  const downloadResult = await connection.exec(
    `curl -fsSL ${SELFSTEAL_SCRIPT_URL} -o ${SELFSTEAL_SCRIPT_PATH} && chmod +x ${SELFSTEAL_SCRIPT_PATH}`,
  );
  if (downloadResult.exitCode !== 0) {
    return {
      success: false,
      step: 'download',
      error: downloadResult.stderr || 'Failed to download selfsteal.sh',
    };
  }

  await onProgress('🚀 Installing selfsteal (Caddy, Reality masking)…');
  const installResult = await connection.exec(
    `TERM=xterm ${SELFSTEAL_SCRIPT_PATH} --force --domain ${config.domain} --port ${config.port} install`,
  );
  if (installResult.exitCode !== 0) {
    return {
      success: false,
      step: 'install',
      error: installResult.stderr || 'selfsteal installation failed',
    };
  }

  await onProgress('🔗 Linking selfsteal command…');
  const symlinkResult = await connection.exec('ln -sf /root/selfsteal.sh /usr/local/bin/selfsteal');
  if (symlinkResult.exitCode !== 0) {
    await onProgress(
      `⚠️ Could not link the selfsteal command: ${symlinkResult.stderr || 'unknown error'}`,
    );
  }

  return { success: true };
}
