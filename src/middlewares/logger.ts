import type { Context, NextFunction } from 'grammy';

export function loggerMiddleware(ctx: Context, next: NextFunction): Promise<void> {
  const user = ctx.from ? `${ctx.from.first_name} (${ctx.from.id})` : 'unknown';
  const text = ctx.message?.text ?? ctx.callbackQuery?.data ?? '[no text]';
  console.log(`[${new Date().toISOString()}] ${user}: ${text}`);
  return next();
}
