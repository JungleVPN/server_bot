import { GetNodeSecretKeyCommand } from '@remnawave/backend-contract';
import { describe, expect, it, vi } from 'vitest';
import type { HttpClient } from '../http.js';
import { createKeygenApi } from '../keygen.js';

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

describe('createKeygenApi', () => {
  describe('getPubKey', () => {
    it('sends GET to the keygen endpoint', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: { secretKey: 'some-key' } }),
      });
      const api = createKeygenApi(http);

      await api.getPubKey();

      expect(http.get).toHaveBeenCalledWith(GetNodeSecretKeyCommand.url);
    });

    it('returns the pubKey from the response', async () => {
      const pubKey = 'xray-node-secret-key-abc123';
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: { secretKey: pubKey } }),
      });
      const api = createKeygenApi(http);

      const result = await api.getPubKey();

      expect(result).toBe(pubKey);
    });

    it('propagates http errors', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockRejectedValue(new Error('Unauthorized')),
      });
      const api = createKeygenApi(http);

      await expect(api.getPubKey()).rejects.toThrow('Unauthorized');
    });
  });
});
