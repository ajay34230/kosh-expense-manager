'use strict';
/* ==========================================================================
   Kosh · screens.js — one function per tab. Each returns HTML for <main>.
   Screens only READ data; all changes go through forms.js → commit().
   ========================================================================== */

/** UI state that is not saved (which tab, which period, search text…). */
const ui = { tab: 'Home', period: 'Month', anchor: today(), search: '', show: 'All',
             person: '', category: '', shop: '', platform: '' }; // filters shared by Ledger + Analysis

const TABS = [['Home', 'home'], ['Ledger', 'ledger'], ['Analysis', 'chart'], ['Planner', 'calendar'], ['More', 'gear']];

/* ---- Shared pieces ------------------------------------------------------- */

function row(e) {
  const m = KIND_META[e.kind], incoming = cashEffect(e) > 0;
  const title = isGiven(e) ? 'Given to ' + (e.who || '—') : e.item || e.loan || e.kind;
  const meta = [e.kind === 'Expense' ? '' : m.label, describe({ ...e, loan: e.loan === title ? '' : e.loan })].filter(Boolean).join(' · ');
  return `<button type="button" class="row" data-action="edit-entry" data-id="${e.id}">
      <span class="tile ${m.tone}">${icon(m.icon)}</span>
      <span class="grow"><span class="title">${esc(title)}</span>
        <span class="meta">${esc(meta || m.label)}</span></span>
      <span class="amt num ${incoming ? 'in' : 'out'}">${incoming ? '+' : ''}${money(e.p)}</span>
    </button>`;
}

/**
 * One compact bar for Ledger and Analysis: ‹ period › plus a Filters button,
 * then removable chips for whatever is filtered. Everything else lives in
 * the Filters sheet (filtersSheet).
 */
function periodControls() {
  const atEnd = ui.period === 'All time' || inPeriod(today(), ui.period, ui.anchor); // can't step into the future
  const active = activeFilters();
  return `<div class="periodbar">
      <button type="button" class="icon-btn" aria-label="Previous" data-action="step" data-value="-1" ${ui.period === 'All time' ? 'disabled' : ''}>${icon('left')}</button>
      <button type="button" class="period-label" data-action="filters"><small>${esc(ui.period)}</small><b>${esc(periodLabel(ui.period, ui.anchor))}</b></button>
      <button type="button" class="icon-btn" aria-label="Next" data-action="step" data-value="1" ${atEnd ? 'disabled' : ''}>${icon('right')}</button>
      <button type="button" class="btn sm filter-btn ${active.length ? 'on' : ''}" data-action="filters">${icon('filter')} Filters${active.length ? ` <span class="count">${active.length}</span>` : ''}</button>
    </div>
    ${active.length ? `<div class="chips">${active.map(([k, label]) =>
      `<button type="button" class="chip on" data-action="unfilter" data-value="${k}">${esc(label)} ✕</button>`).join('')}</div>` : ''}
    ${ui.person ? `<p class="muted">Shared expenses count ${esc(ui.person)}’s equal share in totals.</p>` : ''}`;
}

/* ---- Filters (date, person, category, shop, platform) ---------------------- */
const FILTERS = [['person', 'All people', 'Person'], ['category', 'All categories', 'Category'], ['shop', 'All shops', 'Shop'], ['platform', 'All platforms', 'Platform']];
const filtersOn = () => FILTERS.some(([k]) => ui[k]);

/** Does an entry pass the active filters? Person/category/shop/platform only apply to spending. */
function matchFilters(e) {
  if (!filtersOn()) return true;
  if (!isSpend(e) && !(isGiven(e) && ui.person && !ui.category && !ui.shop && !ui.platform)) return false; // a person filter also shows money given to them
  return (!ui.person || peopleOf(e).includes(ui.person))
    && (!ui.category || (e.category || 'Other') === ui.category)
    && (!ui.shop || e.shop === ui.shop)
    && (!ui.platform || e.platform === ui.platform);
}

/** Spending total; with a person selected, shared entries count only their share. */
const spendTotal = xs => ui.person
  ? sum(splitByPerson(xs.filter(isSpend)).filter(x => x.who === ui.person), x => x.p)
  : sum(xs.filter(isSpend), e => e.p);

/** Active filters as [key, label] for the removable chips. */
function activeFilters() {
  const list = FILTERS.filter(([k]) => ui[k]).map(([k]) => [k, ui[k]]);
  if (ui.tab === 'Ledger' && ui.show !== 'All') list.unshift(['show', ui.show]);
  return list;
}

/** Values that can be picked for each filter. */
function filterValues() {
  const spend = db.entries.filter(isSpend), uniq = xs => [...new Set(xs.filter(Boolean))];
  return { person: allPeople(), category: uniq([...listOf('category'), ...spend.map(e => e.category)]),
    shop: uniq(spend.map(e => e.shop)).sort(), platform: uniq(spend.map(e => e.platform)).sort() };
}

/** The Filters sheet: period, exact date, entry type (Ledger), person, category, shop, platform. */
function filtersSheet() {
  const values = filterValues();
  const f = sheet('Filters',
    `<div class="field">Period<div class="chips wrap">${PERIODS.map(p => `<label class="chip-radio"><input type="radio" name="period" value="${p}" ${p === ui.period ? 'checked' : ''}><span>${p}</span></label>`).join('')}</div></div>`
    + field('anchor', 'Show the period containing this date', 'date', ui.anchor, `max="${today()}"`)
    + (ui.tab === 'Ledger' ? `<div class="field">Entry type<div class="chips wrap">${Object.keys(SHOW).map(k => `<label class="chip-radio"><input type="radio" name="show" value="${k}" ${k === ui.show ? 'checked' : ''}><span>${k}</span></label>`).join('')}</div></div>` : '')
    + '<div class="grid">' + FILTERS.map(([k, all, label]) => `<label>${label}
        <select name="${k}"><option value="">${all}</option>${options(values[k], ui[k])}</select></label>`).join('') + '</div>',
    d => {
      ui.period = d.period; ui.anchor = d.anchor || today();
      if (d.show) ui.show = d.show;
      FILTERS.forEach(([k]) => { ui[k] = d[k] || ''; });
      closeSheet(); render();
    }, 'Show results',
    `<button type="button" class="btn block" style="margin-top:8px" data-action="clear-filters">Reset all</button>`);
  // picking an exact date switches to the Day view
  f.elements.anchor.onchange = () => { const day = f.querySelector('[name=period][value=Day]'); if (day) day.checked = true; };
}

/** Money given; with a person selected, only their share. */
const givenTotal = xs => ui.person
  ? sum(splitByPerson(xs.filter(isGiven)).filter(x => x.who === ui.person), x => x.p)
  : sum(xs.filter(isGiven), e => e.p);

const periodEntries = () => byNewest(db.entries.filter(e => inPeriod(e.date, ui.period, ui.anchor) && matchFilters(e)));

/* ---- Home ---------------------------------------------------------------- */
function homeScreen() {
  const month = today().slice(0, 7);
  const mine = db.entries.filter(e => e.date.startsWith(month) && e.date <= today());
  const spent = sum(mine.filter(isSpend), e => e.p);
  const soon = dueSoon(21).slice(0, 3);
  const recent = byNewest(db.entries).slice(0, 5);
  const budgets = Object.entries(db.budgets);
  const hour = new Date().getHours();

  return `
  <h1>${hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}</h1>
  <section class="hero"><span class="shine"></span>
    <small>AVAILABLE CASH</small>
    <strong class="num" data-count="${cashBalance()}" data-key="cash">${money(cashBalance())}</strong>
    <div class="metrics">
      <div><small>Spent this month</small><b class="num" data-count="${spent}" data-key="mspent">${money(spent)}</b></div>
      <div><small>Invested this month</small><b class="num" data-count="${sum(mine.filter(isInvest), e => e.p)}" data-key="minv"></b></div>
    </div>
  </section>

  <div class="quick stagger">
    ${[['Expense', 'bag', 'out', 'Expense'], ['Income', 'arrowIn', 'in', 'Income'], ['Lend', 'hand', 'loan', 'Lend'], ['SIP contribution', 'growth', 'invest', 'SIP']]
      .map(([k, ic, tone, label]) => `<button type="button" data-action="quick-add" data-kind="${k}"><span class="tile ${tone}">${icon(ic)}</span>${label}</button>`).join('')}
  </div>

  ${budgets.length ? `<div class="section-head"><h2>Budgets this month</h2><button class="link" data-action="go" data-value="Analysis">Details</button></div>
    <div class="card">${budgetBars(mine, budgets.slice(0, 3))}</div>`
    : `<div class="card" style="display:flex;gap:14px;align-items:center;margin-top:18px">
        <span class="tile invest">${icon('target')}</span><span class="grow"><b>Set a monthly budget</b><br><small>Get a gentle warning before you overspend.</small></span>
        <button class="btn sm" data-action="budgets">Set</button></div>`}

  <div class="section-head"><h2>Coming up</h2><span><button class="link" data-action="new-rule">+ Add</button><button class="link" data-action="go" data-value="Planner">Planner</button></span></div>
  ${soon.length ? `<div class="list stagger">${soon.map(({ r, d }) => `<div class="row" data-action="manage-rule" data-id="${r.id}">
      <span class="tile">${icon('bell')}</span>
      <span class="grow"><span class="title">${esc(r.title)}</span><span class="meta">${relDay(d)}${dueAmount(r, d) ? ' · ' + money(dueAmount(r, d)) : ''}</span></span>
      <button type="button" class="btn sm" data-action="mark-paid" data-id="${r.id}" data-date="${d}">Paid</button></div>`).join('')}</div>`
    : emptyState('calendar', 'Nothing due soon', 'Add bills, EMIs and SIPs to get reminded before they are due.',
        '<button class="btn primary" data-action="new-rule" style="margin-top:10px">New reminder</button>')}

  <div class="section-head"><h2>Recent activity</h2>${recent.length ? '<button class="link" data-action="go" data-value="Ledger">See all</button>' : ''}</div>
  ${recent.length ? `<div class="list stagger">${recent.map(row).join('')}</div>`
    : emptyState('wallet', 'Start your book', 'Add your opening cash or record your first purchase.',
        '<button class="btn primary" data-action="quick-add" data-kind="Opening cash" style="margin-top:10px">Add opening cash</button>')}`;
}

function budgetBars(monthEntries, budgets) {
  return `<div class="rank">${budgets.map(([cat, limit], i) => {
    const used = sum(monthEntries.filter(e => isSpend(e) && (e.category || 'Other') === cat), e => e.p), ratio = used / limit;
    return `<div><div class="line"><span>${esc(cat)}</span><span class="num"><b>${money(used)}</b> <small>of ${money(limit)}</small></span></div>
      <div class="track"><span class="grow-x ${ratio >= 1 ? 'danger' : ratio >= .8 ? 'warn' : ''}" style="width:${Math.min(100, ratio * 100)}%;--i:${i}"></span></div></div>`;
  }).join('')}</div>`;
}

/* ---- Ledger -------------------------------------------------------------- */
const SHOW = {
  All: () => true, Spending: isSpend, Given: isGiven, Income: e => e.kind === 'Income' || e.kind === 'Opening cash',
  Loans: e => isLoan(e) || isRepay(e), Cards: e => e.kind === 'Card purchase' || e.kind === 'Card bill payment',
  SIP: e => e.kind === 'SIP contribution',
};

function ledgerScreen() {
  return `<h1>Ledger</h1>
    ${periodControls()}
    <div class="search">${icon('search')}<input id="search" type="search" placeholder="Search people, items, shops…" value="${esc(ui.search)}" autocomplete="off"></div>
    <div id="results"></div>`;
}

/** Re-draw only the ledger list (called while typing in search). */
function ledgerResults() {
  const q = ui.search.toLowerCase().trim();
  const xs = periodEntries().filter(SHOW[ui.show])
    .filter(e => !q || Object.values(e).join(' ').toLowerCase().includes(q));
  const box = $('#results');
  if (!box) return;
  if (!xs.length) { box.innerHTML = emptyState('search', 'No matching entries', q ? 'Try a different word or period.' : 'Nothing recorded in this period.'); return; }
  const inflow = sum(xs.filter(e => cashEffect(e) > 0), e => e.p), out = spendTotal(xs);
  const days = new Map();
  for (const e of xs) (days.get(e.date) || days.set(e.date, []).get(e.date)).push(e);
  box.innerHTML = `<div class="stats stagger"><div class="stat"><small>Money in</small><b class="num amt in">${money(inflow)}</b></div>
      <div class="stat"><small>Spent</small><b class="num">${money(out)}</b></div>
      ${xs.some(isGiven) ? `<div class="stat"><small>Money given</small><b class="num">${money(givenTotal(xs))}</b></div>` : ''}</div>`
    + [...days].map(([d, list]) => `<div class="date-head" data-action="day" data-value="${d}" role="button"><span>${relDay(d)} ${icon('right', 'head-i')}</span><span class="num">${list.length} ${list.length === 1 ? 'entry' : 'entries'}</span></div>
      <div class="list stagger">${list.map(row).join('')}</div>`).join('');
  stagger(box);
}

/* ---- Analysis ------------------------------------------------------------ */
function analysisScreen() {
  const xs = periodEntries(), spend = xs.filter(isSpend), total = spendTotal(spend);
  let compare = '';
  if (ui.period !== 'All time') {
    const prevAnchor = shiftAnchor(ui.anchor, ui.period, -1);
    const prev = spendTotal(db.entries.filter(e => inPeriod(e.date, ui.period, prevAnchor) && matchFilters(e)));
    if (prev) {
      const change = Math.round(100 * (total - prev) / prev);
      compare = `<span class="pill ${change > 0 ? 'warn' : 'good'}">${change > 0 ? '▲' : '▼'} ${Math.abs(change)}% vs previous</span>`;
    }
  }
  const dims = [['For whom', 'who'], ['Shops & restaurants', 'shop'], ['Online platforms', 'platform'],
                ['Food occasions', 'food'], ['Food types', 'fast'], ['Purchase channel', 'channel']]
    .filter(([, k]) => spend.some(e => e[k]));
  const budgets = Object.entries(db.budgets);

  return `<h1>Analysis</h1>
    <p class="print-only">${esc(periodLabel(ui.period, ui.anchor))} · generated ${fmtDate(today())}</p>
    ${periodControls()}
    <section class="hero"><span class="shine"></span><small>${ui.person ? esc(ui.person.toUpperCase()) + ' · ' : ''}SPENT IN ${esc(periodLabel(ui.period, ui.anchor).toUpperCase())}</small>
      <strong class="num" data-count="${total}" data-key="pspend">${money(total)}</strong>
      <div class="metrics"><div><small>Entries</small><b class="num">${spend.length}</b></div>
        <div><small>Average entry</small><b class="num">${money(spend.length ? Math.round(total / spend.length) : 0)}</b></div></div>
    </section>
    ${compare ? `<div style="margin-top:10px">${compare}</div>` : ''}

    <div class="section-head"><h2>Where it went</h2></div>
    <div class="card">${splitChart(spend)}</div>

    ${ui.period === 'Month' ? `<div class="section-head"><h2>Budgets</h2><button class="link" data-action="budgets">${budgets.length ? 'Edit' : 'Set up'}</button></div>
      ${budgets.length ? `<div class="stats stagger">${budgets.map(([cat, limit]) => {
          const used = sum(spend.filter(e => (e.category || 'Other') === cat), e => e.p);
          return `<div class="stat budget">${ring(used / limit)}<div><b class="num" style="font-size:15px">${money(used)}</b><br>
            <small>${esc(cat)} · ${used > limit ? money(used - limit) + ' over' : money(limit - used) + ' left'}</small></div></div>`; }).join('')}</div>`
        : '<p>Set monthly limits to see how each category is tracking.</p>'}` : ''}

    ${xs.some(isGiven) ? `<div class="section-head"><h2>Money given</h2><b class="num">${money(givenTotal(xs))}</b></div>
      <div class="card"><h3>To whom</h3>${rankBars(splitByPerson(xs.filter(isGiven)), e => e.who)}</div>
      <div class="card"><h3>Why</h3>${rankBars(xs.filter(isGiven), e => e.reason || 'Other')}</div>` : ''}

    <div class="stagger">${dims.map(([title, k]) => `<section class="card"><h3>${title}</h3>${
      k === 'who' ? rankBars(splitByPerson(spend), e => e.who) : rankBars(spend.filter(e => e[k]), e => e[k])}</section>`).join('')}</div>

    <div class="actions"><button class="btn" data-action="print">${icon('printer')} Save PDF</button>
      <button class="btn" data-action="csv">${icon('download')} Export CSV</button></div>

    <h2>Report details</h2>
    ${xs.length ? `<div class="list stagger">${xs.map(row).join('')}</div>` : '<p>No entries in this period.</p>'}`;
}

/* ---- Planner ------------------------------------------------------------- */
function plannerScreen() {
  const rules = [...db.rules].sort((a, b) => (upcoming(a, today(), 1)[0] || '9999').localeCompare(upcoming(b, today(), 1)[0] || '9999'));
  return `<h1>Planner</h1>
    ${Device && !Device.alertsEnabled() ? `<div class="card" style="border-color:var(--warn)"><b>Notifications are off</b>
      <p>Turn on Kosh notifications in Android settings to get alerts outside the app.</p></div>` : ''}
    <div class="add-grid stagger">${ADD_TILES.map(([key, ic, label, sub]) => `<button type="button" class="add-tile t-${key}"
        data-action="${key === 'card' ? 'new-card' : 'new-rule'}" data-preset="${key}"><span class="glow"></span>
        <span class="tile">${icon(ic)}</span><b>${label}</b><small>${sub}</small></button>`).join('')}</div>
    <div class="stagger" style="margin-top:6px">${rules.map(r => {
      const next = upcoming(r, today(), 1)[0], late = recentUnpaid(r), last = lastDue(r);
      let progress = '';
      if (r.count) {
        let done = 0; for (let i = 0; i < r.count; i++) if (dueAt(r, i) < today() || r.paid.includes(dueAt(r, i))) done++;
        progress = `<div class="track" style="margin:12px 0 4px"><span class="grow-x" style="width:${100 * done / r.count}%"></span></div>
          <small>${done} of ${r.count} payments done</small>`;
      }
      if (isCardRule(r)) return cardBillCard(r);
      return `<article class="card" data-action="manage-rule" data-id="${r.id}" style="cursor:pointer">
        <div class="section-head"><h3>${esc(r.title)}</h3>
          <span class="pill">${REPEAT[r.every]}${r.count ? ' · ' + r.count + '×' : r.end ? ' · until ' + fmtShort(r.end) : ''}</span></div>
        <p>${next ? `Next due <b>${relDay(next)}</b>${r.p ? ' · ' + money(r.p) : ''} · alert ${fmtShort(nextAlert(r, next))} at ${esc(r.time)}` : 'Schedule complete' + (last ? ' · ended ' + fmtShort(last) : '')}</p>
        ${late ? `<div class="actions"><span class="pill danger" style="align-self:center">${fmtShort(late)} not marked paid</span>
            <button class="btn sm primary" data-action="mark-paid" data-id="${r.id}" data-date="${late}">Mark paid</button></div>`
          : next && next <= addDays(today(), 7) ? `<div class="actions"><button class="btn sm primary" data-action="mark-paid" data-id="${r.id}" data-date="${next}">Mark ${fmtShort(next)} paid</button></div>` : ''}
        ${progress}
        ${isInvest(r) ? `<small>Invested so far: <b class="num">${money(sum(db.entries.filter(e => isInvest(e) && e.loan === (r.loan || r.title)), e => e.p))}</b></small>` : ''}
      </article>`; }).join('')}</div>
    ${rules.length ? '' : emptyState('bell', 'No reminders yet', 'Choose the first due date and how often it repeats. Kosh reminds you before each one.')}`;
}

/* ---- Settings (the "More" tab) ------------------------------------------
   Sections: Accounts · Organise · Your data · Appearance · About */
const menuRow = (action, ic, tone, title, meta) => `<button type="button" class="row" data-action="${action}">
    <span class="tile ${tone}">${icon(ic)}</span><span class="grow"><span class="title">${title}</span><span class="meta">${meta}</span></span>${icon('right', 'chev')}</button>`;

function moreScreen() {
  const asof = db.entries.filter(e => e.date <= today());
  const balances = [
    ['To receive', totalOf(asof, 'Lend') - totalOf(asof, 'Repayment received'), 'arrowIn', 'in'],
    ['You owe', totalOf(asof, 'Borrow') - totalOf(asof, 'Repayment paid'), 'hand', 'loan'],
    ['Card dues', totalOf(asof, 'Card purchase') - totalOf(asof, 'Card bill payment'), 'card', 'out'],
    ['Invested', sum(asof.filter(isInvest), e => e.p), 'growth', 'invest'],
  ];
  const nBudgets = Object.keys(db.budgets).length;
  return `<h1>Settings</h1>
    <h2>Accounts</h2>
    <div class="stats stagger">${balances.map(([k, n, ic, tone], i) => `<div class="stat"><span class="tile ${tone}">${icon(ic)}</span>
      <small>${k}</small><b class="num" data-count="${n}" data-key="bal${i}">${money(n)}</b></div>`).join('')}</div>
    <div class="list" style="margin-top:10px">${menuRow('accounts', 'wallet', '', 'Loans & cards', 'Who owes what, unpaid card balances')}</div>

    <h2>Organise</h2>
    <div class="list stagger">
      ${menuRow('lists', 'ledger', 'invest', 'Categories & lists', `${listOf('category').length} categories · ${listOf('people').length} people · food lists`)}
      ${menuRow('budgets', 'target', 'out', 'Monthly budgets', nBudgets ? nBudgets + ' category limit' + (nBudgets > 1 ? 's' : '') : 'No limits set')}
      ${menuRow('go', 'bell', 'loan', 'Payment reminders', db.rules.length + ' reminder' + (db.rules.length === 1 ? '' : 's')).replace('data-action="go"', 'data-action="go" data-value="Planner"')}
    </div>

    <h2>Your data</h2>
    ${cloudCard()}
    <div class="list stagger" style="margin-top:10px">
      ${menuRow('backup', 'download', '', 'Save backup file', 'A copy of everything, saved on this phone')}
      ${menuRow('restore', 'upload', '', 'Restore from file', 'Replace Kosh data with a backup file')}
      ${menuRow('csv', 'printer', '', 'Export this month as CSV', 'Opens in Excel or Google Sheets')}
    </div>

    <h2>Appearance</h2>
    <div class="card">${segmented('theme', 'Theme', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark'], ['anime', 'Anime ✿'], ['fun', 'Fun 🎈']], db.settings.theme)}</div>

    <div class="card flat" style="display:flex;gap:12px;align-items:center;margin-top:22px"><span class="tile">${icon('shield')}</span>
      <small>Kosh keeps everything on this phone. Nothing is uploaded unless you turn on Google Drive backup. Version 1.0</small></div>`;
}

/** Loans & cards detail sheet (opened from Settings → Accounts). */
function accountsSheet() {
  const openLoans = db.entries.filter(e => isLoan(e) && remaining(e) > 0);
  const cards = cardNames().map(n => [n, cardBalance(n)]).filter(([, b]) => b > 0);
  sheet('Loans & cards', `
    <h3>Open loans</h3>
    ${openLoans.length ? `<div class="list stagger" style="margin:8px 0 18px">${openLoans.map(e => `<button type="button" class="row" data-action="edit-entry" data-id="${e.id}">
        <span class="tile loan">${icon('hand')}</span><span class="grow"><span class="title">${esc(e.loan)}</span>
        <span class="meta">${e.kind === 'Lend' ? 'Owes you' : 'You owe'} · since ${fmtShort(e.date)}${e.due ? ' · due ' + fmtShort(e.due) : ''}</span></span>
        <span class="amt num">${money(remaining(e))}</span></button>`).join('')}</div>` : '<p>No open loans.</p>'}
    <h3>Card bills</h3>
    <div class="stagger" style="margin:6px 0 10px">${db.rules.filter(isCardRule).map(cardBillCard).join('')}</div>
    <button type="button" class="btn block" data-action="new-card">${icon('plus')} Add card bill reminder</button>
    <h3 style="margin-top:18px">Recorded card balances</h3>
    ${cards.length ? `<div class="list stagger" style="margin-top:8px">${cards.map(([n, b]) => `<div class="row" style="cursor:default"><span class="tile out">${icon('card')}</span>
        <span class="grow"><span class="title">${esc(n)}</span><span class="meta">Unpaid balance</span></span><span class="amt num">${money(b)}</span></div>`).join('')}</div>` : '<p>No unpaid card balances.</p>'}`, null);
  stagger($('#form'));
}

/** An entry for "Wife, Mother" counts half for each (paise split fairly). */
function splitByPerson(xs) {
  return xs.flatMap(e => {
    const ps = peopleOf(e), n = ps.length;
    return ps.map((who, i) => ({ who, p: Math.floor(e.p / n) + (i < e.p % n ? 1 : 0) }));
  });
}

/* Planner "add" tiles → reminder presets (ruleForm reads these) */
const ADD_TILES = [['bill', 'bell', 'Bill', 'Rent, power, phone'], ['emi', 'hand', 'Loan EMI', 'Home, car, personal'],
  ['sip', 'growth', 'SIP', 'Monthly mutual fund'], ['invest', 'piggy', 'Investment', 'FD, RD, PPF, gold…'],
  ['card', 'card', 'Card bill', 'Statement & dues'], ['custom', 'sparkle', 'Custom', 'Anything else']];
const PRESETS = {
  bill: { kind: 'Expense', category: 'Bills', heading: 'New bill', label: 'Bill name', ph: 'Electricity, rent, Wi-Fi…' },
  emi: { kind: 'Expense', category: 'Loan EMI', count: 12, heading: 'New loan EMI', label: 'Loan name', ph: 'Home loan, car loan…' },
  sip: { kind: 'SIP contribution' },
  invest: { kind: 'Investment', heading: 'New investment', label: 'Investment name', ph: 'SBI RD, PPF, gold scheme…' },
  custom: {},
};

const SCREENS = { Home: homeScreen, Ledger: ledgerScreen, Analysis: analysisScreen, Planner: plannerScreen, More: moreScreen };
