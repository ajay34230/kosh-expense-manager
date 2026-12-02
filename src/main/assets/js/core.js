'use strict';
/* ==========================================================================
   Kosh · core.js — small helpers shared by every other file.
   Load order (see index.html): core → store → schedule → motion → charts →
   forms → screens → app.  Plain scripts (no modules) so the Android WebView
   can load them straight from file:///android_asset.
   ========================================================================== */

const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Android bridge provided by Home.java; null when running in a desktop browser. */
const Device = window.Device || null;

/** Escape text before putting it into HTML. Use for every user-typed value. */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Amounts are stored as integer paise to avoid floating-point errors. */
const money = paise => '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const moneyShort = paise => {
  const r = Math.abs(paise / 100), sign = paise < 0 ? '−' : '';
  if (r >= 1e7) return sign + '₹' + +(r / 1e7).toFixed(2) + ' Cr';
  if (r >= 1e5) return sign + '₹' + +(r / 1e5).toFixed(2) + ' L';
  return sign + money(Math.abs(paise));
};

/* Dates are plain "YYYY-MM-DD" strings in local time; noon avoids DST edges. */
const iso = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
const today = () => iso(new Date());
const asDate = s => new Date(s + 'T12:00');
const fmtDate  = s => asDate(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtShort = s => asDate(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const addDays = (s, n) => { const d = asDate(s); d.setDate(d.getDate() + n); return iso(d); };
const relDay = s => {
  const diff = Math.round((asDate(s) - asDate(today())) / 864e5);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  if (diff > 1 && diff < 7) return 'In ' + diff + ' days';
  return asDate(s).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
};

const uid = () => crypto.getRandomValues(new Uint32Array(4)).join('-');
const sum = (xs, fn) => xs.reduce((n, x) => n + fn(x), 0);
const clone = o => JSON.parse(JSON.stringify(o));

/** Total amount per key, biggest first: [[key, paise], …] */
function groupTotals(xs, keyFn) {
  const m = new Map();
  for (const e of xs) { const k = keyFn(e) || 'Unspecified'; m.set(k, (m.get(k) || 0) + e.p); }
  return [...m].sort((a, b) => b[1] - a[1]);
}

/* --------------------------------------------------------------------------
   Icons — one stroke-icon set, 24×24, drawn with currentColor.
   Usage: icon('home')  →  '<svg class="i">…</svg>'
   -------------------------------------------------------------------------- */
const ICONS = {
  home:     'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  ledger:   'M6 3h12a1 1 0 0 1 1 1v17l-3-2-4 2-4-2-3 2V4a1 1 0 0 1 1-1zM9 8h6M9 12h4',
  chart:    'M4 20V11M10 20V5M16 20v-6M22 20H2',
  calendar: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 3v4M16 3v4M4 10h16',
  more:     'M5 12h.01M12 12h.01M19 12h.01',
  plus:     'M12 5v14M5 12h14',
  close:    'M6 6l12 12M18 6 6 18',
  search:   'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3',
  left:     'M15 18l-6-6 6-6',
  right:    'M9 18l6-6-6-6',
  check:    'M5 12.5l4.5 4.5L19 7',
  bag:      'M6 8h12l-1 12H7zM9 8V6a3 3 0 0 1 6 0v2',
  card:     'M3 6h18v12H3zM3 10h18M7 15h3',
  arrowIn:  'M12 4v13M6 11l6 6 6-6M5 20h14',
  arrowOut: 'M12 20V7M6 13l6-6 6 6M5 4h14',
  wallet:   'M4 7h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4 7l11-3v3M16 13h.01',
  hand:     'M7 11V6a1.5 1.5 0 0 1 3 0v4M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M16 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-2.7L3.5 14a1.5 1.5 0 0 1 2.5-1.6L7 14',
  swap:     'M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7',
  growth:   'M3 17l6-6 4 4 8-8M15 7h6v6',
  bell:     'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4',
  target:   'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  upload:   'M12 20V9M7 14l5-5 5 5M5 4h14',
  printer:  'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  moon:     'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  trash:    'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  edit:     'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  shield:   'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  sparkle:  'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6',
  filter:   'M4 5h16l-6 8v6l-4-2v-4z',
  gear:     'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  gift:     'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1.5-3-5-3.5-5-1.2C7 7 9 7 12 7zM12 7c1.5-3 5-3.5 5-1.2C17 7 15 7 12 7z',
  cloud:    'M7 18a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.5 1.5A3.75 3.75 0 0 1 17.5 18zM12 15v-4M10 13l2-2 2 2',
  piggy:    'M5 11a7 6 0 0 1 12-2h2l1 3-2 1v3l-2 1v2h-3v-2H9v2H6v-3a6 6 0 0 1-1-5zM14 9h.01M3 10c0 1 1 2 2 2',
};
const icon = (name, cls = '') => '<svg class="i ' + cls + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICONS[name] + '"/></svg>';
