// סוכן חדשות ה-AI: אוסף כתבות חדשות מהמקורות, מוצא לכל כתבה את התמונה שלה,
// כותב כותרת וסיכום בעברית ושומר בטבלה ai_news.
// מופעל כל שעתיים מהתזמון ב-Supabase (עם סוד), או מכפתור הרענון באתר (עם כניסה).
import { setCors, getToken, getUser, gemini, decode, SUPABASE_URL, SUPABASE_KEY } from './_lib.js';
import { NEWS_SOURCES, NEWS_TAGS } from './_news_sources.js';

const MAX_AGE_DAYS = 7;
const PER_SOURCE = 8;
const MAX_NEW = 24;
const AI_WORDS = /\bAI\b|בינה מלאכותית|בינה מלאכותי|\bGPT|ChatGPT|OpenAI|אופן ?AI|Anthropic|אנתרופיק|Claude|קלוד|Gemini|ג'מיני|ג׳מיני|מודל(י)? שפה|צ'?אטבוט|צ׳אטבוט|סוכני?ם? AI|Nvidia|אנבידיה|למידת מכונה|למידה עמוקה|Copilot|קופיילוט|Llama|DeepSeek|Mistral|Perplexity|פרפלקסיטי|xAI|Grok|גרוק|\/ai\/|artificial-intelligence/i;
const UA = 'Mozilla/5.0 (compatible; SecondBrainNews/1.0; +https://dovevgit.github.io/second-brain/)';

async function rpc(token, fn, body) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_KEY,
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`rpc ${fn} ${r.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

async function getText(url, ms = 10000, limit = 3_000_000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8', 'Accept-Language': 'he,en;q=0.8' },
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.text()).slice(0, limit);
  } finally {
    clearTimeout(t);
  }
}

// ---- קריאת פידים ----
const cdata = (s) => (s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
const esc = (n) => n.replace(':', '\\:');
const tag = (block, name) => cdata(block.match(new RegExp(`<${esc(name)}(?:\\s[^>]*)?>([\\s\\S]*?)</${esc(name)}>`, 'i'))?.[1] || '').trim();
const attr = (s, name) => s.match(new RegExp(`\\b${esc(name)}\\s*=\\s*["']([^"']+)["']`, 'i'))?.[1] || '';
const plain = (html) => decode(decode(html).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

function absolute(url, base) {
  try { return new URL(decode(url), base).href; } catch { return ''; }
}

function firstImage(block, base) {
  for (const m of block.matchAll(/<media:(?:content|thumbnail)\b[^>]*>/gi)) {
    const u = attr(m[0], 'url');
    const type = attr(m[0], 'type') + attr(m[0], 'medium');
    if (u && (!type || /image/i.test(type) || /\.(jpe?g|png|webp|gif)/i.test(u))) return absolute(u, base);
  }
  for (const m of block.matchAll(/<enclosure\b[^>]*>/gi)) {
    if (/image/i.test(attr(m[0], 'type'))) return absolute(attr(m[0], 'url'), base);
  }
  const html = decode(cdata(block));
  const img = html.match(/<img\b[^>]*>/i)?.[0];
  return img ? absolute(attr(img, 'src') || attr(img, 'data-src'), base) : '';
}

function parseFeed(xml, base) {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocks.map((b) => {
    let link = tag(b, 'link');
    if (!link || link.startsWith('<')) {
      const links = [...b.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
      const alt = links.find((l) => !/rel=/i.test(l) || /rel=["']alternate/i.test(l)) || links[0] || '';
      link = attr(alt, 'href');
    }
    if (!link) link = tag(b, 'guid');
    const body = tag(b, 'content:encoded') || tag(b, 'description') || tag(b, 'content') || tag(b, 'summary');
    const date = tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date');
    return {
      url: absolute(plain(link), base),
      title: plain(tag(b, 'title')),
      snippet: plain(body).slice(0, 400),
      image_url: firstImage(b, base),
      published_at: date ? new Date(plain(date)) : null,
    };
  }).filter((it) => it.url.startsWith('http') && it.title);
}

function parseListPage(html, base, pattern) {
  const seen = new Set();
  const out = [];
  for (const m of html.matchAll(/href\s*=\s*["']([^"'#]+)["']/gi)) {
    const u = absolute(m[1], base);
    const key = u.replace(/\/$/, '');
    if (!pattern.test(u) || seen.has(key)) continue;
    seen.add(key);
    out.push({ url: u, title: '', snippet: '', image_url: '', published_at: null });
    if (out.length >= PER_SOURCE) break;
  }
  return out;
}

// ---- נתוני הכתבה מתוך העמוד שלה: תמונה ראשית, כותרת ותאריך ----
function metaMap(html) {
  const map = {};
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const key = (attr(m[0], 'property') || attr(m[0], 'name') || attr(m[0], 'itemprop')).toLowerCase();
    const content = m[0].match(/\bcontent\s*=\s*"([^"]*)"/i)?.[1] ?? m[0].match(/\bcontent\s*=\s*'([^']*)'/i)?.[1];
    if (key && content && !map[key]) map[key] = decode(content).trim();
  }
  return map;
}

// כשאין תמונת שיתוף: התמונה הראשונה בגוף הכתבה שנראית כמו צילום (לא סמל ולא לוגו)
function bodyImage(html, base) {
  const ld = html.match(/"image"\s*:\s*(?:\[\s*)?(?:\{[^}]*?"url"\s*:\s*)?"(https?:[^"]+\.(?:jpe?g|png|webp)[^"]*)"/i)?.[1];
  if (ld) return absolute(ld.replace(/\\\//g, '/'), base);
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const src = attr(m[0], 'src') || attr(m[0], 'data-src') || (attr(m[0], 'srcset').split(/\s/)[0]);
    if (!src || /\.svg|logo|icon|avatar|sprite|pixel|data:/i.test(src)) continue;
    const w = Number(attr(m[0], 'width')) || 0;
    if (w && w < 300) continue;
    if (/\.(jpe?g|png|webp)/i.test(src) || /uploads|images?\//i.test(src)) return absolute(src, base);
  }
  return '';
}

async function enrich(item) {
  try {
    const html = await getText(item.url, 9000, 2_000_000);
    const meta = metaMap(html);
    const img = meta['og:image'] || meta['og:image:url'] || meta['og:image:secure_url'] || meta['twitter:image'] || meta['twitter:image:src'] || meta['image'] || bodyImage(html, item.url);
    if (img) item.image_url = absolute(img, item.url);
    else console.warn('news image: none found', item.url, html.length);
    if (!item.title) item.title = meta['og:title'] || plain(html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || '');
    if (!item.snippet) item.snippet = (meta['og:description'] || meta['description'] || '').slice(0, 400);
    if (!item.published_at) {
      const d = meta['article:published_time'] || meta['og:published_time'] || meta['date'] || meta['datepublished']
        || html.match(/"datePublished"\s*:\s*"([^"]+)"/)?.[1];
      if (d && !isNaN(new Date(d))) item.published_at = new Date(d);
    }
  } catch (e) {
    // כתבה שלא נפתחה נשארת עם מה שיש, ומנסים שוב בהרצה הבאה
    console.warn('news image: page failed', item.url, String(e.message || e));
  }
  return item;
}

// כתבות שמורות בלי תמונה מקבלות עוד ניסיון בכל הרצה
async function backfillImages(token, p_secret) {
  const urls = (await rpc(token, 'ai_news_missing_images', { p_secret })) || [];
  let fixed = 0;
  await pool(urls.map((url) => ({ url, title: 'x', snippet: 'x', published_at: new Date(), image_url: '' })), 5, async (it) => {
    await enrich(it);
    if (it.image_url) {
      await rpc(token, 'ai_news_set_image', { p_secret, p_url: it.url, p_image: it.image_url });
      fixed++;
    }
  });
  return { tried: urls.length, fixed };
}

async function pool(items, size, fn) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

async function readSource(src) {
  let lastError = '';
  for (const url of src.urls) {
    try {
      const text = await getText(url);
      const items = src.type === 'html' ? parseListPage(text, url, src.linkPattern) : parseFeed(text, url);
      if (items.length) return { items, used: url };
      lastError = 'לא נמצאו כתבות';
    } catch (e) {
      lastError = String(e.message || e);
    }
  }
  return { items: [], error: lastError };
}

// ---- עברית מהמודל ----
const SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      i: { type: 'INTEGER' },
      relevant: { type: 'BOOLEAN' },
      title_he: { type: 'STRING' },
      summary_he: { type: 'STRING' },
      tags: { type: 'ARRAY', items: { type: 'STRING', enum: NEWS_TAGS } },
      is_israel: { type: 'BOOLEAN' },
    },
    required: ['i', 'relevant', 'title_he', 'summary_he', 'tags', 'is_israel'],
  },
};

const SYSTEM = `אתה עורך חדשות של אתר חדשות בינה מלאכותית בעברית.
לכל ידיעה ברשימה החזר:
- relevant: האם הידיעה עוסקת בבינה מלאכותית (AI, מודלי שפה, סוכנים, צ'טבוטים, שבבי AI, חברות AI). ידיעה על נושא אחר לגמרי: false.
- title_he: כותרת קצרה וברורה בעברית. שמות של חברות, מוצרים ומודלים נשארים באנגלית.
- summary_he: שני משפטים בעברית פשוטה שמסבירים מה קרה ולמה זה חשוב. אל תמציא פרטים שלא מופיעים בידיעה.
- tags: תגית אחת עד שתיים מהרשימה המותרת.
- is_israel: האם הידיעה קשורה לישראל או לחברה ישראלית.
כתוב רק בעברית ובאנגלית, בלי אותיות בשפות אחרות.
בראשי תיבות וקיצורים השתמש בגרשיים עבריים (״) ובגרש עברי (׳) ולא במירכאות רגילות. למשל: מנכ״ל, ג׳נסן, ארה״ב.`;

const HEBREW = /[֐-׿]/;
const FOREIGN = /[؀-ۿЀ-ӿ一-鿿]/;
// כותרת קצרה מדי היא כנראה כותרת שנקטעה (למשל באמצע ״מנכ״ל״), ואז מציגים את הכותרת המקורית
const goodHebrew = (s, min) => typeof s === 'string' && s.trim().length >= min && HEBREW.test(s) && !FOREIGN.test(s);

async function hebrewize(items) {
  const list = items.map((it, i) => `[${i}] מקור: ${it.source}\nכותרת: ${it.title}\nתקציר: ${it.snippet || 'אין'}`).join('\n\n');
  const ask = () => gemini({
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: 'user', parts: [{ text: `הידיעות:\n\n${list}` }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.2 },
  });
  let raw = await ask();
  if (FOREIGN.test(raw)) raw = await ask();
  const rows = JSON.parse(raw);
  return new Map(rows.filter((r) => Number.isInteger(r.i)).map((r) => [r.i, r]));
}

export default async function handler(req, res) {
  setCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'שיטה לא נתמכת' });

  // מי מפעיל: התזמון (סוד) או המשתמש (כניסה)
  const secret = String(req.headers['x-news-secret'] || '');
  let token = '';
  if (!secret) {
    token = getToken(req);
    if (!(await getUser(token))) return res.status(401).json({ ok: false, error: 'צריך להתחבר' });
  }
  const p_secret = secret || null;
  try {
    await rpc(token, 'ai_news_known', { p_secret, p_urls: [] });
  } catch {
    return res.status(403).json({ ok: false, error: 'אין הרשאה' });
  }

  try {
    // 1. קריאת כל המקורות במקביל
    const report = {};
    const since = Date.now() - MAX_AGE_DAYS * 86400000;
    const results = await Promise.all(NEWS_SOURCES.map(async (src) => {
      const r = await readSource(src);
      report[src.name] = r.error ? { error: r.error } : { found: r.items.length };
      return r.items
        .filter((it) => !it.published_at || isNaN(it.published_at) || it.published_at.getTime() > since)
        // במקורות כלליים: רק ידיעות שנראות קשורות ל-AI. המודל בודק שוב אחר כך
        .filter((it) => src.aiOnly || src.type === 'html' || AI_WORDS.test(`${it.title} ${it.snippet} ${it.url}`))
        .slice(0, PER_SOURCE)
        .map((it) => ({ ...it, source: src.name, source_lang: src.lang, aiOnly: !!src.aiOnly, israel: !!src.israel }));
    }));

    // 2. רק כתבות שעוד לא שמורות
    const all = results.flat();
    const known = new Set(await rpc(token, 'ai_news_known', { p_secret, p_urls: all.map((it) => it.url) }) || []);
    const fresh = results.map((list) => list.filter((it) => !known.has(it.url)));

    // 3. לוקחים לסירוגין מכל מקור, כדי שמקור אחד לא ימלא הכול
    const picked = [];
    for (let round = 0; picked.length < MAX_NEW && fresh.some((l) => l.length > round); round++) {
      for (const list of fresh) if (list[round] && picked.length < MAX_NEW) picked.push(list[round]);
    }
    if (!picked.length) {
      const images = await backfillImages(token, p_secret);
      return res.json({ ok: true, added: 0, images, report });
    }

    // 4. תמונה, כותרת ותאריך מתוך עמוד הכתבה, כשחסרים בפיד
    await pool(picked.filter((it) => !it.image_url || !it.title || !it.published_at), 8, enrich);
    const ready = picked.filter((it) => it.title);

    // 5. כותרת וסיכום בעברית
    const he = await hebrewize(ready);
    const rows = ready.map((it, i) => {
      const h = he.get(i);
      if (!h) return null;
      const isAi = it.aiOnly || !!h.relevant;
      const tags = [...new Set([...(h.tags || []), ...(it.israel || h.is_israel ? ['ישראל'] : [])])].filter((t) => NEWS_TAGS.includes(t));
      return {
        url: it.url,
        source: it.source,
        source_lang: it.source_lang,
        title: it.title,
        title_he: goodHebrew(h.title_he, 12) ? h.title_he.trim() : null,
        summary_he: goodHebrew(h.summary_he, 30) ? h.summary_he.trim() : null,
        image_url: it.image_url?.startsWith('http') ? it.image_url : null,
        tags,
        is_israel: it.israel || !!h.is_israel,
        is_ai: isAi,
        published_at: it.published_at && !isNaN(it.published_at) ? it.published_at.toISOString() : null,
      };
    }).filter(Boolean);

    // 6. שמירה. ידיעות שאינן על AI נשמרות מוסתרות, כדי שהסוכן לא יבדוק אותן שוב
    const saved = rows.length ? await rpc(token, 'ai_news_ingest', { p_secret, p_items: rows }) : 0;
    const images = await backfillImages(token, p_secret);
    return res.json({ ok: true, added: rows.filter((r) => r.is_ai).length, saved, checked: ready.length, images, report });
  } catch (e) {
    console.error('news agent failed', e);
    return res.status(500).json({ ok: false, error: 'הסוכן נכשל, ננסה שוב בהרצה הבאה' });
  }
}
