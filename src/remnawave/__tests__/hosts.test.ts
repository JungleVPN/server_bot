import { CreateHostCommand, GetHostsCommand } from '@remnawave/backend-contract';
import { describe, expect, it, vi } from 'vitest';
import { createHostsApi } from '../hosts.js';
import type { HttpClient } from '../http.js';

function makeVirtualHostRaw(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...makeHostRaw(),
    remark: '🇺🇸 United States',
    tags: ['US'],
    ...overrides,
  };
}

function makeHttpClient(overrides: Partial<HttpClient> = {}): HttpClient {
  return {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
    ...overrides,
  };
}

function makeHostRaw(): Record<string, unknown> {
  return {
    uuid: '550e8400-e29b-41d4-a716-446655440099',
    viewPosition: 0,
    remark: 'NL Host',
    address: 'example.com',
    port: 443,
    path: null,
    sni: 'example.com',
    host: null,
    alpn: null,
    fingerprint: null,
    isDisabled: false,
    securityLayer: 'TLS',
    xhttpExtraParams: null,
    muxParams: null,
    sockoptParams: null,
    finalMask: null,
    inbound: {
      configProfileUuid: '550e8400-e29b-41d4-a716-446655440001',
      configProfileInboundUuid: '550e8400-e29b-41d4-a716-446655440002',
    },
    serverDescription: null,
    tags: ['NL_PRIMARY'],
    isHidden: true,
    overrideSniFromAddress: true,
    keepSniBlank: false,
    vlessRouteId: null,
    pinnedPeerCertSha256: null,
    verifyPeerCertByName: null,
    shuffleHost: false,
    mihomoX25519: false,
    mihomoIpVersion: null,
    nodes: [],
    xrayJsonTemplateUuid: '550e8400-e29b-41d4-a716-446655440003',
    internalSquads: { mode: 'EXCLUDE', squads: [] },
    excludeFromSubscriptionTypes: [],
    mapper: {},
  };
}

function makeCreateRequest(): CreateHostCommand.RequestBody {
  return {
    remark: 'NL Host',
    address: 'example.com',
    port: 443,
    inbound: {
      configProfileUuid: '550e8400-e29b-41d4-a716-446655440001',
      configProfileInboundUuid: '550e8400-e29b-41d4-a716-446655440002',
    },
    sni: 'example.com',
    tags: ['NL_PRIMARY'],
    isHidden: true,
    overrideSniFromAddress: true,
    isDisabled: false,
    xrayJsonTemplateUuid: '550e8400-e29b-41d4-a716-446655440003',
  };
}

function makeEnsureVirtualHostParams() {
  return {
    countryCode: 'us',
    remark: '🇺🇸 United States',
    address: 'virt.host.com',
    inbound: {
      configProfileUuid: '550e8400-e29b-41d4-a716-446655440001',
      configProfileInboundUuid: '550e8400-e29b-41d4-a716-446655440002',
    },
    xrayJsonTemplateUuid: '550e8400-e29b-41d4-a716-446655440003',
  };
}

describe('createHostsApi', () => {
  describe('create', () => {
    it('sends POST to the hosts endpoint', async () => {
      const http = makeHttpClient({
        post: vi.fn().mockResolvedValue({ response: makeHostRaw() }),
      });
      const api = createHostsApi(http);

      await api.create(makeCreateRequest());

      expect(http.post).toHaveBeenCalledWith(CreateHostCommand.url, makeCreateRequest());
    });

    it('returns the parsed host from the response', async () => {
      const http = makeHttpClient({
        post: vi.fn().mockResolvedValue({ response: makeHostRaw() }),
      });
      const api = createHostsApi(http);

      const result = await api.create(makeCreateRequest());

      expect(result.uuid).toBe('550e8400-e29b-41d4-a716-446655440099');
      expect(result.remark).toBe('NL Host');
      expect(result.address).toBe('example.com');
      expect(result.port).toBe(443);
    });

    it('propagates http errors', async () => {
      const http = makeHttpClient({
        post: vi.fn().mockRejectedValue(new Error('API error')),
      });
      const api = createHostsApi(http);

      await expect(api.create(makeCreateRequest())).rejects.toThrow('API error');
    });
  });

  describe('list', () => {
    it('sends GET to the hosts endpoint', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: [makeHostRaw()] }),
      });
      const api = createHostsApi(http);

      await api.list();

      expect(http.get).toHaveBeenCalledWith(GetHostsCommand.url);
    });

    it('returns the parsed list of hosts', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: [makeHostRaw()] }),
      });
      const api = createHostsApi(http);

      const result = await api.list();

      expect(result).toHaveLength(1);
      expect(result[0]?.remark).toBe('NL Host');
    });

    it('propagates http errors', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockRejectedValue(new Error('API error')),
      });
      const api = createHostsApi(http);

      await expect(api.list()).rejects.toThrow('API error');
    });
  });

  describe('ensureVirtualHost', () => {
    it('returns the existing host when one is already tagged for the country', async () => {
      const existing = makeVirtualHostRaw();
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: [existing] }),
        post: vi.fn(),
      });
      const api = createHostsApi(http);

      const result = await api.ensureVirtualHost(makeEnsureVirtualHostParams());

      expect(result.uuid).toBe(existing.uuid);
      expect(http.post).not.toHaveBeenCalled();
    });

    it('creates a visible host tagged for the country when none exists', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: [] }),
        post: vi.fn().mockResolvedValue({ response: makeVirtualHostRaw() }),
      });
      const api = createHostsApi(http);

      await api.ensureVirtualHost(makeEnsureVirtualHostParams());

      expect(http.post).toHaveBeenCalledWith(
        CreateHostCommand.url,
        expect.objectContaining({
          remark: '🇺🇸 United States',
          address: 'virt.host.com',
          port: 443,
          inbound: makeEnsureVirtualHostParams().inbound,
          fingerprint: 'firefox',
          overrideSniFromAddress: true,
          isHidden: false,
          isDisabled: false,
          tags: ['US'],
          xrayJsonTemplateUuid: '550e8400-e29b-41d4-a716-446655440003',
        }),
      );
    });

    it('matches existing hosts by country tag case-insensitively', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: [makeVirtualHostRaw({ tags: ['us'] })] }),
        post: vi.fn(),
      });
      const api = createHostsApi(http);

      await api.ensureVirtualHost(makeEnsureVirtualHostParams());

      expect(http.post).not.toHaveBeenCalled();
    });
  });
});
