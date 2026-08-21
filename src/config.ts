import { homedir } from 'node:os';
import { join } from 'node:path';

type Config = {
  botToken: string;
  adminIds: number[];
  masterSshKeyPath: string;
  adminSquadUuid: string | null;
};

const botToken = process.env.BOT_TOKEN;

if (!botToken) {
  throw new Error('BOT_TOKEN is required. Set it in your .env file.');
}

export const config: Config = {
  botToken,
  adminIds: (process.env.ADMIN_IDS ?? '').split(',').map(Number).filter(Boolean),
  masterSshKeyPath: process.env.MASTER_SSH_KEY_PATH ?? join(homedir(), '.ssh', 'master'),
  adminSquadUuid: process.env.ADMIN_SQUAD_UUID || null,
};
