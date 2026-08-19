import { describe, expect, it } from 'vitest';
import { RemnawaveApiError } from '../errors.js';

describe('RemnawaveApiError', () => {
  it('exposes the HTTP status code', () => {
    const error = new RemnawaveApiError(404, { message: 'Not found' });

    expect(error.status).toBe(404);
  });

  it('exposes the raw response body', () => {
    const body = { message: 'Not found', code: 'NODE_NOT_FOUND' };
    const error = new RemnawaveApiError(404, body);

    expect(error.body).toBe(body);
  });

  it('includes status code in the message', () => {
    const error = new RemnawaveApiError(401, { message: 'Unauthorized' });

    expect(error.message).toContain('401');
  });

  it('includes API message from body when available', () => {
    const error = new RemnawaveApiError(403, { message: 'Forbidden' });

    expect(error.message).toContain('Forbidden');
  });

  it('falls back gracefully when body has no message field', () => {
    const error = new RemnawaveApiError(500, null);

    expect(error.message).toContain('500');
  });

  it('is an instance of Error', () => {
    const error = new RemnawaveApiError(500, null);

    expect(error).toBeInstanceOf(Error);
  });

  it('has name RemnawaveApiError', () => {
    const error = new RemnawaveApiError(400, {});

    expect(error.name).toBe('RemnawaveApiError');
  });
});
