import { supabase, callApi } from './supabase.js';

export const $ = (id) => document.getElementById(id);

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// סמלים בקו דק
export const ICONS = {
  home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  save: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1"/><path d="M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M10 8.5l6 3.5-6 3.5z"/></svg>',
  doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>',
  open: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>',
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/></svg>',
  folder: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/></svg>',
  download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  image: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/></svg>',
  arrowBack: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
  clip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11l-8 8a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8"/></svg>',
  gears: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="10" r="3"/><path d="M9 4v2M9 14v2M3 10h2M13 10h2M4.8 5.8l1.4 1.4M11.8 12.8l1.4 1.4M4.8 14.2l1.4-1.4M11.8 7.2l1.4-1.4"/><circle cx="17" cy="17" r="2"/><path d="M17 13.5v1.5M17 19v1.5M13.5 17H15M19 17h1.5"/></svg>',
  sparkle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/></svg>',
  pen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/></svg>',
  layout: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/></svg>',
  code: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/></svg>',
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg>',
  robot: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9 16h6M2 13h3M19 13h3"/></svg>',
  book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5z"/><path d="M12 6v13"/></svg>',
  news: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h13v14a1 1 0 0 0 1 1H6a2 2 0 0 1-2-2z"/><path d="M17 9h3v9a2 2 0 0 1-2 2"/><path d="M7 9h7M7 12h7M7 15h4"/></svg>',
  puzzle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4a2 2 0 0 1 4 0v2h4v4h-2a2 2 0 0 0 0 4h2v4h-4v-2a2 2 0 0 0-4 0v2H6v-4h2a2 2 0 0 0 0-4H6V6h4z"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9"/></svg>',
};

export const KIND_ICON = { link: ICONS.link, youtube: ICONS.play, file: ICONS.doc };

// סוג הפריט לתצוגה ולסינון: סרטון, מסמך, תמונה או קישור
const VIDEO_LINK = /(instagram\.com\/(reel|reels|tv|p|share)\/|tiktok\.com\/|vimeo\.com\/\d|facebook\.com\/(watch|reel|share\/r|.+\/videos\/)|fb\.watch\/)/i;
export function itemType(item) {
  const ft = item.file_type || '';
  if (item.kind === 'youtube' || ft.startsWith('video/') || (item.kind === 'link' && VIDEO_LINK.test(item.url || ''))) return 'video';
  if (item.kind === 'file' && ft.startsWith('image/')) return 'image';
  if (item.kind === 'file') return 'doc';
  return 'link';
}

// צבע וסמל לכל נושא, כמו בהדמיות המסכים
const TOPIC_STYLES = [
  [/פרומפט/, 'pen', 'teal'],
  [/כלי AI|מודל|LLM/, 'sparkle', 'orange'],
  [/תוכן|מדיה|תמונ|וידאו/, 'image', 'sand'],
  [/אפיון|עיצוב|UX|UI/, 'layout', 'teal'],
  [/פיתוח|Vibe|קוד|Git/, 'code', 'sand'],
  [/סייבר|נגישות|אבטח/, 'shield', 'orange'],
  [/סוכנ/, 'robot', 'teal'],
  [/אוטומצ/, 'gears', 'teal'],
];
export function topicStyle(topic) {
  for (const [re, icon, color] of TOPIC_STYLES) if (re.test(topic || '')) return { icon: ICONS[icon], color };
  return { icon: ICONS.book, color: 'sand' };
}

export const TYPE_LABELS = { video: 'סרטונים', doc: 'מסמכים ומצגות', image: 'תמונות', link: 'קישורים' };

// בכרטיס: סרטון מקבל נגן, וכל השאר את הסמל של הנושא שלו
function cardIcon(item) {
  return itemType(item) === 'video' ? ICONS.play : item.topic ? topicStyle(item.topic).icon : kindIcon(item);
}
function cardColor(item) {
  return itemType(item) === 'video' ? 'orange' : topicStyle(item.topic).color;
}

export function kindIcon(item) {
  return { video: ICONS.play, doc: ICONS.doc, image: ICONS.image, link: ICONS.link }[itemType(item)];
}

// בדיקת כניסה בכל מסך. בלי כניסה עוברים למסך הכניסה
export async function requireAuth() {
  const { data } = await supabase.auth.getSession();
  if (!data.session) {
    location.replace('login.html');
    return null;
  }
  return data.session.user;
}

export function renderNav(active) {
  const items = [
    { id: 'home', href: 'index.html', label: 'בית', icon: ICONS.home },
    { id: 'save', href: 'save.html', label: 'שמירה', icon: ICONS.save },
    { id: 'topics', href: 'topics.html', label: 'נושאים', icon: ICONS.folder },
    { id: 'chat', href: 'chat.html', label: "צ'אט", icon: ICONS.chat },
    { id: 'news', href: 'news.html', label: 'חדשות', icon: ICONS.news },
    { id: 'skills', href: 'skills.html', label: 'סקילים', icon: ICONS.puzzle },
  ];
  const nav = document.createElement('nav');
  nav.className = 'bottom-nav';
  nav.setAttribute('aria-label', 'ניווט ראשי');
  nav.innerHTML = items
    .map((i) => `<a href="${i.href}" class="${i.id === active ? 'active' : ''}" ${i.id === active ? 'aria-current="page"' : ''}>${i.icon}<span>${i.label}</span></a>`)
    .join('');
  document.body.appendChild(nav);
}

export function formatDate(iso) {
  return new Date(iso).toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// מפעיל את עיבוד ה-AI ולא מחכה לתשובה
export function startProcessing(id) {
  return callApi('/api/process', { id }, { keepalive: true }).catch(() => ({ ok: false }));
}

// פריט שתקוע במצב "מעבד" יותר מ-3 דקות כנראה לא עובד
export const isStuck = (item) => item.ai_state === 'pending' && Date.now() - new Date(item.updated_at || item.created_at) > 3 * 60 * 1000;

const STATUS_LABEL = { to_read: '📖 לקרוא', read: '✓ קראתי', important: '★ חשוב' };
export function statusChip(item) {
  return item.status ? `<span class="badge status-${item.status}">${STATUS_LABEL[item.status]}</span>` : '';
}

export function aiBadge(item) {
  if (item.ai_state === 'pending') return `<span class="badge">${ICONS.clock}<span>מעבד...</span></span>`;
  if (item.ai_state === 'failed') return '<span class="badge error">⚠ לא עובד</span>';
  return '';
}

// כפתור "אהבתי" (לב): מסמן פריט כדי לזכור לחזור אליו, ולחיצה נוספת מבטלת
export function favButton(item) {
  const on = !!item.favorite;
  return `<button type="button" class="fav-btn${on ? ' on' : ''}" data-fav="${esc(item.id)}" aria-pressed="${on}" aria-label="${on ? 'ביטול אהבתי' : 'אהבתי'}" title="${on ? 'ביטול אהבתי' : 'אהבתי'}">${on ? '♥' : '♡'}</button>`;
}

export function setFavLook(btn, on) {
  btn.classList.toggle('on', on);
  btn.setAttribute('aria-pressed', String(on));
  btn.setAttribute('aria-label', on ? 'ביטול אהבתי' : 'אהבתי');
  btn.title = on ? 'ביטול אהבתי' : 'אהבתי';
  btn.textContent = on ? '♥' : '♡';
}

// מחבר את כל כפתורי הלב בתוך אזור מסוים. onChange נקרא אחרי שמירה מוצלחת.
export function bindFavButtons(container, supabase, onChange) {
  container.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-fav]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    if (btn.disabled) return;
    const on = btn.getAttribute('aria-pressed') !== 'true';
    setFavLook(btn, on);
    btn.disabled = true;
    const { error } = await supabase.from('library_items').update({ favorite: on }).eq('id', btn.dataset.fav);
    btn.disabled = false;
    if (error) { setFavLook(btn, !on); alertFav(); return; }
    onChange?.(btn.dataset.fav, on);
  });
}

function alertFav() {
  let t = document.getElementById('fav-toast');
  if (!t) { t = document.createElement('p'); t.id = 'fav-toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = '⚠ לא הצלחתי לשמור את הסימון. נסה שוב.';
  t.hidden = false;
  setTimeout(() => { t.hidden = true; }, 3000);
}

export function itemCard(item) {
  const summary = item.summary ? `<p class="summary">${esc(item.summary)}</p>` : '';
  return `
    <div class="item-wrap">
    ${favButton(item)}
    <a class="card item-card" href="item.html?id=${encodeURIComponent(item.id)}">
      <span class="kind-icon ${cardColor(item)}" title="${TYPE_LABELS[itemType(item)]}">${cardIcon(item)}</span>
      <span class="item-body">
        <span class="item-title">${esc(item.title || item.url || 'פריט בלי כותרת')}</span>
        <span class="meta">נושא: ${esc(item.topic || 'עוד לא נקבע')}</span>
        ${summary}
        ${statusChip(item)}${aiBadge(item)}
      </span>
    </a>
    </div>`;
}

// הודעה כשאין חיבור לאינטרנט
export function watchOnline(el) {
  const update = () => {
    el.hidden = navigator.onLine;
  };
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  update();
}

export function registerSW() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

// חזרה אחורה (חץ החזרה או כפתור החזרה של הטלפון) מחזירה דף שמור בזיכרון עם נתונים ישנים.
// במקרה כזה טוענים את הדף מחדש, כדי שהרשימה תציג את הכותרות והתקצירים העדכניים.
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

// ---- סימון "אין סקיל" ----
// סרטון ברשת חברתית שלא הייתה אליו גישה (רק הכותרת נקראה): אי אפשר לדעת אילו סקילים הוצגו בו
const SOCIAL = /^https?:\/\/([^/]+\.)?(instagram\.com|tiktok\.com|facebook\.com|fb\.watch)\//i;
export const skillsBlocked = (item) => item.kind === 'link' && itemType(item) === 'video' && SOCIAL.test(item.url || '');

export const NO_SKILL_BOX = '<span class="no-skill-box">⬇ אין סקיל: צריך להוריד את הסרטון</span>';

// אחרי שהרשימה מוצגת: מוסיף מלבן "אין סקיל" לפריטים חסומים שלא נמצא בהם אף סקיל
export async function markNoSkills(container, items) {
  const blocked = (items || []).filter(skillsBlocked);
  if (!blocked.length) return;
  const ids = blocked.map((it) => it.id);
  const { data, error } = await supabase.from('skill_mentions').select('item_id').in('item_id', ids);
  if (error) return;
  const has = new Set((data || []).map((m) => m.item_id));
  ids.filter((id) => !has.has(id)).forEach((id) => {
    const card = container.querySelector(`[data-fav="${CSS.escape(id)}"]`)?.closest('.item-wrap')?.querySelector('.item-body');
    if (card && !card.querySelector('.no-skill-box')) card.insertAdjacentHTML('beforeend', NO_SKILL_BOX);
  });
}

// ---- מצב תצוגה: אוטומטי (לפי הטלפון), בהיר או כהה. נשמר במכשיר הזה ----
const THEMES = [
  { id: 'auto', label: '🌓 אוטומטי' },
  { id: 'light', label: '☀️ בהיר' },
  { id: 'dark', label: '🌙 כהה' },
];
function currentTheme() { try { return localStorage.getItem('theme') || 'auto'; } catch { return 'auto'; } }
export function applyTheme(id) {
  const root = document.documentElement;
  if (id === 'light' || id === 'dark') root.dataset.theme = id; else delete root.dataset.theme;
  try { id === 'auto' ? localStorage.removeItem('theme') : localStorage.setItem('theme', id); } catch {}
  // צבע הפס העליון של הטלפון
  const dark = id === 'dark' || (id === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = dark ? '#11141D' : '#1F7479'; });
}
export function themeButton(container) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'theme-btn';
  const show = () => {
    const t = THEMES.find((x) => x.id === currentTheme()) || THEMES[0];
    btn.textContent = t.label;
    btn.setAttribute('aria-label', `מצב תצוגה: ${t.label.slice(2).trim()}. לחיצה מחליפה`);
  };
  btn.addEventListener('click', () => {
    const i = THEMES.findIndex((x) => x.id === currentTheme());
    applyTheme(THEMES[(i + 1) % THEMES.length].id);
    show();
  });
  applyTheme(currentTheme());
  show();
  container.prepend(btn);
}

