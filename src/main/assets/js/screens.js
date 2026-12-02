'use strict';
/* ==========================================================================
   Kosh · screens.js — one function per tab. Each returns HTML for <main>.
   Screens only READ data; all changes go through forms.js → commit().
   ========================================================================== */

/** UI state that is not saved (which tab, which period, search text…). */
const ui = { tab: 'Home', period: 'Month', anchor: today(), search: '', show: 'All',
             person: '', category: '', shop: '', platform: '' }; // filters shared by Ledger + Analysis

const TABS = [['Home', 'home'], ['Ledger', 'ledger'], ['Analysis', 'chart'], ['Planner', 'calendar'], ['More', 'more']];

/* ---- Shared pieces ------------------------------------------------------- */

function row(e) {
  const m = KIND_META[e.kind], incoming = cashEffect(e) > 0;
  const title = e.item || e.loan || e.kind;
  const meta = [e.kind === 'Expense' ? '' : m.label, describe({ ...e, loan: e.loan === title ? '' : e.loan })].filter(Boolean).join(' · ');
  return `<button type="button" class="row" data-action="edit-entry" data-id="${e.id}">
      <span class="tile ${m.tone}">${icon(m.icon)}</span>
      <span class="grow"><span class="title">${esc(title)}</span>
        <span class="meta">${esc(meta || m.label)}</span></span>
      <span class="amt num ${incoming ? 'in' : 'out'}">${incoming ? '+' : ''}${money(e.p)}</span>
    </button>`;
}

function periodControls() {
  const atEnd = inPeriod(today(), ui.period, ui.anchor); // can't step into the future
  return `<div class="chips">${PERIODS.map(p => `<button type="button" class="chip ${p === ui.period ? 'on' : ''}" data-action="period" data-value="${p}">${p}</button>`).join('')}</div>
    ${ui.period === 'All time' ? '' : `<div class="stepper">
      <button type="button" aria-label="Previous" data-action="step" data-value="-1">${icon('left')}</button>
      <b>${esc(periodLabel(ui.period, ui.anchor))}</b>
      <button type="button" aria-label="Next" data-action="step" data-value="1" ${atEnd ? 'disabled' : ''}>${icon('right')}</button></div>`}`;
}

/* ---- Filters (date, person, category, shop, platform) ---------------------- */
const FILTERS = [['person', 'All people'], ['category', 'All categories'], ['shop', 'All shops'], ['platform', 'All platforms']];
const filtersOn = () => FILTERS.some(([k]) => ui[k]);

/** Does an entry pass the active filters? Person/category/shop/platform only apply to spending. */
function matchFilters(e) {
  if (!filtersOn()) return true;
  if (!isSpend(e)) return false;
  return (!ui.person || peopleOf(e).includes(ui.person))
    && (!ui.category || (e.category || 'Other') === ui.category)
    && (!ui.shop || e.shop === ui.shop)
    && (!ui.platform || e.platform === ui.platform);
}

/** Spending total; with a person selected, shared entries count only their share. */
const spendTotal = xs => ui.person
  ? sum(splitByPerson(xs.filter(isSpend)).filter(x => x.who === ui.person), x => x.p)
  : sum(xs.filter(isSpend), e => e.p);

function filterBar() {
  const spend = db.entries.filter(isSpend);
  const values = { person: allPeople(), category: CATEGORIES,
    shop: [...new Set(spend.map(e => e.shop).filter(Boolean))].sort(),
    platform: [...new Set(spend.map(e => e.platform).filter(Boolean))].sort() };
  return `<div class="filters">
      <label class="fpill ${ui.period === 'Day' ? 'on' : ''}">${icon('calendar')}<span>${ui.period === 'Day' ? fmtShort(ui.anchor) : 'Pick date'}</span>
        <input type="date" id="pickDate" value="${ui.anchor}" max="${today()}" aria-label="Pick a date"></label>
      ${FILTERS.filter(([k]) => values[k].length || ui[k]).map(([k, all]) => `<select class="fpill ${ui[k] ? 'on' : ''}" data-filter="${k}" aria-label="${all}">
          <option value="">${all}</option>${options(values[k], ui[k])}</select>`).join('')}
      ${filtersOn() || ui.period === 'Day' ? `<button type="button" class="fpill clear" data-action="clear-filters">${icon('close')}Clear</button>` : ''}
    </div>
    ${ui.person ? `<p class="muted">Shared expenses count ${esc(ui.person)}’s equal share in totals.</p>` : ''}`;
}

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
      <div><small>Invested this month</small><b class="num" data-count="${totalOf(mine, 'SIP contribution')}" data-key="minv"></b></div>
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

  <div class="section-head"><h2>Coming up</h2><button class="link" data-action="go" data-value="Planner">Planner</button></div>
  ${soon.length ? `<div class="list stagger">${soon.map(({ r, d }) => `<div class="row" data-action="manage-rule" data-id="${r.id}">
      <span class="tile">${icon('bell')}</span>
      <span class="grow"><span class="title">${esc(r.title)}</span><span class="meta">${relDay(d)}${r.p ? ' · ' + money(r.p) : ''}</span></span>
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
  All: () => true, Spending: isSpend, Income: e => e.kind === 'Income' || e.kind === 'Opening cash',
  Loans: e => isLoan(e) || isRepay(e), Cards: e => e.kind === 'Card purchase' || e.kind === 'Card bill payment',
  SIP: e => e.kind === 'SIP contribution',
};

function ledgerScreen() {
  return `<h1>Ledger</h1>
    ${periodControls()}
    ${filterBar()}
    <div class="search">${icon('search')}<input id="search" type="search" placeholder="Search people, items, shops…" value="${esc(ui.search)}" autocomplete="off"></div>
    <div class="chips">${Object.keys(SHOW).map(k => `<button type="button" class="chip ${k === ui.show ? 'on' : ''}" data-action="show" data-value="${k}">${k}</button>`).join('')}
</div>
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
      <div class="stat"><small>Spent</small><b class="num">${money(out)}</b></div></div>`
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
    ${filterBar()}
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
    <button class="btn primary block" data-action="new-rule">${icon('plus')} New reminder</button>
    <div class="stagger" style="margin-top:6px">${rules.map(r => {
      const next = upcoming(r, today(), 1)[0], late = recentUnpaid(r), last = lastDue(r);
      let progress = '';
      if (r.count) {
        let done = 0; for (let i = 0; i < r.count; i++) if (dueAt(r, i) < today() || r.paid.includes(dueAt(r, i))) done++;
        progress = `<div class="track" style="margin:12px 0 4px"><span class="grow-x" style="width:${100 * done / r.count}%"></span></div>
          <small>${done} of ${r.count} payments done</small>`;
      }
      return `<article class="card" data-action="manage-rule" data-id="${r.id}" style="cursor:pointer">
        <div class="section-head"><h3>${esc(r.title)}</h3>
          <span class="pill">${REPEAT[r.every]}${r.count ? ' · ' + r.count + '×' : r.end ? ' · until ' + fmtShort(r.end) : ''}</span></div>
        <p>${next ? `Next due <b>${relDay(next)}</b>${r.p ? ' · ' + money(r.p) : ''} · alert ${fmtShort(alertDay(next, r.lead))} at ${esc(r.time)}` : 'Schedule complete' + (last ? ' · ended ' + fmtShort(last) : '')}</p>
        ${late ? `<div class="actions"><span class="pill danger" style="align-self:center">${fmtShort(late)} not marked paid</span>
            <button class="btn sm primary" data-action="mark-paid" data-id="${r.id}" data-date="${late}">Mark paid</button></div>`
          : next && next <= addDays(today(), 7) ? `<div class="actions"><button class="btn sm primary" data-action="mark-paid" data-id="${r.id}" data-date="${next}">Mark ${fmtShort(next)} paid</button></div>` : ''}
        ${progress}
      </article>`; }).join('')}</div>
    ${rules.length ? '' : emptyState('bell', 'No reminders yet', 'Choose the first due date and how often it repeats. Kosh reminds you before each one.')}`;
}

/* ---- More ---------------------------------------------------------------- */
function moreScreen() {
  const asof = db.entries.filter(e => e.date <= today());
  const cards = cardNames().map(n => [n, cardBalance(n)]).filter(([, b]) => b > 0);
  const balances = [
    ['Money to receive', totalOf(asof, 'Lend') - totalOf(asof, 'Repayment received'), 'arrowIn', 'in'],
    ['Borrowed, still owed', totalOf(asof, 'Borrow') - totalOf(asof, 'Repayment paid'), 'hand', 'loan'],
    ['Card outstanding', totalOf(asof, 'Card purchase') - totalOf(asof, 'Card bill payment'), 'card', 'out'],
    ['Total SIP invested', totalOf(asof, 'SIP contribution'), 'growth', 'invest'],
  ];
  const openLoans = db.entries.filter(e => isLoan(e) && remaining(e) > 0);
  return `<h1>Accounts</h1>
    <div class="stats stagger">${balances.map(([k, n, ic, tone], i) => `<div class="stat"><span class="tile ${tone}">${icon(ic)}</span>
      <small>${k}</small><b class="num" data-count="${n}" data-key="bal${i}">${money(n)}</b></div>`).join('')}</div>

    ${openLoans.length ? `<h2>Open loans</h2><div class="list stagger">${openLoans.map(e => `<button type="button" class="row" data-action="edit-entry" data-id="${e.id}">
        <span class="tile loan">${icon('hand')}</span><span class="grow"><span class="title">${esc(e.loan)}</span>
        <span class="meta">${e.kind === 'Lend' ? 'Owes you' : 'You owe'} · since ${fmtShort(e.date)}${e.due ? ' · due ' + fmtShort(e.due) : ''}</span></span>
        <span class="amt num">${money(remaining(e))}</span></button>`).join('')}</div>` : ''}
    ${cards.length ? `<h2>Cards</h2><div class="list stagger">${cards.map(([n, b]) => `<div class="row" style="cursor:default"><span class="tile out">${icon('card')}</span>
        <span class="grow"><span class="title">${esc(n)}</span><span class="meta">Unpaid balance</span></span><span class="amt num">${money(b)}</span></div>`).join('')}</div>` : ''}

    <h2>Appearance</h2>
    <div class="card">${segmented('theme', 'Theme', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark'], ['anime', 'Anime ✿']], db.settings.theme)}</div>

    <h2>Budgets</h2>
    <div class="card" style="display:flex;gap:14px;align-items:center"><span class="tile invest">${icon('target')}</span>
      <span class="grow"><b>${Object.keys(db.budgets).length || 'No'} category limit${Object.keys(db.budgets).length === 1 ? '' : 's'}</b><br><small>Monthly spending limits</small></span>
      <button class="btn sm" data-action="budgets">Manage</button></div>

    <h2>Google Drive backup</h2>
    ${cloudCard()}

    <h2>Backup file</h2>
    <div class="card"><p>Save or restore a backup file on this phone. Backup files are readable, so keep them somewhere safe.</p>
      <div class="actions"><button class="btn" data-action="backup">${icon('download')} Save backup</button>
        <button class="btn" data-action="restore">${icon('upload')} Restore</button></div></div>

    <div class="card flat" style="display:flex;gap:12px;align-items:center;margin-top:22px"><span class="tile">${icon('shield')}</span>
      <small>Kosh keeps everything on this phone. Nothing is uploaded. Version 0.2</small></div>`;
}

/** An entry for "Wife, Mother" counts half for each (paise split fairly). */
function splitByPerson(xs) {
  return xs.flatMap(e => {
    const ps = peopleOf(e), n = ps.length;
    return ps.map((who, i) => ({ who, p: Math.floor(e.p / n) + (i < e.p % n ? 1 : 0) }));
  });
}

const SCREENS = { Home: homeScreen, Ledger: ledgerScreen, Analysis: analysisScreen, Planner: plannerScreen, More: moreScreen };
