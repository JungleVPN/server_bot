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

export function connectSsh(config: SshConfig): Promise<SshConnection> {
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
      password: config.password,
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
