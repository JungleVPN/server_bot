export type CloudflareConfig = {
  apiToken: string;
  zoneName: string;
};

export type DnsRecordInput = {
  name: string;
  content: string;
};

export type EnsureDnsRecordResult =
  | { status: 'created' }
  | { status: 'skipped'; existingContent: string }
  | { status: 'error'; error: string };
