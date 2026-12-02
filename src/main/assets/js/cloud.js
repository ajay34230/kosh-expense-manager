'use strict';
/* ==========================================================================
   Kosh · cloud.js — Google Drive backups.

   Backups are dated copies of the whole book, stored in the private Kosh
   folder of the user's own Google Drive (Cloud.java does the Drive calls).
     • Back up now / automatic backup (daily or weekly, when the app opens)
     • Backup reminder notification when overdue (Bell.java)
     • List backups → tap to restore, tick several to delete
     • Keeps the newest N (settings.backupKeep, default 15); older ones are
       removed after each backup
   ========================================================================== */

const BACKUP_GAP = { daily: 864e5, weekly: 7 * 864e5 };
const cloudState = { busy: false };

/* ---- Bridge: Device.cloud(op, arg, id) → cloudResult(id, ok, payload) ---- */
const cloudWaiting = new Map();
function cloudCall(op, arg = '') {
  return new Promise((resolve, reject) => {
    if (!Device || !Device.cloud) return reject(new Error('Google backup works in the Android app'));
    const id = uid();
    cloudWaiting.set(id, { resolve, reject });
    Device.cloud(op, typeof arg === 'string' ? arg : JSON.stringify(arg), id);
  });
}
/** Called by Home.java when Drive answers. */
function cloudResult(id, ok, payload) {
  const w = cloudWaiting.get(id);
  if (!w) return;
  cloudWaiting.delete(id);
  ok ? w.resolve(payload) : w.reject(new Error(payload));
}

const cloudAccount = () => (Device && Device.cloudAccount ? Device.cloudAccount() : '');
/* Plain-language versions of the codes Cloud.java sends back. */
const CLOUD_ERRORS = {
  signin: 'Please sign in to Google again.',
  setup: 'Google hasn’t approved this app yet: one-time setup needed.',
  api: 'Turn on the Google Drive API in your Google Cloud project.',
  offline: 'No internet connection.',
  cancelled: 'Sign-in was cancelled.',
};
const cloudError = e => CLOUD_ERRORS[e.message] || e.message;
const SHA1 = '73:C6:3A:09:04:17:14:18:54:E7:5A:93:04:CB:A3:4B:44:96:4B:75';

/** Step-by-step help when Google refuses sign-in because setup is missing. */
function cloudHelpSheet(reason) {
  sheet('Finish Google setup',
    `<p class="note">${esc(cloudError({ message: reason }))} Google only allows Drive sign-in for apps registered by their developer. Do this once at <b>console.cloud.google.com</b>:</p>
     <ol class="steps">
       <li>APIs &amp; Services → Library → <b>Google Drive API</b> → Enable</li>
       <li>Google Auth Platform → Audience → External → add <b>your Gmail as a Test user</b></li>
       <li>Data access → add scope <b>…/auth/drive.appdata</b></li>
       <li>Clients → Create → <b>Android</b>, with:</li>
     </ol>
     <label>Package name<input readonly value="in.kosh.book" onclick="this.select()"></label>
     <label>SHA-1 certificate fingerprint<input readonly value="${SHA1}" onclick="this.select()" style="font-size:12px;letter-spacing:-.2px"></label>
     <p class="muted">Wait about 5 minutes after saving, then try again. Until then, “Save to Drive” works without sign-in.</p>
     <div class="actions"><button type="button" class="btn primary" data-action="cloud-signin">${icon('cloud')} Try again</button>
       <button type="button" class="btn" data-action="backup">${icon('upload')} Save to Drive</button></div>`, null);
}

/** "3 min ago", "Yesterday", … */
function ago(ms) {
  if (!ms) return 'Never';
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'Just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  return relDay(iso(new Date(ms)));
}
const backupOverdue = () => {
  const gap = BACKUP_GAP[db.settings.backupEvery];
  return gap && Date.now() - Math.max(db.settings.lastBackup, db.settings.backupFrom) > gap;
};

/* ---- Actions ------------------------------------------------------------ */

async function cloudSignIn() {
  setBusy(true);
  let ok = false;
  try {
    const { email } = await cloudCall('signin');
    toast('Connected to ' + email);
    ok = true;
  } catch (e) {
    if (e.message === 'setup' || e.message === 'api') { setBusy(false); return cloudHelpSheet(e.message); }
    toast(cloudError(e), 'error');
  }
  setBusy(false);
  render();
  if (ok && !db.settings.lastBackup) backupNow(); // first backup right away
}

function cloudSignOut() {
  confirmSheet('Disconnect Google Drive?', 'Your backups stay in Google Drive. Kosh will stop backing up until you connect again.',
    'Disconnect', async () => { await cloudCall('signout').catch(() => {}); closeSheet(); render(); toast('Disconnected'); });
}

/** Upload a backup now. silent = automatic backup (no success toast). */
async function backupNow(silent = false) {
  if (cloudState.busy) return;
  setBusy(true);
  try {
    const stamp = new Date();
    const name = 'Kosh ' + iso(stamp) + ' ' + stamp.toTimeString().slice(0, 8).replaceAll(':', '-') + '.json';
    const r = await cloudCall('backup', { name, data: JSON.stringify(db), entries: db.entries.length, keep: db.settings.backupKeep });
    commit(b => { b.settings.lastBackup = stamp.getTime(); });
    if (!silent) toast(r.removed ? `Backed up · ${r.removed} old backup${r.removed > 1 ? 's' : ''} removed` : 'Backed up to Google Drive');
  } catch (e) {
    if (!silent) toast(cloudError(e), 'error');
  }
  setBusy(false);
  if (ui.tab === 'More') render();
}

/** On app start: back up automatically if a scheduled backup is due. */
function autoBackup() {
  if (cloudAccount() && backupOverdue()) backupNow(true);
}

/** Spin the cloud icon and disable buttons while Drive is working. */
function setBusy(on) {
  cloudState.busy = on;
  $$('.cloud-card').forEach(c => c.classList.toggle('busy', on));
}

/* ---- Backups list sheet --------------------------------------------------- */

async function backupsSheet() {
  sheet('Your backups', `<div id="backupList">${[0, 1, 2].map(() => '<div class="skeleton"></div>').join('')}</div>`, null);
  let files;
  try { files = (await cloudCall('list')) || []; }
  catch (e) { slot('backupList', `<p>${esc(cloudError(e))}</p>`); return; }
  if (!$('#backupList')) return; // sheet was closed meanwhile

  if (!files.length) { $('#backupList').innerHTML = emptyState('upload', 'No backups yet', 'Tap “Back up now” to save the first one.'); return; }
  const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  $('#backupList').innerHTML = `
    <p>${files.length} backup${files.length > 1 ? 's' : ''} · keeping the newest ${db.settings.backupKeep}. Tap one to restore it.</p>
    <div class="list stagger">${files.map((f, i) => {
      const d = new Date(f.createdTime);
      return `<div class="row backup-row" data-action="restore-cloud" data-id="${esc(f.id)}">
        <label class="tick" data-stop><input type="checkbox" value="${esc(f.id)}"><span>${icon('check')}</span></label>
        <span class="grow"><span class="title">${relDay(iso(d))}, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>
          <span class="meta">${f.appProperties?.entries ? f.appProperties.entries + ' entries · ' : ''}${kb(+f.size || 0)}</span></span>
        ${i === 0 ? '<span class="pill good">Latest</span>' : ''}
      </div>`; }).join('')}</div>
    <button type="button" class="btn danger block" id="deleteBackups" data-action="delete-backups" disabled style="margin-top:14px">${icon('trash')} Delete selected</button>`;
  stagger($('#backupList'));
  $('#backupList').onchange = () => {
    const n = $$('#backupList input:checked').length, btn = $('#deleteBackups');
    btn.disabled = !n;
    btn.innerHTML = icon('trash') + (n ? ` Delete ${n} selected` : ' Delete selected');
  };
}

async function restoreCloud(id) {
  toast('Downloading backup…');
  try { restoreData(await cloudCall('download', id)); }
  catch (e) { toast(cloudError(e), 'error'); }
}

function deleteBackups() {
  const ids = $$('#backupList input:checked').map(i => i.value);
  if (!ids.length) return;
  confirmSheet(`Delete ${ids.length} backup${ids.length > 1 ? 's' : ''}?`, 'They will be removed from Google Drive. This can’t be undone.', 'Delete', async () => {
    try { await cloudCall('delete', ids); toast(`${ids.length} deleted`); backupsSheet(); }
    catch (e) { toast(cloudError(e), 'error'); }
  });
}

/* ---- The card on the Accounts screen ------------------------------------- */

function cloudCard() {
  const email = cloudAccount(), s = db.settings;
  if (!Device) return `<div class="card cloud-card"><p>Google Drive backup is available in the Android app. Use “Save backup” below on a computer.</p></div>`;
  if (!email) return `<div class="card cloud-card">
      <div class="cloud-head"><span class="tile cloud-icon">${icon('cloud')}</span>
        <span class="grow"><b>Back up to Google Drive</b><br><small>Free · private Kosh folder in your own Drive</small></span></div>
      <button class="btn primary block" data-action="cloud-signin" style="margin-top:14px">${icon('cloud')} Sign in with Google</button>
      <button class="btn block" data-action="backup" style="margin-top:8px">${icon('upload')} Save to Drive without sign-in</button>
      <small class="muted" style="display:block;margin-top:6px">Opens Android’s save screen; pick <b>Drive</b> there. Works without any setup.</small></div>`;
  return `<div class="card cloud-card ${cloudState.busy ? 'busy' : ''}">
      <div class="cloud-head"><span class="tile cloud-icon">${icon('cloud')}</span>
        <span class="grow"><b>${esc(email)}</b><br><small>Last backup: ${ago(s.lastBackup)}${backupOverdue() ? ' · <span style="color:var(--danger)">overdue</span>' : ''}</small></span>
        <button class="icon-btn" data-action="cloud-signout" aria-label="Disconnect">${icon('close')}</button></div>
      <div class="actions"><button class="btn primary" data-action="backup-now">${icon('upload')} Back up now</button>
        <button class="btn" data-action="backups">${icon('ledger')} Backups</button></div>
      ${segmented('backupEvery', 'Automatic backup & reminder', [['off', 'Off'], ['daily', 'Daily'], ['weekly', 'Weekly']], s.backupEvery)}
      <div class="field">Keep the newest
        <div class="stepper" style="margin:6px 0 0"><button type="button" data-action="keep" data-value="-1" aria-label="Fewer">−</button>
          <b class="num">${s.backupKeep} backups</b><button type="button" data-action="keep" data-value="1" aria-label="More">+</button></div></div>
    </div>`;
}

/** Change how many backups to keep (−/+ buttons; steps of 1 up to 20, then 5). */
function changeKeep(dir) {
  const k = db.settings.backupKeep, step = (dir > 0 ? k >= 20 : k > 20) ? 5 : 1;
  const next = Math.min(200, Math.max(1, k + dir * step));
  if (next !== k && commit(b => { b.settings.backupKeep = next; })) {
    render();
    if (dir < 0) toast(`Older backups beyond ${next} are removed at the next backup`);
  }
}

// Automatic backup schedule (radio group on the Accounts screen).
document.addEventListener('change', e => {
  if (e.target.name !== 'backupEvery' || !e.target.closest('#view')) return;
  const every = e.target.value;
  if (commit(b => { b.settings.backupEvery = every; b.settings.backupFrom = Date.now(); })) {
    if (every !== 'off' && Device) Device.permission();
    toast(every === 'off' ? 'Automatic backup off' : `Backing up ${every} when you open Kosh, with a reminder if it’s missed`);
  }
});
