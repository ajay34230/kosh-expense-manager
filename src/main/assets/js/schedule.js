'use strict';
/* ==========================================================================
   Kosh · schedule.js — repeating payment reminders (bills, EMIs, SIPs).
   IMPORTANT: Bell.java implements the same date rules for Android alarms.
   If you change how due dates are calculated here, change Bell.java too.
   ========================================================================== */

const REPEAT = { week: 'Weekly', month: 'Monthly', year: 'Yearly' };

/**
 * The i-th due date of a rule (i = 0 is the first). Monthly and yearly
 * dates clamp to month end: a rule on the 31st falls on 28/29 Feb, 30 Apr…
 */
function dueAt(r, i) {
  const [y, m, d] = r.date.split('-').map(Number);
  if (r.every === 'week') return iso(new Date(y, m - 1, d + 7 * i, 12));
  const months = (r.every === 'year' ? 12 : 1) * i;
  const last = new Date(y, m + months, 0).getDate();
  return iso(new Date(y, m - 1 + months, Math.min(d, last), 12));
}

/** A safe index to start searching from for dates on/after `date`. */
function startIndex(r, date) {
  const a = asDate(date), b = asDate(r.date);
  if (r.every === 'week') return Math.max(0, Math.floor((a - b) / 6048e5) - 1);
  const months = (a.getFullYear() - b.getFullYear()) * 12 + a.getMonth() - b.getMonth();
  return Math.max(0, Math.floor(months / (r.every === 'year' ? 12 : 1)) - 1);
}

const isDone = (r, i) => r.count > 0 && i >= r.count;

/** Up to `limit` upcoming due dates from `start`, skipping skipped/paid ones. */
function upcoming(r, start = today(), limit = 3, keepPaid = false) {
  const out = [];
  for (let i = startIndex(r, start); !isDone(r, i) && out.length < limit; i++) {
    const due = dueAt(r, i);
    if (r.end && due > r.end) break;
    if (due >= start && !r.skip.includes(due) && (keepPaid || !r.paid.includes(due))) out.push(due);
    if (i > 100000) break; // safety net
  }
  return out;
}

/* ---- Several alerts per reminder ---------------------------------------
   rule.leads = [7, 2, 0] → alerts 7 days before, 2 days before and on the day.
   rule.lead (the largest) is kept for older backups and Bell.java's fallback. */
const LEAD_CHOICES = [[15, '15 days'], [7, '1 week'], [5, '5 days'], [3, '3 days'], [2, '2 days'], [1, '1 day'], [0, 'On the day']];
const leadsOf = r => (Array.isArray(r.leads) && r.leads.length ? r.leads : [r.lead ?? 2]);
const leadText = r => leadsOf(r).map(l => l === 0 ? 'on the day' : l + 'd').join(', ') + (leadsOf(r).some(l => l) ? ' before' : '');

/** Next alert date for a due date (first one not yet passed, else the last). */
function nextAlert(r, due) {
  const days = leadsOf(r).map(l => alertDay(due, l)).sort();
  return days.find(d => d >= today()) || days[days.length - 1];
}

/** The day the alert fires for a due date. */
const alertDay = (due, lead) => addDays(due, -lead);

/** Is `date` a real, still-active occurrence of rule r? */
function isOccurrence(r, date) {
  for (let i = startIndex(r, date), n = i + 3; i <= n; i++) {
    if (isDone(r, i)) return false;
    const due = dueAt(r, i);
    if (due === date) return !(r.end && due > r.end);
    if (due > date) return false;
  }
  return false;
}

/** Last due date of a finite rule, or '' when it repeats forever. */
const lastDue = r => r.count ? dueAt(r, r.count - 1) : r.end || '';

/** Every occurrence (with its rule) due in the next `days` days, soonest first. */
function dueSoon(days = 30) {
  const end = addDays(today(), days);
  return db.rules.flatMap(r => upcoming(r, today(), 6).filter(d => d <= end).map(d => ({ r, d })))
    .sort((a, b) => a.d.localeCompare(b.d));
}

/** Most recent due date in the last 10 days that is not yet marked paid (or ''). */
function recentUnpaid(r) {
  return upcoming(r, addDays(today(), -10), 12).filter(d => d < today()).pop() || '';
}
