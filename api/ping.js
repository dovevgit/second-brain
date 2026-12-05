// בדיקת חיבור זמנית לאבן דרך 1:
// בודקת שהמשתמש מחובר, שולחת ל-Gemini את המילה "שלום", ומחזירה JSON.

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
const GEMINI_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '';

function setCors(req, res) {
  const origin = req.headers.origin || '';
  if (ALLOWED_ORIGIN && origin === ALLOWED_ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
}

async function getUser(req) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return null;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
  });
  if (!r.ok) return null;
  return r.json();
}

export default async function handler(req, res) {
  setCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'שיטה לא נתמכת' });

  try {
    const user = await getUser(req);
    if (!user) return res.status(401).json({ ok: false, error: 'צריך להתחבר כדי להשתמש במערכת' });

    if (!GEMINI_KEY) return res.status(500).json({ ok: false, error: 'מפתח ה-AI עוד לא הוגדר בשרת' });

    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'שלום. ענה במשפט קצר אחד בעברית.' }] }],
        }),
      }
    );
    if (!r.ok) {
      console.error('gemini error', r.status, await r.text());
      return res.status(502).json({ ok: false, error: 'ה-AI לא ענה. נסה שוב בעוד רגע' });
    }
    const data = await r.json();
    const reply = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim() || '';
    return res.status(200).json({ ok: true, model: GEMINI_MODEL, reply });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, error: 'שגיאה בשרת' });
  }
}
