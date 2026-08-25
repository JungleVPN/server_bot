import { describe, expect, it } from 'vitest';
import { buildPanelConfig, clearSession, getSession, startSession } from '../state.js';
import type { WizardSession } from '../types.js';

describe('session modes', () => {
  it('starts a full session at the SSH host step', () => {
    const session = startSession(1001, 'full');

    expect(session.mode).toBe('full');
    expect(session.step).toBe('ssh_host');
    clearSession(1001);
  });

  it('defaults to the full mode', () => {
    startSession(1002);

    expect(getSession(1002)?.mode).toBe('full');
    clearSession(1002);
  });

  it('starts a remna session at the node address step, skipping SSH', () => {
    const session = startSession(1003, 'remna');

    expect(session.mode).toBe('remna');
    expect(session.step).toBe('node_address');
    clearSession(1003);
  });
});

function remnaSession(overrides: Partial<WizardSession['config']> = {}): WizardSession {
  return {
    mode: 'remna',
    step: 'complete',
    config: {
      panel: { url: 'http://panel.local', apiToken: 'tok' },
      node: {
        name: 'DE_PRIMARY',
        address: '1.2.3.4',
        port: 2222,
        countryCode: 'DE',
        type: 'PRIMARY',
      },
      configProfile: { name: 'DE_PRIMARY' },
      hosts: [{ remark: 'DE_PRIMARY', address: 'de-primary.example.com' }],
      squads: [],
      ...overrides,
    },
  };
}

describe('buildPanelConfig', () => {
  it('builds a panel-only config without requiring SSH credentials', () => {
    expect(buildPanelConfig(remnaSession())).toEqual({
      panel: { url: 'http://panel.local', apiToken: 'tok' },
      node: {
        name: 'DE_PRIMARY',
        address: '1.2.3.4',
        port: 2222,
        countryCode: 'DE',
        type: 'PRIMARY',
      },
      configProfile: { name: 'DE_PRIMARY' },
      hosts: [{ remark: 'DE_PRIMARY', address: 'de-primary.example.com' }],
    });
  });

  it('returns null when the panel token is missing', () => {
    expect(buildPanelConfig(remnaSession({ panel: { url: 'http://panel.local' } }))).toBeNull();
  });

  it('returns null when the node is incomplete', () => {
    expect(buildPanelConfig(remnaSession({ node: { address: '1.2.3.4' } }))).toBeNull();
  });
});
