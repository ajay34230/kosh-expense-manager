'use strict';
/* ==========================================================================
   Kosh · forms.js — every bottom-sheet form:
     entryForm()   add or edit a money entry
     ruleForm()    add or edit a repeating reminder
     manageRule()  see upcoming dates, skip / mark paid / remove
     budgetForm()  monthly limits per category
     confirmSheet()  yes/no question
   ========================================================================== */

/* ---- Small HTML builders ------------------------------------------------- */
const field = (name, label, type = 'text', value = '', extra = '') =>
  `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const options = (values, selected) =>
  values.map(v => { const [val, text] = Array.isArray(v) ? v : [v, v];
    return `<option value="${esc(val)}" ${val === selected ? 'selected' : ''}>${esc(text)}</option>`; }).join('');
const select = (name, label, values, selected, extra = '') =>
  `<label>${label}<select name="${name}" ${extra}>${options(values, selected)}</select></label>`;
const segmented = (name, label, values, selected) =>
  `<div class="field" role="radiogroup" aria-label="${esc(label)}">${label}<div class="segmented">${values.map(v => { const [val, text] = Array.isArray(v) ? v : [v, v];
    return `<label><input type="radio" name="${name}" value="${esc(val)}" ${val === selected ? 'checked' : ''}><span>${esc(text)}</span></label>`; }).join('')}</div></div>`;
const hidden = (name, value) => value ? `<input type="hidden" name="${name}" value="${esc(value)}">` : '';

/** Put HTML into a slot inside the form, animating it in when it appears. */
function slot(id, html) {
  const el = $('#' + id);
  if (!el) return;
  const was = el.innerHTML.trim() !== '';
  el.innerHTML = html;
  if (html && !was) { el.classList.remove('pop-in'); void el.offsetWidth; el.classList.add('pop-in'); }
}

/**
 * Open the bottom sheet with a form. onSave(values, form) runs on submit;
 * return false from it to keep the sheet open (e.g. validation failed).
 */
function sheet(title, body, onSave, saveLabel = 'Save', footer = '') {
  const f = $('#form');
  f.oninput = f.onchange = null;
  f.innerHTML = `<div class="grabber"></div>
    <div class="sheet-head"><h2>${esc(title)}</h2>
      <button type="button" class="icon-btn" aria-label="Close" data-action="close-sheet">${icon('close')}</button></div>
    ${body}
    ${onSave ? `<button class="btn primary block" style="margin-top:16px">${esc(saveLabel)}</button>` : ''}
    ${footer}`;
  f.onsubmit = e => { e.preventDefault(); onSave?.(Object.fromEntries(new FormData(f)), f); };
  openSheet();
  f.scrollTop = 0;
  return f;
}

/** Save a change, close the sheet, refresh the screen and say so. */
function finish(change, message) {
  if (!commit(change)) return false;
  closeSheet();
  render();
  toast(message);
  return true;
}

function fail(message, el) { toast(message, 'error'); shake(el); return false; }

function confirmSheet(title, text, label, onYes) {
  sheet(title, `<p>${esc(text)}</p>`, onYes, label);
  $('#form .btn.primary').classList.replace('primary', 'danger');
}

/* ==========================================================================
   Entry form (add + edit)
   ========================================================================== */

/* ---- People picker ("Bought for") --------------------------------------
   Several people can be ticked for one entry. Stored as e.who = "Wife, Mother".
   New names are added to the People list (Settings → Categories & lists). */
const SEP = ', ';
const peopleOf = e => (e.who ? e.who.split(SEP) : []);

/** Presets + saved custom names + any name used in past entries. */
function allPeople(extra = []) {
  return [...new Set([...listOf('people'), ...db.entries.flatMap(peopleOf), ...extra])];
}

function peoplePicker(selected, label = 'Bought for') {
  const chip = name => `<label class="pchip"><input type="checkbox" name="who" value="${esc(name)}" ${selected.includes(name) ? 'checked' : ''}>
      <span>${icon('check', 'tick-i')}${esc(name)}</span></label>`;
  return `<div class="field">${label} <small>· tick one or more</small>
    <div class="people" id="people">${allPeople(selected).map(chip).join('')}
      <button type="button" class="pchip add" id="addPerson" data-stop>${icon('plus')}Add person</button></div></div>`;
}

/** Wire the + Add person chip and the × on custom names. */
function wirePeople(f) {
  const box = $('#people', f);
  if (!box) return;
  $('#addPerson', f).onclick = () => {
    const input = document.createElement('input');
    input.className = 'person-input pop-in';
    input.placeholder = 'Name, e.g. Nani';
    input.maxLength = 40;
    $('#addPerson', f).replaceWith(input);
    input.focus();
    const done = () => {
      const name = input.value.trim().replace(/,/g, ' ');
      const tmp = document.createElement('div');
      if (name && !$$('[name=who]', box).some(x => x.value.toLowerCase() === name.toLowerCase())) {
        tmp.innerHTML = peoplePicker([name]);
        const chip = $$('.pchip', tmp).find(c => $('input', c)?.value === name);
        chip.classList.add('pop-in');
        input.before(chip);
      } else if (name) {
        const same = $$('[name=who]', box).find(x => x.value.toLowerCase() === name.toLowerCase());
        same.checked = true;
      }
      tmp.innerHTML = peoplePicker([]);
      input.replaceWith($('#addPerson', tmp));
      wirePeople(f);
    };
    input.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); input.blur(); } };
    input.onblur = done;
  };
}

/**
 * @param old     existing entry to edit (or undefined to add)
 * @param preset  default values for a new entry (used by "Mark paid")
 */
function entryForm(old, preset = {}) {
  const e = old ? { ...old } : { kind: 'Expense', date: today(), ...preset };
  const linkedRepayments = old && isLoan(old) ? db.entries.filter(x => x.source === old.id) : [];

  const kindPicker = KIND_GROUPS.map(([group, kinds]) => `<div class="kind-group"><small>${group}</small><div class="kind-grid">${kinds.map(k =>
      `<label><input type="radio" name="kind" value="${esc(k)}" ${k === e.kind ? 'checked' : ''} ${linkedRepayments.length && k !== old.kind ? 'disabled' : ''}>
      <span><i class="tile ${KIND_META[k].tone}" style="width:34px;height:34px">${icon(KIND_META[k].icon)}</i>${esc(KIND_META[k].label)}</span></label>`).join('')}</div></div>`).join('');

  const f = sheet(old ? 'Edit entry' : 'New entry',
    field('amount', 'Amount (₹)', 'number', e.p ? e.p / 100 : '', 'class="amount num" min="0.01" max="999999999" step="0.01" inputmode="decimal" required placeholder="0"')
    + kindPicker
    + field('date', 'Date', 'date', e.date, `required max="${today()}"`)
    + '<div id="details"></div>'
    + field('note', 'Notes (optional)', 'text', e.note || '', 'placeholder="Purpose, bill number…"')
    + hidden('rule', e.rule) + hidden('ruleDue', e.ruleDue),
    values => saveEntry(values, old, f),
    old ? 'Save changes' : 'Save entry',
    old ? `<button type="button" class="btn danger block" style="margin-top:8px" data-action="delete-entry" data-id="${old.id}">${icon('trash')} Delete entry</button>` : '');

  /* Build the fields that depend on the chosen entry type. */
  function details() {
    const k = f.elements.kind.value, cur = e;
    let s = '';
    if (isSpend({ kind: k })) {
      s += field('item', 'What did you buy?', 'text', cur.item || '', 'required placeholder="Dinner, shoes, groceries…"')
        + field('shop', 'Store, restaurant or seller', 'text', cur.shop || '', 'list="shops" placeholder="Local market, restaurant name…"')
        + suggest('shops', usedValues('shop'))
        + segmented('channel', 'How did you buy it?', ['In store', 'Online order'], cur.channel || 'In store')
        + '<div id="platform"></div>'
        + peoplePicker(cur.who ? peopleOf(cur) : old ? [] : ['Home'])
        + choice('category', 'Category', 'category', cur.category || 'Shopping')
        + '<div id="meal"></div>';
    }
    if (k === 'Investment') s += choice('invest', 'Investment type', 'investments', cur.invest || 'Fixed deposit')
      + field('loan', 'Name / account (optional)', 'text', cur.loan || '', 'list="invNames" placeholder="e.g. SBI FD 2027"')
      + suggest('invNames', usedValues('loan', x => x.kind === 'Investment'));
    if (k === 'Money given') {
      s += peoplePicker(cur.who ? peopleOf(cur) : [], 'Given to')
        + choice('reason', 'Why?', 'reasons', cur.reason || 'Pocket money')
        + '<p class="note">Money given doesn’t come back and isn’t counted as shopping. To get it back later, use Lend instead.</p>';
    }
    if (k === 'Income') s += field('item', 'Source', 'text', cur.item || '', 'list="sources" placeholder="Salary, freelance, gift…"')
      + suggest('sources', usedValues('item', x => x.kind === 'Income'));
    if (k === 'Card purchase' || k === 'Card bill payment') {
      s += field('loan', 'Card nickname', 'text', cur.loan || '', 'required list="cards" placeholder="e.g. HDFC daily card"')
        + `<datalist id="cards">${cardNames().map(v => `<option>${esc(v)}</option>`).join('')}</datalist>`;
      if (k === 'Card bill payment') s += '<div id="cardInfo" class="note"></div>';
    }
    if (isLoan({ kind: k })) {
      s += field('loan', k === 'Lend' ? 'Lent to' : 'Borrowed from', 'text', cur.loan || '', 'required list="loanPeople" placeholder="Person’s name"')
        + suggest('loanPeople', [...usedValues('loan', isLoan), ...listOf('people')])
        + field('due', 'Expected return date (optional)', 'date', cur.due || '');
      if (linkedRepayments.length) s += `<p class="note">${linkedRepayments.length} repayment(s) are linked to this loan.</p>`;
    }
    if (k === 'SIP contribution') s += field('loan', 'SIP / fund name', 'text', cur.loan || '', 'required list="funds" placeholder="e.g. Nifty 50 index fund"')
      + suggest('funds', usedValues('loan', x => x.kind === 'SIP contribution'));
    if (isRepay({ kind: k })) {
      const want = k === 'Repayment received' ? 'Lend' : 'Borrow';
      const loans = db.entries.filter(x => x.kind === want && (remaining(x, old?.id) > 0 || x.id === cur.source));
      s += loans.length
        ? `<label>Which loan?<select name="source" required>${loans.map(x => `<option value="${x.id}" ${x.id === cur.source ? 'selected' : ''}>
            ${esc(x.loan)} · ${fmtShort(x.date)} · ${money(remaining(x, old?.id))} left</option>`).join('')}</select></label>`
        : `<p class="note">No open ${want === 'Lend' ? 'money you lent' : 'borrowing'} yet. Record the ${want.toLowerCase()} first.</p>`;
    }
    slot('details', s);
    wire();
  }

  /* Show/hide follow-up questions as answers change. */
  function wire() {
    const el = f.elements;
    const platform = () => slot('platform', el.channel?.value === 'Online order'
      ? field('platform', 'Order platform or website', 'text', e.platform || '', 'list="platforms" placeholder="Amazon, Swiggy, store website…"')
        + suggest('platforms', usedValues('platform')) : '');
    const meal = () => slot('meal', el.category?.value === 'Food'
      ? '<div class="grid">' + choice('food', 'Food occasion', 'food', e.food) + choice('fast', 'Food type', 'fast', e.fast) + '</div>' : '');
    const card = () => { const info = $('#cardInfo'); if (info) info.textContent = el.loan.value
      ? 'Unpaid on this card: ' + money(cardBalance(el.loan.value.trim(), el.date.value || today(), old?.id)) : 'Pick the card you are paying.'; };
    if (el.channel) [...f.querySelectorAll('[name=channel]')].forEach(r => r.onchange = platform);
    f.oninput = ev => { if (ev.target.name === 'category') meal(); }; // dropdown or typed new category
    if ($('#cardInfo')) { el.loan.oninput = card; card(); }
    if (el.channel) { platform(); meal(); }
    wirePeople(f);
    const note = $('[name=note]', f)?.closest('label');
    if (note) note.firstChild.textContent = el.kind.value === 'Money given' ? 'Remarks (optional)' : 'Notes (optional)';
  }

  wireChoices(f);
  [...f.querySelectorAll('[name=kind]')].forEach(r => r.onchange = details);
  details();
  if (!old) setTimeout(() => f.elements.amount?.focus({ preventScroll: true }), 380);
}

/** Validate and store an entry from the form. */
function saveEntry(d, old, f) {
  const e = { ...d, id: old?.id || uid(), t: old?.t || Date.now(), p: Math.round(Number(d.amount) * 100) };
  delete e.amount;
  const who = $$('[name=who]:checked', f).map(x => x.value);
  e.who = who.join(SEP);
  const newPeople = who.filter(n => !listOf('people').includes(n));
  for (const k of Object.keys(e)) if (typeof e[k] === 'string') { e[k] = e[k].trim(); if (!e[k]) delete e[k]; }
  if (!isSpend(e)) for (const k of ['shop', 'channel', 'platform', 'category', 'food', 'fast']) delete e[k];
  if (!isSpend(e) && !isGiven(e)) delete e.who;
  if (!isGiven(e)) delete e.reason;
  if (e.kind !== 'Investment') delete e.invest;
  if (e.channel !== 'Online order') delete e.platform;
  if (e.category !== 'Food') { delete e.food; delete e.fast; }

  if (!(e.p > 0)) return fail('Enter an amount above zero.', f.elements.amount);
  if (e.date > today()) return fail('The date can’t be in the future.', f.elements.date);
  if (isGiven(e) && !e.who) return fail('Tick who you gave the money to.', $('#people', f));

  if (isRepay(e)) {
    const loan = db.entries.find(x => x.id === e.source);
    if (!loan) return fail('Choose the loan this repayment belongs to.');
    if (e.date < loan.date) return fail('Repayment date is before the loan date.', f.elements.date);
    if (e.p > remaining(loan, old?.id)) return fail('That is more than the ' + money(remaining(loan, old?.id)) + ' still owed.', f.elements.amount);
    e.loan = loan.loan;
  } else delete e.source;

  if (e.kind === 'Card bill payment' && !e.rule && !cardRule(e.loan) && e.p > cardBalance(e.loan, e.date, old?.id))
    return fail('Payment is more than the recorded card balance.', f.elements.amount);

  if (old && isLoan(old)) {
    const repaid = sum(db.entries.filter(x => x.source === old.id), x => x.p);
    if (e.p < repaid) return fail('Repayments of ' + money(repaid) + ' are already recorded for this loan.', f.elements.amount);
  }

  return finish(b => {
    if (old) b.entries = b.entries.map(x => x.id === old.id ? e : x); else b.entries.push(e);
    rememberNew(b, f);
    b.settings.lists.people = [...new Set([...(b.settings.lists.people || listOf('people')), ...newPeople])];
    if (isLoan(e)) b.entries.forEach(x => { if (x.source === e.id) x.loan = e.loan; });
    if (e.rule && e.ruleDue && !old) { const r = b.rules.find(x => x.id === e.rule); if (r && !r.card && !r.paid.includes(e.ruleDue)) r.paid.push(e.ruleDue); } // card rules settle by amount
  }, old ? 'Changes saved' : 'Entry saved') && celebrate(e.rule && e.kind === 'Expense' ? 'paid' : e.kind);
}

function deleteEntry(id) {
  const e = db.entries.find(x => x.id === id);
  if (!e) return;
  if (isLoan(e) && db.entries.some(x => x.source === id)) return fail('Delete the repayments linked to this loan first.');
  confirmSheet('Delete this entry?', `${e.item || e.kind} · ${money(e.p)} on ${fmtDate(e.date)}. This can’t be undone.`, 'Delete', () => {
    if (!commit(b => {
      b.entries = b.entries.filter(x => x.id !== id);
      const r = e.rule && b.rules.find(x => x.id === e.rule);
      if (r) r.paid = r.paid.filter(d => d !== e.ruleDue);
    })) return;
    closeSheet();
    const row = $(`.row[data-id="${id}"]`);
    if (row && !reducedMotion()) { row.classList.add('leaving'); setTimeout(render, 380); } else render();
    toast('Entry deleted');
    celebrate('delete');
  });
}

/* ==========================================================================
   Reminder forms
   ========================================================================== */

/** @param preset defaults for a new reminder, e.g. { kind: 'SIP contribution' } from the SIP button */
function ruleForm(old, preset = {}) {
  const r = old || { date: today(), title: '', time: '09:00', lead: 2, count: 0, end: '', every: 'month', kind: 'Expense', ...preset };
  const sip = r.kind === 'SIP contribution';
  const mode = r.count ? 'After instalments' : r.end ? 'On date' : 'Until removed';

  const f = sheet(old ? 'Edit reminder' : preset.heading || (sip ? 'New SIP' : 'New reminder'),
    (preset.label ? field('title', preset.label, 'text', '', `required placeholder="${preset.ph || ''}"`) : sip ? field('title', 'SIP / fund name', 'text', r.title, 'required list="funds" placeholder="e.g. Nifty 50 index fund"') + suggest('funds', usedValues('loan', x => x.kind === 'SIP contribution'))
      : field('title', 'Bill, EMI or SIP name', 'text', r.title, 'required placeholder="Electricity bill, car EMI, SIP…"'))
    + segmented('every', 'Repeats', Object.entries(REPEAT), r.every)
    + field('date', sip ? 'First SIP date' : 'First due date', 'date', r.date, 'required')
    + select('mode', 'Schedule ends', ['Until removed', 'After instalments', 'On date'], mode)
    + '<div id="ending"></div>'
    + leadsPicker(leadsOf(r))
    + field('time', 'Alert time', 'time', r.time, 'required')
    + '<div class="grid">' + field('amt', sip ? 'SIP amount' : 'Usual amount (optional)', 'number', r.p ? r.p / 100 : '', 'min="0" step="0.01" inputmode="decimal" placeholder="₹"')
    + recordAsField(r) + '</div>'
    + '<div id="recordAs"></div>'
    + '<div id="preview" class="note"></div>',
    () => {
      const rule = read();
      if (!rule.title) return fail('Give the reminder a name.', f.elements.title);
      if (rule.end && rule.end < rule.date) return fail('End date is before the first due date.', f.elements.end);
      if (Device) Device.permission();
      const again = f.dataset.again === '1';
      const saved = finish(b => { b.rules = b.rules.filter(x => x.id !== rule.id); b.rules.push(rule); rememberNew(b, f); }, old ? 'Reminder updated' : 'Reminder scheduled');
      if (saved) celebrate('reminder');
      if (saved && again)
        setTimeout(() => ruleForm(undefined, preset), 320); // "Save & add another"
    }, old ? 'Save reminder' : 'Schedule reminder',
    old ? '' : `<button type="button" class="btn block" id="saveMore" style="margin-top:8px">${icon('plus')} Save & add another</button>`);
  f.dataset.again = '';
  const more = $('#saveMore', f);
  if (more) more.onclick = () => { f.dataset.again = '1'; f.requestSubmit(); f.dataset.again = ''; };

  function read() {
    const d = Object.fromEntries(new FormData(f));
    const rule = { id: old?.id || uid(), title: (d.title || '').trim(), date: d.date, every: d.every || 'month',
      end: d.mode === 'On date' ? d.end || '' : '', count: d.mode === 'After instalments' ? Number(d.count) || 0 : 0,
      ...readLeads(f), time: d.time, skip: old?.skip || [], paid: old?.paid || [] };
    // "Record payment as": an entry type, or a custom category typed via "＋ Custom…" (recorded as an Expense)
    const custom = d.rkind && !KINDS.includes(d.rkind) && d.rkind !== NEW;
    rule.kind = custom ? 'Expense' : KINDS.includes(d.rkind) ? d.rkind : 'Expense';
    if (rule.kind === 'Expense') rule.category = custom ? d.rkind.trim() : d.rcat || 'Bills';
    if (rule.kind === 'Money given') rule.reason = d.rreason || '';
    if (rule.kind === 'Investment') rule.invest = d.rinvest || '';
    const p = Math.round(Number(d.amt) * 100);
    if (p > 0) rule.p = p;
    if (['SIP contribution', 'Investment', 'Card bill payment', 'Lend'].includes(rule.kind)) rule.loan = rule.title;
    return rule;
  }

  function preview() {
    const v = read();
    if (!v.date || !v.time) return;
    const ds = upcoming(v, v.date, 3);
    const last = lastDue(v);
    $('#preview').innerHTML = `<b>${REPEAT[v.every]}</b> · ${v.count ? v.count + ' payments, last on ' + fmtDate(last) : last ? 'until ' + fmtDate(last) : 'until you remove it'}<br>`
      + (ds.map(d => `${fmtShort(d)} → alerts ${leadsOf(v).map(l => fmtShort(alertDay(d, l))).join(', ')} at ${esc(v.time)}`).join('<br>') || 'No dates in this range');
  }

  function ending() {
    const m = f.elements.mode.value;
    slot('ending', m === 'On date' ? field('end', 'Final due date (inclusive)', 'date', r.end, 'required')
      : m === 'After instalments' ? field('count', 'Number of payments', 'number', r.count || 6, 'required min="1" max="1200"') : '');
    preview();
  }
  /** Extra question for the chosen payment type (category / reason). */
  function recordAs() {
    const k = f.elements.rkind?.value;
    slot('recordAs', k === 'Expense' ? choice('rcat', 'Category', 'category', r.category || 'Bills')
      : k === 'Money given' ? choice('rreason', 'Why?', 'reasons', r.reason || 'Household support')
      : k === 'Investment' ? choice('rinvest', 'Investment type', 'investments', r.invest || 'Fixed deposit') : '');
  }
  f.elements.mode.onchange = ending;
  f.oninput = preview;
  f.onchange = ev => { if (ev.target.name === 'rkind') recordAs(); preview(); };
  wireChoices(f);
  ending();
  recordAs();
}

/** Tick-chips for when to be reminded, plus a custom number of days. */
function leadsPicker(leads) {
  const preset = LEAD_CHOICES.map(([n]) => n), extra = leads.filter(n => !preset.includes(n));
  return `<div class="field">Remind me <small>· tick one or more</small><div class="people">
    ${[...LEAD_CHOICES, ...extra.map(n => [n, n + ' days'])].map(([n, label]) => `<label class="pchip"><input type="checkbox" name="leads" value="${n}" ${leads.includes(n) ? 'checked' : ''}>
      <span>${icon('check', 'tick-i')}${label}${n ? ' before' : ''}</span></label>`).join('')}</div>
    <label style="margin-top:8px">Or another number of days before<input name="leadx" type="number" min="0" max="365" inputmode="numeric" placeholder="e.g. 10"></label></div>`;
}

/** { leads: [desc], lead: max } from the picker (defaults to 2 days before). */
function readLeads(f) {
  const xs = $$('[name=leads]:checked', f).map(x => Number(x.value));
  const x = f.elements.leadx?.value;
  if (x !== '' && x !== undefined && Number(x) >= 0 && Number(x) <= 365) xs.push(Math.round(Number(x)));
  const leads = [...new Set(xs.length ? xs : [2])].sort((a, b) => b - a);
  return { leads, lead: leads[0] };
}

/** "Record payment as" dropdown: common entry types + "＋ Custom…" for your own category. */
function recordAsField(r) {
  const types = [['Expense', 'Expense'], ['Money given', 'Money given'], ['SIP contribution', 'SIP'], ['Investment', 'Investment'], ['Card bill payment', 'Card bill'],
                 ['Repayment paid', 'Loan repayment'], ['Lend', 'Lend']];
  const custom = r.kind === 'Expense' && r.category && !listOf('category').includes(r.category) ? r.category : '';
  return `<label>Record payment as<select name="rkind" data-list="category">${options(types, r.kind || 'Expense')}
    ${custom ? `<option value="${esc(custom)}" selected>${esc(custom)}</option>` : ''}
    <option value="${NEW}">＋ Custom…</option></select></label>`;
}

/** Upcoming dates for a reminder with Skip / Restore / Mark paid on each. */
function manageRule(id) {
  const r = db.rules.find(x => x.id === id);
  if (!r) return;
  const rows = [];
  for (let i = startIndex(r, addDays(today(), -10)); rows.length < 6 && !isDone(r, i); i++) {
    const d = dueAt(r, i);
    if (r.end && d > r.end) break;
    if (d < addDays(today(), -10)) continue;
    const state = r.paid.includes(d) ? 'paid' : r.skip.includes(d) ? 'skipped' : d < today() ? 'late' : 'open';
    rows.push(`<div class="row" style="cursor:default">
        <span class="tile ${state === 'paid' ? 'in' : state === 'late' ? 'out' : ''}">${icon(state === 'paid' ? 'check' : 'calendar')}</span>
        <span class="grow"><span class="title">${fmtDate(d)}</span>
          <span class="meta">${state === 'paid' ? 'Paid' : state === 'skipped' ? 'Skipped' : state === 'late' ? 'Due date passed' : 'Alerts ' + leadsOf(r).map(l => fmtShort(alertDay(d, l))).join(', ') + ' · ' + esc(r.time)}</span></span>
        ${state === 'paid' ? '<span class="pill good">Paid</span>'
          : state === 'skipped' ? `<button type="button" class="btn sm" data-action="unskip" data-id="${r.id}" data-date="${d}">Restore</button>`
          : `<button type="button" class="btn sm" data-action="skip" data-id="${r.id}" data-date="${d}">Skip</button>
             ${d <= addDays(today(), 31) ? `<button type="button" class="btn sm primary" data-action="mark-paid" data-id="${r.id}" data-date="${d}">Paid</button>` : ''}`}
      </div>`);
  }
  sheet(r.title,
    `<p>${REPEAT[r.every]}${r.p ? ' · ' + money(r.p) : ''} · reminds ${leadText(r)} at ${esc(r.time)}</p>
     <div class="list stagger" style="margin-top:12px">${rows.join('') || '<div class="row">Schedule complete</div>'}</div>
     <p class="muted" style="margin-top:10px">Skipping a date keeps the final instalment date the same.</p>
     <div class="actions"><button type="button" class="btn" data-action="edit-rule" data-id="${r.id}">${icon('edit')} Edit</button>
       <button type="button" class="btn danger" data-action="remove-rule" data-id="${r.id}">${icon('trash')} Remove</button></div>`,
    null);
  stagger($('#form'));
}

function setRuleDate(id, date, list, add) {
  const r = db.rules.find(x => x.id === id);
  if (!r || (add && !isOccurrence(r, date))) return fail('Choose an active due date.');
  if (commit(b => { const x = b.rules.find(y => y.id === id); x[list] = add ? [...new Set([...x[list], date])] : x[list].filter(d => d !== date); })) {
    render(); manageRule(id); toast(add ? 'Payment skipped' : 'Date restored');
  }
}

/** Record the payment for one reminder date (opens a pre-filled entry). */
function markPaid(id, date) {
  const r = db.rules.find(x => x.id === id);
  if (!r) return;
  if (isCardRule(r)) {
    const s = billStatus(r, date);
    return entryForm(undefined, { kind: 'Card bill payment', p: s.remaining || undefined, loan: r.loan, rule: r.id, ruleDue: date,
      date: date <= today() ? date : today(), note: 'Card bill · due ' + fmtShort(date) });
  }
  const kind = r.kind || 'Expense';
  const preset = { kind, p: r.p, rule: r.id, ruleDue: date, date: date <= today() ? date : today(), note: 'Reminder · due ' + fmtShort(date) };
  if (kind === 'Expense') Object.assign(preset, { item: r.title, category: r.category || 'Bills', who: 'Home' });
  else if (kind === 'Money given') Object.assign(preset, { reason: r.reason });
  else if (kind === 'Investment') Object.assign(preset, { invest: r.invest, loan: r.loan || r.title });
  else if (kind !== 'Repayment paid') preset.loan = r.loan || r.title;
  entryForm(undefined, preset);
}

/* ==========================================================================
   Budgets
   ========================================================================== */
function budgetForm() {
  sheet('Monthly budgets',
    '<p>Set a monthly limit for the categories you want to watch. Leave blank for no limit.</p>'
    + '<div class="grid">' + listOf('category').map((c, i) => field('b' + i, esc(c), 'number', db.budgets[c] ? db.budgets[c] / 100 : '', 'min="0" step="1" inputmode="numeric" placeholder="No limit"')).join('') + '</div>',
    d => finish(b => {
      b.budgets = {};
      listOf('category').forEach((c, i) => { const p = Math.round(Number(d['b' + i]) * 100); if (p > 0) b.budgets[c] = p; });
    }, 'Budgets saved'), 'Save budgets');
}

/* ==========================================================================
   Backup & restore
   ========================================================================== */
function restoreData(text) {
  let b;
  try { b = validateBook(JSON.parse(text)); } catch { return toast('This backup file is not valid.', 'error'); }
  confirmSheet('Restore this backup?', `This replaces everything in Kosh with ${b.entries.length} entries and ${b.rules.length} reminders.`,
    'Replace and restore', () => finish(n => {
      const keep = n.settings; // theme and backup settings belong to this phone, not the backup
      Object.keys(n).forEach(k => delete n[k]);
      Object.assign(n, b, { settings: keep });
    }, 'Backup restored'));
}
