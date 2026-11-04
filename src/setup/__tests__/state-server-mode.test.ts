import { describe, expect, it } from 'vitest';
import { buildServerConfig, clearSession, startSession } from '../state.js';
import type { WizardSession } from '../types.js';

describe('server session mode', () => {
  it('starts a server session at the SSH host step', () => {
    const session = startSession(2001, 'server');

    expect(session.mode).toBe('server');
    expect(session.step).toBe('ssh_host');
    clearSession(2001);
  });
});

function serverSession(overrides: Partial<WizardSession['config']> = {}): WizardSession {
  return {
    mode: 'server',
    step: 'complete',
    config: {
      ssh: { host: '1.2.3.4', port: 22, username: 'root', password: 's3cr3t' },
      panel: { url: 'http://panel.local', apiToken: 'tok' },
      node: { address: '1.2.3.4', port: 2222 },
      selfstealDomain: 'nl-fallback.junglenode.win',
      hosts: [],
      squads: [],
      ...overrides,
    },
  };
}

describe('buildServerConfig', () => {
  it('builds a server-only config without node naming or profiles', () => {
    expect(buildServerConfig(serverSession())).toEqual({
      ssh: { host: '1.2.3.4', port: 22, username: 'root', password: 's3cr3t' },
      panel: { url: 'http://panel.local', apiToken: 'tok' },
      nodePort: 2222,
      selfstealDomain: 'nl-fallback.junglenode.win',
    });
  });

  it('returns null when the SSH password is missing', () => {
    expect(
      buildServerConfig(serverSession({ ssh: { host: '1.2.3.4', port: 22, username: 'root' } })),
    ).toBeNull();
  });

  it('returns null when the panel token is missing', () => {
    expect(buildServerConfig(serverSession({ panel: { url: 'http://panel.local' } }))).toBeNull();
  });

  it('returns null when the selfsteal domain is missing', () => {
    expect(buildServerConfig(serverSession({ selfstealDomain: undefined }))).toBeNull();
  });
});
