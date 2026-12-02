'use strict';
/* ==========================================================================
   Kosh · cards.js — credit card bill reminders.

   A card reminder is a normal monthly rule with
     { card: true, kind: 'Card bill payment', loan: <card name>,
       bills: { '<due date>': { t: total paise, m: minimum due paise } } }
   so Bell.java alerts for it like any other reminder.

   Remaining for a due date = statement total − payments in that cycle.
   With no statement entered, it falls back to the recorded card balance
   (card purchases − card bill payments).
   A due date counts as "paid" only once nothing remains.
   ========================================================================== */

const isCardRule = r => !!r && r.card === true;
const cardRule = name => db.rules.find(r => isCardRule(r) && r.loan === name);

/** Previous due date of the rule before `due` (start of the billing cycle). */
function prevDue(r, due) {
  for (let i = startIndex(r, due), n = i + 3; i <= n; i++) if (dueAt(r, i) === due) return i > 0 ? dueAt(r, i - 1) : addDays(due, -31);
  return addDays(due, -31);
}

/** Card bill payments that belong to this cycle (linked to it, or made in it). */
function cyclePayments(r, due, entries = db.entries) {
  const from = prevDue(r, due);
  return entries.filter(e => e.kind === 'Card bill payment' && e.loan === r.loan
    && (e.ruleDue ? e.ruleDue === due : e.date > from && e.date <= due));
}

/** { total, min, paid, remaining, fromStatement } for one due date. */
function billStatus(r, due, entries = db.entries) {
  const bill = r.bills?.[due];
  const paid = sum(cyclePayments(r, due, entries), e => e.p);
  if (bill) return { total: bill.t, min: bill.m || 0, paid, remaining: Math.max(0, bill.t - paid), fromStatement: true };
  const recorded = sum(entries.filter(e => e.loan === r.loan && e.date <= today()),
    e => e.kind === 'Card purchase' ? e.p : e.kind === 'Card bill payment' ? -e.p : 0);
  return { total: recorded + paid, min: 0, paid, remaining: Math.max(0, recorded), fromStatement: false };
}

/** The due date to show: an unpaid recent one first, otherwise the next one. */
function currentDue(r) {
  const late = recentUnpaid(r);
  return late && billStatus(r, late).remaining > 0 ? late : upcoming(r, today(), 1)[0] || '';
}

/**
 * Keep each card rule's "paid" list in step with payments (runs inside every
 * commit): a due date is paid once payments in its cycle clear the bill.
 * Without a statement amount, it needs at least one payment, so the reminder
 * still fires for cards whose purchases aren't recorded.
 */
function settleCardDues(b) {
  for (const r of b.rules.filter(isCardRule)) {
    for (const d of upcoming(r, addDays(today(), -40), 3, true)) {
      const s = billStatus(r, d, b.entries);
      const done = s.remaining <= 0 && (s.fromStatement || s.paid > 0);
      r.paid = done ? [...new Set([...r.paid, d])] : r.paid.filter(x => x !== d);
    }
  }
}

/** Amount to show on reminder rows: remaining card bill, or the rule's usual amount. */
const dueAmount = (r, d) => isCardRule(r) ? billStatus(r, d).remaining : r.p || 0;

/* ---- Card reminder form --------------------------------------------------- */

function cardForm(old) {
  const r = old || { loan: '', date: today(), lead: 3, time: '10:00' };
  const due = old ? currentDue(old) : '';
  const bill = (old && due && old.bills?.[due]) || {};
  const f = sheet(old ? 'Edit card reminder' : 'Credit card bill reminder',
    field('loan', 'Card name', 'text', r.loan, 'required list="cardNames" maxlength="40" placeholder="e.g. HDFC Millennia"')
    + suggest('cardNames', cardNames())
    + field('date', old ? 'A due date of this card' : 'Next bill due date', 'date', due || r.date, 'required')
    + '<p class="muted" style="margin-top:-4px">Repeats on this day every month (moves to month end in short months).</p>'
    + '<div class="grid">' + field('lead', 'Remind days before', 'number', r.lead, 'required min="0" max="27"')
    + field('time', 'Alert time', 'time', r.time, 'required') + '</div>'
    + '<h3 style="margin-top:14px">Bill for this due date <small class="muted">· optional</small></h3>'
    + '<div class="grid">' + field('total', 'Total bill (₹)', 'number', bill.t ? bill.t / 100 : '', 'min="0" step="0.01" inputmode="decimal" placeholder="From statement"')
    + field('min', 'Minimum due (₹)', 'number', bill.m ? bill.m / 100 : '', 'min="0" step="0.01" inputmode="decimal" placeholder="Optional"') + '</div>',
    d => {
      const name = d.loan.trim();
      if (!name) return fail('Enter the card name.', f.elements.loan);
      if (!old && cardRule(name)) return fail('This card already has a reminder. Edit it from Planner.', f.elements.loan);
      const rule = { ...(old || {}), id: old?.id || uid(), card: true, kind: 'Card bill payment', loan: name, title: name + ' bill',
        date: d.date, every: 'month', count: 0, end: '', lead: Number(d.lead), time: d.time,
        skip: old?.skip || [], paid: old?.paid || [], bills: { ...(old?.bills || {}) } };
      delete rule.p;
      const t = Math.round(Number(d.total) * 100), m = Math.round(Number(d.min) * 100);
      if (t > 0) rule.bills[d.date] = { t, m: m > 0 ? Math.min(m, t) : 0 };
      if (Device) Device.permission();
      finish(b => {
        b.rules = b.rules.filter(x => x.id !== rule.id);
        b.rules.push(rule);
        if (old && old.loan !== name) b.entries.forEach(e => { if (e.loan === old.loan) e.loan = name; }); // card renamed
      }, old ? 'Card reminder updated' : 'Card reminder set');
    }, old ? 'Save' : 'Set reminder',
    old ? `<button type="button" class="btn danger block" style="margin-top:8px" data-action="remove-rule" data-id="${old.id}">${icon('trash')} Remove reminder</button>` : '');
}

/** Enter or change the statement amount for one due date. */
function billForm(id, due) {
  const r = db.rules.find(x => x.id === id);
  if (!r) return;
  const bill = r.bills?.[due] || {}, s = billStatus(r, due);
  const f = sheet(`${r.loan} · bill due ${fmtShort(due)}`,
    `<p>Enter the amounts from your card statement. Payments already made this cycle: <b>${money(s.paid)}</b>.</p>`
    + '<div class="grid">' + field('total', 'Total bill (₹)', 'number', bill.t ? bill.t / 100 : '', 'required min="0.01" step="0.01" inputmode="decimal" class="num"')
    + field('min', 'Minimum due (₹)', 'number', bill.m ? bill.m / 100 : '', 'min="0" step="0.01" inputmode="decimal"') + '</div>',
    d => {
      const t = Math.round(Number(d.total) * 100), m = Math.round(Number(d.min) * 100);
      if (!(t > 0)) return fail('Enter the total bill.', f.elements.total);
      finish(b => {
        const x = b.rules.find(y => y.id === id);
        x.bills = { ...(x.bills || {}), [due]: { t, m: m > 0 ? Math.min(m, t) : 0 } };
      }, 'Bill saved');
    }, 'Save bill');
}

/** Planner / Settings card showing bill, paid, remaining and actions. */
function cardBillCard(r) {
  const due = currentDue(r);
  if (!due) return '';
  const s = billStatus(r, due), late = due < today();
  const pct = s.total ? Math.min(100, 100 * s.paid / s.total) : 0;
  return `<article class="card cc-card" data-action="edit-card" data-id="${r.id}" style="cursor:pointer">
    <div class="section-head"><h3>${icon('card', 'cc-i')} ${esc(r.loan)}</h3>
      <span class="pill ${late ? 'danger' : s.remaining ? 'warn' : 'good'}">${late ? 'Overdue · ' : 'Due '}${relDay(due).toLowerCase()}</span></div>
    <div class="cc-grid num">
      <div><small>${s.fromStatement ? 'Bill' : 'Recorded dues'}</small><b>${money(s.total)}</b></div>
      <div><small>Paid</small><b class="amt in">${money(s.paid)}</b></div>
      <div><small>Remaining</small><b>${money(s.remaining)}</b></div>
    </div>
    <div class="track" style="margin:10px 0 4px"><span class="grow-x" style="width:${pct}%"></span></div>
    <small>${s.min ? 'Minimum due ' + money(s.min) + ' · ' : ''}alert ${fmtShort(alertDay(due, r.lead))} at ${esc(r.time)}</small>
    <div class="actions">
      <button type="button" class="btn sm" data-action="card-bill" data-id="${r.id}" data-date="${due}">${icon('edit')} ${s.fromStatement ? 'Edit bill' : 'Enter bill'}</button>
      ${s.remaining ? `<button type="button" class="btn sm primary" data-action="mark-paid" data-id="${r.id}" data-date="${due}">Pay ${money(s.remaining)}</button>` : ''}
    </div></article>`;
}
