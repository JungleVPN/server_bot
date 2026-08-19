import { afterEach, describe, expect, it, vi } from 'vitest';
import { RemnawaveApiError } from '../errors.js';
import { createHttpClient } from '../http.js';

function makeClient() {
  return createHttpClient('https://panel.example.com', 'test-token');
}

function stubFetch(status: number, body: unknown) {
  const response = {
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn().mockResolvedValue(body),
  };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
  return vi.mocked(fetch);
}

function stubFetchNetworkError(error: Error) {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(error));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createHttpClient', () => {
  describe('get', () => {
    it('sends GET request to the correct URL', async () => {
      const fetchMock = stubFetch(200, {});
      await makeClient().get('/api/nodes');

      expect(fetchMock).toHaveBeenCalledWith(
        'https://panel.example.com/api/nodes',
        expect.objectContaining({ method: 'GET' }),
      );
    });

    it('sends Authorization Bearer token header', async () => {
      const fetchMock = stubFetch(200, {});
      await makeClient().get('/api/nodes');

      expect(fetchMock).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer test-token',
          }),
        }),
      );
    });

    it('sends Content-Type application/json header', async () => {
      const fetchMock = stubFetch(200, {});
      await makeClient().get('/api/nodes');

      expect(fetchMock).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          headers: expect.objectContaining({
            'Content-Type': 'application/json',
          }),
        }),
      );
    });

    it('returns parsed JSON response body', async () => {
      stubFetch(200, { nodes: [{ id: '1' }] });

      const result = await makeClient().get('/api/nodes');

      expect(result).toEqual({ nodes: [{ id: '1' }] });
    });

    it('sends no request body', async () => {
      const fetchMock = stubFetch(200, {});
      await makeClient().get('/api/nodes');

      expect(fetchMock).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ body: undefined }),
      );
    });
  });

  describe('post', () => {
    it('sends POST request with JSON-serialized body', async () => {
      const fetchMock = stubFetch(201, { id: 'abc' });
      await makeClient().post('/api/nodes', { name: 'node-1', address: '1.2.3.4' });

      expect(fetchMock).toHaveBeenCalledWith(
        'https://panel.example.com/api/nodes',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ name: 'node-1', address: '1.2.3.4' }),
        }),
      );
    });
  });

  describe('put', () => {
    it('sends PUT request with JSON-serialized body', async () => {
      const fetchMock = stubFetch(200, {});
      await makeClient().put('/api/nodes/1', { name: 'updated' });

      expect(fetchMock).toHaveBeenCalledWith(
        'https://panel.example.com/api/nodes/1',
        expect.objectContaining({ method: 'PUT', body: JSON.stringify({ name: 'updated' }) }),
      );
    });
  });

  describe('patch', () => {
    it('sends PATCH request with JSON-serialized body', async () => {
      const fetchMock = stubFetch(200, {});
      await makeClient().patch('/api/nodes/1', { port: 443 });

      expect(fetchMock).toHaveBeenCalledWith(
        'https://panel.example.com/api/nodes/1',
        expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ port: 443 }) }),
      );
    });
  });

  describe('delete', () => {
    it('sends DELETE request to the correct URL', async () => {
      const fetchMock = stubFetch(204, null);
      await makeClient().delete('/api/nodes/1');

      expect(fetchMock).toHaveBeenCalledWith(
        'https://panel.example.com/api/nodes/1',
        expect.objectContaining({ method: 'DELETE' }),
      );
    });
  });

  describe('error handling', () => {
    it('throws RemnawaveApiError on 401', async () => {
      stubFetch(401, { message: 'Unauthorized' });

      await expect(makeClient().get('/api/nodes')).rejects.toBeInstanceOf(RemnawaveApiError);
    });

    it('throws RemnawaveApiError with correct status on 404', async () => {
      stubFetch(404, { message: 'Not found' });

      await expect(makeClient().get('/api/nodes/missing')).rejects.toMatchObject({ status: 404 });
    });

    it('throws RemnawaveApiError with correct status on 500', async () => {
      stubFetch(500, { message: 'Internal server error' });

      await expect(makeClient().get('/api/nodes')).rejects.toMatchObject({ status: 500 });
    });

    it('attaches response body to the error', async () => {
      const body = { message: 'Token expired', code: 'TOKEN_EXPIRED' };
      stubFetch(401, body);

      await expect(makeClient().get('/api/nodes')).rejects.toMatchObject({ body });
    });

    it('rejects on network failure', async () => {
      stubFetchNetworkError(new Error('Network failure'));

      await expect(makeClient().get('/api/nodes')).rejects.toThrow('Network failure');
    });
  });
});
