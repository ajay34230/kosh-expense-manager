'use strict';
/* ==========================================================================
   Kosh · app.js — starts the app, draws the current tab, and routes every
   tap. Buttons declare what they do with data-action="…"; the table
   ACTIONS below maps each action to a function. To add a button:
     1. put data-action="my-thing" on it (plus any data-id / data-value)
     2. add  'my-thing': el => { … }  to ACTIONS
   ========================================================================== */

let lastTabIndex = 0;

/** Draw the whole current screen (cheap — it's a few dozen elements). */
function render() {
  const index = TABS.findIndex(([t]) => t === ui.tab);
  const dir = index > lastTabIndex ? 'from-right' : index < lastTabIndex ? 'from-left' : '';
  lastTabIndex = index;

  $('#view').innerHTML = `<div class="screen ${dir}">${SCREENS[ui.tab]()}</div>`;
  $('#nav').innerHTML = '<span class="indicator"></span>' + TABS.map(([t, ic]) =>
    `<button type="button" class="${t === ui.tab ? 'on' : ''}" data-action="go" data-value="${t}" aria-label="${t === 'More' ? 'Settings' : t}">${icon(ic)}${t === 'More' ? 'Settings' : t}</button>`).join('');

  if (ui.tab === 'Ledger') {
    ledgerResults();
    $('#search').oninput = e => { ui.search = e.target.value; ledgerResults(); };
  }
  stagger($('#view'));
  countUp($('#view'));
  fillRings($('#view'));
  document.body.dataset.tab = ui.tab; // CSS shows the + button only where adding makes sense
  requestAnimationFrame(moveIndicator);
}

function go(tab) {
  if (tab !== ui.tab) ui.search = ''; // filters stay on between Ledger and Analysis
  ui.tab = tab;
  render();
  scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
}

/* ---- Theme --------------------------------------------------------------- */
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function applyTheme(animate) {
  const choice = db.settings.theme || 'auto';
  const dark = choice !== 'anime' && choice !== 'fun' && choice === 'dark' || (choice === 'auto' && (Device && Device.isNight ? Device.isNight() : darkQuery.matches));
  const root = document.documentElement;
  if (animate) { root.classList.add('theme-fade'); setTimeout(() => root.classList.remove('theme-fade'), 450); }
  root.dataset.theme = choice === 'anime' || choice === 'fun' ? choice : dark ? 'dark' : 'light';
  choice === 'anime' ? Anime.start() : Anime.stop();
  choice === 'fun' ? Fun.start() : Fun.stop();
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
  if (choice === 'fun') return Fun.applyTod(); // Fun theme picks day/night colours itself
  if (Device && Device.chrome) Device.chrome(choice === 'anime' ? '#0b0a2a' : bg, !dark && choice !== 'anime'); // match Android status/nav bars
}
darkQuery.addEventListener?.('change', () => applyTheme(true));

/* ---- Files --------------------------------------------------------------- */
function fileOut(name, data) {
  if (Device) return Device.exportFile(name, data);
  const url = URL.createObjectURL(new Blob([data])), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function exportCsv() {
  const keys = ['date', 'kind', 'amountINR', 'category', 'item', 'shop', 'platform', 'channel', 'who', 'reason', 'food', 'fast', 'loan', 'due', 'note'];
  // Prefix risky leading characters so spreadsheets never run them as formulas.
  const q = x => '"' + String(x ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"';
  const rows = periodEntries().map(e => keys.map(k => k === 'amountINR' ? e.p / 100 : e[k]));
  fileOut('Kosh-' + periodLabel(ui.period, ui.anchor).replace(/\W+/g, '-') + '.csv', '﻿' + [keys, ...rows].map(a => a.map(q).join(',')).join('\r\n'));
}

function pickBackup() {
  if (Device) return Device.restore();
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.json,application/json';
  input.onchange = async () => input.files[0] && restoreData(await input.files[0].text());
  input.click();
}

/* ---- Tap routing --------------------------------------------------------- */
const ACTIONS = {
  'go':             el => go(el.dataset.value),
  'close-sheet':    () => closeSheet(),
  'quick-add':      el => entryForm(undefined, { kind: el.dataset.kind }),
  'edit-entry':     el => { const e = db.entries.find(x => x.id === el.dataset.id); if (e) entryForm(e); },
  'delete-entry':   el => deleteEntry(el.dataset.id),
  'new-rule':       el => ruleForm(undefined, { ...(PRESETS[el.dataset.preset] || {}) }),
  'manage-rule':    el => manageRule(el.dataset.id),
  'edit-rule':      el => { const r = db.rules.find(x => x.id === el.dataset.id); isCardRule(r) ? cardForm(r) : ruleForm(r); },
  'new-card':       () => cardForm(),
  'edit-card':      el => cardForm(db.rules.find(x => x.id === el.dataset.id)),
  'card-bill':      el => billForm(el.dataset.id, el.dataset.date),
  'remove-rule':    el => confirmSheet('Remove this reminder?', 'Future alerts for this series will stop. Past entries stay.', 'Remove',
                      () => finish(b => { b.rules = b.rules.filter(x => x.id !== el.dataset.id); }, 'Reminder removed')),
  'skip':           el => setRuleDate(el.dataset.id, el.dataset.date, 'skip', true),
  'unskip':         el => setRuleDate(el.dataset.id, el.dataset.date, 'skip', false),
  'mark-paid':      el => markPaid(el.dataset.id, el.dataset.date),
  'budgets':        () => budgetForm(),
  'period':         el => { ui.period = el.dataset.value; ui.anchor = today(); render(); },
  'step':           el => { ui.anchor = shiftAnchor(ui.anchor, ui.period, Number(el.dataset.value)); render(); },
  'show':           el => { ui.show = el.dataset.value; render(); },
  'filter-category':el => { ui.category = el.dataset.value; go('Ledger'); },
  'clear-filters':  () => { FILTERS.forEach(([k]) => { ui[k] = ''; }); ui.show = 'All'; ui.period = 'Month'; ui.anchor = today(); closeSheet(); render(); },
  'filters':        () => filtersSheet(),
  'unfilter':       el => { ui[el.dataset.value] = el.dataset.value === 'show' ? 'All' : ''; render(); },
  'day':            el => { ui.period = 'Day'; ui.anchor = el.dataset.value; render(); scrollTo({ top: 0 }); },
  'print':          () => Device ? Device.printPage() : print(),
  'csv':            () => { if (ui.tab === 'More') { ui.period = 'Month'; ui.anchor = today(); } exportCsv(); },
  'backup':         () => fileOut('Kosh-backup-' + today() + '.json', JSON.stringify(db)),
  'restore':        () => pickBackup(),
  'cloud-signin':   () => cloudSignIn(),
  'cloud-signout':  () => cloudSignOut(),
  'backup-now':     () => backupNow(),
  'backups':        () => backupsSheet(),
  'restore-cloud':  el => restoreCloud(el.dataset.id),
  'delete-backups': () => deleteBackups(),
  'list-add':       el => listActions.add(el.dataset.key),
  'list-remove':    el => listActions.remove(el.dataset.key, el.dataset.value),
  'list-rename':    el => listActions.rename(el.dataset.key, el.dataset.value),
  'list-reset':     el => listActions.reset(el.dataset.key),
  'lists':          () => listsSheet(),
  'accounts':       () => accountsSheet(),
  'tod':            () => Fun.toggleTod(),
  'keep':           el => changeKeep(Number(el.dataset.value)),
};

document.addEventListener('click', e => {
  if (e.target.closest('[data-stop]')) return; // e.g. a checkbox inside a tappable row
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const run = ACTIONS[el.dataset.action];
  if (run) { e.preventDefault(); run(el); }
});

// Theme switch lives in a normal radio group on the More screen.
document.addEventListener('change', e => {
  if (e.target.name === 'theme' && e.target.closest('#view')) {
    if (commit(b => { b.settings.theme = e.target.value; })) applyTheme(true);
  }
});

// Tapping the dimmed backdrop closes the sheet.
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });
$('#sheet').addEventListener('cancel', e => { e.preventDefault(); closeSheet(); });

/** Android back button (called from Home.java). Returns true if handled. */
function back() {
  if ($('#sheet').open) { closeSheet(); return true; }
  if (ui.tab !== 'Home') { go('Home'); return true; }
  return false;
}

/** Show a banner when a reminder's alert day is today (or a backup is overdue). */
function showDueAlert() {
  if (backupOverdue() && !cloudAccount()) return banner('upload', 'Time to back up', 'Your data is only on this phone', () => go('More'));
  const hit = db.rules.map(r => ({ r, d: upcoming(r, today(), 15).find(d => leadsOf(r).some(l => alertDay(d, l) === today())) })).find(x => x.d);
  if (hit) banner('bell', hit.r.title, 'Due ' + relDay(hit.d).toLowerCase() + (hit.r.p ? ' · ' + money(hit.r.p) : ''), () => manageRule(hit.r.id));
}

function banner(iconName, title, text, onTap) {
  const b = document.createElement('button');
  b.className = 'due-alert';
  b.innerHTML = `${icon(iconName)}<span class="grow">${esc(title)}<br><small>${esc(text)}</small></span>`;
  const dismiss = () => { b.classList.add('gone'); setTimeout(() => b.remove(), 300); };
  b.onclick = () => { dismiss(); onTap(); };
  document.body.appendChild(b);
  setTimeout(dismiss, 7000);
}

/* ---- Start --------------------------------------------------------------- */
applyTheme(false);
render();
hideSplash();
if (recoveredFromBackup) setTimeout(() => banner('shield', 'Data recovered',
  db.entries.length ? 'Your latest save was damaged, so Kosh opened the copy before it.' : 'Saved data was damaged. Restore a backup from Accounts.', () => go('More')), 1000);
else setTimeout(showDueAlert, 1200);
setTimeout(autoBackup, 2000);
