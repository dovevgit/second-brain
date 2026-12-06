// חיפוש לפי משמעות (mode: search) וצ'אט עם הספרייה (mode: chat).
import { setCors, getToken, getUser, db, embed, toVector, gemini } from './_lib.js';

const MAX_QUERY = 300;
const MAX_QUESTION = 500;
const CHAT_ITEMS = 6;
const NOT_FOUND = 'לא מצאתי בחומרים שלך';
const MARGIN = 0.05; // מחזירים רק פריטים שקרובים במשמעות לתוצאה הכי טובה
const MAX_RESULTS = 8;

export async function semanticSearch(token, text, count = 20, task = 'search result') {
  const vec = await embed(`task: ${task} | query: ${text}`);
  const rows = await db(token, 'rpc/match_library_items', {
    method: 'POST',
    body: { query_embedding: toVector(vec), match_count: count },
  });
  return rows || [];
}

export default async function handler(req, res) {
  setCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'שיטה לא נתמכת' });

  const token = getToken(req);
  const user = await getUser(token);
  if (!user) return res.status(401).json({ ok: false, error: 'צריך להתחבר כדי להשתמש במערכת' });

  const mode = req.body?.mode;
  const q = typeof req.body?.q === 'string' ? req.body.q.trim() : '';
  if (mode === 'chat') return chat(token, q, res);
  if (mode !== 'search') return res.status(400).json({ ok: false, error: 'מצב לא נתמך' });
  if (!q) return res.status(400).json({ ok: false, error: 'צריך לכתוב מה לחפש' });
  if (q.length > MAX_QUERY) return res.status(400).json({ ok: false, error: 'החיפוש ארוך מדי' });

  try {
    const rows = await semanticSearch(token, q, 20);
    const best = rows[0]?.similarity ?? 0;
    const items = rows
      .filter((r) => r.similarity >= best - MARGIN)
      .slice(0, MAX_RESULTS)
      .map((r) => ({ id: r.id, similarity: Math.round(r.similarity * 1000) / 1000 }));
    return res.status(200).json({ ok: true, items });
  } catch (e) {
    console.error('search failed', e.message);
    return res.status(500).json({ ok: false, error: 'החיפוש החכם לא עבד כרגע' });
  }
}

const CHAT_SYSTEM = `אתה עוזר שעונה על שאלות רק מתוך ספרייה אישית של חומרי לימוד. בכל שאלה תקבל עד ${CHAT_ITEMS} פריטים מהספרייה, כל אחד עם מזהה (id).
כללים מחייבים:
1. ענה רק מתוך הפריטים שקיבלת. אל תוסיף ידע חיצוני, גם אם אתה יודע את התשובה.
2. אם אין בפריטים תשובה לשאלה, ענה בדיוק "${NOT_FOUND}" והחזר רשימת מקורות ריקה.
3. כל טענה בתשובה חייבת להגיע מפריט שמופיע ב-sources. ב-sources שים רק מזהים של פריטים שבאמת השתמשת בהם.
ענה בעברית ברורה ופשוטה, בפסקה אחת עד שלוש, או ברשימה קצרה אם זה עוזר. מונחים טכניים ושמות של כלים השאר באנגלית.`;

const CHAT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    answer: { type: 'STRING' },
    sources: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['answer', 'sources'],
};

async function chat(token, q, res) {
  if (!q) return res.status(400).json({ ok: false, error: 'צריך לכתוב שאלה' });
  if (q.length > MAX_QUESTION) return res.status(400).json({ ok: false, error: `השאלה ארוכה מדי. אפשר עד ${MAX_QUESTION} תווים.` });

  try {
    // 1. הפריטים הכי קרובים במשמעות לשאלה
    const matches = await semanticSearch(token, q, CHAT_ITEMS, 'question answering');
    if (!matches.length) return res.status(200).json({ ok: true, answer: NOT_FOUND, sources: [] });
    const ids = matches.map((m) => m.id);
    const rows = await db(token, `library_items?id=in.(${ids.join(',')})&select=id,title,summary,tags,topic,content_text`);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const items = ids.map((id) => byId.get(id)).filter(Boolean);

    // 2. השאלה והפריטים נשלחים למודל
    const context = items.map((it) => [
      `id: ${it.id}`,
      `כותרת: ${it.title || ''}`,
      `נושא: ${it.topic || ''}`,
      `תקציר: ${it.summary || ''}`,
      `תוכן: ${(it.content_text || '').slice(0, 2000)}`,
    ].join('\n')).join('\n\n---\n\n');

    const raw = await gemini({
      systemInstruction: { parts: [{ text: CHAT_SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: `הפריטים מהספרייה:\n\n${context}\n\nהשאלה: ${q}` }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: CHAT_SCHEMA, temperature: 0.2 },
    });

    let parsed;
    try { parsed = JSON.parse(raw); } catch { parsed = null; }
    const answer = typeof parsed?.answer === 'string' ? parsed.answer.trim().slice(0, 4000) : '';
    if (!answer) throw new Error(`bad chat output: ${raw.slice(0, 200)}`);

    // 3. בדיקה בקוד: מקור חייב להיות אחד מהפריטים שנשלחו
    const allowed = new Set(items.map((it) => it.id));
    const sourceIds = [...new Set(Array.isArray(parsed.sources) ? parsed.sources : [])].filter((id) => allowed.has(id));
    const notFound = answer.startsWith(NOT_FOUND);
    const sources = notFound ? [] : sourceIds.map((id) => ({ id, title: byId.get(id)?.title || '' }));
    return res.status(200).json({ ok: true, answer: notFound ? NOT_FOUND : answer, sources });
  } catch (e) {
    console.error('chat failed', e.message);
    return res.status(500).json({ ok: false, error: 'לא הצלחתי לענות כרגע. נסה שוב בעוד רגע.' });
  }
}
