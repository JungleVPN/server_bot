import 'dotenv/config';
import { createBot } from './bot.js';
import { setCommandMenu } from './commands/menu.js';

const bot = createBot();

await setCommandMenu(bot);

bot.start({
  onStart: (info) => {
    console.log(`Bot @${info.username} started successfully.`);
  },
});

process.once('SIGINT', () => bot.stop());
process.once('SIGTERM', () => bot.stop());
