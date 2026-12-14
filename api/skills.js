// סקילים של Claude:
// mode 'check' + skill_id: בדיקה (או בדיקה חוזרת) של סקיל אחד
// mode 'scan' + id: חיפוש סקילים בפריט שנשמר לפני שהיכולת הזו נוספה
// mode 'vet' + skill_id (+ url): בדיקת אבטחה וכדאיות של הקוד ב-GitHub, לפני התקנה
import { setCors, getToken, getUser, db, gemini, readItem } from './_lib.js';
import { waitUntil } from '@vercel/functions';
import { SKILLS_INSTRUCTION, SKILLS_SCHEMA, cleanSkills, saveSkills, checkSkill, USER_CONTEXT } from './_skills.js';
import { vetSkill, parseGithub } from './_vet.js';

const VET_ERRORS = {
  bad_url: 'צריך קישור ל-GitHub (github.com). קישור לאתר אחר אי אפשר לבדוק.',
  not_found: 'לא מצאתי את המאגר ב-GitHub. אולי הוא פרטי או שהקישור לא נכון.',
  too_big: 'המאגר גדול מדי לבדיקה. נסה קישור לתיקייה של הסקיל עצמו.',
  no_skill: 'לא מצאתי קובץ SKILL.md במאגר הזה, ולכן זה לא סקיל של Claude.',
};

export const config = { maxDuration: 300 };

const UUID = /^[0-9a-f-]{36}$/i;

export default async function handler(req, res) {
  setCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'שיטה לא נתמכת' });

  const token = getToken(req);
  const user = await getUser(token);
  if (!user) return res.status(401).json({ ok: false, error: 'צריך להתחבר כדי להשתמש במערכת' });

  const mode = req.body?.mode;

  if (mode === 'check') {
    const skillId = typeof req.body?.skill_id === 'string' ? req.body.skill_id : '';
    if (!UUID.test(skillId)) return res.status(400).json({ ok: false, error: 'מזהה סקיל לא תקין' });
    const r = await checkSkill(token, skillId);
    return res.status(r.ok ? 200 : 500).json(r.ok ? { ok: true } : { ok: false, error: 'הבדיקה נכשלה. אפשר לנסות שוב.' });
  }

  if (mode === 'scan') {
    const id = typeof req.body?.id === 'string' ? req.body.id : '';
    if (!UUID.test(id)) return res.status(400).json({ ok: false, error: 'מזהה פריט לא תקין' });
    try {
      const [item] = await db(token, `library_items?id=eq.${id}&select=*`);
      if (!item) return res.status(404).json({ ok: false, error: 'הפריט לא נמצא' });
      const { parts, source } = await readItem(token, item);
      const raw = await gemini({
        systemInstruction: { parts: [{ text: `אתה מזהה סקילים של Claude שמוזכרים בחומר לימוד. כתוב בעברית.\n${SKILLS_INSTRUCTION}` }] },
        contents: [{ role: 'user', parts: [...parts, { text: `${source}\nהחזר JSON עם השדה skills.` }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: { type: 'OBJECT', properties: { skills: SKILLS_SCHEMA }, required: ['skills'] },
          temperature: 0.2,
          mediaResolution: 'MEDIA_RESOLUTION_LOW',
        },
      });
      let skills = [];
      try { skills = cleanSkills(JSON.parse(raw).skills); } catch { skills = []; }
      // מסמנים שהפריט נבדק, גם אם לא נמצא בו אף סקיל
      await db(token, `library_items?id=eq.${id}`, { method: 'PATCH', body: { skills_scanned_at: new Date().toISOString() } });
      if (!skills.length) return res.status(200).json({ ok: true, skills: 0 });
      const toCheck = await saveSkills(token, id, skills);
      waitUntil((async () => { for (const sid of toCheck) await checkSkill(token, sid); })());
      return res.status(200).json({ ok: true, skills: skills.length });
    } catch (e) {
      console.error('skills scan failed', id, e.message);
      return res.status(500).json({ ok: false, error: 'לא הצלחתי לחפש סקילים בפריט. אפשר לנסות שוב.' });
    }
  }

  if (mode === 'vet') {
    const skillId = typeof req.body?.skill_id === 'string' ? req.body.skill_id : '';
    if (!UUID.test(skillId)) return res.status(400).json({ ok: false, error: 'מזהה סקיל לא תקין' });
    let skill;
    try {
      [skill] = await db(token, `skills?id=eq.${skillId}&select=id,name,kind,what_it_does,source_url`);
    } catch (e) {
      console.error(e);
    }
    if (!skill) return res.status(404).json({ ok: false, error: 'הסקיל לא נמצא' });
    const url = (typeof req.body?.url === 'string' && req.body.url.trim()) || skill.source_url || '';
    if (!url) return res.status(400).json({ ok: false, error: 'אין קישור ל-GitHub. הדבק קישור למאגר של הסקיל.' });
    if (!parseGithub(url)) return res.status(400).json({ ok: false, error: VET_ERRORS.bad_url });
    try {
      await db(token, `skills?id=eq.${skillId}`, { method: 'PATCH', body: { vet_state: 'pending' } });
      const r = await vetSkill(token, skill, url, USER_CONTEXT);
      return res.status(200).json({ ok: true, ...r });
    } catch (e) {
      console.error('vet failed', skillId, e.message);
      try { await db(token, `skills?id=eq.${skillId}`, { method: 'PATCH', body: { vet_state: 'failed' } }); } catch {}
      return res.status(VET_ERRORS[e.message] ? 400 : 500).json({ ok: false, error: VET_ERRORS[e.message] || 'הבדיקה נכשלה. אפשר לנסות שוב.' });
    }
  }

  return res.status(400).json({ ok: false, error: 'פעולה לא מוכרת' });
}
