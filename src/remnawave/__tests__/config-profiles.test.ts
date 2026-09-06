import {
  CreateConfigProfileCommand,
  GenerateX25519Command,
  GetConfigProfilesCommand,
  GetInboundsByProfileUuidCommand,
} from '@remnawave/backend-contract';
import { describe, expect, it, vi } from 'vitest';
import { derivePublicKey } from '../../profile-config/x25519.js';
import type { HttpClient } from '../http.js';
import { createConfigProfilesApi } from '../config-profiles.js';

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

function makeProfileRaw(): Record<string, unknown> {
  return {
    uuid: '550e8400-e29b-41d4-a716-446655440001',
    name: 'my-profile',
    viewPosition: 0,
    config: { log: { loglevel: 'warning' } },
    inbounds: [],
    nodes: [],
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };
}

function makeKeypairsRaw(): GenerateX25519Command.Response {
  return {
    response: {
      keypairs: [
        { publicKey: 'pub-key-1', privateKey: 'priv-key-1' },
        { publicKey: 'pub-key-2', privateKey: 'priv-key-2' },
      ],
    },
  };
}

const xrayConfig = { log: { loglevel: 'warning' }, inbounds: [] };

describe('createConfigProfilesApi', () => {
  describe('create', () => {
    it('sends POST to the config profiles endpoint', async () => {
      const http = makeHttpClient({
        post: vi.fn().mockResolvedValue({ response: makeProfileRaw() }),
      });
      const api = createConfigProfilesApi(http);

      await api.create({ name: 'my-profile', config: xrayConfig });

      expect(http.post).toHaveBeenCalledWith(CreateConfigProfileCommand.url, {
        name: 'my-profile',
        config: xrayConfig,
      });
    });

    it('returns the parsed config profile', async () => {
      const http = makeHttpClient({
        post: vi.fn().mockResolvedValue({ response: makeProfileRaw() }),
      });
      const api = createConfigProfilesApi(http);

      const result = await api.create({ name: 'my-profile', config: xrayConfig });

      expect(result.uuid).toBe('550e8400-e29b-41d4-a716-446655440001');
      expect(result.name).toBe('my-profile');
    });

    it('propagates http errors', async () => {
      const http = makeHttpClient({
        post: vi.fn().mockRejectedValue(new Error('API error')),
      });
      const api = createConfigProfilesApi(http);

      await expect(api.create({ name: 'x', config: {} })).rejects.toThrow('API error');
    });
  });

  describe('createFromTemplate', () => {
    const templateInput = {
      profileName: 'my-profile',
      nodeAddress: '1.2.3.4',
      serverNames: ['example.com'],
    };

    function makeHttp() {
      return makeHttpClient({
        get: vi
          .fn()
          .mockImplementation((url: string) =>
            url === GetConfigProfilesCommand.url
              ? Promise.resolve({ response: { total: 0, configProfiles: [] } })
              : Promise.resolve(makeKeypairsRaw()),
          ),
        post: vi.fn().mockResolvedValue({ response: makeProfileRaw() }),
      });
    }

    it('fetches X25519 keypairs before creating the profile', async () => {
      const http = makeHttp();
      const api = createConfigProfilesApi(http);

      await api.createFromTemplate(templateInput);

      expect(http.get).toHaveBeenCalledWith(GenerateX25519Command.url);
    });

    it('creates the profile with the generated private key', async () => {
      const http = makeHttp();
      const api = createConfigProfilesApi(http);

      await api.createFromTemplate(templateInput);

      const [, body] = vi.mocked(http.post).mock.calls[0] as [string, Record<string, unknown>];
      const config = body.config as Record<string, unknown>;
      const inbounds = config.inbounds as Array<Record<string, unknown>>;
      const realitySettings = (inbounds[0].streamSettings as Record<string, unknown>)
        .realitySettings as Record<string, unknown>;
      expect(realitySettings.privateKey).toBe('priv-key-1');
    });

    it('creates the profile with 3 shortIds', async () => {
      const http = makeHttp();
      const api = createConfigProfilesApi(http);

      await api.createFromTemplate(templateInput);

      const [, body] = vi.mocked(http.post).mock.calls[0] as [string, Record<string, unknown>];
      const config = body.config as Record<string, unknown>;
      const inbounds = config.inbounds as Array<Record<string, unknown>>;
      const realitySettings = (inbounds[0].streamSettings as Record<string, unknown>)
        .realitySettings as Record<string, unknown>;
      expect((realitySettings.shortIds as string[]).length).toBe(3);
    });

    it('uses the provided serverNames', async () => {
      const http = makeHttp();
      const api = createConfigProfilesApi(http);

      await api.createFromTemplate(templateInput);

      const [, body] = vi.mocked(http.post).mock.calls[0] as [string, Record<string, unknown>];
      const config = body.config as Record<string, unknown>;
      const inbounds = config.inbounds as Array<Record<string, unknown>>;
      const realitySettings = (inbounds[0].streamSettings as Record<string, unknown>)
        .realitySettings as Record<string, unknown>;
      expect(realitySettings.serverNames).toEqual(['example.com']);
    });

    it('posts to the config profiles endpoint with the profile name', async () => {
      const http = makeHttp();
      const api = createConfigProfilesApi(http);

      await api.createFromTemplate(templateInput);

      expect(http.post).toHaveBeenCalledWith(
        CreateConfigProfileCommand.url,
        expect.objectContaining({ name: 'my-profile' }),
      );
    });

    it('returns the created config profile', async () => {
      const http = makeHttp();
      const api = createConfigProfilesApi(http);

      const result = await api.createFromTemplate(templateInput);

      expect(result.uuid).toBe('550e8400-e29b-41d4-a716-446655440001');
    });

    it('returns the existing profile without creating when the name already exists', async () => {
      const existing = makeProfileRaw();
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({
          response: { total: 1, configProfiles: [existing] },
        }),
        post: vi.fn(),
      });
      const api = createConfigProfilesApi(http);

      const result = await api.createFromTemplate(templateInput);

      expect(http.post).not.toHaveBeenCalled();
      expect(result.uuid).toBe(existing.uuid);
    });

    it('defaults to the grpc transport', async () => {
      const http = makeHttp();
      const api = createConfigProfilesApi(http);

      await api.createFromTemplate(templateInput);

      const [, body] = vi.mocked(http.post).mock.calls[0] as [string, Record<string, unknown>];
      const config = body.config as Record<string, unknown>;
      const inbounds = config.inbounds as Array<Record<string, unknown>>;
      const streamSettings = inbounds[0].streamSettings as Record<string, unknown>;
      expect(streamSettings.network).toBe('grpc');
      expect(streamSettings).toHaveProperty('grpcSettings');
    });

    it('uses the raw reality transport when transport is "raw"', async () => {
      const http = makeHttp();
      const api = createConfigProfilesApi(http);

      await api.createFromTemplate({ ...templateInput, transport: 'raw' });

      const [, body] = vi.mocked(http.post).mock.calls[0] as [string, Record<string, unknown>];
      const config = body.config as Record<string, unknown>;
      const inbounds = config.inbounds as Array<Record<string, unknown>>;
      const streamSettings = inbounds[0].streamSettings as Record<string, unknown>;
      expect(streamSettings.network).toBe('raw');
      expect(streamSettings).not.toHaveProperty('grpcSettings');
    });

    it('matches existing profile name case-insensitively', async () => {
      const existing: Record<string, unknown> = { ...makeProfileRaw(), name: 'MY-PROFILE' };
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({
          response: { total: 1, configProfiles: [existing] },
        }),
        post: vi.fn(),
      });
      const api = createConfigProfilesApi(http);

      const result = await api.createFromTemplate(templateInput);

      expect(http.post).not.toHaveBeenCalled();
      expect(result.uuid).toBe(existing.uuid);
    });

    it('propagates errors from X25519 fetch', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockRejectedValue(new Error('Keygen unavailable')),
        post: vi.fn(),
      });
      const api = createConfigProfilesApi(http);

      await expect(api.createFromTemplate(templateInput)).rejects.toThrow('Keygen unavailable');
    });

    it('propagates errors from profile creation', async () => {
      const http = makeHttpClient({
        get: vi
          .fn()
          .mockImplementation((url: string) =>
            url === GetConfigProfilesCommand.url
              ? Promise.resolve({ response: { total: 0, configProfiles: [] } })
              : Promise.resolve(makeKeypairsRaw()),
          ),
        post: vi.fn().mockRejectedValue(new Error('Create failed')),
      });
      const api = createConfigProfilesApi(http);

      await expect(api.createFromTemplate(templateInput)).rejects.toThrow('Create failed');
    });
  });

  describe('listAll', () => {
    it('sends GET to the config profiles endpoint', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: { total: 0, configProfiles: [] } }),
      });
      const api = createConfigProfilesApi(http);

      await api.listAll();

      expect(http.get).toHaveBeenCalledWith(GetConfigProfilesCommand.url);
    });

    it('returns the array of config profiles', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({
          response: { total: 1, configProfiles: [makeProfileRaw()] },
        }),
      });
      const api = createConfigProfilesApi(http);

      const result = await api.listAll();

      expect(result).toHaveLength(1);
      expect(result[0].uuid).toBe('550e8400-e29b-41d4-a716-446655440001');
      expect(result[0].name).toBe('my-profile');
    });

    it('returns an empty array when there are no profiles', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: { total: 0, configProfiles: [] } }),
      });
      const api = createConfigProfilesApi(http);

      expect(await api.listAll()).toEqual([]);
    });

    it('propagates http errors', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockRejectedValue(new Error('Unauthorized')),
      });
      const api = createConfigProfilesApi(http);

      await expect(api.listAll()).rejects.toThrow('Unauthorized');
    });
  });

  describe('getInboundUuids', () => {
    const PROFILE_UUID = '550e8400-e29b-41d4-a716-446655440001';

    function makeInboundsRaw(ids: string[]) {
      return {
        response: {
          total: ids.length,
          inbounds: ids.map((uuid) => ({
            uuid,
            profileUuid: PROFILE_UUID,
            tag: 'tag',
            type: 'vless',
            network: 'tcp',
            security: 'reality',
            port: 443,
            rawInbound: {},
            activeSquads: [],
          })),
        },
      };
    }

    it('sends GET to the inbounds endpoint for the given profile UUID', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue(makeInboundsRaw([])),
      });
      const api = createConfigProfilesApi(http);

      await api.getInboundUuids(PROFILE_UUID);

      expect(http.get).toHaveBeenCalledWith(GetInboundsByProfileUuidCommand.url(PROFILE_UUID));
    });

    it('returns an array of inbound UUIDs', async () => {
      const ids = ['550e8400-e29b-41d4-a716-446655440011', '550e8400-e29b-41d4-a716-446655440012'];
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue(makeInboundsRaw(ids)),
      });
      const api = createConfigProfilesApi(http);

      const result = await api.getInboundUuids(PROFILE_UUID);

      expect(result).toEqual(ids);
    });

    it('returns an empty array when there are no inbounds', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue(makeInboundsRaw([])),
      });
      const api = createConfigProfilesApi(http);

      expect(await api.getInboundUuids(PROFILE_UUID)).toEqual([]);
    });

    it('propagates http errors', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockRejectedValue(new Error('Not found')),
      });
      const api = createConfigProfilesApi(http);

      await expect(api.getInboundUuids(PROFILE_UUID)).rejects.toThrow('Not found');
    });
  });

  describe('ensureVirtualProfile', () => {
    function makeHttp() {
      return makeHttpClient({
        get: vi
          .fn()
          .mockImplementation((url: string) =>
            url === GetConfigProfilesCommand.url
              ? Promise.resolve({ response: { total: 0, configProfiles: [] } })
              : Promise.resolve(makeKeypairsRaw()),
          ),
        post: vi.fn().mockResolvedValue({ response: makeProfileRaw() }),
      });
    }

    it('fetches X25519 keypairs from the panel before creating the profile', async () => {
      const http = makeHttp();
      const api = createConfigProfilesApi(http);

      await api.ensureVirtualProfile('DE');

      expect(http.get).toHaveBeenCalledWith(GenerateX25519Command.url);
    });

    it('creates the profile with the panel-generated private key, not raw random bytes', async () => {
      const http = makeHttp();
      const api = createConfigProfilesApi(http);

      await api.ensureVirtualProfile('DE');

      const [, body] = vi.mocked(http.post).mock.calls[0] as [string, Record<string, unknown>];
      const config = body.config as Record<string, unknown>;
      const inbounds = config.inbounds as Array<Record<string, unknown>>;
      const realitySettings = (inbounds[0].streamSettings as Record<string, unknown>)
        .realitySettings as Record<string, unknown>;
      expect(realitySettings.privateKey).toBe('priv-key-1');
    });

    it('returns the existing profile without fetching keys when the name already exists', async () => {
      const existing: Record<string, unknown> = { ...makeProfileRaw(), name: 'DE_VIRT' };
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({
          response: { total: 1, configProfiles: [existing] },
        }),
        post: vi.fn(),
      });
      const api = createConfigProfilesApi(http);

      const result = await api.ensureVirtualProfile('DE');

      expect(http.post).not.toHaveBeenCalled();
      expect(result.uuid).toBe(existing.uuid);
    });
  });

  describe('ensureBridgeProfile', () => {
    const primaryPrivateKey = 'kJmZ0X2q3vY8N7rQwXk9pL4hT6fB1dC5eA0sZ3uW8mI';

    function makePrimaryConfig(): Record<string, unknown> {
      return {
        inbounds: [
          {
            listen: '5.6.7.8',
            streamSettings: {
              realitySettings: {
                shortIds: ['primary-short-id', 'unused-1', 'unused-2'],
                privateKey: primaryPrivateKey,
              },
            },
          },
        ],
      };
    }

    const bridgeInput = {
      countryCode: 'DE',
      nodeAddress: '9.9.9.9',
      serverNames: ['bridge.example.com'],
      primaryConfig: makePrimaryConfig(),
      vlessId: 'service-user-vless-id',
    };

    function makeHttp() {
      return makeHttpClient({
        get: vi
          .fn()
          .mockImplementation((url: string) =>
            url === GetConfigProfilesCommand.url
              ? Promise.resolve({ response: { total: 0, configProfiles: [] } })
              : Promise.resolve(makeKeypairsRaw()),
          ),
        post: vi.fn().mockResolvedValue({ response: makeProfileRaw() }),
      });
    }

    it('fetches X25519 keypairs for the bridge inbound before creating the profile', async () => {
      const http = makeHttp();
      const api = createConfigProfilesApi(http);

      await api.ensureBridgeProfile(bridgeInput);

      expect(http.get).toHaveBeenCalledWith(GenerateX25519Command.url);
    });

    it('creates the profile named <countryCode>_BRIDGE', async () => {
      const http = makeHttp();
      const api = createConfigProfilesApi(http);

      await api.ensureBridgeProfile(bridgeInput);

      expect(http.post).toHaveBeenCalledWith(
        CreateConfigProfileCommand.url,
        expect.objectContaining({ name: 'DE_BRIDGE' }),
      );
    });

    it('adds a CC_BRIDGE outbound pointing at the primary node with the service user id', async () => {
      const http = makeHttp();
      const api = createConfigProfilesApi(http);

      await api.ensureBridgeProfile(bridgeInput);

      const [, body] = vi.mocked(http.post).mock.calls[0] as [string, Record<string, unknown>];
      const config = body.config as Record<string, unknown>;
      const outbounds = config.outbounds as Array<Record<string, unknown>>;
      const bridgeOutbound = outbounds.find((o) => o.tag === 'TO_DE');
      expect(bridgeOutbound).toBeDefined();

      const vnext = (bridgeOutbound?.settings as { vnext: Array<Record<string, unknown>> })
        .vnext[0];
      expect(vnext.address).toBe('5.6.7.8');
      const user = (vnext.users as Array<Record<string, unknown>>)[0];
      expect(user.id).toBe('service-user-vless-id');

      const realitySettings = (
        bridgeOutbound?.streamSettings as { realitySettings: Record<string, unknown> }
      ).realitySettings;
      expect(realitySettings.shortId).toBe('primary-short-id');
      expect(realitySettings.password).toBe(derivePublicKey(primaryPrivateKey));
    });

    it('returns the existing profile without creating when the name already exists', async () => {
      const existing: Record<string, unknown> = { ...makeProfileRaw(), name: 'DE_BRIDGE' };
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({
          response: { total: 1, configProfiles: [existing] },
        }),
        post: vi.fn(),
      });
      const api = createConfigProfilesApi(http);

      const result = await api.ensureBridgeProfile(bridgeInput);

      expect(http.post).not.toHaveBeenCalled();
      expect(result.uuid).toBe(existing.uuid);
    });

    it('rejects when the primary profile config has no reality settings', async () => {
      const http = makeHttp();
      const api = createConfigProfilesApi(http);

      await expect(
        api.ensureBridgeProfile({ ...bridgeInput, primaryConfig: {} }),
      ).rejects.toThrow();
    });
  });
});
