'use strict';
/* ==========================================================================
   Kosh · anime.js — scenery for the Anime theme: clouds, falling sakura
   petals, stars and sparkle bursts on every tap. Built when the theme turns on,
   removed when it turns off (so other themes pay nothing).
   ========================================================================== */

const Anime = {
  on: false,

  start() {
    if (this.on) return;
    this.on = true;
    const sky = document.createElement('div');
    sky.id = 'anime-sky';
    const rnd = (a, b) => a + Math.random() * (b - a);
    let html = '';
    for (let i = 0; i < 40; i++) // stars
      html += `<span class="star" style="left:${rnd(0, 100)}%;top:${rnd(0, 70)}%;--d:${rnd(1.5, 4)}s;--delay:-${rnd(0, 4)}s;scale:${rnd(.5, 1.6)}"></span>`;
    html += '<span class="shooting"></span>';
    for (let i = 0; i < 3; i++) // clouds at different heights, sizes and speeds
      html += `<span class="cloud" style="top:${8 + i * 26}%;--s:${rnd(.5, 1.1)};animation-duration:${rnd(55, 95)}s;animation-delay:-${rnd(0, 60)}s;opacity:${rnd(.5, .9)}"></span>`;
    for (let i = 0; i < 18; i++) // sakura petals
      html += `<span class="petal" style="left:${rnd(0, 100)}%;--d:${rnd(9, 18)}s;--w:${rnd(2, 4)}s;--delay:-${rnd(0, 18)}s;scale:${rnd(.6, 1.3)}"></span>`;
    // gradient used by budget rings
    html += '<svg width="0" height="0"><defs><linearGradient id="animeRing"><stop offset="0" stop-color="#2fd8ff"/><stop offset="1" stop-color="#b44dff"/></linearGradient></defs></svg>';
    sky.innerHTML = html;
    document.body.prepend(sky);
    document.addEventListener('pointerdown', this.sparkle, { passive: true });
  },

  stop() {
    if (!this.on) return;
    this.on = false;
    $('#anime-sky')?.remove();
    document.removeEventListener('pointerdown', this.sparkle);
  },

  /** Little star burst where the finger touches a button. */
  sparkle(e) {
    if (reducedMotion() || !e.target.closest('button, .row, label')) return;
    const colors = ['#2fd8ff', '#b44dff', '#ffd166', '#ff7ac0'];
    for (let i = 0; i < 7; i++) {
      const s = document.createElement('span'), a = (i / 7) * Math.PI * 2, r = 26 + Math.random() * 22;
      s.className = 'sparkle';
      s.style.cssText = `left:${e.clientX}px;top:${e.clientY}px;--x:${Math.cos(a) * r}px;--y:${Math.sin(a) * r}px;--c:${colors[i % 4]}`;
      document.body.appendChild(s);
      setTimeout(() => s.remove(), 750);
    }
  },
};
