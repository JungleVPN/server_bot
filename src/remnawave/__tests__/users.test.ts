import { CreateUserCommand, GetUserByUsernameCommand } from '@remnawave/backend-contract';
import { describe, expect, it, vi } from 'vitest';
import { RemnawaveApiError } from '../errors.js';
import type { HttpClient } from '../http.js';
import { createUsersApi } from '../users.js';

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

function makeUserRaw(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 1,
    shortUuid: 'short-uuid',
    username: 'RU_CC',
    status: 'ACTIVE',
    trafficLimitBytes: 0,
    trafficLimitStrategy: 'NO_RESET',
    expireAt: '2099-12-31T23:59:59.000Z',
    telegramId: null,
    email: null,
    description: null,
    tag: null,
    hwidDeviceLimit: 0,
    externalSquadUuid: null,
    trojanPassword: 'trojan-pass',
    vlessUuid: '550e8400-e29b-41d4-a716-446655440001',
    ssPassword: 'ss-pass',
    lastTriggeredThreshold: 0,
    subRevokedAt: null,
    lastTrafficResetAt: null,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    subscriptionUrl: 'http://panel.local/sub/short-uuid',
    activeInternalSquads: [],
    userTraffic: {
      usedTrafficBytes: 0,
      lifetimeUsedTrafficBytes: 0,
      onlineAt: null,
      firstConnectedAt: null,
      lastConnectedNodeUuid: null,
    },
    ...overrides,
  };
}

const CREATE_REQUEST = {
  username: 'RU_CC',
  expireAt: new Date('2099-12-31T23:59:59.000Z'),
  hwidDeviceLimit: 0,
  activeInternalSquads: [
    '6f40164a-51d0-432a-8fa3-3e1311e13757',
    'a81873ad-d9ed-492d-adee-1fa5a25263a7',
    '255bc730-3953-476d-a6b9-aeed91f79df7',
  ],
};

describe('createUsersApi', () => {
  describe('ensureServiceUser', () => {
    it('returns the existing user without creating one when the username is already taken', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: makeUserRaw() }),
      });
      const api = createUsersApi(http);

      const result = await api.ensureServiceUser(CREATE_REQUEST);

      expect(http.get).toHaveBeenCalledWith(GetUserByUsernameCommand.url('RU_CC'));
      expect(http.post).not.toHaveBeenCalled();
      expect(result.username).toBe('RU_CC');
    });

    it('creates the user when none exists with that username', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockRejectedValue(new RemnawaveApiError(404, { message: 'not found' })),
        post: vi.fn().mockResolvedValue({ response: makeUserRaw() }),
      });
      const api = createUsersApi(http);

      const result = await api.ensureServiceUser(CREATE_REQUEST);

      expect(http.post).toHaveBeenCalledWith(CreateUserCommand.url, CREATE_REQUEST);
      expect(result.username).toBe('RU_CC');
    });

    it('propagates non-404 errors from the lookup without creating a user', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockRejectedValue(new RemnawaveApiError(500, { message: 'boom' })),
      });
      const api = createUsersApi(http);

      await expect(api.ensureServiceUser(CREATE_REQUEST)).rejects.toThrow('boom');
      expect(http.post).not.toHaveBeenCalled();
    });

    it('propagates errors from the create call', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockRejectedValue(new RemnawaveApiError(404, { message: 'not found' })),
        post: vi.fn().mockRejectedValue(new Error('Conflict')),
      });
      const api = createUsersApi(http);

      await expect(api.ensureServiceUser(CREATE_REQUEST)).rejects.toThrow('Conflict');
    });
  });
});
