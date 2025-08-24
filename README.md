# ZakharovBot Telegram Bot 🤖

Автоматический бот для мониторинга TechCrunch, обработки постов через Google AI и публикации в Telegram канал.

## Функционал

- 📰 Автоматический парсинг новых постов с TechCrunch
- 🧠 Обработка контента через Google AI Studio
- 👥 Модерация постов с кнопками принять/отклонить
- 📢 Публикация в Telegram канал после подтверждения
- 🔐 Whitelist разрешенных пользователей
- ⏰ Настраиваемый интервал проверки

## Установка

1. Скопируйте `.env.example` в `.env`:
```bash
cp .env.example .env
```

2. Заполните `.env` файл:
```env
TELEGRAM_BOT_TOKEN=your_bot_token_here
GOOGLE_AI_API_KEY=your_google_ai_api_key_here
TELEGRAM_CHANNEL_ID=@your_channel
WHITELIST_USERS=123456789,987654321
CHECK_INTERVAL=30
```

3. Установите зависимости:
```bash
npm install
```

4. Запустите бота:
```bash
npm start
```

## Получение токенов

### Telegram Bot Token
1. Напишите @BotFather в Telegram
2. Отправьте команду `/newbot`
3. Следуйте инструкциям
4. Скопируйте полученный токен

### Google AI Studio API Key
1. Перейдите на https://makersuite.google.com/app/apikey
2. Войдите в Google аккаунт
3. Создайте новый API ключ
4. Скопируйте ключ

### Telegram Channel ID
- Для публичных каналов: `@channel_username`
- Для приватных каналов: получите ID через @userinfobot

### Whitelist Users
- Получите свой ID через @userinfobot
- Добавьте ID пользователей через запятую

## Команды бота
- `/start` - Запустить бота
- `/check` - Проверить новые посты сейчас
- `/status` - Показать статус бота

## Как это работает

1. Бот каждые N минут проверяет RSS TechCrunch
2. Новые посты обрабатываются через Google AI
3. Обработанные посты отправляются на модерацию пользователям из whitelist
4. При нажатии "Принять" пост публикуется в канал
5. При нажатии "Отклонить" пост игнорируется

## Требования

- Node.js 18+
- Telegram Bot Token
- Google AI Studio API Key
- Права администратора в Telegram канале