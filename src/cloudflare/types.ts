export type CloudflareConfig = {
  apiToken: string;
  zoneName: string;
};

export type DnsRecordInput = {
  name: string;
  content: string;
};

export type EnsureDnsRecordResult =
  | { status: 'created'; name: string }
  | { status: 'skipped'; existingContent: string; name: string }
  | { status: 'error'; error: string };
