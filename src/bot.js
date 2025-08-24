import TelegramBot from 'node-telegram-bot-api';
import TechCrunchParser from './techcrunch-parser.js';
import AIProcessor from './ai-processor.js';
import { config } from './config.js';

class TechCrunchBot {
  constructor() {
    this.bot = new TelegramBot(config.telegramToken, { polling: true });
    this.parser = new TechCrunchParser();
    this.aiProcessor = new AIProcessor();
    this.pendingPosts = new Map(); // Хранилище постов на модерации
    this.userStates = new Map(); // Хранилище состояний пользователей для добавления ссылок
    
    this.setupHandlers();
    this.startMonitoring();
  }

  setupHandlers() {
    // Команда старт
    this.bot.onText(/\/start/, (msg) => {
      const chatId = msg.chat.id;
      const userId = msg.from.id;
      
      if (!this.isUserAllowed(userId)) {
        this.bot.sendMessage(chatId, '❌ У вас нет доступа к этому боту');
        return;
      }

      this.bot.sendMessage(chatId, `
🚀 *TechCrunch Bot запущен!*

Бот автоматически мониторит новые посты TechCrunch и отправляет их на модерацию.

*Команды:*
/start - Запустить бота
/check - Проверить новые посты сейчас
/status - Статус бота

Интервал проверки: ${config.checkInterval / 60000} минут
      `, { parse_mode: 'Markdown' });
    });

    // Команда проверки
    this.bot.onText(/\/check/, async (msg) => {
      const chatId = msg.chat.id;
      const userId = msg.from.id;
      
      if (!this.isUserAllowed(userId)) return;

      await this.bot.sendMessage(chatId, '🔍 Проверяю новые посты...');
      await this.checkNewPosts();
    });

    // Команда статуса
    this.bot.onText(/\/status/, (msg) => {
      const chatId = msg.chat.id;
      const userId = msg.from.id;
      
      if (!this.isUserAllowed(userId)) return;

      this.bot.sendMessage(chatId, `
📊 *Статус бота:*

✅ Мониторинг активен
⏰ Интервал: ${config.checkInterval / 60000} мин
📝 Постов на модерации: ${this.pendingPosts.size}
🎯 Канал: ${config.channelId}
      `, { parse_mode: 'Markdown' });
    });

    // Обработка callback кнопок
    this.bot.on('callback_query', async (query) => {
      const userId = query.from.id;
      
      if (!this.isUserAllowed(userId)) return;

      const data = query.data;
      const [action, postId] = data.split('_');

      if (action === 'approve') {
        await this.approvePost(query, postId);
      } else if (action === 'reject') {
        await this.rejectPost(query, postId);
      } else if (action === 'addlink') {
        await this.startAddingLink(query, postId);
      }
    });

    // Обработка текстовых сообщений для добавления ссылок
    this.bot.on('message', async (msg) => {
      const userId = msg.from.id;
      const chatId = msg.chat.id;
      
      if (!this.isUserAllowed(userId)) return;
      
      // Проверяем, находится ли пользователь в процессе добавления ссылки
      const userState = this.userStates.get(userId);
      if (userState && msg.text && !msg.text.startsWith('/')) {
        await this.handleLinkInput(msg, userState);
      }
    });
  }

  isUserAllowed(userId) {
    return config.whitelistUsers.includes(userId);
  }

  async checkNewPosts() {
    try {
      console.log('🔍 Проверяю новые посты...');
      const newPosts = await this.parser.getNewPosts();
      
      if (newPosts.length === 0) {
        console.log('📭 Новых постов нет');
        return;
      }

      console.log(`📰 Найдено ${newPosts.length} новых постов`);
      
      for (const post of newPosts) {
        await this.processPost(post);
      }
    } catch (error) {
      console.error('❌ Ошибка при проверке постов:', error);
    }
  }

  async processPost(rawPost) {
    try {
      const post = await this.parser.formatPost(rawPost);
      
      console.log(`🔍 Проверяю объект поста:`);
      console.log(`- Title: ${post.title}`);
      console.log(`- Content length: ${post.content ? post.content.length : 'undefined'}`);
      console.log(`- Link: ${post.link}`);
      
      console.log(`📝 Обрабатываю пост: "${post.title}"`);
      
      // Обрабатываем через AI
      const processedContent = await this.aiProcessor.processPost(post);
      
      if (!processedContent) {
        console.error('❌ Не удалось обработать пост через AI');
        return;
      }

      // Создаем уникальный ID для поста
      const postId = Date.now().toString();
      
      // Сохраняем пост для модерации
      this.pendingPosts.set(postId, {
        originalPost: post,
        processedContent: processedContent.text,
        imageUrl: processedContent.imageUrl,
        timestamp: Date.now()
      });

      // Отправляем на модерацию всем пользователям из whitelist
      await this.sendForModeration(postId, processedContent.text, post, processedContent.imageUrl);
      
    } catch (error) {
      console.error('❌ Ошибка при обработке поста:', error);
    }
  }

  async sendForModeration(postId, processedContent, originalPost, imageUrl) {
    const keyboard = {
      reply_markup: {
        inline_keyboard: [
          [
            { text: '✅ Принять', callback_data: `approve_${postId}` },
            { text: '❌ Отклонить', callback_data: `reject_${postId}` }
          ],
          [
            { text: '🔗 Добавить ссылку', callback_data: `addlink_${postId}` }
          ]
        ]
      }
    };

    const message = `
🆕 *Новый пост для модерации:*

${processedContent}

---
📎 *Оригинальная ссылка:* ${originalPost.link}
    `;

    // Отправляем всем пользователям из whitelist
    for (const userId of config.whitelistUsers) {
      try {
        // Если есть изображение, отправляем его с текстом
        if (imageUrl) {
          await this.bot.sendPhoto(userId, imageUrl, {
            caption: message,
            ...keyboard,
            parse_mode: 'Markdown'
          });
        } else {
          // Если изображения нет, отправляем только текст
        await this.bot.sendMessage(userId, message, { 
          ...keyboard, 
          parse_mode: 'Markdown' 
        });
        }
      } catch (error) {
        console.error(`❌ Не удалось отправить сообщение пользователю ${userId}:`, error);
        
        // Если не удалось отправить с изображением, пробуем без него
        if (imageUrl) {
          try {
            await this.bot.sendMessage(userId, message, { 
              ...keyboard, 
              parse_mode: 'Markdown' 
            });
          } catch (fallbackError) {
            console.error(`❌ Не удалось отправить даже текстовое сообщение пользователю ${userId}:`, fallbackError);
          }
        }
      }
    }
  }

  async startAddingLink(query, postId) {
    try {
      const post = this.pendingPosts.get(postId);
      
      if (!post) {
        await this.bot.answerCallbackQuery(query.id, { text: '❌ Пост не найден' });
        return;
      }

      // Сохраняем состояние пользователя
      this.userStates.set(query.from.id, {
        action: 'waiting_link_name',
        postId: postId,
        chatId: query.message.chat.id,
        messageId: query.message.message_id
      });

      await this.bot.answerCallbackQuery(query.id, { text: '🔗 Добавляем ссылку...' });
      await this.bot.sendMessage(query.message.chat.id, 
        '📝 Введите название для ссылки (например: "Официальный сайт", "Демо версия", "GitHub"):'
      );
      
    } catch (error) {
      console.error('❌ Ошибка при начале добавления ссылки:', error);
      await this.bot.answerCallbackQuery(query.id, { text: '❌ Ошибка' });
    }
  }

  async handleLinkInput(msg, userState) {
    try {
      const userId = msg.from.id;
      const chatId = msg.chat.id;
      
      if (userState.action === 'waiting_link_name') {
        // Получили название ссылки, теперь просим URL
        this.userStates.set(userId, {
          ...userState,
          action: 'waiting_link_url',
          linkName: msg.text.trim()
        });
        
        await this.bot.sendMessage(chatId, 
          `✅ Название: "${msg.text.trim()}"\n\n🔗 Теперь введите URL ссылки:`
        );
        
      } else if (userState.action === 'waiting_link_url') {
        // Получили URL, добавляем ссылку к посту
        const linkUrl = msg.text.trim();
        
        // Простая валидация URL
        if (!linkUrl.startsWith('http://') && !linkUrl.startsWith('https://')) {
          await this.bot.sendMessage(chatId, 
            '❌ URL должен начинаться с http:// или https://\n\nВведите корректный URL:'
          );
          return;
        }
        
        const post = this.pendingPosts.get(userState.postId);
        if (!post) {
          await this.bot.sendMessage(chatId, '❌ Пост не найден');
          this.userStates.delete(userId);
          return;
        }
        
        // Добавляем ссылку к посту
        if (!post.customLinks) {
          post.customLinks = [];
        }
        
        post.customLinks.push({
          name: userState.linkName,
          url: linkUrl
        });
        
        // Обновляем пост в хранилище
        this.pendingPosts.set(userState.postId, post);
        
        // Формируем обновленный контент с новыми ссылками
        const updatedContent = this.formatPostWithCustomLinks(post);
        
        // Обновляем сообщение с постом
        await this.updateModerationMessage(userState, updatedContent);
        
        await this.bot.sendMessage(chatId, 
          `✅ Ссылка "${userState.linkName}" добавлена!\n\n` +
          `📎 Всего ссылок: ${post.customLinks.length}\n\n` +
          `Вы можете добавить еще ссылки или принять/отклонить пост.`
        );
        
        // Очищаем состояние пользователя
        this.userStates.delete(userId);
      }
      
    } catch (error) {
      console.error('❌ Ошибка при обработке ввода ссылки:', error);
      await this.bot.sendMessage(msg.chat.id, '❌ Произошла ошибка при добавлении ссылки');
      this.userStates.delete(msg.from.id);
    }
  }

  formatPostWithCustomLinks(post) {
    let content = post.processedContent;
    
    // Если есть пользовательские ссылки, добавляем их перед "Кнопка"
    if (post.customLinks && post.customLinks.length > 0) {
      // Находим позицию ссылки "Кнопка"
      const knopkaLinkIndex = content.lastIndexOf('[Кнопка*](https://t.me/KnopkaDaily)');
      
      if (knopkaLinkIndex !== -1) {
        // Формируем строки с пользовательскими ссылками
        const customLinksText = post.customLinks
          .map(link => `[${link.name}](${link.url})`)
          .join('\n\n');
        
        // Вставляем пользовательские ссылки перед "Кнопка"
        content = content.substring(0, knopkaLinkIndex) + 
                 customLinksText + '\n\n' +
                 content.substring(knopkaLinkIndex);
      }
    }
    
    return content;
  }

  async updateModerationMessage(userState, updatedContent) {
    try {
      const post = this.pendingPosts.get(userState.postId);
      if (!post) {
        console.error('❌ Пост не найден при обновлении сообщения');
        return;
      }
      
      const keyboard = {
        reply_markup: {
          inline_keyboard: [
            [
              { text: '✅ Принять', callback_data: `approve_${userState.postId}` },
              { text: '❌ Отклонить', callback_data: `reject_${userState.postId}` }
            ],
            [
              { text: '🔗 Добавить ссылку', callback_data: `addlink_${userState.postId}` }
            ]
          ]
        }
      };

      const message = `
🆕 *Новый пост для модерации:*

${updatedContent}

${post.customLinks && post.customLinks.length > 0 ? `📎 *Добавленных ссылок: ${post.customLinks.length}*\n\n` : ''}

---
📎 *Оригинальная ссылка:* ${post.originalPost.link}
      `;

      // Проверяем, нужно ли обновлять сообщение
      try {
        // Обновляем сообщение (для фото используем editMessageCaption, для текста - editMessageText)
        if (post.imageUrl) {
          await this.bot.editMessageCaption(message, {
            chat_id: userState.chatId,
            message_id: userState.messageId,
            parse_mode: 'Markdown',
            ...keyboard
          });
        } else {
          await this.bot.editMessageText(message, {
            chat_id: userState.chatId,
            message_id: userState.messageId,
            parse_mode: 'Markdown',
            ...keyboard
          });
        }
        console.log('✅ Сообщение модерации успешно обновлено');
      } catch (editError) {
        // Если ошибка "message is not modified", это нормально - просто игнорируем
        if (editError.message && editError.message.includes('message is not modified')) {
          console.log('ℹ️ Сообщение не изменилось, обновление не требуется');
          return;
        }
        
        // Для других ошибок - логируем и пробуем отправить новое сообщение
        console.error('❌ Ошибка при редактировании сообщения:', editError.message);
        
        // Отправляем новое сообщение как fallback
        if (post.imageUrl) {
          await this.bot.sendPhoto(userState.chatId, post.imageUrl, {
            caption: message,
            parse_mode: 'Markdown',
            ...keyboard
          });
        } else {
          await this.bot.sendMessage(userState.chatId, message, {
            parse_mode: 'Markdown',
            ...keyboard
          });
        }
        console.log('✅ Отправлено новое сообщение вместо редактирования');
      }
      
    } catch (error) {
      console.error('❌ Ошибка при обновлении сообщения модерации:', error);
    }
  }

  async approvePost(query, postId) {
    try {
      const post = this.pendingPosts.get(postId);
      
      if (!post) {
        await this.bot.answerCallbackQuery(query.id, { text: '❌ Пост не найден' });
        return;
      }

      // Формируем финальный контент с пользовательскими ссылками
      const finalContent = this.formatPostWithCustomLinks(post);

      // Публикуем в канал с изображением или без
      if (post.imageUrl) {
        await this.bot.sendPhoto(config.channelId, post.imageUrl, {
          caption: finalContent,
          parse_mode: 'Markdown'
        });
      } else {
        await this.bot.sendMessage(config.channelId, finalContent, { 
          parse_mode: 'Markdown' 
        });
      }

      // Удаляем из pending
      this.pendingPosts.delete(postId);

      // Обновляем сообщение (для фото используем editMessageCaption, для текста - editMessageText)
      const updatedMessage = `✅ *ПОСТ ОПУБЛИКОВАН*\n\n${finalContent}`;
      
      try {
        if (query.message.photo) {
          await this.bot.editMessageCaption(updatedMessage, {
            chat_id: query.message.chat.id,
            message_id: query.message.message_id,
            parse_mode: 'Markdown'
          });
        } else {
          await this.bot.editMessageText(updatedMessage, {
            chat_id: query.message.chat.id,
            message_id: query.message.message_id,
            parse_mode: 'Markdown'
          });
        }
      } catch (editError) {
        console.error('❌ Не удалось обновить сообщение:', editError);
        // Отправляем новое сообщение если не удалось отредактировать
        await this.bot.sendMessage(query.message.chat.id, updatedMessage, {
          parse_mode: 'Markdown'
        });
      }

      await this.bot.answerCallbackQuery(query.id, { text: '✅ Пост опубликован!' });
      
      console.log(`✅ Пост ${postId} опубликован в канал`);
      
    } catch (error) {
      console.error('❌ Ошибка при публикации поста:', error);
      await this.bot.answerCallbackQuery(query.id, { text: '❌ Ошибка при публикации' });
    }
  }

  async rejectPost(query, postId) {
    try {
      const post = this.pendingPosts.get(postId);
      
      if (!post) {
        await this.bot.answerCallbackQuery(query.id, { text: '❌ Пост не найден' });
        return;
      }

      // Удаляем из pending
      this.pendingPosts.delete(postId);

      // Обновляем сообщение (для фото используем editMessageCaption, для текста - editMessageText)
      const updatedMessage = `❌ *ПОСТ ОТКЛОНЕН*\n\n${this.formatPostWithCustomLinks(post)}`;
      
      try {
        if (query.message.photo) {
          await this.bot.editMessageCaption(updatedMessage, {
            chat_id: query.message.chat.id,
            message_id: query.message.message_id,
            parse_mode: 'Markdown'
          });
        } else {
          await this.bot.editMessageText(updatedMessage, {
            chat_id: query.message.chat.id,
            message_id: query.message.message_id,
            parse_mode: 'Markdown'
          });
        }
      } catch (editError) {
        console.error('❌ Не удалось обновить сообщение:', editError);
        // Отправляем новое сообщение если не удалось отредактировать
        await this.bot.sendMessage(query.message.chat.id, updatedMessage, {
          parse_mode: 'Markdown'
        });
      }

      await this.bot.answerCallbackQuery(query.id, { text: '❌ Пост отклонен' });
      
      console.log(`❌ Пост ${postId} отклонен`);
      
    } catch (error) {
      console.error('❌ Ошибка при отклонении поста:', error);
      await this.bot.answerCallbackQuery(query.id, { text: '❌ Ошибка при отклонении' });
    }
  }

  startMonitoring() {
    console.log(`🚀 Бот запущен! Мониторинг каждые ${config.checkInterval / 60000} минут`);
    
    // Первая проверка сразу
    setTimeout(() => this.checkNewPosts(), 5000);
    
    // Регулярная проверка
    setInterval(() => this.checkNewPosts(), config.checkInterval);
  }
}

// Запуск бота
const bot = new TechCrunchBot();

// Обработка ошибок
process.on('unhandledRejection', (error) => {
  console.error('❌ Unhandled rejection:', error);
});

process.on('uncaughtException', (error) => {
  console.error('❌ Uncaught exception:', error);
  process.exit(1);
});