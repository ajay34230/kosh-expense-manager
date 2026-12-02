'use strict';
/* ==========================================================================
   Kosh · lists.js — user-editable lists (categories, people, food …) and the
   "＋ Add new…" choice fields used in every form.

   settings.lists = { category: [...], people: [...], food: [...], fast: [...] }
   Free-text fields (shop, platform, card, fund, person) get suggestions from
   names already used, via <datalist>.
   ========================================================================== */

const LISTS = {
  category: { title: 'Categories',     one: 'category', tab: 'Categories', field: 'category', defaults: ['Shopping', 'Food', 'Groceries', 'Travel', 'Health', 'Education', 'Family support', 'Bills', 'Other'] },
  people:   { title: 'People',         one: 'person', tab: 'People',     field: 'who',      defaults: ['Home', 'Myself', 'Wife', 'Husband', 'Mother', 'Father', 'Son', 'Daughter'] },
  food:     { title: 'Food occasions', one: 'food occasion', tab: 'Occasions',  field: 'food',     defaults: ['Dine-in / outside', 'Ordered delivery', 'Takeaway', 'Home cooked'] },
  reasons:  { title: 'Reasons for giving', one: 'reason', tab: 'Reasons', field: 'reason', defaults: ['Pocket money', 'Household support', 'Festival gift', 'Birthday gift', 'Medical help', 'Education', 'Wedding / function', 'Other'] },
  investments: { title: 'Investment types', one: 'investment type', tab: 'Investments', field: 'invest', defaults: ['Fixed deposit', 'Recurring deposit', 'PPF', 'NPS', 'Mutual fund', 'Stocks', 'Gold', 'Insurance premium'] },
  fast:     { title: 'Food types',     one: 'food type', tab: 'Food types', field: 'fast',     defaults: ['Regular food', 'Fast food', 'Snacks', 'Drinks'] },
};
const NEW = '__new';
const PEOPLE = LISTS.people.defaults;

/** Current items of a list (falls back to defaults for older books). */
const listOf = key => db.settings.lists?.[key] || LISTS[key].defaults;

/**
 * A dropdown from a list, plus "＋ Add new…". Picking that swaps the dropdown
 * for a text box; the new value is added to the list when the form is saved.
 */
function choice(name, label, key, selected, extra = '') {
  const items = listOf(key);
  const values = selected && !items.includes(selected) ? [...items, selected] : items;
  return `<label>${label}<select name="${name}" data-list="${key}" ${extra}>${options(values, selected || values[0])}
    <option value="${NEW}">＋ Add new…</option></select></label>`;
}

/** <datalist> of values already used in a field, for typing suggestions. */
function suggest(id, values) {
  return `<datalist id="${id}">${[...new Set(values.filter(Boolean))].sort().map(v => `<option value="${esc(v)}">`).join('')}</datalist>`;
}
const usedValues = (field, filter = () => true) => db.entries.filter(filter).map(e => e[field]);

/** Turn "＋ Add new…" into a text box (call once per form). */
function wireChoices(f) {
  f.addEventListener('change', ev => {
    const sel = ev.target;
    if (sel.tagName !== 'SELECT' || !sel.dataset.list || sel.value !== NEW) return;
    const input = document.createElement('input');
    input.name = sel.name;
    input.dataset.list = sel.dataset.list;
    input.required = true;
    input.maxLength = 40;
    input.placeholder = 'Type a new ' + LISTS[sel.dataset.list].one;
    input.className = 'pop-in';
    sel.replaceWith(input);
    input.focus();
  });
}

/** Inside commit(): add any new values typed into list fields. */
function rememberNew(b, form) {
  b.settings.lists = b.settings.lists || {};
  $$('input[data-list]', form).forEach(el => { // typed via "＋ Add new…" (dropdown values are already listed)
    const key = el.dataset.list, v = el.value.trim();
    const list = b.settings.lists[key] || [...LISTS[key].defaults];
    if (v && v !== NEW && !list.includes(v)) list.push(v);
    b.settings.lists[key] = list;
  });
}

/* ---- "Categories & lists" manager --------------------------------------- */

function listsSheet(key = 'category') {
  const items = listOf(key);
  const count = v => db.entries.filter(e => key === 'people' ? peopleOf(e).includes(v) : e[LISTS[key].field] === v).length;
  sheet('Categories & lists',
    `<div class="chips wrap" style="margin-bottom:12px">${Object.entries(LISTS).map(([k, l]) =>
        `<label class="chip-radio"><input type="radio" name="listKey" value="${k}" ${k === key ? 'checked' : ''}><span>${l.tab}</span></label>`).join('')}</div>
     <p>${esc(LISTS[key].title)} you can pick in forms. Renaming also updates past entries.</p>
     <div class="list stagger">${items.map(v => `<div class="row" style="cursor:default">
        <span class="grow"><span class="title">${esc(v)}</span><span class="meta">${count(v)} ${count(v) === 1 ? 'entry' : 'entries'}</span></span>
        <button type="button" class="icon-btn" data-action="list-rename" data-key="${key}" data-value="${esc(v)}" aria-label="Rename ${esc(v)}">${icon('edit')}</button>
        <button type="button" class="icon-btn" data-action="list-remove" data-key="${key}" data-value="${esc(v)}" aria-label="Remove ${esc(v)}">${icon('trash')}</button>
      </div>`).join('')}</div>
     <div class="grid" style="grid-template-columns:1fr auto;align-items:end;margin-top:8px">
       ${field('newItem', 'Add to ' + LISTS[key].title.toLowerCase(), 'text', '', 'maxlength="40" placeholder="New name"')}
       <button type="button" class="btn primary" data-action="list-add" data-key="${key}" style="margin-bottom:6px">${icon('plus')} Add</button></div>
     <button type="button" class="link" data-action="list-reset" data-key="${key}">Restore default ${esc(LISTS[key].title.toLowerCase())}</button>`,
    null);
  stagger($('#form'));
  $$('#form [name=listKey]').forEach(r => r.onchange = () => listsSheet(r.value));
}

function changeList(key, fn, message) {
  if (commit(b => { b.settings.lists = b.settings.lists || {}; b.settings.lists[key] = fn([...(b.settings.lists[key] || LISTS[key].defaults)], b); })) {
    listsSheet(key);
    toast(message);
  }
}

const listActions = {
  add(key) {
    const v = $('#form [name=newItem]').value.trim().replace(/,/g, ' ');
    if (!v) return shake($('#form [name=newItem]'));
    if (listOf(key).includes(v)) return toast('Already in the list', 'error');
    changeList(key, l => [...l, v], 'Added ' + v);
  },
  remove(key, v) {
    changeList(key, l => l.filter(x => x !== v), 'Removed ' + v + ' (past entries keep it)');
  },
  rename(key, v) {
    const row = $(`#form [data-action=list-rename][data-value="${CSS.escape(v)}"]`).closest('.row');
    row.querySelector('.grow').innerHTML = `<input class="pop-in" value="${esc(v)}" maxlength="40" aria-label="New name">`;
    const input = row.querySelector('input');
    input.focus(); input.select();
    const done = () => {
      const to = input.value.trim().replace(/,/g, ' ');
      if (!to || to === v) return listsSheet(key);
      if (listOf(key).includes(to)) { toast('That name already exists', 'error'); return listsSheet(key); }
      changeList(key, (l, b) => {
        const f = LISTS[key].field;
        for (const e of b.entries) {
          if (key === 'people' && e.who) e.who = e.who.split(SEP).map(p => p === v ? to : p).join(SEP);
          else if (e[f] === v) e[f] = to;
        }
        if (key === 'category' && b.budgets[v]) { b.budgets[to] = b.budgets[v]; delete b.budgets[v]; }
        return l.map(x => x === v ? to : x);
      }, `Renamed to ${to}`);
    };
    input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } };
    input.onblur = done;
  },
  reset(key) {
    changeList(key, l => [...new Set([...LISTS[key].defaults, ...l])], 'Defaults restored');
  },
};
