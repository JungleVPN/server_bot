import {
  GetInternalSquadCommand,
  UpdateInternalSquadCommand,
} from '@remnawave/backend-contract';
import { describe, expect, it, vi } from 'vitest';
import type { HttpClient } from '../http.js';
import { createInternalSquadsApi } from '../internal-squads.js';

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

const SQUAD_UUID = '255bc730-3953-476d-a6b9-aeed91f79df7';
const INBOUND_UUID_1 = '550e8400-e29b-41d4-a716-446655440001';
const INBOUND_UUID_2 = '550e8400-e29b-41d4-a716-446655440002';

function makeInboundRaw(uuid: string): Record<string, unknown> {
  return {
    uuid,
    tag: 'vless',
    profileUuid: '550e8400-e29b-41d4-a716-446655440099',
    type: 'vless',
    network: 'tcp',
    security: 'reality',
    port: 443,
    rawInbound: null,
  };
}

function makeSquadRaw(inboundUuids: string[]): Record<string, unknown> {
  return {
    uuid: SQUAD_UUID,
    viewPosition: 0,
    name: 'Admin',
    info: {
      squadUuid: SQUAD_UUID,
      totalUsers: 0,
      activeUsers: 0,
      membersCount: 0,
      inboundsCount: inboundUuids.length,
    },
    inbounds: inboundUuids.map(makeInboundRaw),
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };
}

describe('createInternalSquadsApi', () => {
  describe('getInboundUuids', () => {
    it('sends GET to the squad endpoint with the UUID', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: makeSquadRaw([]) }),
      });
      const api = createInternalSquadsApi(http);

      await api.getInboundUuids(SQUAD_UUID);

      expect(http.get).toHaveBeenCalledWith(GetInternalSquadCommand.url(SQUAD_UUID));
    });

    it('returns the UUIDs of the current inbounds', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({
          response: makeSquadRaw([INBOUND_UUID_1, INBOUND_UUID_2]),
        }),
      });
      const api = createInternalSquadsApi(http);

      const result = await api.getInboundUuids(SQUAD_UUID);

      expect(result).toEqual([INBOUND_UUID_1, INBOUND_UUID_2]);
    });

    it('returns an empty array when the squad has no inbounds', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: makeSquadRaw([]) }),
      });
      const api = createInternalSquadsApi(http);

      expect(await api.getInboundUuids(SQUAD_UUID)).toEqual([]);
    });

    it('propagates http errors', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockRejectedValue(new Error('Not found')),
      });
      const api = createInternalSquadsApi(http);

      await expect(api.getInboundUuids(SQUAD_UUID)).rejects.toThrow('Not found');
    });
  });

  describe('updateInbounds', () => {
    it('sends PATCH to the squad endpoint with uuid and inbound UUIDs', async () => {
      const http = makeHttpClient({
        patch: vi.fn().mockResolvedValue({ response: makeSquadRaw([INBOUND_UUID_1]) }),
      });
      const api = createInternalSquadsApi(http);

      await api.updateInbounds(SQUAD_UUID, [INBOUND_UUID_1]);

      expect(http.patch).toHaveBeenCalledWith(UpdateInternalSquadCommand.url, {
        uuid: SQUAD_UUID,
        inbounds: [INBOUND_UUID_1],
      });
    });

    it('propagates http errors', async () => {
      const http = makeHttpClient({
        patch: vi.fn().mockRejectedValue(new Error('Forbidden')),
      });
      const api = createInternalSquadsApi(http);

      await expect(api.updateInbounds(SQUAD_UUID, [INBOUND_UUID_1])).rejects.toThrow('Forbidden');
    });
  });
});
