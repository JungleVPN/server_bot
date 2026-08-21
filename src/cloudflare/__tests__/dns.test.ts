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

    expect(result).toEqual({ status: 'created' });
    expect(createMock).toHaveBeenCalledWith({
      zone_id: 'test-zone',
      type: 'A',
      name: 'sub.junglenode.win',
      content: '1.2.3.4',
      ttl: 300,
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
  it('skips creation and reports the existing record', async () => {
    listMock.mockResolvedValue({ result: [{ id: 'existing-record', content: '9.9.9.9' }] });

    const result = await ensureDnsRecord(config, {
      name: 'sub.junglenode.win',
      content: '1.2.3.4',
    });

    expect(result).toEqual({ status: 'skipped', existingContent: '9.9.9.9' });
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
