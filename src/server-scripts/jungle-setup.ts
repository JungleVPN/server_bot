import { config as botConfig } from '../config.js';
import type { SshConfig } from '../setup/types.js';
import type { SshConnection } from '../ssh/client.js';
import { connectSsh } from '../ssh/client.js';
import {
  STEP_FILE_LIMITS,
  STEP_RPS_NIC,
  STEP_SWAP_JOURNALD,
  STEP_SYSCTL,
  STEP_SYSTEM_SERVICES,
  STEP_XANMOD,
} from './kernel-tuning-script.js';
import {
  STEP_APT_UPDATE,
  STEP_APT_UPGRADE,
  STEP_INSTALL_PACKAGES,
  STEP_SAVE_ENV,
  STEP_SSH_HARDEN,
  STEP_SSH_SOCKET,
  STEP_UFW,
} from './node-setup-script.js';

export type JungleSetupStep = 'node_setup' | 'kernel_tuning' | 'reconnect';

export type JungleSetupResult =
  | { success: true; newSshPort: number }
  | { success: false; step: JungleSetupStep; error: string };

export type ProgressReporter = (message: string) => Promise<void>;

export async function runJungleSetup(
  connection: SshConnection,
  sshConfig: SshConfig,
  newSshPort: number,
  onProgress: ProgressReporter,
): Promise<JungleSetupResult> {
  const nodeResult = await runNodeSetup(connection, onProgress);
  if (!nodeResult.success) {
    return { success: false, step: 'node_setup', error: nodeResult.error };
  }

  const kernelResult = await runKernelTuning(connection, onProgress);
  if (!kernelResult.success) {
    return { success: false, step: 'kernel_tuning', error: kernelResult.error };
  }

  await onProgress('🔄 Rebooting server…');
  // reboot closes the connection immediately — the reject is expected
  await connection.exec('reboot').catch(() => {});

  await onProgress(`⏳ Waiting for server to come back online on port <code>${newSshPort}</code>…`);
  const newConfig: SshConfig = { ...sshConfig, port: newSshPort };
  const hostname = await waitForReconnect(newConfig, onProgress);

  if (hostname === null) {
    return {
      success: false,
      step: 'reconnect',
      error: `Server did not come back online on port ${newSshPort} within the expected time.`,
    };
  }

  await onProgress(`✅ Server is back online: <code>${hostname}</code>`);
  return { success: true, newSshPort };
}

type StepResult = { success: true } | { success: false; error: string };

async function runNodeSetup(
  connection: SshConnection,
  onProgress: ProgressReporter,
): Promise<StepResult> {
  await onProgress('💾 Saving node config to server…');
  const envResult = await execScript(connection, STEP_SAVE_ENV);
  if (envResult.exitCode !== 0) {
    return fail('Save env', envResult);
  }

  await onProgress('📦 Running <code>apt-get update</code>…');
  const updateResult = await execScript(connection, STEP_APT_UPDATE);
  if (updateResult.exitCode !== 0) {
    return fail('apt update', updateResult);
  }

  await onProgress(
    '📦 Running <code>apt-get upgrade</code> — <i>this can take several minutes…</i>',
  );
  const upgradeResult = await execScript(connection, STEP_APT_UPGRADE);
  if (upgradeResult.exitCode !== 0) {
    return fail('apt upgrade', upgradeResult);
  }

  await onProgress('📦 Installing packages (curl, ufw, unattended-upgrades)…');
  const pkgResult = await execScript(connection, STEP_INSTALL_PACKAGES);
  if (pkgResult.exitCode !== 0) {
    return fail('Install packages', pkgResult);
  }

  await onProgress('🔄 Switching SSH socket → service…');
  const socketResult = await execScript(connection, STEP_SSH_SOCKET);
  if (socketResult.exitCode !== 0) {
    return fail('SSH socket switch', socketResult);
  }

  await onProgress('🔒 Hardening SSH (port 1702, password auth off)…');
  const hardenResult = await execScript(connection, STEP_SSH_HARDEN);
  if (hardenResult.exitCode !== 0) {
    return fail('SSH hardening', hardenResult);
  }

  await onProgress('🔥 Configuring UFW firewall…');
  const ufwResult = await execScript(connection, STEP_UFW);
  if (ufwResult.exitCode !== 0) {
    return fail('UFW', ufwResult);
  }

  await onProgress('✅ Node setup complete.');
  return { success: true };
}

async function runKernelTuning(
  connection: SshConnection,
  onProgress: ProgressReporter,
): Promise<StepResult> {
  await onProgress(
    '🐧 Installing XanMod kernel — <i>may take 5–15 min on bare-metal, skipped on VPS containers…</i>',
  );
  const xanmodResult = await execScript(connection, STEP_XANMOD);
  // Non-zero is a warning (skipped on container/non-x86), not a hard failure
  if (xanmodResult.exitCode !== 0) {
    await onProgress(`⚠️ XanMod step exited ${xanmodResult.exitCode} — continuing.`);
  }

  await onProgress('⚙️ Applying sysctl (BBR, IPv6 off, buffer tuning)…');
  const sysctlResult = await execScript(connection, STEP_SYSCTL);
  if (sysctlResult.exitCode !== 0) {
    return fail('sysctl', sysctlResult);
  }

  await onProgress('📂 Setting file descriptor limits…');
  const limitsResult = await execScript(connection, STEP_FILE_LIMITS);
  if (limitsResult.exitCode !== 0) {
    return fail('File limits', limitsResult);
  }

  await onProgress('🌐 Enabling RPS/RFS/XPS and NIC tuning services…');
  const rpsResult = await execScript(connection, STEP_RPS_NIC);
  if (rpsResult.exitCode !== 0) {
    return fail('RPS/NIC', rpsResult);
  }

  await onProgress('🔧 Configuring THP, CPU governor, irqbalance…');
  const servicesResult = await execScript(connection, STEP_SYSTEM_SERVICES);
  if (servicesResult.exitCode !== 0) {
    return fail('System services', servicesResult);
  }

  await onProgress('💾 Creating swap and capping journald…');
  const swapResult = await execScript(connection, STEP_SWAP_JOURNALD);
  if (swapResult.exitCode !== 0) {
    return fail('Swap/journald', swapResult);
  }

  await onProgress('✅ Kernel tuning complete.');
  return { success: true };
}

function fail(
  label: string,
  result: { exitCode: number; stderr: string },
): { success: false; error: string } {
  return {
    success: false,
    error: `${label} failed (exit ${result.exitCode}): ${result.stderr || '(no stderr)'}`,
  };
}

async function execScript(
  connection: SshConnection,
  script: string,
): Promise<{ exitCode: number; stderr: string }> {
  const encoded = Buffer.from(script).toString('base64');
  const tmp = `/tmp/.jungle_${Date.now()}.sh`;

  const write = await connection.exec(`printf '%s' '${encoded}' | base64 -d > ${tmp}`);
  if (write.exitCode !== 0) {
    return { exitCode: write.exitCode, stderr: `Failed to write script: ${write.stderr}` };
  }

  const run = await connection.exec(`bash ${tmp}`);
  await connection.exec(`rm -f ${tmp}`).catch(() => {});
  return { exitCode: run.exitCode, stderr: run.stderr };
}

async function waitForReconnect(
  config: SshConfig,
  onProgress: ProgressReporter,
  maxAttempts = 30,
  intervalMs = 15_000,
  initialDelayMs = 30_000,
): Promise<string | null> {
  await sleep(initialDelayMs);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const conn = await connectSsh(config, { privateKeyPath: botConfig.masterSshKeyPath });
      const { stdout } = await conn.exec('hostname');
      conn.disconnect();
      return stdout.trim();
    } catch {
      await onProgress(`↩️ Reconnect attempt ${attempt}/${maxAttempts}…`);
      await sleep(intervalMs);
    }
  }
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
