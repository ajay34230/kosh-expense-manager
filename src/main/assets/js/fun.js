'use strict';
/* ==========================================================================
   Kosh · fun.js — the Fun theme's day/night sky and its action animations.
   celebrate(what) is called after saves/deletes everywhere; it does nothing
   unless the Fun theme is on (or "Remove animations" is set).
   ========================================================================== */

const Fun = {
  on: false,

  start() {
    if (this.on) return;
    this.on = true;
    document.addEventListener('pointerdown', this.tapPop, { passive: true });
    this.tick = setInterval(() => this.applyTod(), 60000); // auto day/night follows the clock
  },
  stop() {
    this.on = false;
    document.removeEventListener('pointerdown', this.tapPop);
    clearInterval(this.tick);
    delete document.documentElement.dataset.tod;
  },

  /** 'day' 6:00–17:59, else 'night' — unless the header toggle chose one. */
  tod() {
    const pick = db.settings.funTod || 'auto';
    if (pick !== 'auto') return pick;
    const h = new Date().getHours();
    return h >= 6 && h < 18 ? 'day' : 'night';
  },
  applyTod() {
    if (!this.on) return;
    const tod = this.tod();
    document.documentElement.dataset.tod = tod;
    const t = $('#todToggle');
    if (t) t.textContent = tod === 'day' ? '☀️' : '🌙';
    if (Device && Device.chrome) Device.chrome(tod === 'day' ? '#fff4d6' : '#1b1640', tod === 'day');
  },
  toggleTod() {
    const next = this.tod() === 'day' ? 'night' : 'day';
    commit(b => { b.settings.funTod = next; });
    const t = $('#todToggle');
    t.classList.remove('spin'); void t.offsetWidth; t.classList.add('spin');
    this.applyTod();
    toast(next === 'day' ? 'Good morning ☀️' : 'Good night 🌙');
  },

  /** Small random emoji pop wherever a button is tapped. */
  tapPop(e) {
    if (reducedMotion() || !e.target.closest('button, .row, label')) return;
    const pops = ['✨', '💥', '⭐', '🎉', '😄', '👍', '💫', '🪄'];
    Fun.spawn(pops[Math.floor(Math.random() * pops.length)], 'fx-pop',
      `left:${e.clientX}px;top:${e.clientY}px;--x:${(Math.random() - .5) * 60}px;--r:${(Math.random() - .5) * 60}deg`, 700);
  },

  layer() {
    let l = $('#fun-layer');
    if (!l) { l = document.createElement('div'); l.id = 'fun-layer'; document.body.appendChild(l); }
    return l;
  },
  spawn(text, cls, style, life = 1700) {
    const s = document.createElement('span');
    s.className = 'fx ' + cls;
    s.textContent = text;
    s.style.cssText = style;
    this.layer().appendChild(s);
    setTimeout(() => s.remove(), life);
  },
};

/** Play the animation that fits what just happened. */
function celebrate(what) {
  if (!Fun.on || reducedMotion()) return;
  const W = innerWidth, H = innerHeight, rnd = (a, b) => a + Math.random() * (b - a);
  const burst = (emoji, n, cls, styleFn, life) => { for (let i = 0; i < n; i++) Fun.spawn(emoji[i % emoji.length], cls, styleFn(i), life); };
  switch (what) {
    case 'Expense': case 'Card purchase':            // money grows wings and flies away
      burst(['💸', '💸', '💵'], 7, 'fx-fly', i => `left:${W - 60}px;top:${H - 130}px;--x:${-rnd(40, W - 40)}px;--y:${-rnd(200, H - 120)}px;--r:${rnd(-40, 40)}deg;animation-delay:${i * 70}ms`, 1900);
      $('main')?.classList.add('fx-shake'); setTimeout(() => $('main')?.classList.remove('fx-shake'), 500);
      break;
    case 'Income': case 'Opening cash': case 'Repayment received':   // coins rain down
      burst(['🪙', '💰', '🪙', '💵'], 16, 'fx-rain', () => `left:${rnd(0, W - 40)}px;--d:${rnd(.9, 1.6)}s;--delay:${rnd(0, .6)}s;--r:${rnd(-200, 200)}deg`, 2400);
      break;
    case 'paid': case 'Repayment paid':                // EMI / bill paid → PAID stamp
      Fun.spawn('PAID ✔', 'fx-stamp', '', 1600);
      break;
    case 'SIP contribution': case 'Investment':        // seedling grows into a tree
      Fun.spawn('🌱', 'fx-grow', '', 900);
      setTimeout(() => Fun.spawn('🌳', 'fx-grow', '', 1600), 650);
      burst(['✨', '💚'], 6, 'fx-float', i => `left:${W / 2 + rnd(-90, 90)}px;top:${H * .55}px;--x:${rnd(-40, 40)}px;--delay:${.6 + i * .08}s`, 2400);
      break;
    case 'Money given':                                 // hearts float up
      burst(['💝', '💖', '💗', '💕'], 10, 'fx-float', i => `left:${rnd(30, W - 60)}px;top:${H - 160}px;--x:${rnd(-50, 50)}px;--delay:${i * .07}s`, 2400);
      break;
    case 'Lend': case 'Borrow':
      Fun.spawn('🤝', 'fx-grow', '', 1600);
      break;
    case 'Card bill payment':
      Fun.spawn('💳', 'fx-swipe', '', 1200);
      setTimeout(() => Fun.spawn('PAID ✔', 'fx-stamp', '', 1600), 500);
      break;
    case 'reminder':
      Fun.spawn('⏰', 'fx-grow', '', 1600);
      break;
    case 'delete':
      burst(['💨', '☁️'], 3, 'fx-poof', i => `left:${W / 2 - 30 + i * 20}px;top:${H / 2 - 20 + i * 8}px`, 800);
      break;
    default:
      burst(['🎉', '✨', '⭐'], 8, 'fx-float', i => `left:${rnd(40, W - 60)}px;top:${H * .6}px;--x:${rnd(-40, 40)}px;--delay:${i * .05}s`, 2000);
  }
}
