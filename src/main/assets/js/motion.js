'use strict';
/* ==========================================================================
   Kosh · motion.js — every animation that needs JavaScript.
   Pure CSS animations live in css/motion.css; this file only adds classes,
   counts numbers up, and choreographs open/close sequences.
   ========================================================================== */

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Number the children of every .stagger container so they enter one by one. */
function stagger(root = document) {
  $$('.stagger', root).forEach(list => [...list.children].forEach((el, i) => el.style.setProperty('--i', Math.min(i, 14))));
}

/** Count money values up from their previous value: <b data-count="12345">. */
const lastShown = new Map();
function countUp(root = document) {
  $$('[data-count]', root).forEach(el => {
    const to = Number(el.dataset.count), key = el.dataset.key || '', from = lastShown.get(key) ?? 0;
    lastShown.set(key, to);
    const format = el.dataset.short ? moneyShort : money;
    if (reducedMotion() || from === to) { el.textContent = format(to); return; }
    const start = performance.now(), dur = 900;
    const tick = now => {
      const t = Math.min(1, (now - start) / dur), eased = 1 - Math.pow(1 - t, 4);
      el.textContent = format(Math.round(from + (to - from) * eased));
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/** Sweep budget rings from empty to their value. */
function fillRings(root = document) {
  $$('.ring .fg', root).forEach(c => {
    const target = c.dataset.offset;
    requestAnimationFrame(() => requestAnimationFrame(() => { c.style.strokeDashoffset = target; }));
  });
}

/** Material-style ripple from the touch point on buttons. */
document.addEventListener('pointerdown', e => {
  const host = e.target.closest('.btn, .fab, .quick button, .row');
  if (!host || reducedMotion()) return;
  const r = host.getBoundingClientRect(), size = Math.max(r.width, r.height);
  const dot = document.createElement('span');
  dot.className = 'ripple';
  dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.style.overflow = 'hidden';
  host.appendChild(dot);
  setTimeout(() => dot.remove(), 650);
}, { passive: true });

/** Hide the + button while scrolling down; bring it back on scroll up or near the top/bottom. */
(() => {
  let lastY = 0;
  addEventListener('scroll', () => {
    const y = scrollY, fab = $('.fab');
    if (!fab) return;
    const atEdge = y < 80 || innerHeight + y > document.body.scrollHeight - 40;
    fab.classList.toggle('away', !atEdge && y > lastY + 4);
    if (y < lastY - 4 || atEdge) fab.classList.remove('away');
    lastY = y;
  }, { passive: true });
})();

/** Slide the bottom-nav highlight under the active tab. */
function moveIndicator() {
  const nav = $('#nav'), on = $('#nav button.on'), bar = $('#nav .indicator');
  if (!on || !bar) return;
  bar.style.width = on.offsetWidth + 'px';
  bar.style.transform = `translateX(${on.offsetLeft}px)`;
}
addEventListener('resize', moveIndicator);

/* ---- Toast --------------------------------------------------------------- */
let toastTimer;
function toast(message, type = 'ok') {
  const t = $('#toast');
  t.className = '';
  t.innerHTML = `<span class="badge">${type === 'error' ? icon('close') : icon('check')}</span><span>${esc(message)}</span>`;
  void t.offsetWidth; // restart the CSS animation
  t.className = 'show ' + (type === 'error' ? 'error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

/* ---- Bottom sheet -------------------------------------------------------- */
function openSheet() {
  const d = $('#sheet');
  d.classList.remove('closing');
  if (!d.open) d.showModal();
  $('.fab')?.classList.add('spin');
}

/** Close with a glide-down animation, then really close the <dialog>. */
function closeSheet() {
  const d = $('#sheet');
  if (!d.open || d.classList.contains('closing')) return;
  $('.fab')?.classList.remove('spin');
  if (reducedMotion()) { d.close(); return; }
  d.classList.add('closing');
  setTimeout(() => { d.classList.remove('closing'); d.close(); }, 250);
}

/** Shake a form control that failed validation. */
function shake(el) {
  if (!el) return;
  el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  setTimeout(() => el.classList.remove('shake'), 450);
}

/** Splash: let the logo draw itself, then lift away. */
function hideSplash() {
  const s = $('#splash');
  if (!s) return;
  setTimeout(() => { s.classList.add('done'); setTimeout(() => s.remove(), 600); }, reducedMotion() ? 0 : 1500); // long enough for the logo animation
}
