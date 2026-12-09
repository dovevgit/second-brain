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

export function skillZip(name, md) {
  const folder = slug(name, md);
  const enc = new TextEncoder();
  const path = enc.encode(`${folder}/SKILL.md`);
  const data = enc.encode(md);
  const crc = crc32(data);
  const local = new DataView(new ArrayBuffer(30));
  local.setUint32(0, 0x04034b50, true);
  local.setUint16(4, 20, true);
  local.setUint16(6, 0x0800, true); // שמות ב-UTF-8
  local.setUint32(14, crc, true);
  local.setUint32(18, data.length, true);
  local.setUint32(22, data.length, true);
  local.setUint16(26, path.length, true);
  const central = new DataView(new ArrayBuffer(46));
  central.setUint32(0, 0x02014b50, true);
  central.setUint16(4, 20, true);
  central.setUint16(6, 20, true);
  central.setUint16(8, 0x0800, true);
  central.setUint32(16, crc, true);
  central.setUint32(20, data.length, true);
  central.setUint32(24, data.length, true);
  central.setUint16(28, path.length, true);
  const localSize = 30 + path.length + data.length;
  const centralSize = 46 + path.length;
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, 1, true);
  end.setUint16(10, 1, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, localSize, true);
  return new Blob([local, path, data, central, path, end], { type: 'application/zip' });
}
