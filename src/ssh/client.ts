import { readFileSync } from 'node:fs';
import { Client } from 'ssh2';
import type { SshConfig } from '../setup/types.js';

export type CommandResult = {
  stdout: string;
  stderr: string;
  exitCode: number;
};

export type SshConnection = {
  exec(command: string): Promise<CommandResult>;
  disconnect(): void;
};

export type SshConnectOptions = {
  privateKeyPath?: string;
  fallbackPort?: number;
};

export function connectSsh(
  config: SshConfig,
  options: SshConnectOptions = {},
): Promise<SshConnection> {
  const ports =
    options.fallbackPort && options.fallbackPort !== config.port
      ? [config.port, options.fallbackPort]
      : [config.port];

  const attempts = ports.flatMap((port) => buildAttempts({ ...config, port }, options.privateKeyPath));

  return runAttempts(attempts);
}

function runAttempts(attempts: Array<() => Promise<SshConnection>>): Promise<SshConnection> {
  const [attempt, ...rest] = attempts;

  if (!attempt) {
    return Promise.reject(new Error('connectSsh: no auth attempts configured'));
  }

  return attempt().catch((error) => (rest.length > 0 ? runAttempts(rest) : Promise.reject(error)));
}

function buildAttempts(
  config: SshConfig,
  privateKeyPath: string | undefined,
): Array<() => Promise<SshConnection>> {
  const attempts: Array<() => Promise<SshConnection>> = [
    () => attemptConnect(config, { password: config.password }),
  ];

  if (privateKeyPath) {
    attempts.push(() => attemptConnect(config, { privateKey: readFileSync(privateKeyPath) }));
  }

  return attempts;
}

function attemptConnect(
  config: SshConfig,
  auth: { password: string } | { privateKey: Buffer },
): Promise<SshConnection> {
  return new Promise((resolve, reject) => {
    const client = new Client();

    client.on('ready', () => {
      resolve({
        exec: (command) => execCommand(client, command),
        disconnect: () => client.end(),
      });
    });

    client.on('error', reject);

    client.connect({
      host: config.host,
      port: config.port,
      username: config.username,
      ...auth,
    });
  });
}

function execCommand(client: Client, command: string): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    client.exec(command, (err, stream) => {
      if (err) {
        reject(err);
        return;
      }

      let stdout = '';
      let stderr = '';

      stream.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
      });

      stream.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });

      stream.on('close', (exitCode: number) => {
        resolve({ stdout, stderr, exitCode });
      });

      stream.on('error', reject);
    });
  });
}
