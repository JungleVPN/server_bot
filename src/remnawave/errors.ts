function extractMessage(body: unknown): string {
  if (
    typeof body === 'object' &&
    body !== null &&
    'message' in body &&
    typeof (body as Record<string, unknown>).message === 'string'
  ) {
    return (body as Record<string, unknown>).message as string;
  }
  return 'Unknown error';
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
