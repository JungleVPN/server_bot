import { APIError } from 'cloudflare';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureDnsRecord } from '../dns.js';

const zonesListMock = vi.fn();
const listMock = vi.fn();
const createMock = vi.fn();

vi.mock('cloudflare', async () => {
  const actual = await vi.importActual<typeof import('cloudflare')>('cloudflare');

  function MockCloudflare() {
    return {
      zones: { list: zonesListMock },
      dns: { records: { list: listMock, create: createMock } },
    };
  }

  return { ...actual, default: MockCloudflare };
});

const config = { apiToken: 'test-token', zoneName: 'junglenode.win' };

beforeEach(() => {
  zonesListMock.mockReset();
  listMock.mockReset();
  createMock.mockReset();
  zonesListMock.mockResolvedValue({ result: [{ id: 'test-zone' }] });
});

describe('ensureDnsRecord — zone resolution', () => {
  it('looks up the zone by name before touching DNS records', async () => {
    listMock.mockResolvedValue({ result: [] });
    createMock.mockResolvedValue({ id: 'new-record' });

    await ensureDnsRecord(config, { name: 'sub.junglenode.win', content: '1.2.3.4' });

    expect(zonesListMock).toHaveBeenCalledWith({ name: 'junglenode.win' });
  });

  it('returns an error when no zone matches the configured name', async () => {
    zonesListMock.mockResolvedValue({ result: [] });

    const result = await ensureDnsRecord(config, {
      name: 'sub.junglenode.win',
      content: '1.2.3.4',
    });

    expect(result).toEqual({
      status: 'error',
      error: 'No Cloudflare zone found for "junglenode.win"',
    });
    expect(listMock).not.toHaveBeenCalled();
  });
});

describe('ensureDnsRecord — no existing record', () => {
  it('creates an A record pointing at the server IP, in the resolved zone', async () => {
    listMock.mockResolvedValue({ result: [] });
    createMock.mockResolvedValue({ id: 'new-record' });

    const result = await ensureDnsRecord(config, {
      name: 'sub.junglenode.win',
      content: '1.2.3.4',
    });

    expect(result).toEqual({ status: 'created', name: 'sub.junglenode.win' });
    expect(createMock).toHaveBeenCalledWith({
      zone_id: 'test-zone',
      type: 'A',
      name: 'sub.junglenode.win',
      content: '1.2.3.4',
      ttl: 60,
      proxied: false,
    });
  });

  it('looks up the exact record name in the resolved zone', async () => {
    listMock.mockResolvedValue({ result: [] });
    createMock.mockResolvedValue({ id: 'new-record' });

    await ensureDnsRecord(config, { name: 'sub.junglenode.win', content: '1.2.3.4' });

    expect(listMock).toHaveBeenCalledWith({
      zone_id: 'test-zone',
      type: 'A',
      name: { exact: 'sub.junglenode.win' },
    });
  });
});

describe('ensureDnsRecord — record already exists', () => {
  it('skips creation when the existing record already points at the same IP', async () => {
    listMock.mockResolvedValue({ result: [{ id: 'existing-record', content: '1.2.3.4' }] });

    const result = await ensureDnsRecord(config, {
      name: 'sub.junglenode.win',
      content: '1.2.3.4',
    });

    expect(result).toEqual({
      status: 'skipped',
      existingContent: '1.2.3.4',
      name: 'sub.junglenode.win',
    });
    expect(createMock).not.toHaveBeenCalled();
  });

  it('creates a "-2" suffixed record when the name is taken by another IP', async () => {
    listMock.mockImplementation(({ name }: { name: { exact: string } }) =>
      Promise.resolve({
        result:
          name.exact === 'nl-fallback.junglenode.win' ? [{ id: 'r1', content: '9.9.9.9' }] : [],
      }),
    );
    createMock.mockResolvedValue({ id: 'new-record' });

    const result = await ensureDnsRecord(config, {
      name: 'nl-fallback.junglenode.win',
      content: '1.2.3.4',
    });

    expect(result).toEqual({ status: 'created', name: 'nl-fallback-2.junglenode.win' });
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'nl-fallback-2.junglenode.win', content: '1.2.3.4' }),
    );
  });

  it('increments the suffix until a free name is found', async () => {
    const taken = ['nl-fallback.junglenode.win', 'nl-fallback-2.junglenode.win'];
    listMock.mockImplementation(({ name }: { name: { exact: string } }) =>
      Promise.resolve({
        result: taken.includes(name.exact) ? [{ id: 'r', content: '9.9.9.9' }] : [],
      }),
    );
    createMock.mockResolvedValue({ id: 'new-record' });

    const result = await ensureDnsRecord(config, {
      name: 'nl-fallback.junglenode.win',
      content: '1.2.3.4',
    });

    expect(result).toEqual({ status: 'created', name: 'nl-fallback-3.junglenode.win' });
  });

  it('reuses a suffixed record that already points at the same IP', async () => {
    listMock.mockImplementation(({ name }: { name: { exact: string } }) =>
      Promise.resolve({
        result:
          name.exact === 'nl-fallback.junglenode.win'
            ? [{ id: 'r1', content: '9.9.9.9' }]
            : name.exact === 'nl-fallback-2.junglenode.win'
              ? [{ id: 'r2', content: '1.2.3.4' }]
              : [],
      }),
    );

    const result = await ensureDnsRecord(config, {
      name: 'nl-fallback.junglenode.win',
      content: '1.2.3.4',
    });

    expect(result).toEqual({
      status: 'skipped',
      existingContent: '1.2.3.4',
      name: 'nl-fallback-2.junglenode.win',
    });
    expect(createMock).not.toHaveBeenCalled();
  });
});

describe('ensureDnsRecord — API failure', () => {
  it('returns a failure result when zone lookup fails', async () => {
    zonesListMock.mockRejectedValue(
      new APIError(400, { errors: [{ message: 'Invalid token' }] }, 'Invalid token', new Headers()),
    );

    const result = await ensureDnsRecord(config, {
      name: 'sub.junglenode.win',
      content: '1.2.3.4',
    });

    expect(result).toEqual({ status: 'error', error: 'Invalid token' });
  });

  it('returns a failure result when the list call fails', async () => {
    listMock.mockRejectedValue(
      new APIError(400, { errors: [{ message: 'Invalid zone' }] }, 'Invalid zone', new Headers()),
    );

    const result = await ensureDnsRecord(config, {
      name: 'sub.junglenode.win',
      content: '1.2.3.4',
    });

    expect(result).toEqual({ status: 'error', error: 'Invalid zone' });
  });

  it('returns a failure result when the create call fails', async () => {
    listMock.mockResolvedValue({ result: [] });
    createMock.mockRejectedValue(
      new APIError(
        400,
        { errors: [{ message: 'Record already exists' }] },
        'Record already exists',
        new Headers(),
      ),
    );

    const result = await ensureDnsRecord(config, {
      name: 'sub.junglenode.win',
      content: '1.2.3.4',
    });

    expect(result).toEqual({ status: 'error', error: 'Record already exists' });
  });

  it('rethrows non-API errors', async () => {
    listMock.mockRejectedValue(new Error('network down'));

    await expect(
      ensureDnsRecord(config, { name: 'sub.junglenode.win', content: '1.2.3.4' }),
    ).rejects.toThrow('network down');
  });
});
