'use strict';
/* ==========================================================================
   Kosh · store.js — the data model, saving/loading, and money maths.
   Nothing in here touches the screen.

   Saved shape (version 2):
   {
     v: 2,
     entries: [{ id, kind, p (paise), date, item?, shop?, platform?, channel?,
                 who?, category?, food?, fast?, loan?, due?, source?, note?,
                 rule?, ruleDue? }],
     rules:   [{ id, title, date, every: 'week'|'month'|'year', count, end,
                 lead, time, skip: [dates], paid: [dates],
                 kind?, p?, category?, loan? }],
     budgets: { [category]: paise per month },
     settings:{ theme: 'auto'|'light'|'dark',
                backupEvery: 'off'|'daily'|'weekly', backupKeep: number,
                lastBackup / backupFrom: epoch ms }   (Bell.java reads these)
   }
   Version-1 backups (from Kosh 0.1) are upgraded automatically.
   ========================================================================== */

const KINDS = ['Expense', 'Card purchase', 'Income', 'Opening cash', 'Lend', 'Borrow',
               'Repayment received', 'Repayment paid', 'Card bill payment', 'SIP contribution', 'Money given', 'Investment'];

/** How each entry type looks and behaves. tone → tile colour, icon → glyph. */
/** Entry types grouped for the picker in the entry form. */
const KIND_GROUPS = [
  ['Spending',        ['Expense', 'Card purchase', 'Money given']],
  ['Money in',        ['Income', 'Opening cash', 'Repayment received']],
  ['Loans',           ['Lend', 'Borrow', 'Repayment paid']],
  ['Savings & cards', ['SIP contribution', 'Investment', 'Card bill payment']],
];

const KIND_META = {
  'Expense':            { icon: 'bag',      tone: 'out',    label: 'Expense' },
  'Card purchase':      { icon: 'card',     tone: 'out',    label: 'Card buy' },
  'Income':             { icon: 'arrowIn',  tone: 'in',     label: 'Income' },
  'Opening cash':       { icon: 'wallet',   tone: 'in',     label: 'Opening cash' },
  'Lend':               { icon: 'hand',     tone: 'loan',   label: 'Lend' },
  'Borrow':             { icon: 'hand',     tone: 'loan',   label: 'Borrow' },
  'Repayment received': { icon: 'arrowIn',  tone: 'in',     label: 'Got back' },
  'Repayment paid':     { icon: 'arrowOut', tone: 'loan',   label: 'Paid back' },
  'Card bill payment':  { icon: 'swap',     tone: '',       label: 'Card bill' },
  'SIP contribution':   { icon: 'growth',   tone: 'invest', label: 'SIP' },
  'Investment':         { icon: 'piggy',    tone: 'invest', label: 'Investment' },
  'Money given':        { icon: 'gift',     tone: 'out',    label: 'Money given' },
};

const isSpend = e => e.kind === 'Expense' || e.kind === 'Card purchase';
const isLoan = e => e.kind === 'Lend' || e.kind === 'Borrow';
/** Money given to family that won't come back (gift / support). Not a loan, not shopping. */
const isGiven = e => e.kind === 'Money given';
/** SIPs and other investments (FD, PPF, gold …) — money saved, not spent. */
const isInvest = e => e.kind === 'SIP contribution' || e.kind === 'Investment';
const isRepay = e => e.kind === 'Repayment received' || e.kind === 'Repayment paid';
const MONEY_IN = ['Income', 'Opening cash', 'Borrow', 'Repayment received'];

/** Effect of one entry on the cash balance (card purchases don't touch cash). */
const cashEffect = e => MONEY_IN.includes(e.kind) ? e.p : e.kind === 'Card purchase' ? 0 : -e.p;

const emptyBook = () => upgrade({ v: 2, entries: [], rules: [] });

/** Bring any saved book (v1 or v2) up to the current shape. */
function upgrade(b) {
  b.v = 2;
  b.budgets = b.budgets && typeof b.budgets === 'object' ? b.budgets : {};
  b.settings = { theme: 'auto', backupEvery: 'off', backupKeep: 15, lastBackup: 0, backupFrom: 0, lists: {}, ...(b.settings || {}) };
  // older books kept custom people in settings.people → fold them into the editable list
  if (b.settings.people?.length) {
    b.settings.lists = b.settings.lists || {};
    b.settings.lists.people = [...new Set([...(b.settings.lists.people || ['Home', 'Myself', 'Wife', 'Husband', 'Mother', 'Father', 'Son', 'Daughter']), ...b.settings.people])];
    delete b.settings.people;
  }
  for (const r of b.rules) { r.every = r.every || 'month'; r.paid = r.paid || []; r.skip = r.skip || []; }
  return b;
}

/** Strict check used before restoring a backup file. Throws if anything is off. */
function validateBook(b) {
  const key = v => typeof v === 'string' && /^[\d-]{3,80}$/.test(v);
  const day = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && iso(asDate(v)) === v;
  const ok = (b.v === 1 || b.v === 2) && Array.isArray(b.entries) && Array.isArray(b.rules)
    && b.entries.every(e => key(e.id) && day(e.date) && Number.isSafeInteger(e.p) && e.p > 0 && KINDS.includes(e.kind))
    && b.rules.every(r => key(r.id) && day(r.date) && (!r.end || day(r.end))
      && Number.isInteger(r.count) && r.count >= 0 && r.count <= 1200
      && Number.isInteger(r.lead) && r.lead >= 0 && r.lead <= 365
      && (!r.leads || (Array.isArray(r.leads) && r.leads.every(n => Number.isInteger(n) && n >= 0 && n <= 365)))
      && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)
      && (!r.every || ['week', 'month', 'year'].includes(r.every))
      && Array.isArray(r.skip) && r.skip.every(day) && (!r.paid || (Array.isArray(r.paid) && r.paid.every(day))))
    && (!b.budgets || Object.values(b.budgets).every(n => Number.isSafeInteger(n) && n >= 0));
  if (!ok) throw new Error('Invalid backup');
  return upgrade(b);
}

/* ---- Persistence --------------------------------------------------------- */

/**
 * Load the book. Every save also keeps the copy before it, so if the latest
 * copy is ever damaged we fall back to the previous good one instead of
 * showing an empty book.
 */
let recoveredFromBackup = false;
function loadBook() {
  const latest = Device ? Device.read() : localStorage.getItem('kosh');
  const previous = Device ? (Device.readPrevious ? Device.readPrevious() : '') : localStorage.getItem('kosh_prev');
  for (const [raw, isPrev] of [[latest, false], [previous, true]]) {
    if (!raw) continue;
    try {
      const b = validateBook(JSON.parse(raw));
      recoveredFromBackup = isPrev && !!latest;
      return b;
    } catch { /* try the next copy */ }
  }
  recoveredFromBackup = !!latest;
  return emptyBook();
}

let db = loadBook();

/**
 * The ONLY way to change data. Works on a copy, saves it, and only then
 * swaps it in — so a failed save never leaves the app half-updated.
 */
function commit(change) {
  const next = clone(db);
  change(next);
  if (typeof settleCardDues === 'function') settleCardDues(next); // card bills: mark cleared dues paid
  const s = JSON.stringify(next);
  try {
    if (Device) { if (!Device.save(s)) throw new Error(); }
    else { localStorage.setItem('kosh_prev', localStorage.getItem('kosh') || ''); localStorage.setItem('kosh', s); }
    db = next;
    return true;
  } catch {
    toast('Could not save. Check available storage.', 'error');
    return false;
  }
}

/* ---- Calculations -------------------------------------------------------- */

const byNewest = xs => [...xs].sort((a, b) => b.date.localeCompare(a.date) || (b.t || 0) - (a.t || 0));
const totalOf = (xs, kind) => sum(xs.filter(e => e.kind === kind), e => e.p);
const cashBalance = (asOf = today()) => sum(db.entries.filter(e => e.date <= asOf), cashEffect);

/** Amount still owed on a Lend/Borrow entry. ignoreId lets an edit ignore itself. */
function remaining(loan, ignoreId) {
  return loan.p - sum(db.entries.filter(x => x.source === loan.id && x.id !== ignoreId), x => x.p);
}

/** Unpaid balance on a named card up to a date. */
function cardBalance(name, upTo = today(), ignoreId) {
  return sum(db.entries.filter(x => x.loan === name && x.date <= upTo && x.id !== ignoreId),
    x => x.kind === 'Card purchase' ? x.p : x.kind === 'Card bill payment' ? -x.p : 0);
}

const cardNames = () => [...new Set([...db.entries.filter(e => e.kind === 'Card purchase').map(e => e.loan),
  ...db.rules.filter(r => r.card).map(r => r.loan)].filter(Boolean))];

/** Short secondary line for a transaction row. */
function describe(e) {
  if (isGiven(e)) return [e.reason, e.note].filter(Boolean).join(' · ');
  if (e.kind === 'Investment') return [e.invest, e.note].filter(Boolean).join(' · ');
  return [e.shop, e.platform, e.who && e.who !== 'Home' ? 'for ' + e.who : '', e.loan, e.food, e.category && !e.shop ? e.category : '',
          e.due ? 'due ' + fmtShort(e.due) : '', e.note].filter(Boolean).join(' · ');
}

/* ---- Report periods ------------------------------------------------------ */

const PERIODS = ['Day', 'Week', 'Month', 'Quarter', 'Half year', 'Year', 'Financial year', 'All time'];

/** Is date x inside the chosen period that contains `anchor`? */
function inPeriod(x, period, anchor) {
  if (period === 'All time') return true;
  if (period === 'Day') return x === anchor;
  if (period === 'Week') { const s = weekStart(anchor); return x >= s && x <= addDays(s, 6); }
  if (period === 'Financial year') { const fy = s => +s.slice(0, 4) - (+s.slice(5, 7) < 4); return fy(x) === fy(anchor); }
  if (x.slice(0, 4) !== anchor.slice(0, 4)) return false;
  const span = { Month: 1, Quarter: 3, 'Half year': 6, Year: 12 }[period];
  return Math.floor((+x.slice(5, 7) - 1) / span) === Math.floor((+anchor.slice(5, 7) - 1) / span);
}
function weekStart(s) { const d = asDate(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); }

/** Move the anchor date one period back (-1) or forward (+1). */
function shiftAnchor(anchor, period, dir) {
  const d = asDate(anchor);
  if (period === 'Day') d.setDate(d.getDate() + dir);
  else if (period === 'Week') d.setDate(d.getDate() + 7 * dir);
  else {
    const months = { Month: 1, Quarter: 3, 'Half year': 6, Year: 12, 'Financial year': 12 }[period] || 0;
    d.setDate(1); d.setMonth(d.getMonth() + months * dir);
  }
  return iso(d);
}

/** Human label for the period, e.g. "Dec 2026", "Q3 2026", "FY 2026–27". */
function periodLabel(period, anchor) {
  const d = asDate(anchor), y = d.getFullYear(), m = d.getMonth();
  switch (period) {
    case 'Day': return fmtDate(anchor);
    case 'Week': { const s = weekStart(anchor); return fmtShort(s) + ' – ' + fmtShort(addDays(s, 6)); }
    case 'Month': return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
    case 'Quarter': return 'Q' + (Math.floor(m / 3) + 1) + ' ' + y;
    case 'Half year': return (m < 6 ? 'Jan – Jun ' : 'Jul – Dec ') + y;
    case 'Year': return String(y);
    case 'Financial year': { const s = m < 3 ? y - 1 : y; return 'FY ' + s + '–' + String(s + 1).slice(2); }
    default: return 'All time';
  }
}
