import * as process from 'node:process';
import type { BotConfig } from './types.js';

const botConfig: BotConfig = {
  ssh: {
    port: Number(process.env.SSH_PORT ?? 22),
    username: process.env.SSH_USERNAME ?? 'root',
    newPort: Number(process.env.NEW_SSH_PORT ?? 1702),
  },
  panel: {
    url: process.env.PANEL_URL ?? '',
    apiToken: process.env.API_TOKEN,
  },
  node: {
    port: Number(process.env.NODE_PORT ?? 2222),
  },
  cloudflare: {
    apiToken: process.env.CF_API_TOKEN,
    zoneName: process.env.CF_ZONE_NAME,
  },
};

export function getBotConfig(): Readonly<BotConfig> {
  return botConfig;
}

export function setPanelApiToken(token: string): void {
  botConfig.panel.apiToken = token;
}

const pendingTokenInput = new Set<number>();

export function startTokenInput(userId: number): void {
  pendingTokenInput.add(userId);
}

export function isAwaitingToken(userId: number): boolean {
  return pendingTokenInput.has(userId);
}

export function clearTokenInput(userId: number): void {
  pendingTokenInput.delete(userId);
}
