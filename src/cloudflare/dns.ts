import Cloudflare, { APIError } from 'cloudflare';
import type { CloudflareConfig, DnsRecordInput, EnsureDnsRecordResult } from './types.js';

const DEFAULT_TTL = 300;

export async function ensureDnsRecord(
  config: CloudflareConfig,
  record: DnsRecordInput,
): Promise<EnsureDnsRecordResult> {
  const client = new Cloudflare({ apiToken: config.apiToken });

  try {
    const zonePage = await client.zones.list({ name: config.zoneName });
    const zone = zonePage.result[0];
    if (!zone) {
      return { status: 'error', error: `No Cloudflare zone found for "${config.zoneName}"` };
    }

    const page = await client.dns.records.list({
      zone_id: zone.id,
      type: 'A',
      name: { exact: record.name },
    });

    const existing = page.result[0];
    if (existing) {
      return { status: 'skipped', existingContent: existing.content ?? '' };
    }

    await client.dns.records.create({
      zone_id: zone.id,
      type: 'A',
      name: record.name,
      content: record.content,
      ttl: DEFAULT_TTL,
      proxied: false,
    });

    return { status: 'created' };
  } catch (err) {
    if (err instanceof APIError) {
      return { status: 'error', error: err.errors[0]?.message ?? err.message };
    }
    throw err;
  }
}
