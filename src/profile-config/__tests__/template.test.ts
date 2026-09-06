import { describe, expect, it } from 'vitest';
import { getBridgeTemplate, getRawTemplate } from '../template.js';

function buildConfig() {
  return {
    tag: 'DE_BRIDGE',
    listen: '10.0.0.5',
    shortIds: ['aaaaaaaa', 'bbbbbbbb', 'cccccccc'],
    privateKey: 'bridge-private-key',
    serverNames: ['bridge.example.com'],
    bridge: {
      countryCode: 'DE',
      vlessId: 'service-user-vless-id',
      primaryAddress: '1.2.3.4',
      primaryShortId: 'primary-short-id',
      primaryPublicKey: 'derived-public-key',
    },
  };
}

describe('getBridgeTemplate', () => {
  it('keeps the standard inbound configured with the bridge tag', () => {
    const config = getBridgeTemplate(buildConfig());

    expect(config.inbounds[0].tag).toBe('DE_BRIDGE');
    expect(config.inbounds[0].listen).toBe('10.0.0.5');
  });

  it('adds a vless outbound tagged TO_<countryCode>', () => {
    const config = getBridgeTemplate(buildConfig());

    const outbound = config.outbounds.find((o) => o.tag === 'TO_DE');
    expect(outbound).toBeDefined();
    expect(outbound?.protocol).toBe('vless');
  });

  it('points the CC_BRIDGE outbound at the primary node using the service user id', () => {
    const config = getBridgeTemplate(buildConfig());

    const outbound = config.outbounds.find((o) => o.tag === 'TO_DE');
    expect(outbound).toBeDefined();
    const vnext = (outbound as { settings: { vnext: Array<Record<string, unknown>> } }).settings
      .vnext[0];
    expect(vnext.address).toBe('1.2.3.4');
    expect(vnext.port).toBe(443);
    const user = (vnext.users as Array<Record<string, unknown>>)[0];
    expect(user.id).toBe('service-user-vless-id');
    expect(user.flow).toBe('xtls-rprx-vision');
    expect(user.encryption).toBe('none');
  });

  it('uses the primary shortId, derived public key and primary address as serverName', () => {
    const config = getBridgeTemplate(buildConfig());

    const outbound = config.outbounds.find((o) => o.tag === 'TO_DE');
    expect(outbound).toBeDefined();
    const realitySettings = (
      outbound as { streamSettings: { realitySettings: Record<string, unknown> } }
    ).streamSettings.realitySettings;
    expect(realitySettings.shortId).toBe('primary-short-id');
    expect(realitySettings.password).toBe('derived-public-key');
    expect(realitySettings.serverName).toBe('1.2.3.4');
    expect(realitySettings.fingerprint).toBe('firefox');
  });

  it('adds a routing rule sending the bridge inbound to the TO_<countryCode> outbound', () => {
    const config = getBridgeTemplate(buildConfig());

    const rule = config.routing.rules.find(
      (r) => 'inboundTag' in r && r.inboundTag?.includes('DE_BRIDGE'),
    );
    expect(rule).toBeDefined();
    expect(rule?.outboundTag).toBe('TO_DE');
  });

  it('preserves the standard template routing rules', () => {
    const config = getBridgeTemplate(buildConfig());

    const blockRule = config.routing.rules.find(
      (r) => 'protocol' in r && r.protocol?.includes('bittorrent'),
    );
    expect(blockRule).toBeDefined();
  });
});

function buildRawConfig() {
  return {
    tag: 'AT_PRIMARY',
    listen: '203.0.113.7',
    shortIds: ['aaaaaaaa', 'bbbbbbbb', 'cccccccc'],
    privateKey: 'raw-private-key',
    serverNames: ['at-primary.example.com'],
  };
}

describe('getRawTemplate', () => {
  it('configures the inbound with the given tag and listen address', () => {
    const config = getRawTemplate(buildRawConfig());

    expect(config.inbounds[0].tag).toBe('AT_PRIMARY');
    expect(config.inbounds[0].listen).toBe('203.0.113.7');
    expect(config.inbounds[0].protocol).toBe('vless');
  });

  it('uses a raw network with reality security and no grpcSettings', () => {
    const config = getRawTemplate(buildRawConfig());

    const streamSettings = config.inbounds[0].streamSettings;
    expect(streamSettings.network).toBe('raw');
    expect(streamSettings.security).toBe('reality');
    expect(streamSettings).not.toHaveProperty('grpcSettings');
  });

  it('passes through the generated reality settings', () => {
    const config = getRawTemplate(buildRawConfig());

    const realitySettings = config.inbounds[0].streamSettings.realitySettings;
    expect(realitySettings.shortIds).toEqual(['aaaaaaaa', 'bbbbbbbb', 'cccccccc']);
    expect(realitySettings.privateKey).toBe('raw-private-key');
    expect(realitySettings.serverNames).toEqual(['at-primary.example.com']);
  });

  it('preserves the standard outbounds and routing rules', () => {
    const config = getRawTemplate(buildRawConfig());

    expect(config.outbounds.find((o) => o.tag === 'DIRECT')).toBeDefined();
    expect(config.outbounds.find((o) => o.tag === 'BLOCK')).toBeDefined();
    const blockRule = config.routing.rules.find(
      (r) => 'protocol' in r && r.protocol?.includes('bittorrent'),
    );
    expect(blockRule).toBeDefined();
  });
});
