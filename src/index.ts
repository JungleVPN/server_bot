import 'dotenv/config';
import { createBot } from './bot.js';

const bot = createBot();

bot.start({
  onStart: (info) => {
    console.log(`Bot @${info.username} started successfully.`);
  },
});

process.once('SIGINT', () => bot.stop());
process.once('SIGTERM', () => bot.stop());
