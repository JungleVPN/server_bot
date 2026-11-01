import Cloudflare, { APIError } from 'cloudflare';
import type { CloudflareConfig, DnsRecordInput, EnsureDnsRecordResult } from './types.js';

const DEFAULT_TTL = 60;

function suffixedName(name: string, count: number): string {
  if (count === 1) return name;
  const [label, ...rest] = name.split('.');
  return [`${label}-${count}`, ...rest].join('.');
}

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

    for (let count = 1; ; count++) {
      const name = suffixedName(record.name, count);
      const page = await client.dns.records.list({
        zone_id: zone.id,
        type: 'A',
        name: { exact: name },
      });

      const existing = page.result[0];
      if (existing?.content === record.content) {
        return { status: 'skipped', existingContent: existing.content, name };
      }
      if (existing) continue;

      await client.dns.records.create({
        zone_id: zone.id,
        type: 'A',
        name,
        content: record.content,
        ttl: DEFAULT_TTL,
        proxied: false,
      });

      return { status: 'created', name };
    }
  } catch (err) {
    if (err instanceof APIError) {
      return { status: 'error', error: err.errors[0]?.message ?? err.message };
    }
    throw err;
  }
}
