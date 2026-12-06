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
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9"/></svg>',
};

export const KIND_ICON = { link: ICONS.link, youtube: ICONS.play, file: ICONS.doc };

// סוג הפריט לתצוגה ולסינון: סרטון, מסמך, תמונה או קישור
const VIDEO_LINK = /(instagram\.com\/(reel|reels|tv|p)\/|tiktok\.com\/|vimeo\.com\/\d|facebook\.com\/(watch|reel|.+\/videos\/)|fb\.watch\/)/i;
export function itemType(item) {
  const ft = item.file_type || '';
  if (item.kind === 'youtube' || ft.startsWith('video/') || (item.kind === 'link' && VIDEO_LINK.test(item.url || ''))) return 'video';
  if (item.kind === 'file' && ft.startsWith('image/')) return 'image';
  if (item.kind === 'file') return 'doc';
  return 'link';
}

export const TYPE_LABELS = { video: 'סרטונים', doc: 'מסמכים ומצגות', image: 'תמונות', link: 'קישורים' };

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

export function itemCard(item) {
  const summary = item.summary ? `<p class="summary">${esc(item.summary)}</p>` : '';
  return `
    <a class="card item-card" href="item.html?id=${encodeURIComponent(item.id)}">
      <span class="kind-icon" title="${TYPE_LABELS[itemType(item)]}">${kindIcon(item)}</span>
      <span class="item-body">
        <span class="item-title">${esc(item.title || item.url || 'פריט בלי כותרת')}</span>
        <span class="meta">נושא: ${esc(item.topic || 'עוד לא נקבע')}</span>
        ${summary}
        ${statusChip(item)}${aiBadge(item)}
      </span>
    </a>`;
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
