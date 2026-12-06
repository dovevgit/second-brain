// מקורות סוכן החדשות. rss = פיד כתבות, html = עמוד רשימת כתבות שקוראים ממנו קישורים.
// aiOnly: המקור עוסק רק ב-AI. במקורות כלליים הסוכן מסנן ומשאיר רק ידיעות על AI.
// כשיש כמה כתובות, הסוכן משתמש בראשונה שעובדת.
// Geektime הוסר: האתר חוסם קריאה אוטומטית של הפיד (שגיאה 403), ואנחנו מכבדים את זה.

export const NEWS_SOURCES = [
  // ישראל
  { name: 'גלובס', lang: 'he', israel: true, type: 'rss', urls: ['https://www.globes.co.il/webservice/rss/rssfeeder.asmx/FeederNode?iID=594'] },
  { name: 'ynet', lang: 'he', israel: true, type: 'rss', urls: ['https://www.ynet.co.il/Integration/StoryRss545.xml'] },
  {
    name: 'כלכליסט', lang: 'he', israel: true, type: 'rss',
    urls: ['https://www.calcalist.co.il/Integration/StoryRss4.xml', 'https://www.calcalist.co.il/Integration/StoryRss3674.xml'],
  },
  { name: 'ישראל היום', lang: 'he', israel: true, type: 'rss', urls: ['https://www.israelhayom.co.il/rss.xml'] },
  {
    name: 'זירת AI', lang: 'he', israel: true, aiOnly: true, type: 'html',
    urls: ['https://ziratai.org/news', 'https://ziratai.org/'],
    linkPattern: /^https:\/\/(www\.)?ziratai\.org\/news\/[^/?#]+\/?$/,
  },

  // העולם
  { name: 'OpenAI', lang: 'en', aiOnly: true, type: 'rss', urls: ['https://openai.com/news/rss.xml'] },
  {
    name: 'Anthropic', lang: 'en', aiOnly: true, type: 'html', urls: ['https://www.anthropic.com/news'],
    // רק כתבות. לעמודי קטגוריה (כמו features או announcements) יש שם של מילה אחת, בלי מקף
    linkPattern: /^https:\/\/www\.anthropic\.com\/news\/[a-z0-9]+-[a-z0-9-]+$/,
  },
  { name: 'Google AI', lang: 'en', aiOnly: true, type: 'rss', urls: ['https://blog.google/technology/ai/rss/'] },
  { name: 'Hugging Face', lang: 'en', aiOnly: true, type: 'rss', urls: ['https://huggingface.co/blog/feed.xml'] },
  { name: 'TechCrunch', lang: 'en', aiOnly: true, type: 'rss', urls: ['https://techcrunch.com/category/artificial-intelligence/feed/'] },
  { name: 'MIT Technology Review', lang: 'en', aiOnly: true, type: 'rss', urls: ['https://www.technologyreview.com/topic/artificial-intelligence/feed'] },
  { name: 'The Verge', lang: 'en', aiOnly: true, type: 'rss', urls: ['https://www.theverge.com/rss/ai-artificial-intelligence/index.xml'] },
];

export const NEWS_TAGS = ['מודלים', 'כלים', 'סוכנים', 'עסקים וגיוסים', 'מחקר', 'רגולציה ובטיחות', 'ישראל'];
