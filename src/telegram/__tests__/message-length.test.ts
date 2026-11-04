import { describe, expect, it } from 'vitest';
import { fitTelegramMessage, TELEGRAM_MESSAGE_LIMIT } from '../message-length.js';

describe('fitTelegramMessage', () => {
  it('returns short messages unchanged', () => {
    expect(fitTelegramMessage('hello')).toBe('hello');
  });

  it('keeps a message that is exactly at the limit', () => {
    const text = 'a'.repeat(TELEGRAM_MESSAGE_LIMIT);
    expect(fitTelegramMessage(text)).toBe(text);
  });

  it('truncates long messages to the Telegram limit with a marker', () => {
    const result = fitTelegramMessage('a'.repeat(TELEGRAM_MESSAGE_LIMIT + 500));

    expect(result).toHaveLength(TELEGRAM_MESSAGE_LIMIT);
    expect(result.endsWith('… (truncated, see server logs)')).toBe(true);
  });
});
