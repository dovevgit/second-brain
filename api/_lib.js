// כלים משותפים לפונקציות. קובץ שמתחיל בקו תחתון לא הופך לכתובת ב-Vercel.

export const SUPABASE_URL = process.env.SUPABASE_URL;
export const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
const GEMINI_KEY = process.env.GEMINI_API_KEY;
export const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const EMBED_MODEL = 'gemini-embedding-2';
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '';
const GEMINI_BASE = 'https://generativelanguage.googleapis.com';

export function setCors(req, res) {
  const origin = req.headers.origin || '';
  if (ALLOWED_ORIGIN && origin === ALLOWED_ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
}

export function getToken(req) {
  const auth = req.headers.authorization || '';
  return auth.startsWith('Bearer ') ? auth.slice(7) : '';
}

export async function getUser(token) {
  if (!token) return null;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
  });
  return r.ok ? r.json() : null;
}

// קריאה ל-Supabase בשם המשתמש המחובר, כך שהרשאות הטבלה חלות
export async function db(token, path, { method = 'GET', body, prefer } = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`db ${method} ${path.split('?')[0]} ${r.status}: ${await r.text()}`);
  const text = await r.text();
  return text ? JSON.parse(text) : null;
}

export async function downloadFile(token, path) {
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/authenticated/library-files/${path.split('/').map(encodeURIComponent).join('/')}`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
  });
  if (!r.ok) throw new Error(`storage ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

export async function gemini(body) {
  if (!GEMINI_KEY) throw new Error('missing GEMINI_API_KEY');
  const r = await fetch(`${GEMINI_BASE}/v1beta/models/${GEMINI_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`gemini ${r.status}: ${(await r.text()).slice(0, 500)}`);
  const data = await r.json();
  return data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
}

// טביעת משמעות של 768 ממדים, מנורמלת לאורך 1
export async function embed(text) {
  const r = await fetch(`${GEMINI_BASE}/v1beta/models/${EMBED_MODEL}:embedContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
    body: JSON.stringify({
      model: `models/${EMBED_MODEL}`,
      content: { parts: [{ text: text.slice(0, 20000) }] },
      outputDimensionality: 768,
    }),
  });
  if (!r.ok) throw new Error(`embed ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const values = (await r.json())?.embedding?.values;
  if (!Array.isArray(values) || values.length !== 768) throw new Error('embed: bad vector');
  const norm = Math.sqrt(values.reduce((s, v) => s + v * v, 0)) || 1;
  return values.map((v) => v / norm);
}

export const toVector = (arr) => `[${arr.join(',')}]`;

// העלאה לשירות הקבצים של Gemini, לקבצים גדולים ולסרטונים
export async function uploadToGemini(buffer, mimeType, displayName) {
  const start = await fetch(`${GEMINI_BASE}/upload/v1beta/files`, {
    method: 'POST',
    headers: {
      'x-goog-api-key': GEMINI_KEY,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(buffer.length),
      'X-Goog-Upload-Header-Content-Type': mimeType,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: displayName.slice(0, 100) } }),
  });
  const uploadUrl = start.headers.get('x-goog-upload-url');
  if (!start.ok || !uploadUrl) throw new Error(`files start ${start.status}`);
  const up = await fetch(uploadUrl, {
    method: 'POST',
    headers: { 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize', 'Content-Length': String(buffer.length) },
    body: buffer,
  });
  if (!up.ok) throw new Error(`files upload ${up.status}`);
  let file = (await up.json()).file;
  // סרטונים צריכים כמה שניות של עיבוד לפני שאפשר להשתמש בהם
  for (let i = 0; i < 20 && file.state === 'PROCESSING'; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const s = await fetch(`${GEMINI_BASE}/v1beta/${file.name}`, { headers: { 'x-goog-api-key': GEMINI_KEY } });
    file = await s.json();
  }
  if (file.state !== 'ACTIVE') throw new Error(`files state ${file.state}`);
  return { fileData: { mimeType, fileUri: file.uri } };
}

// קריאה של קבצים מתוך קובץ zip (מסמכי Word ומצגות PowerPoint הם קובצי zip)
import { inflateRawSync } from 'node:zlib';
function zipEntries(buf, wanted) {
  const out = {};
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) return out;
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    if (wanted(name)) {
      const lName = buf.readUInt16LE(local + 26);
      const lExtra = buf.readUInt16LE(local + 28);
      const data = buf.subarray(local + 30 + lName + lExtra, local + 30 + lName + lExtra + size);
      out[name] = (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

const xmlText = (xml, para) => decode(xml.replace(para, '\n').replace(/<[^>]+>/g, '')).replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();

export function docxText(buf) {
  const xml = zipEntries(buf, (n) => n === 'word/document.xml')['word/document.xml'];
  return xml ? xmlText(xml, /<\/w:p>/g) : '';
}

// טקסט מכל השקפים, לפי הסדר, ואחריו הערות הדובר
export function pptxText(buf) {
  const files = zipEntries(buf, (n) => /^ppt\/(slides\/slide|notesSlides\/notesSlide)\d+\.xml$/.test(n));
  const num = (n) => Number(n.match(/(\d+)\.xml$/)[1]);
  const slides = Object.keys(files).filter((n) => n.includes('/slides/')).sort((a, b) => num(a) - num(b));
  const parts = slides.map((n) => {
    const notes = files[`ppt/notesSlides/notesSlide${num(n)}.xml`];
    const text = xmlText(files[n], /<\/a:p>/g);
    const noteText = notes ? xmlText(notes, /<\/a:p>/g).replace(/^\d+$/m, '').trim() : '';
    return `שקף ${num(n)}:\n${text}${noteText ? `\nהערות: ${noteText}` : ''}`;
  });
  return parts.join('\n\n');
}

// הורדת דף אינטרנט והפיכתו לטקסט
export async function fetchPage(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SecondBrainBot/1.0)', 'Accept-Language': 'he,en;q=0.8' },
    });
    if (!r.ok) return { title: '', text: '' };
    const type = r.headers.get('content-type') || '';
    if (!type.includes('html') && !type.includes('text')) return { title: '', text: '' };
    const html = (await r.text()).slice(0, 2_000_000);
    const pick = (re) => (html.match(re)?.[1] || '').trim();
    const title = pick(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i) || pick(/<title[^>]*>([^<]+)<\/title>/i);
    const desc = pick(/<meta[^>]+(?:name|property)=["'](?:og:)?description["'][^>]+content=["']([^"']+)/i);
    const body = html
      .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return { title: decode(title), desc: decode(desc), text: decode([desc, body].filter(Boolean).join('\n\n')).slice(0, 30000) };
  } catch {
    return { title: '', text: '' };
  } finally {
    clearTimeout(t);
  }
}

// מפענח קודים של HTML, כולל קודים מספריים כמו &#x5d4; (אותיות בעברית)
export const decode = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&');

// רשתות חברתיות שחוסמות צפייה בלי התחברות: אפשר לקרוא רק את הטקסט שהיוצר כתב (caption)
const SOCIAL = [
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)tiktok\.com$/, 'TikTok'],
  [/(^|\.)(facebook\.com|fb\.watch)$/, 'Facebook'],
];

export function socialPlatform(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return SOCIAL.find(([re]) => re.test(host))?.[1] || '';
  } catch { return ''; }
}

// מתוך "שם באינסטגרם: "הטקסט"" או "120 לייקים - שם בתאריך: "הטקסט"" מוציאים את השם ואת הטקסט
export function parseCaption(title, desc) {
  // אינסטגרם מוסיף סימני כיוון נסתרים (RTL/LTR marks) סביב השם והטקסט
  const clean = (s) => (s || '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  title = clean(title);
  desc = clean(desc);
  const grab = (s) => {
    const m = (s || '').match(/^([\s\S]*?):\s*["“]([\s\S]+)["”]\s*\.?\s*$/);
    return m ? { head: m[1].trim(), text: m[2].trim() } : null;
  };
  const a = grab(desc);
  const b = grab(title);
  // אם המבנה לא זוהה, לוקחים את התיאור או הכותרת כמו שהם, כדי שלא יישאר טקסט ריק
  const text = [a?.text, b?.text].filter(Boolean).sort((x, y) => y.length - x.length)[0]
    || (desc.length > 20 ? desc : '') || (title.length > 20 ? title : '');
  const fromDesc = (a?.head || '').match(/-\s*([^\s]+)\s+(?:ב-|on\s)/)?.[1] || '';
  const author = (b?.head || title.match(/^(.+?)\s+(?:on Instagram|באינסטגרם|on TikTok|בטיקטוק)\b/i)?.[1] || fromDesc).replace(/\s*(on Instagram|באינסטגרם|on TikTok|בטיקטוק|on Facebook|בפייסבוק)\s*$/i, '').trim();
  return { author: author.slice(0, 80), caption: text.slice(0, 5000) };
}

// קריאת התוכן של פריט, כדי לשלוח אותו ל-Gemini
const INLINE_LIMIT = 14 * 1024 * 1024; // מעל זה שולחים דרך שירות הקבצים של Gemini
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export async function readItem(token, item) {
  const parts = [];
  let pageText = '';
  let pageTitle = '';
  let source = '';
  let social = null;
  const platform = item.kind === 'link' ? socialPlatform(item.url) : '';
  if (item.kind === 'youtube') {
    parts.push({ fileData: { fileUri: item.url } });
    source = `סרטון YouTube: ${item.url}`;
  } else if (platform) {
    const page = await fetchPage(item.url);
    const { author, caption } = parseCaption(page.title, page.desc);
    social = { platform, author, caption };
    pageText = caption;
    pageTitle = author ? `${author} ב-${platform}` : `פוסט ב-${platform}`;
    source = `פוסט ב-${platform}: ${item.url}\nהיוצר: ${author || 'לא ידוע'}\n`
      + `אין גישה לסרטון או לתמונה עצמם, רק לטקסט שהיוצר כתב מתחת לפוסט (caption). זה התוכן היחיד שיש לך, ומותר לסכם ממנו.\n`
      + `כתוב כותרת קצרה בעברית (עד 8 מילים) שאומרת על מה הפוסט, לא העתקה של הטקסט. התקציר: 2 עד 3 משפטים ממה שכתוב בטקסט, בלי האשטגים.\n`
      + `סמן content_read כ-true אם יש בטקסט מספיק מידע כדי להבין על מה הפוסט. אם הטקסט ריק או רק האשטגים ואימוג'י, סמן false.`;
    parts.push({ text: caption ? `הטקסט של הפוסט:\n${caption}` : '(לא הצלחתי לקרוא את הטקסט של הפוסט)' });
  } else if (item.kind === 'link') {
    const page = await fetchPage(item.url);
    pageText = page.text;
    pageTitle = page.title;
    source = `קישור: ${item.url}\nכותרת הדף: ${page.title || 'לא ידועה'}`;
    parts.push({ text: pageText ? `תוכן הדף:\n${pageText}` : '(לא הצלחתי לקרוא את תוכן הדף)' });
  } else {
    const buf = await downloadFile(token, item.file_path);
    const type = item.file_type || 'application/octet-stream';
    source = `קובץ שהועלה: ${item.title || ''} (${type})`;
    if (type === DOCX) {
      pageText = docxText(buf).slice(0, 30000);
      parts.push({ text: pageText ? `תוכן המסמך:\n${pageText}` : '(לא הצלחתי לקרוא את המסמך)' });
    } else if (type === PPTX) {
      pageText = pptxText(buf).slice(0, 30000);
      parts.push({ text: pageText ? `תוכן המצגת (הטקסט של השקפים והערות הדובר):\n${pageText}` : '(לא הצלחתי לקרוא את המצגת)' });
    } else if (type === 'application/msword') {
      parts.push({ text: '(מסמך Word בפורמט ישן, שאי אפשר לקרוא את התוכן שלו)' });
    } else if (type.startsWith('video/') || buf.length > INLINE_LIMIT) {
      parts.push(await uploadToGemini(buf, type, item.title || 'file'));
    } else {
      parts.push({ inlineData: { mimeType: type, data: buf.toString('base64') } });
    }
  }
  return { parts, pageText, pageTitle, source, social };
}
