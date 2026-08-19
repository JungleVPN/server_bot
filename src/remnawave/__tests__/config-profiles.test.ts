import {
  CreateConfigProfileCommand,
  GetSnippetsCommand,
} from '@remnawave/backend-contract';
import { describe, expect, it, vi } from 'vitest';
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

function makeSnippetsRaw(
  snippets: Array<{ name: string; snippet: unknown }> = [],
): GetSnippetsCommand.Response {
  return { response: { total: snippets.length, snippets } };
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

      expect(http.post).toHaveBeenCalledWith(
        CreateConfigProfileCommand.url,
        { name: 'my-profile', config: xrayConfig },
      );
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

  describe('createFromSnippet', () => {
    it('fetches snippets before creating the profile', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue(makeSnippetsRaw([{ name: 'default', snippet: xrayConfig }])),
        post: vi.fn().mockResolvedValue({ response: makeProfileRaw() }),
      });
      const api = createConfigProfilesApi(http);

      await api.createFromSnippet({ snippetName: 'default', profileName: 'my-profile' });

      expect(http.get).toHaveBeenCalledWith(GetSnippetsCommand.url);
    });

    it('creates the profile using the matching snippet config', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue(makeSnippetsRaw([
          { name: 'other', snippet: { unrelated: true } },
          { name: 'default', snippet: xrayConfig },
        ])),
        post: vi.fn().mockResolvedValue({ response: makeProfileRaw() }),
      });
      const api = createConfigProfilesApi(http);

      await api.createFromSnippet({ snippetName: 'default', profileName: 'my-profile' });

      expect(http.post).toHaveBeenCalledWith(
        CreateConfigProfileCommand.url,
        { name: 'my-profile', config: xrayConfig },
      );
    });

    it('returns the created config profile', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue(makeSnippetsRaw([{ name: 'default', snippet: xrayConfig }])),
        post: vi.fn().mockResolvedValue({ response: makeProfileRaw() }),
      });
      const api = createConfigProfilesApi(http);

      const result = await api.createFromSnippet({ snippetName: 'default', profileName: 'my-profile' });

      expect(result.uuid).toBe('550e8400-e29b-41d4-a716-446655440001');
    });

    it('throws when the snippet name is not found', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue(makeSnippetsRaw([{ name: 'other', snippet: xrayConfig }])),
        post: vi.fn(),
      });
      const api = createConfigProfilesApi(http);

      await expect(
        api.createFromSnippet({ snippetName: 'missing', profileName: 'my-profile' }),
      ).rejects.toThrow("Snippet 'missing' not found");
    });

    it('does not call POST when the snippet is not found', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue(makeSnippetsRaw([])),
        post: vi.fn(),
      });
      const api = createConfigProfilesApi(http);

      await api.createFromSnippet({ snippetName: 'missing', profileName: 'x' }).catch(() => {});

      expect(http.post).not.toHaveBeenCalled();
    });

    it('propagates http errors from snippet fetch', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockRejectedValue(new Error('Snippets unavailable')),
        post: vi.fn(),
      });
      const api = createConfigProfilesApi(http);

      await expect(
        api.createFromSnippet({ snippetName: 'default', profileName: 'x' }),
      ).rejects.toThrow('Snippets unavailable');
    });
  });
});
