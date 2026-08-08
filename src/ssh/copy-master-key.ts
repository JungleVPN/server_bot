import { readFile } from 'node:fs/promises';
import type { SshConnection } from './client.js';

export type CopyKeyResult = { success: true } | { success: false; error: string };

async function resolvePublicKey(keyPath: string): Promise<string> {
  try {
    return (await readFile(`${keyPath}.pub`, 'utf8')).trim();
  } catch {
    return (await readFile(keyPath, 'utf8')).trim();
  }
}

export async function copyMasterKey(
  connection: SshConnection,
  keyPath: string,
): Promise<CopyKeyResult> {
  let keyContent: string;
  try {
    keyContent = await resolvePublicKey(keyPath);
  } catch (err) {
    return { success: false, error: `Failed to read master key: ${String(err)}` };
  }

  if (keyContent.startsWith('-----BEGIN')) {
    return {
      success: false,
      error: `Expected a public key at ${keyPath}(.pub) but found a private key`,
    };
  }

  const keyId = keyContent.split(' ').slice(0, 2).join(' ');

  const setupResult = await connection.exec('mkdir -p ~/.ssh && chmod 700 ~/.ssh');
  if (setupResult.exitCode !== 0) {
    return { success: false, error: `Failed to set up .ssh directory: ${setupResult.stderr}` };
  }

  const checkResult = await connection.exec(
    `grep -qF '${keyId}' ~/.ssh/authorized_keys 2>/dev/null`,
  );

  if (checkResult.exitCode !== 0) {
    const appendCmd = [
      `cat >> ~/.ssh/authorized_keys << 'MASTER_SSH_KEY_EOF'`,
      keyContent,
      'MASTER_SSH_KEY_EOF',
      'chmod 600 ~/.ssh/authorized_keys',
    ].join('\n');

    const appendResult = await connection.exec(appendCmd);
    if (appendResult.exitCode !== 0) {
      return { success: false, error: `Failed to install master key: ${appendResult.stderr}` };
    }
  }

  const verifyResult = await connection.exec(
    `grep -qF '${keyId}' ~/.ssh/authorized_keys`,
  );
  if (verifyResult.exitCode !== 0) {
    return { success: false, error: 'Key verification failed: key not found in authorized_keys' };
  }

  return { success: true };
}
