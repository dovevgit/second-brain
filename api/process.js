// עיבוד פריט חדש: קריאת התוכן, תקציר + תגיות + נושא מ-Gemini, וטביעת משמעות.
import {
  setCors, getToken, getUser, db, downloadFile, gemini, embed, toVector,
  readItem,
} from './_lib.js';
import { waitUntil } from '@vercel/functions';
import { SKILLS_INSTRUCTION, SKILLS_SCHEMA, cleanSkills, saveSkills, checkSkill } from './_skills.js';

export const config = { maxDuration: 300 };

const SYSTEM = `אתה מסכם חומרי לימוד לספרייה אישית של מי שלומד להיות מיישם AI.
כללים מחייבים:
1. כתוב את התקציר רק ממה שמופיע בחומר בפועל. אל תוסיף ידע חיצוני ואל תנחש.
2. אם אין לך גישה לתוכן עצמו, כתוב תקציר קצר של משפט אחד רק ממה שידוע, וסמן content_read כ-false. אל תמציא. גם דף התחברות, דף שגיאה, דף "לא נמצא" או הודעת עוגיות הם לא התוכן עצמו: במקרים האלה content_read הוא false.
3. כתוב בעברית תקינה, גם כשהחומר באנגלית. מונחים טכניים ושמות של כלים השאר באנגלית. אל תשתמש באותיות של שפות אחרות, כמו ערבית או רוסית.
התקציר: 3 עד 5 משפטים קצרים וברורים. התגיות: 3 עד 6 מילים או צירופים קצרים.
הנושא: אחד, של 2 עד 4 מילים, שמתאר את התחום המרכזי של החומר. בחר נושא מהרשימה הקיימת רק אם הוא באמת מתאר את התחום המרכזי. אם אף נושא קיים לא מתאים באמת, צור נושא חדש וקצר. אל תכניס חומר לנושא כללי מדי רק כדי להשתמש בנושא קיים.
${SKILLS_INSTRUCTION}`;

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    summary: { type: 'STRING' },
    tags: { type: 'ARRAY', items: { type: 'STRING' } },
    topic: { type: 'STRING' },
    content_read: { type: 'BOOLEAN' },
    skills: SKILLS_SCHEMA,
  },
  required: ['title', 'summary', 'tags', 'topic', 'content_read', 'skills'],
};

function validate(o) {
  if (!o || typeof o !== 'object') return null;
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const out = {
    title: str(o.title, 200),
    summary: str(o.summary, 2000),
    topic: str(o.topic, 60),
    tags: Array.isArray(o.tags) ? [...new Set(o.tags.map((t) => str(t, 40).replace(/_/g, ' ')).filter(Boolean))].slice(0, 6) : [],
    content_read: o.content_read === true,
    skills: cleanSkills(o.skills),
  };
  if (!out.summary || !out.topic || out.tags.length === 0) return null;
  return out;
}

export default async function handler(req, res) {
  setCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'שיטה לא נתמכת' });

  const token = getToken(req);
  const user = await getUser(token);
  if (!user) return res.status(401).json({ ok: false, error: 'צריך להתחבר כדי להשתמש במערכת' });

  const id = typeof req.body?.id === 'string' ? req.body.id : '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ ok: false, error: 'מזהה פריט לא תקין' });

  let item;
  try {
    [item] = await db(token, `library_items?id=eq.${id}&select=*`);
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, error: 'לא הצלחתי לקרוא את הפריט' });
  }
  if (!item) return res.status(404).json({ ok: false, error: 'הפריט לא נמצא' });

  // אחרי עריכה ידנית: רק מחשבים מחדש את טביעת המשמעות, בלי לסכם שוב
  if (req.body?.mode === 'embed') {
    try {
      const tags = Array.isArray(item.tags) ? item.tags : [];
      const vec = await embed(`title: ${item.title || 'none'} | text: ${item.summary || ''}\n${tags.join(', ')}\n${item.note || ''}\n${(item.content_text || '').slice(0, 6000)}`);
      await db(token, `library_items?id=eq.${id}`, { method: 'PATCH', body: { embedding: toVector(vec) } });
      return res.status(200).json({ ok: true });
    } catch (e) {
      console.error('re-embed failed', id, e.message);
      return res.status(500).json({ ok: false, error: 'לא הצלחתי לעדכן את החיפוש החכם' });
    }
  }

  try {
    await db(token, `library_items?id=eq.${id}`, { method: 'PATCH', body: { ai_state: 'pending' } });

    // 1. מה שולחים למודל
    const { parts, pageText, pageTitle, source, social } = await readItem(token, item);

    // 2. נושאים קיימים, כדי שהנושאים יהיו עקביים
    const topicsRows = await db(token, 'library_items?select=topic&topic=not.is.null&limit=500');
    const topics = [...new Set(topicsRows.map((r) => r.topic))].slice(0, 40);

    // 3. הבקשה למודל. אם בתשובה השתרבבו אותיות בערבית או ברוסית, מבקשים פעם נוספת
    const FOREIGN = /[\u0600-\u06FF\u0400-\u04FF]/;
    const ask = () => gemini({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{
        role: 'user',
        parts: [
          ...parts,
          { text: `${source}\nנושאים קיימים בספרייה: ${topics.length ? topics.join(', ') : 'אין עדיין'}\nהחזר כותרת, תקציר, תגיות, נושא, content_read ו-skills.` },
        ],
      }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: SCHEMA,
        temperature: 0.2,
        mediaResolution: 'MEDIA_RESOLUTION_LOW',
      },
    });

    let raw = await ask();
    if (FOREIGN.test(raw)) raw = await ask();
    let parsed = null;
    try { parsed = validate(JSON.parse(raw)); } catch { parsed = null; }
    if (!parsed) throw new Error(`bad model output: ${raw.slice(0, 200)}`);

    // כשאין גישה לתוכן, לא מנחשים כותרת ונושא
    if (!parsed.content_read) {
      let host = '';
      try { host = new URL(item.url).hostname.replace(/^www\./, ''); } catch {}
      parsed.title = pageTitle || item.title && item.title !== item.url && item.title || host || parsed.title;
      parsed.topic = 'לא ממוין';
    }

    // 4. טביעת משמעות
    const title = parsed.title || item.title || item.url || '';
    const contentText = (pageText || parsed.summary).slice(0, 20000);
    let embedding = null;
    try {
      const vec = await embed(`title: ${title} | text: ${parsed.summary}\n${parsed.tags.join(', ')}\n${contentText.slice(0, 6000)}`);
      embedding = toVector(vec);
    } catch (e) {
      console.error('embedding failed', e.message);
    }

    // 5. שמירה. פוסט ברשת חברתית סוכם רק מהטקסט, בלי לצפות בסרטון, ולכן נשאר 'partial'
    const update = {
      title,
      summary: parsed.summary,
      tags: parsed.tags,
      topic: parsed.topic,
      content_text: contentText,
      ai_state: parsed.content_read && !social ? 'done' : 'partial',
      skills_scanned_at: new Date().toISOString(),
      ...(embedding ? { embedding } : {}),
    };
    await db(token, `library_items?id=eq.${id}`, { method: 'PATCH', body: update });

    // 6. סקילים של Claude שהוזכרו: שומרים, ובודקים כל אחד ברקע אחרי שהתשובה נשלחה
    let skillsFound = 0;
    // גם כשקראנו רק את הטקסט של פוסט (בלי הסרטון), סקילים שכתובים בטקסט נשמרים
    if (parsed.skills.length) {
      try {
        const toCheck = await saveSkills(token, id, parsed.skills);
        skillsFound = parsed.skills.length;
        if (toCheck.length) waitUntil((async () => { for (const sid of toCheck) await checkSkill(token, sid); })());
      } catch (e) {
        console.error('skills save failed', id, e.message);
      }
    }
    return res.status(200).json({ ok: true, ai_state: update.ai_state, skills: skillsFound });
  } catch (e) {
    console.error('process failed', id, e.message);
    try {
      await db(token, `library_items?id=eq.${id}`, { method: 'PATCH', body: { ai_state: 'failed' } });
    } catch {}
    return res.status(500).json({ ok: false, error: 'לא הצלחתי לסכם את הפריט. אפשר לנסות שוב.' });
  }
}
