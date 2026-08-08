import 'dotenv/config';

type Config = {
  botToken: string;
  adminIds: number[];
};

const botToken = process.env['BOT_TOKEN'];

if (!botToken) {
  throw new Error('BOT_TOKEN is required. Set it in your .env file.');
}

export const config: Config = {
  botToken,
  adminIds: (process.env['ADMIN_IDS'] ?? '').split(',').map(Number).filter(Boolean),
};
