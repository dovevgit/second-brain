// סקילים של Claude שהוזכרו בחומרים: זיהוי, שמירה ובדיקה.
import { db, gemini } from './_lib.js';

// ההוראה שמתווספת לסיכום הרגיל, כדי שהזיהוי לא יעלה קריאה נוספת למודל
export const SKILLS_INSTRUCTION = `
סקילים (skills): רשום כל סקיל של Claude (Claude Skills / Agent Skills, כלומר תיקייה עם קובץ SKILL.md, כולל סקילים של Claude Code) שמוזכר בחומר בשם או מוצג בו.
- רק סקילים של Claude. לא אפליקציות, לא מחברים (Connectors / MCP) ולא כלים כלליים, אלא אם הדובר קורא להם במפורש "סקיל".
- name: שם הסקיל כפי שנאמר, בלי לוכסן בהתחלה.
- what_it_does: בעברית, מה הדובר אומר שהסקיל עושה.
- what_shown: בעברית, מה הדובר הראה או הדגים, איך השתמש בסקיל ומה יצא ממנו. אם לא הדגים, כתוב "לא הודגם".
- confidence: clear אם הדובר הסביר מה הסקיל עושה, guess אם רק הזכיר את השם.
- אל תמציא סקילים. אם לא הוזכר אף סקיל, החזר מערך ריק.`;

export const SKILLS_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      name: { type: 'STRING' },
      what_it_does: { type: 'STRING' },
      what_shown: { type: 'STRING' },
      confidence: { type: 'STRING', enum: ['clear', 'guess'] },
    },
    required: ['name', 'what_it_does', 'what_shown', 'confidence'],
  },
};

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function cleanSkills(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const s of list) {
    if (!s || typeof s !== 'object') continue;
    const name = str(s.name, 120).replace(/^\/+/, '').trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({
      name,
      what_it_does: str(s.what_it_does, 3000),
      what_shown: str(s.what_shown, 3000),
      confidence: s.confidence === 'clear' ? 'clear' : 'guess',
    });
  }
  return out.slice(0, 15);
}

// שומר את הסקילים ואת הקשר לפריט. מחזיר את המזהים של סקילים שעוד צריך לבדוק.
export async function saveSkills(token, itemId, skills) {
  const existing = await db(token, 'skills?select=id,name,check_state,confidence,what_it_does');
  const byName = new Map(existing.map((s) => [s.name.toLowerCase(), s]));
  const toCheck = [];
  for (const s of skills) {
    let row = byName.get(s.name.toLowerCase());
    if (!row) {
      try {
        [row] = await db(token, 'skills', {
          method: 'POST',
          prefer: 'return=representation',
          body: { name: s.name, what_it_does: s.what_it_does, confidence: s.confidence },
        });
      } catch (e) {
        // אם פריט אחר שמר את אותו סקיל באותו רגע, לוקחים את הקיים
        if (!String(e.message).includes(' 409:')) throw e;
        const all = await db(token, 'skills?select=id,name,check_state,confidence,what_it_does');
        row = all.find((r) => r.name.toLowerCase() === s.name.toLowerCase());
        if (!row) throw e;
      }
      byName.set(s.name.toLowerCase(), row);
    } else if (row.confidence === 'guess' && s.confidence === 'clear') {
      // סרטון חדש שמסביר טוב יותר סקיל שכבר הכרנו: מעדכנים ובודקים שוב
      await db(token, `skills?id=eq.${row.id}`, {
        method: 'PATCH',
        body: { what_it_does: s.what_it_does, confidence: 'clear', check_state: 'pending' },
      });
      row.check_state = 'pending';
    }
    await db(token, 'skill_mentions', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: { skill_id: row.id, item_id: itemId, what_shown: s.what_shown },
    });
    if (row.check_state !== 'done' && !toCheck.includes(row.id)) toCheck.push(row.id);
  }
  return toCheck;
}

// ---------- הבדיקה ----------

export const USER_CONTEXT = process.env.SKILLS_USER_CONTEXT
  || 'המשתמש לומד להיות מיישם AI בארגונים, בונה אפליקציות ואתרים בעזרת Claude (עם Vercel, Supabase ו-GitHub) בלי ניסיון בתכנות, ועובד גם בהפקת וידאו ותוכן. הוא משתמש ב-claude.ai, באפליקציה בטלפון וב-Claude Code.';

const CHECK_SYSTEM = `אתה בודק סקילים של Claude (Claude Skills / Agent Skills) בשביל משתמש שראה אותם בסרטון.
סקיל הוא תיקייה עם קובץ SKILL.md: הוראות ש-Claude טוענת כשהן רלוונטיות למשימה.
חפש ברשת (Google Search) לפני שאתה עונה: במאגר הרשמי github.com/anthropics/skills, בתיעוד של Anthropic (docs.claude.com, support.claude.com), וב-GitHub של היוצר או של אחרים.
סקילים רשמיים שידועים לנו (הרשימה עלולה להיות חלקית או ישנה, תמיד תבדוק): docx, pptx, xlsx, pdf, skill-creator, frontend-design, canvas-design, algorithmic-art, brand-guidelines, internal-comms, mcp-builder, webapp-testing, slack-gif-creator, theme-factory, web-artifacts-builder, doc-coauthoring.

סווג את הסקיל לאחד מארבעה סוגים (kind):
- official: סקיל רשמי של Anthropic. כתוב שהוא כבר זמין ב-Claude, ואיפה מפעילים אותו.
- capability: אין צורך בסקיל, כי Claude כבר עושה את זה בעצמה או עם כלי ומחבר קיימים. הסבר איך לבקש את זה מ-Claude.
- custom: סקיל שהיוצר או אדם אחר כתב. אם מצאת אותו ברשת, צרף קישור והסבר איך מתקינים. אם לא, הסבר שאפשר לבנות דומה.
- unknown: אין מספיק מידע כדי לדעת מה הסקיל עושה.

כללים מחייבים:
1. כתוב בעברית פשוטה וברורה. מונחים טכניים ושמות של כלים כתוב באנגלית, ואפשר להוסיף הסבר קצר בעברית.
2. אל תמציא. source_url רק אם מצאת את הדף בחיפוש, אחרת מחרוזת ריקה. אם רק השם הוזכר בסרטון ולא מצאת מקור, אמור את זה במפורש.
3. explanation: 3 עד 6 משפטים: מה הסקיל עושה בפועל, והאם Claude מכירה אותו.
4. how_it_helps: 2 עד 4 משפטים על התועלת הממשית למשתמש הזה, לפי מה שהוא עושה. אם הסקיל לא רלוונטי לו, אמור את זה.
5. how_to_get: צעדים קצרים איך להשיג ולהפעיל: ב-claude.ai (Customize ← Skills ← + ← Create skill ← Upload a skill, עם קובץ ZIP), או ב-Claude Code (תיקייה ‎~/.claude/skills או דרך Plugin). אם הסקיל כולל סקריפטים שמריצים קוד, הוסף אזהרה לבדוק אותם לפני התקנה.
6. draft_skill_md: רק ל-custom שלא נמצא לו מקור, או ל-unknown שיש עליו מספיק פרטים מהסרטון: טיוטת SKILL.md מלאה באנגלית, שמתחילה ב-frontmatter עם name ו-description, ואחריה הוראות ברורות לפי מה שהוצג בסרטון. אחרת, מחרוזת ריקה.
7. confidence: clear אם מצאת מקור או שהסרטון הסביר היטב, guess אם ההסבר הוא ניחוש מושכל.`;

const CHECK_SCHEMA = {
  type: 'OBJECT',
  properties: {
    kind: { type: 'STRING', enum: ['official', 'capability', 'custom', 'unknown'] },
    explanation: { type: 'STRING' },
    how_it_helps: { type: 'STRING' },
    how_to_get: { type: 'STRING' },
    source_url: { type: 'STRING' },
    draft_skill_md: { type: 'STRING' },
    confidence: { type: 'STRING', enum: ['clear', 'guess'] },
  },
  required: ['kind', 'explanation', 'how_it_helps', 'how_to_get', 'source_url', 'draft_skill_md', 'confidence'],
};

const FOREIGN = /[؀-ۿЀ-ӿ]/;

function parseJson(raw) {
  try { return JSON.parse(raw); } catch {}
  const m = raw.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch {} }
  return null;
}

// קישור נשמר רק אם הדף באמת קיים
async function urlExists(url) {
  if (!/^https:\/\/[^\s]+$/i.test(url)) return false;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(url, { method: 'GET', redirect: 'follow', signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SecondBrainBot/1.0)' } });
    return r.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

export async function checkSkill(token, skillId) {
  try {
    const [skill] = await db(token, `skills?id=eq.${skillId}&select=*`);
    if (!skill) return { ok: false, error: 'not found' };
    await db(token, `skills?id=eq.${skillId}`, { method: 'PATCH', body: { check_state: 'pending' } });
    const mentions = await db(token, `skill_mentions?skill_id=eq.${skillId}&select=what_shown,library_items(title,url)&limit=5`);
    const seen = mentions.map((m) => `- ${m.library_items?.title || m.library_items?.url || 'פריט'}: ${m.what_shown || 'לא הודגם'}`).join('\n');

    const prompt = `שם הסקיל: ${skill.name}
מה נאמר עליו בסרטון: ${skill.what_it_does || 'רק השם הוזכר'}
מה הוצג בסרטונים:
${seen || '- לא ידוע'}

על המשתמש: ${USER_CONTEXT}

בדוק את הסקיל והחזר JSON עם השדות kind, explanation, how_it_helps, how_to_get, source_url, draft_skill_md, confidence.`;

    const base = {
      systemInstruction: { parts: [{ text: CHECK_SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      tools: [{ google_search: {} }],
    };
    const ask = async () => {
      try {
        return await gemini({ ...base, generationConfig: { responseMimeType: 'application/json', responseSchema: CHECK_SCHEMA, temperature: 0.2 } });
      } catch (e) {
        // אם המודל לא תומך בחיפוש יחד עם JSON מובנה, מבקשים JSON בטקסט
        if (!/gemini 400/.test(e.message)) throw e;
        return gemini({ ...base, generationConfig: { temperature: 0.2 } });
      }
    };

    let raw = await ask();
    if (FOREIGN.test(raw)) raw = await ask();
    const o = parseJson(raw);
    const kinds = ['official', 'capability', 'custom', 'unknown'];
    if (!o || !kinds.includes(o.kind) || !str(o.explanation, 10)) throw new Error(`bad check output: ${raw.slice(0, 200)}`);

    let sourceUrl = str(o.source_url, 1000);
    if (sourceUrl && !(await urlExists(sourceUrl))) sourceUrl = '';
    const draft = str(o.draft_skill_md, 20000);

    await db(token, `skills?id=eq.${skillId}`, {
      method: 'PATCH',
      body: {
        kind: o.kind,
        explanation: str(o.explanation, 6000),
        how_it_helps: str(o.how_it_helps, 3000),
        how_to_get: str(o.how_to_get, 3000),
        source_url: sourceUrl || null,
        draft_skill_md: draft.startsWith('---') ? draft : null,
        confidence: o.confidence === 'clear' ? 'clear' : skill.confidence,
        check_state: 'done',
      },
    });
    return { ok: true };
  } catch (e) {
    console.error('skill check failed', skillId, e.message);
    try { await db(token, `skills?id=eq.${skillId}`, { method: 'PATCH', body: { check_state: 'failed' } }); } catch {}
    return { ok: false, error: e.message };
  }
}
