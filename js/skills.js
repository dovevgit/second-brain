// כלים משותפים לסקילים: תוויות, תגית סוג, וקובץ ZIP להעלאה ל-Claude
import { esc } from './common.js';

export const KIND = {
  official: { icon: '🟢', label: 'סקיל רשמי של Anthropic' },
  capability: { icon: '🟡', label: 'Claude כבר עושה את זה' },
  custom: { icon: '🔵', label: 'סקיל אישי, אפשר לבנות דומה' },
  unknown: { icon: '❔', label: 'לא ברור מה הוא עושה' },
};

export function kindBadge(kind) {
  const k = KIND[kind] || KIND.unknown;
  return `<span class="badge kind-${esc(kind)}">${k.icon} ${esc(k.label)}</span>`;
}

// שם התיקייה של הסקיל: לפי name בטיוטה, ואם אין אז לפי שם הסקיל
export function slug(name, md = '') {
  const fromMd = (md.match(/^name:\s*["']?([^"'\n]+)/m) || [])[1] || '';
  const s = (fromMd || name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
  return s || 'my-skill';
}

// ---- ZIP פשוט, בלי דחיסה: תיקייה אחת עם SKILL.md ----
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (bytes) => {
  let c = 0xFFFFFFFF;
  for (const b of bytes) c = CRC[(c ^ b) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
};

// ZIP של תיקייה: files = [{ path, bytes }], כל קובץ בתוך התיקייה folder
export function zipFolder(folder, files) {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const path = enc.encode(`${folder}/${f.path}`);
    const data = f.bytes;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // שמות ב-UTF-8
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, path.length, true);
    parts.push(local, path, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true);
    c.setUint32(24, data.length, true);
    c.setUint16(28, path.length, true);
    c.setUint32(42, offset, true);
    central.push(c, path);
    offset += 30 + path.length + data.length;
  }
  const centralSize = central.reduce((n, p) => n + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}

export function skillZip(name, md) {
  return zipFolder(slug(name, md), [{ path: 'SKILL.md', bytes: new TextEncoder().encode(md) }]);
}

export const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export const INSTALL_STEPS = 'ב-claude.ai (במחשב): Customize ← Skills ← כפתור + ← Create skill ← Upload a skill ← בחר את קובץ ה-ZIP.';

export const VERDICT = {
  safe: { icon: '🟢', label: 'נראה בטוח', cls: 'ok' },
  caution: { icon: '🟡', label: 'דורש תשומת לב', cls: 'warn' },
  danger: { icon: '🔴', label: 'חשוד, לא להתקין', cls: 'bad' },
};
