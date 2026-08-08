import 'dotenv/config';

export const config = {
  botToken: process.env.BOT_TOKEN as string,
  adminIds: (process.env.ADMIN_IDS || '').split(',').map(Number).filter(Boolean),
};

if (!config.botToken) {
  throw new Error('BOT_TOKEN is required. Set it in your .env file.');
}
