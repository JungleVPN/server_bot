import type { BotConfig } from './types.js';

const botConfig: BotConfig = {
  ssh: { port: 22, username: 'root' },
  panel: { url: 'https://panel.thejungle.pro' },
  node: { port: 2222 },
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
