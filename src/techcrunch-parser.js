import Parser from 'rss-parser';
import * as cheerio from 'cheerio';

class TechCrunchParser {
  constructor() {
    this.parser = new Parser();
    this.rssUrl = 'https://techcrunch.com/feed/';
    this.processedPosts = new Set();
  }

  async fetchArticleImage(url) {
    try {
      console.log(`🖼️ Ищу изображение для статьи: ${url}`);
      const response = await fetch(url);
      
      if (!response.ok) {
        console.error(`❌ HTTP ошибка при загрузке для изображения: ${response.status}`);
        return null;
      }
      
      const html = await response.text();
      const $ = cheerio.load(html);
      
      // Селекторы для поиска главного изображения статьи
      const imageSelectors = [
        'meta[property="og:image"]',
        'meta[name="twitter:image"]',
        '.wp-block-post-featured-image img',
        'figure.wp-block-post-featured-image img',
        '.article-hero img',
        '.article-hero--image-and-text img',
        '.techcrunch-article-hero img',
        '.wp-post-image',
        '.featured-image img',
        '.post-featured-image img',
        'article img:first-of-type',
        '.entry-content img:first-of-type',
        '.wp-block-image img:first-of-type',
        '.attachment-post-thumbnail',
        'img[class*="wp-post-image"]',
        'img[class*="attachment-"]'
      ];
      
      for (const selector of imageSelectors) {
        const element = $(selector);
        console.log(`🔍 Проверяю селектор изображения "${selector}": найдено ${element.length} элементов`);
        
        if (element.length > 0) {
          let imageUrl = element.attr('content') || element.attr('src');
          
          // Для img элементов также проверяем srcset для получения лучшего качества
          if (!imageUrl && element.attr('srcset')) {
            const srcset = element.attr('srcset');
            // Берем самое большое изображение из srcset
            const srcsetUrls = srcset.split(',').map(s => s.trim().split(' '));
            const largestImage = srcsetUrls.reduce((prev, current) => {
              const prevWidth = parseInt(prev[1]) || 0;
              const currentWidth = parseInt(current[1]) || 0;
              return currentWidth > prevWidth ? current : prev;
            });
            imageUrl = largestImage[0];
          }
          
          if (imageUrl) {
            // Преобразуем относительные URL в абсолютные
            if (imageUrl.startsWith('//')) {
              imageUrl = 'https:' + imageUrl;
            } else if (imageUrl.startsWith('/')) {
              imageUrl = 'https://techcrunch.com' + imageUrl;
            }
            
            // Проверяем, что это действительно изображение
            if (this.isValidImageUrl(imageUrl) && !this.isLogoOrIcon(imageUrl)) {
              console.log(`✅ Найдено изображение через "${selector}": ${imageUrl}`);
              return imageUrl;
            }
          }
        }
      }
      
      console.log('❌ Изображение не найдено');
      return null;
      
    } catch (error) {
      console.error(`❌ Ошибка при поиске изображения для ${url}:`, error);
      return null;
    }
  }

  isLogoOrIcon(url) {
    if (!url) return true;
    
    // Проверяем на логотипы и иконки по URL
    const logoPatterns = [
      'logo', 'icon', 'avatar', 'badge', 'button',
      'twitter-bird', 'x-logo', 'social', 'favicon'
    ];
    
    const urlLower = url.toLowerCase();
    return logoPatterns.some(pattern => urlLower.includes(pattern));
  }

  isValidImageUrl(url) {
    if (!url) return false;
    
    // Проверяем расширение файла
    const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
    const hasImageExtension = imageExtensions.some(ext => 
      url.toLowerCase().includes(ext)
    );
    
    // Проверяем минимальную длину URL
    const hasValidLength = url.length > 30;
    
    // Проверяем, что это не data URL или blob
    const isValidProtocol = url.startsWith('http://') || url.startsWith('https://');
    
    return hasImageExtension && hasValidLength && isValidProtocol;
  }
  async fetchArticleContent(url) {
    try {
      console.log(`🌐 Загружаю контент статьи: ${url}`);
      const response = await fetch(url);
      
      if (!response.ok) {
        console.error(`❌ HTTP ошибка: ${response.status} ${response.statusText}`);
        return 'Ошибка загрузки статьи';
      }
      
      const html = await response.text();
      console.log(`📄 HTML загружен, размер: ${html.length} символов`);
      
      const $ = cheerio.load(html);
      
      // Извлекаем основной контент статьи
      let content = '';
      
      // Обновленные селекторы для TechCrunch 2025
      const contentSelectors = [
        '.wp-block-post-content',
        '.entry-content',
        '.article-content',
        '.post-content',
        '[data-module="ArticleBody"]',
        '.article-body',
        'main article',
        '.single-post-content'
      ];
      
      for (const selector of contentSelectors) {
        const element = $(selector);
        console.log(`🔍 Проверяю селектор "${selector}": найдено ${element.length} элементов`);
        
        if (element.length > 0) {
          // Убираем лишние элементы
          element.find('script, style, .advertisement, .social-share, .related-posts, .newsletter-signup, .ad, .ads').remove();
          content = element.text().trim();
          console.log(`✅ Контент найден через "${selector}", длина: ${content.length}`);
          break;
        }
      }
      
      // Если не нашли через селекторы, пробуем найти основные параграфы
      if (!content) {
        console.log('🔍 Пробую извлечь через параграфы...');
        const paragraphs = $('p').filter((i, el) => {
          const text = $(el).text().trim();
          return text.length > 50; // Только длинные параграфы
        });
        
        console.log(`📝 Найдено ${paragraphs.length} подходящих параграфов`);
        content = paragraphs.map((i, el) => $(el).text().trim()).get().join('\n\n');
      }
      
      // Если все еще пусто, берем весь текст body
      if (!content) {
        console.log('🔍 Пробую извлечь весь текст из body...');
        content = $('body').text().trim();
      }
      
      // Ограничиваем длину контента
      if (content.length > 2000) {
        content = content.substring(0, 2000) + '...';
      }
      
      if (!content) {
        console.error('❌ Не удалось извлечь контент статьи');
        return 'Не удалось извлечь контент статьи';
      }
      
      console.log(`✅ Контент успешно извлечен, финальная длина: ${content.length}`);
      return content;
      
    } catch (error) {
      console.error(`❌ Ошибка при получении контента статьи ${url}:`, error);
      return 'Ошибка при загрузке контента статьи';
    }
  }
  async getLatestPosts() {
    try {
      const feed = await this.parser.parseURL(this.rssUrl);
      console.log(`📡 Получено ${feed.items.length} постов из RSS`);
      
      // Логируем первый пост для отладки
      if (feed.items.length > 0) {
        const firstItem = feed.items[0];
        console.log('🔍 Первый пост для отладки:');
        console.log('Title:', firstItem.title);
        console.log('Link:', firstItem.link);
        console.log('GUID:', firstItem.guid);
        console.log('PubDate:', firstItem.pubDate);
      }
      
      return feed.items.slice(0, 1); // Берем последние 5 постов
    } catch (error) {
      console.error('❌ Ошибка при парсинге TechCrunch:', error);
      return [];
    }
  }

  async getNewPosts() {
    const posts = await this.getLatestPosts();
    console.log(`🆕 Проверяю ${posts.length} постов на новизну`);
    
    const newPosts = posts.filter(post => !this.processedPosts.has(post.guid));
    console.log(`✨ Найдено ${newPosts.length} новых постов`);
    
    // Добавляем новые посты в список обработанных
    newPosts.forEach(post => this.processedPosts.add(post.guid));
    
    return newPosts;
  }

  async formatPost(post) {
    console.log(`📄 Форматирую пост: "${post.title}"`);
    console.log(`🔗 Ссылка: ${post.link}`);
    
    // Получаем полный контент статьи
    const fullContent = await this.fetchArticleContent(post.link);
    
    // Получаем изображение статьи
    const imageUrl = await this.fetchArticleImage(post.link);
    
    console.log(`📝 Полученный контент (первые 200 символов): ${fullContent.substring(0, 200)}...`);
    if (imageUrl) {
      console.log(`🖼️ Найдено изображение: ${imageUrl}`);
    }
    
    return {
      title: post.title,
      content: fullContent,
      imageUrl: imageUrl,
      link: post.link,
      pubDate: post.pubDate,
      guid: post.guid
    };
  }
}

export default TechCrunchParser;