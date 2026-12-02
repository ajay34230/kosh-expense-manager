'use strict';
/* ==========================================================================
   Kosh · charts.js — the small charts used on Analysis and Home.
   Colours come from the validated series tokens in theme.css (--s1 … --s6).
   Rule: a category keeps the same colour everywhere — colour follows the
   category's fixed slot in SERIES_ORDER, never its rank; custom categories share "other".
   ========================================================================== */

/** Fixed colour for each category (6 validated slots; the rest share "other"). */
const SERIES_ORDER = ['Food', 'Shopping', 'Groceries', 'Bills', 'Travel', 'Health'];
const seriesColor = name => {
  const i = SERIES_ORDER.indexOf(name);
  return i >= 0 ? `var(--s${i + 1})` : 'var(--s-other)';
};

/**
 * Split bar + legend showing how spending divides across categories.
 * The legend always shows names, amounts and shares, so colour is never
 * the only way to tell slices apart.
 */
function splitChart(expenses) {
  const total = sum(expenses, e => e.p);
  if (!total) return emptyState('chart', 'No spending yet', 'Entries for this period will appear here.');
  const parts = groupTotals(expenses, e => e.category || 'Other');
  const pct = n => Math.round(1000 * n / total) / 10;
  return `
    <div class="splitbar" role="img" aria-label="Spending split by category">
      ${parts.map(([k, n], i) => `<span style="flex:${n};background:${seriesColor(k)};--i:${i}"
          data-tip="${esc(k)} · ${money(n)} · ${pct(n)}%"></span>`).join('')}
    </div>
    <div class="legend">
      ${parts.map(([k, n]) => `<button type="button" data-action="filter-category" data-value="${esc(k)}">
          <i style="background:${seriesColor(k)}"></i><span class="grow">${esc(k)}</span>
          <b class="num">${money(n)}</b><small class="num">${pct(n)}%</small></button>`).join('')}
    </div>`;
}

/** Ranked horizontal bars for one dimension (shops, people, platforms …). */
function rankBars(xs, keyFn, limit = 6) {
  const rows = groupTotals(xs, keyFn).slice(0, limit);
  if (!rows.length) return '<p>No data for this period.</p>';
  const top = rows[0][1];
  return `<div class="rank">${rows.map(([k, n], i) => `
      <div><div class="line"><span>${esc(k)}</span><b class="num">${money(n)}</b></div>
      <div class="track"><span class="grow-x" style="width:${100 * n / top}%;--i:${i}"></span></div></div>`).join('')}
    </div>`;
}

/** Circular progress ring for a budget. ratio = spent / limit. */
function ring(ratio) {
  const R = 24, C = 2 * Math.PI * R, shown = Math.min(1, ratio);
  const tone = ratio >= 1 ? 'danger' : ratio >= .8 ? 'warn' : '';
  return `<div class="ring ${tone}">
      <svg viewBox="0 0 58 58"><circle class="bg" cx="29" cy="29" r="${R}"/>
        <circle class="fg" cx="29" cy="29" r="${R}" stroke-dasharray="${C}" style="stroke-dashoffset:${C}"
          data-offset="${C * (1 - shown)}"/></svg>
      <b class="num">${Math.round(ratio * 100)}%</b></div>`;
}

/** Friendly empty state with a floating icon. */
function emptyState(iconName, title, text, action = '') {
  return `<div class="card empty">${icon(iconName)}<b>${esc(title)}</b><p>${esc(text)}</p>${action}</div>`;
}

/* Tap-and-hold tooltip for chart segments ([data-tip]). */
(() => {
  let tip;
  const hide = () => { tip?.remove(); tip = null; };
  document.addEventListener('pointerdown', e => {
    const t = e.target.closest('[data-tip]');
    hide();
    if (!t) return;
    tip = document.createElement('div');
    tip.className = 'tip';
    tip.textContent = t.dataset.tip;
    const r = t.getBoundingClientRect();
    tip.style.left = Math.min(innerWidth - 90, Math.max(90, e.clientX || r.left + r.width / 2)) + 'px';
    tip.style.top = r.top + 'px';
    document.body.appendChild(tip);
    setTimeout(hide, 2200);
  }, { passive: true });
  addEventListener('scroll', hide, { passive: true });
})();
