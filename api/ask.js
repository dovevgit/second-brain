// חיפוש לפי משמעות (mode: search). בהמשך יתווסף כאן גם הצ'אט (mode: chat).
import { setCors, getToken, getUser, db, embed, toVector } from './_lib.js';

const MAX_QUERY = 300;
const MARGIN = 0.05; // מחזירים רק פריטים שקרובים במשמעות לתוצאה הכי טובה
const MAX_RESULTS = 8;

export async function semanticSearch(token, text, count = 20) {
  const vec = await embed(`task: search result | query: ${text}`);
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
