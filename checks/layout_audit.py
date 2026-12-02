"""Layout audit: finds overlapping, off-screen and cut-off elements on every
screen and form, in every theme, at two phone widths.  python3 checks/layout_audit.py"""
import sys, json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from smoke import CHROME, INDEX, sync_playwright

DEMO = (Path(__file__).parent / 'demo_data.js').read_text()

PROBE = r"""(zoom) => {
  // Android "Font size" setting: WebView scales every text size. Read all sizes first, then scale once.
  if (zoom !== 1) { const els = [...document.querySelectorAll('body *')].filter(e => !e.dataset.z);
    const sizes = els.map(e => parseFloat(getComputedStyle(e).fontSize));
    els.forEach((e, i) => { e.style.fontSize = sizes[i] * zoom + 'px'; e.dataset.z = 1; }); }
  const vw = innerWidth, out = [];
  const name = el => (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : el.tagName.toLowerCase())
                     + (el.textContent ? ' "' + el.textContent.trim().replace(/\s+/g, ' ').slice(0, 28) + '"' : '');
  const visible = el => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0'; };
  const scroller = el => el.closest('.chips, .filters, #fun-layer, #anime-sky, .tip, .shine');
  const root = document.querySelector('#sheet[open] #form') || document.querySelector('#view');
  // 1) off-screen to the right
  for (const el of root.querySelectorAll('*')) {
    if (!visible(el) || scroller(el) || el.closest('svg')) continue;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1) out.push('OFFSCREEN ' + name(el) + ' right=' + Math.round(r.right));
  }
  // 2) cut-off text on controls and headings (ellipsis on .title/.meta is intentional)
  for (const el of root.querySelectorAll('button, .btn, label > span, h1, h2, h3, b, .pill, small')) {
    if (!visible(el) || scroller(el) || el.closest('.title, .meta')) continue;
    if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== 'visible') out.push('CUTOFF ' + name(el));
    else if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).whiteSpace === 'nowrap') out.push('CUTOFF ' + name(el));
  }
  // 3) siblings overlapping inside layout containers
  const boxes = root.querySelectorAll('.stats, .quick, .actions, .grid, .cc-grid, .add-grid, .section-head, .periodbar, .row, .metrics, .hero, .kind-grid, .people, .legend button, .cloud-head, .budget, .appbar');
  for (const c of boxes) {
    const kids = [...c.children].filter(k => visible(k) && getComputedStyle(k).position !== 'absolute');
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
      const a = kids[i].getBoundingClientRect(), b = kids[j].getBoundingClientRect();
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ox > 2 && oy > 2) out.push('OVERLAP ' + name(c).slice(0, 30) + ' :: ' + name(kids[i]).slice(0, 40) + ' × ' + name(kids[j]).slice(0, 40));
    }
  }
  // 4) the floating + button or nav covering tappable things at the end of the page
  return [...new Set(out)];
}"""

SHEETS = {
  'entry-expense': "entryForm()",
  'entry-given': "entryForm(undefined,{kind:'Money given'})",
  'entry-invest': "entryForm(undefined,{kind:'Investment'})",
  'entry-repay': "entryForm(undefined,{kind:'Repayment received'})",
  'filters': "ui.tab='Ledger'; filtersSheet()",
  'reminder': "ruleForm(undefined, PRESETS.emi)",
  'card': "cardForm()",
  'cardbill': "billForm('8-9', addDays(today(),5))",
  'lists': "listsSheet('category')",
  'budgets': "budgetForm()",
  'accounts': "accountsSheet()",
  'manage': "manageRule('8-1')",
}

def run():
    problems = {}
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        for width, zoom in ((360, 1), (412, 1), (360, 1.3)):
            for theme in ('light', 'dark', 'anime', 'fun'):
                page = b.new_context(viewport={'width': width, 'height': 780}, reduced_motion='reduce').new_page()
                page.add_init_script(f"window.__theme='{theme}';" + DEMO)
                page.goto(INDEX); page.wait_for_selector('#splash', state='detached')
                page.evaluate("document.querySelectorAll('.due-alert').forEach(e=>e.remove())")
                for tab in ('Home', 'Ledger', 'Analysis', 'Planner', 'More'):
                    page.evaluate(f"go('{tab}')"); page.wait_for_timeout(120)
                    for p in page.evaluate(PROBE, zoom): problems.setdefault(p, set()).add(f'{tab}@{width}x{zoom}')
                for key, js in SHEETS.items():
                    page.evaluate(js); page.wait_for_timeout(150)
                    for p in page.evaluate(PROBE, zoom): problems.setdefault(p, set()).add(f'{key}@{width}x{zoom}')
                    page.evaluate("closeSheet()"); page.wait_for_timeout(300)
                page.close()
        b.close()
    for p, where in sorted(problems.items()):
        print(p, '  @', ', '.join(sorted(where)))
    print(len(problems), 'problems')
    return problems

if __name__ == '__main__':
    sys.exit(1 if run() else 0)  # fail the build when anything overlaps or is cut off
