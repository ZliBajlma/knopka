import dotenv from 'dotenv';
dotenv.config();

export const config = {
  telegramToken: process.env.TELEGRAM_BOT_TOKEN,
  googleAiApiKey: process.env.GOOGLE_AI_API_KEY,
  channelId: process.env.TELEGRAM_CHANNEL_ID,
  whitelistUsers: process.env.WHITELIST_USERS?.split(',').map(id => parseInt(id.trim())) || [],
  checkInterval: parseInt(process.env.CHECK_INTERVAL || '30') * 60 * 1000,
};

if (!config.telegramToken) {
  console.error('Ошибка: TELEGRAM_BOT_TOKEN не задан в .env файле');
  process.exit(1);
}

if (!config.googleAiApiKey) {
  console.error('Ошибка: GOOGLE_AI_API_KEY не задан в .env файле');
  process.exit(1);
}

if (!config.channelId) {
  console.error('Ошибка: TELEGRAM_CHANNEL_ID не задан в .env файле');
  process.exit(1);
}

if (config.whitelistUsers.length === 0) {
  console.warn('Предупреждение: WHITELIST_USERS не задан или пуст, все пользователи будут проверяться');
}