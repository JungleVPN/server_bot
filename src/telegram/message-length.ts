export const TELEGRAM_MESSAGE_LIMIT = 4096;

const TRUNCATION_MARKER = '… (truncated, see server logs)';

export function fitTelegramMessage(text: string): string {
  if (text.length <= TELEGRAM_MESSAGE_LIMIT) return text;
  return text.slice(0, TELEGRAM_MESSAGE_LIMIT - TRUNCATION_MARKER.length) + TRUNCATION_MARKER;
}
