import {
  CreateNodeCommand,
  EnableNodeCommand,
  GetNodesCommand,
  RestartNodeCommand,
  UpdateNodeCommand,
} from '@remnawave/backend-contract';
import { describe, expect, it, vi } from 'vitest';
import type { HttpClient } from '../http.js';
import { createNodesApi } from '../nodes.js';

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

function makeNodeRaw(): Record<string, unknown> {
  return {
    uuid: '550e8400-e29b-41d4-a716-446655440000',
    id: 1,
    name: 'test-node',
    address: '1.2.3.4',
    port: null,
    proxyUrl: null,
    isConnected: false,
    isDisabled: false,
    isConnecting: false,
    lastStatusChange: null,
    lastStatusMessage: null,
    isTrafficTrackingActive: false,
    trafficResetDay: null,
    trafficLimitBytes: null,
    trafficUsedBytes: null,
    notifyPercent: null,
    viewPosition: 0,
    countryCode: 'DE',
    consumptionMultiplier: 1,
    nodeConsumptionMultiplier: 1,
    tags: [],
    integrationUuids: [],
    ips: [],
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    configProfile: { activeConfigProfileUuid: null, activeInbounds: [] },
    providerUuid: null,
    provider: null,
    activePluginUuid: null,
    system: null,
    versions: null,
    xrayUptime: 0,
    usersOnline: 0,
    note: null,
  };
}

function makeCreateRequest(): CreateNodeCommand.RequestBody {
  return {
    name: 'test-node',
    address: '1.2.3.4',
    countryCode: 'DE',
    isTrafficTrackingActive: false,
    configProfile: {
      activeConfigProfileUuid: 'profile-uuid',
      activeInbounds: [],
    },
  };
}

describe('createNodesApi', () => {
  describe('create', () => {
    it('sends POST to the nodes endpoint', async () => {
      const http = makeHttpClient({
        post: vi.fn().mockResolvedValue({ response: makeNodeRaw() }),
      });
      const api = createNodesApi(http);

      await api.create(makeCreateRequest());

      expect(http.post).toHaveBeenCalledWith(CreateNodeCommand.url, makeCreateRequest());
    });

    it('returns the parsed node from the response', async () => {
      const http = makeHttpClient({
        post: vi.fn().mockResolvedValue({ response: makeNodeRaw() }),
      });
      const api = createNodesApi(http);

      const result = await api.create(makeCreateRequest());

      expect(result.uuid).toBe('550e8400-e29b-41d4-a716-446655440000');
      expect(result.name).toBe('test-node');
      expect(result.address).toBe('1.2.3.4');
      expect(result.countryCode).toBe('DE');
    });

    it('propagates http errors', async () => {
      const http = makeHttpClient({
        post: vi.fn().mockRejectedValue(new Error('API error')),
      });
      const api = createNodesApi(http);

      await expect(api.create(makeCreateRequest())).rejects.toThrow('API error');
    });
  });

  describe('ensureNode', () => {
    it('returns the existing node without creating when the address already exists', async () => {
      const existing: Record<string, unknown> = { ...makeNodeRaw(), address: '1.2.3.4' };
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: [existing] }),
        post: vi.fn(),
      });
      const api = createNodesApi(http);

      const result = await api.ensureNode(makeCreateRequest());

      expect(http.post).not.toHaveBeenCalled();
      expect(result.uuid).toBe(existing.uuid);
    });

    it('matches existing node address case-insensitively', async () => {
      const existing: Record<string, unknown> = { ...makeNodeRaw(), address: '1.2.3.4' };
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: [existing] }),
        post: vi.fn(),
      });
      const api = createNodesApi(http);

      const result = await api.ensureNode({ ...makeCreateRequest(), address: '1.2.3.4' });

      expect(http.post).not.toHaveBeenCalled();
      expect(result.uuid).toBe(existing.uuid);
    });

    it('creates the node when no node with that address exists', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: [] }),
        post: vi.fn().mockResolvedValue({ response: makeNodeRaw() }),
      });
      const api = createNodesApi(http);

      const result = await api.ensureNode(makeCreateRequest());

      expect(http.post).toHaveBeenCalledWith(CreateNodeCommand.url, makeCreateRequest());
      expect(result.uuid).toBe(makeNodeRaw().uuid);
    });

    it('appends "-2" to the name when another node already uses it', async () => {
      const taken = { ...makeNodeRaw(), name: 'test-node', address: '9.9.9.9' };
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: [taken] }),
        post: vi.fn().mockResolvedValue({ response: makeNodeRaw() }),
      });
      const api = createNodesApi(http);

      await api.ensureNode(makeCreateRequest());

      expect(http.post).toHaveBeenCalledWith(CreateNodeCommand.url, {
        ...makeCreateRequest(),
        name: 'test-node-2',
      });
    });

    it('increments the name suffix case-insensitively until it is free', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({
          response: [
            { ...makeNodeRaw(), name: 'TEST-NODE', address: '9.9.9.9' },
            { ...makeNodeRaw(), name: 'test-node-2', address: '8.8.8.8' },
          ],
        }),
        post: vi.fn().mockResolvedValue({ response: makeNodeRaw() }),
      });
      const api = createNodesApi(http);

      await api.ensureNode(makeCreateRequest());

      expect(http.post).toHaveBeenCalledWith(
        CreateNodeCommand.url,
        expect.objectContaining({ name: 'test-node-3' }),
      );
    });

    it('propagates http errors from list', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockRejectedValue(new Error('API error')),
      });
      const api = createNodesApi(http);

      await expect(api.ensureNode(makeCreateRequest())).rejects.toThrow('API error');
    });
  });

  describe('enable', () => {
    it('sends POST to the enable action endpoint', async () => {
      const uuid = '550e8400-e29b-41d4-a716-446655440000';
      const http = makeHttpClient({
        post: vi.fn().mockResolvedValue({ response: makeNodeRaw() }),
      });
      const api = createNodesApi(http);

      await api.enable(uuid);

      expect(http.post).toHaveBeenCalledWith(EnableNodeCommand.url(uuid));
    });

    it('returns the parsed node after enabling', async () => {
      const uuid = '550e8400-e29b-41d4-a716-446655440000';
      const http = makeHttpClient({
        post: vi.fn().mockResolvedValue({ response: { ...makeNodeRaw(), isDisabled: false } }),
      });
      const api = createNodesApi(http);

      const result = await api.enable(uuid);

      expect(result.uuid).toBe(uuid);
      expect(result.isDisabled).toBe(false);
    });

    it('propagates http errors', async () => {
      const http = makeHttpClient({
        post: vi.fn().mockRejectedValue(new Error('Node not found')),
      });
      const api = createNodesApi(http);

      await expect(api.enable('bad-uuid')).rejects.toThrow('Node not found');
    });
  });

  describe('update', () => {
    it('sends PATCH to the nodes endpoint with the full request', async () => {
      const request: UpdateNodeCommand.RequestBody = {
        uuid: '550e8400-e29b-41d4-a716-446655440000',
        name: 'updated-node',
      };
      const http = makeHttpClient({
        patch: vi.fn().mockResolvedValue({ response: { ...makeNodeRaw(), name: 'updated-node' } }),
      });
      const api = createNodesApi(http);

      await api.update(request);

      expect(http.patch).toHaveBeenCalledWith(UpdateNodeCommand.url, request);
    });

    it('returns the parsed updated node', async () => {
      const request: UpdateNodeCommand.RequestBody = {
        uuid: '550e8400-e29b-41d4-a716-446655440000',
        name: 'updated-node',
      };
      const http = makeHttpClient({
        patch: vi.fn().mockResolvedValue({ response: { ...makeNodeRaw(), name: 'updated-node' } }),
      });
      const api = createNodesApi(http);

      const result = await api.update(request);

      expect(result.name).toBe('updated-node');
    });

    it('propagates http errors', async () => {
      const http = makeHttpClient({
        patch: vi.fn().mockRejectedValue(new Error('Validation error')),
      });
      const api = createNodesApi(http);

      await expect(api.update({ uuid: 'bad-uuid' })).rejects.toThrow('Validation error');
    });
  });

  describe('list', () => {
    it('sends GET to the nodes endpoint', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: [makeNodeRaw()] }),
      });
      const api = createNodesApi(http);

      await api.list();

      expect(http.get).toHaveBeenCalledWith(GetNodesCommand.url);
    });

    it('returns the parsed list of nodes', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: [makeNodeRaw()] }),
      });
      const api = createNodesApi(http);

      const result = await api.list();

      expect(result).toHaveLength(1);
      expect(result[0]?.name).toBe('test-node');
    });

    it('propagates http errors', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockRejectedValue(new Error('API error')),
      });
      const api = createNodesApi(http);

      await expect(api.list()).rejects.toThrow('API error');
    });
  });

  describe('restart', () => {
    const uuid = '550e8400-e29b-41d4-a716-446655440000';

    it('sends POST to the restart action endpoint', async () => {
      const http = makeHttpClient({
        post: vi.fn().mockResolvedValue(undefined),
      });
      const api = createNodesApi(http);

      await api.restart(uuid);

      expect(http.post).toHaveBeenCalledWith(RestartNodeCommand.url(uuid));
    });

    it('propagates http errors', async () => {
      const http = makeHttpClient({
        post: vi.fn().mockRejectedValue(new Error('Node not found')),
      });
      const api = createNodesApi(http);

      await expect(api.restart(uuid)).rejects.toThrow('Node not found');
    });
  });
});
