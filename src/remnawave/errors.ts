function extractMessage(body: unknown): string {
  if (typeof body !== 'object' || body === null) return 'Unknown error';
  const b = body as Record<string, unknown>;
  const msg = b.message;
  if (Array.isArray(msg)) return msg.join('; ');
  if (typeof msg === 'string') return msg;
  return JSON.stringify(body);
}

export class RemnawaveApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, body: unknown) {
    super(`Remnawave API error ${status}: ${extractMessage(body)}`);
    this.name = 'RemnawaveApiError';
    this.status = status;
    this.body = body;
  }
}
