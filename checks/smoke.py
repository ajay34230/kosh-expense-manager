"""Kosh browser smoke test.

Drives the real UI in headless Chrome at phone size and checks the money maths,
editing, reminders, budgets, backups and layout.

    python3 checks/smoke.py            # logic test
    python3 checks/smoke.py --shots    # also saves screenshots to checks/shots/
"""
import json, os, sys, shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
INDEX = (ROOT / 'src/main/assets/index.html').as_uri()
CHROME = os.environ.get('CHROME_BIN') or shutil.which('chromium') or shutil.which('google-chrome') or '/usr/bin/chromium'


def run(pw, shots=False):
    browser = pw.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2,
                              reduced_motion='no-preference' if shots else 'reduce')
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(INDEX)
    page.wait_for_selector('#splash', state='detached', timeout=4000)

    def settle():
        page.wait_for_function("document.getAnimations().every(a => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity)")

    def sheet_closed():
        try: page.wait_for_selector("#sheet", state="hidden", timeout=3000)
        except Exception: print("TOAST:", page.locator("#toast").inner_text(), page.evaluate("[...document.querySelectorAll('#form :invalid')].map(e=>e.name)"), page.evaluate("db.entries.length")); raise

    def fill(fields):
        for k, v in fields.items():
            el = page.locator(f'#form [name="{k}"]').first
            kind = el.evaluate('e => e.tagName + ":" + e.type')
            if kind.startswith('SELECT'):
                el.select_option(v)
            elif kind.endswith('checkbox'):  # people chips: tick each listed name
                for name in v.split(', '):
                    if name not in page.evaluate('PEOPLE') and not page.locator(f'#form [name="{k}"][value="{name}"]').count():
                        page.click('#addPerson'); page.fill('.person-input', name); page.keyboard.press('Enter')
                    else:
                        page.click(f'#form label:has([name="{k}"][value="{name}"]) span')
            elif kind.endswith('radio'):  # tap the visible label, like a person would
                page.click(f'#form label:has([name="{k}"][value="{v}"]) span')
            else:
                el.fill(v)

    def add(kind, amount, **fields):
        page.click('.fab'); settle()
        page.click(f'#form label:has([name=kind][value="{kind}"]) span'); settle()
        page.fill('#form [name=amount]', str(amount))
        # channel/who/category first so the follow-up fields appear before we fill them
        order = sorted(fields.items(), key=lambda kv: kv[0] not in ('channel', 'who', 'category'))
        fill(dict(order))
        page.click('#form .btn.primary')
        sheet_closed()

    def tab(name):
        page.click(f'#nav button[data-value="{name}"]')

    # --- money entries & cash reconciliation ------------------------------
    add('Opening cash', 20000)
    add('Card purchase', 2000, item='Family dinner', shop='Jaipur Kitchen', channel='Online order', platform='Swiggy',
        who='Home, Wife, Mother, Nani', category='Food', food='Ordered delivery', fast='Fast food', loan='Daily card')
    add('Card bill payment', 2000, loan='Daily card')
    add('Lend', 5000, loan='Ravi')
    add('Repayment received', 2000)
    add('SIP contribution', 3000, loan='Education')
    page.reload()
    page.wait_for_selector('#splash', state='detached')
    assert page.evaluate('cashBalance()') == 1200000, page.evaluate('cashBalance()')
    assert page.locator('.hero strong').get_attribute('data-count') == '1200000'

    # --- analysis shows every attribution ---------------------------------
    tab('Analysis')
    text = page.locator('main').inner_text()
    for word in ('Jaipur Kitchen', 'Swiggy', 'Wife', 'Fast food', 'Ordered delivery', 'Food'):
        assert word in text, word

    # --- several people per entry; amount split evenly in Analysis ---------
    e = page.evaluate("db.entries.find(e => e.item === 'Family dinner')")
    assert e['who'] == 'Wife, Mother, Nani', e['who']            # Home was un-ticked
    assert 'Nani' in page.evaluate("listOf('people')")
    assert page.evaluate("splitByPerson([{who:'Wife, Mother, Nani', p:200000}]).map(x=>x.p)") == [66667, 66667, 66666]

    # --- filters: person, category, picked date ------------------------------
    tab('Ledger')
    page.click('[data-action=filters] >> nth=-1'); settle()
    page.select_option('#form [name=person]', 'Nani')
    page.click('#form .btn.primary'); sheet_closed()
    assert page.locator('#results .row').count() == 1 and 'Family dinner' in page.locator('#results').inner_text()
    assert page.evaluate("spendTotal(periodEntries())") == 66666      # Nani is third in the split: ₹666.66
    tab('Analysis')                                                   # filter carries over
    assert page.locator('.hero').inner_text().startswith('NANI')
    page.click('.chip[data-action=unfilter]')                        # remove the chip
    tab('Ledger')
    page.evaluate("ui.period='Day'; ui.anchor=addDays(today(),-1); render()")   # a day with no entries
    assert 'No matching entries' in page.locator('#results').inner_text()
    page.evaluate("ui.period='Month'; ui.anchor=today(); render()")
    assert page.evaluate('ui.period') == 'Month' and page.locator('#results .row').count() == 6

    # --- custom values: "＋ Add new…" category, then rename it everywhere ---
    page.click('#nav button[data-value="Home"]'); page.click('.fab'); settle()
    page.fill('#form [name=amount]', '300'); page.fill('#form [name=item]', 'Diya')
    page.select_option('#form [name=category]', '__new')
    page.fill('#form input[name=category]', 'Festivals')
    page.click('#form .btn.primary'); sheet_closed()
    assert 'Festivals' in page.evaluate("listOf('category')")
    page.evaluate("listsSheet('category')"); settle()
    page.click('[data-action=list-rename][data-value=Festivals]')
    page.fill('#form .row input', 'Festivals & puja'); page.keyboard.press('Enter')
    page.wait_for_function("db.entries.some(e => e.category === 'Festivals & puja')")
    page.click('[data-action=close-sheet]'); sheet_closed()

    # --- money given: to whom, why, remarks; leaves cash, not spending ------
    cash = page.evaluate('cashBalance()'); spent = page.evaluate("sum(db.entries.filter(isSpend), e => e.p)")
    add('Money given', 1000, who='Mother', reason='Medical help', note='Eye check-up')
    g = page.evaluate("db.entries.find(e => e.kind === 'Money given')")
    assert g['who'] == 'Mother' and g['reason'] == 'Medical help' and g['note'] == 'Eye check-up'
    assert page.evaluate('cashBalance()') == cash - 100000
    assert page.evaluate("sum(db.entries.filter(isSpend), e => e.p)") == spent
    assert 'Given to Mother' in page.locator('main').inner_text()

    # --- over-payment is refused ------------------------------------------
    tab('Ledger')  # the + button only shows on Home and Ledger
    page.click('.fab'); settle()
    page.click('#form label:has([name=kind][value="Repayment received"]) span')
    page.fill('#form [name=amount]', '999999')
    page.click('#form .btn.primary')
    assert page.locator('#sheet').is_visible() and 'still owed' in page.locator('#toast').inner_text()
    page.click('[data-action=close-sheet]'); sheet_closed()

    # --- edit and delete ---------------------------------------------------
    tab('Ledger')
    page.locator('.row', has_text='Family dinner').click()
    page.fill('#form [name=amount]', '2500')
    page.click('#form .btn.primary'); sheet_closed()
    # card bill 2000 now leaves 500 unpaid on the card
    assert page.evaluate("cardBalance('Daily card')") == 50000
    page.locator('.row', has_text='Education').click()
    page.click('[data-action=delete-entry]')
    page.click('#form .btn.danger'); sheet_closed()
    assert not page.evaluate("db.entries.some(e => e.kind === 'SIP contribution')")
    # a loan with repayments can't be deleted
    page.evaluate("deleteEntry(db.entries.find(e => e.kind === 'Lend').id)")
    assert 'repayments' in page.locator('#toast').inner_text()

    # --- monthly reminder: 6 instalments, alerts 2 days before ------------
    tab('Planner')
    page.click('[data-preset=custom]')
    fill({'title': 'EMI', 'date': '2027-01-10'})
    page.select_option('#form [name=mode]', 'After instalments')
    page.click('#form .btn.primary'); sheet_closed()
    r = page.evaluate('db.rules[0]')
    assert r['lead'] == 2 and r['count'] == 6 and r['every'] == 'month'
    assert page.evaluate("upcoming(db.rules[0],'2027-01-01',10).map(d=>alertDay(d,2))") == [f'2027-{i:02}-08' for i in range(1, 7)]
    page.evaluate("setRuleDate(db.rules[0].id, '2027-03-10', 'skip', true)")
    assert len(page.evaluate("upcoming(db.rules[0],'2027-01-01',10)")) == 5
    page.reload(); page.wait_for_selector('#splash', state='detached')
    assert page.evaluate("upcoming(db.rules[0],'2027-02-01',10).at(-1)") == '2027-06-10'
    # month-end clamping and weekly / yearly repeats
    assert page.evaluate("[0,1,2].map(i=>dueAt({date:'2027-01-31',every:'month'},i))") == ['2027-01-31', '2027-02-28', '2027-03-31']
    assert page.evaluate("[0,1,2].map(i=>dueAt({date:'2027-01-01',every:'week'},i))") == ['2027-01-01', '2027-01-08', '2027-01-15']
    assert page.evaluate("dueAt({date:'2028-02-29',every:'year'},1)") == '2029-02-28'

    # --- mark a reminder paid -> entry recorded and date marked paid ------
    tab('Planner')
    page.click('[data-action=new-rule]')
    fill({'title': 'Electricity', 'date': page.evaluate('today()'), 'amt': '1500'})
    page.click('#form .btn.primary'); sheet_closed()
    page.locator('.card', has_text='Electricity').locator('[data-action=mark-paid]').click()
    assert page.input_value('#form [name=amount]') == '1500'
    page.click('#form .btn.primary'); sheet_closed()
    rule = page.evaluate("db.rules.find(r => r.title === 'Electricity')")
    assert rule['paid'] == [page.evaluate('today()')]
    assert page.evaluate("db.entries.some(e => e.rule && e.item === 'Electricity')")

    # --- several alerts per reminder, Save & add another, SIP -----------------
    page.click('[data-preset=sip]'); settle()
    fill({'title': 'Nifty SIP', 'date': page.evaluate('addDays(today(), 10)'), 'amt': '2500'})
    page.click('#form label:has([name=leads][value="7"]) span')        # 2 days is ticked by default
    page.click('#form label:has([name=leads][value="0"]) span')
    page.click('#saveMore'); page.wait_for_timeout(700); settle()
    sip = page.evaluate("db.rules.find(r => r.title === 'Nifty SIP')")
    assert sip['kind'] == 'SIP contribution' and sip['leads'] == [7, 2, 0] and sip['lead'] == 7 and sip['loan'] == 'Nifty SIP'
    assert page.locator('#sheet').is_visible() and 'New SIP' in page.locator('#form h2').inner_text()   # next one ready
    page.click('[data-action=close-sheet]'); sheet_closed()
    assert 'Invested so far' in page.locator('.card', has_text='Nifty SIP').inner_text()

    # --- investment entry with a custom type -------------------------------
    tab('Home'); add('Investment', 5000, invest='Gold', loan='Gold coin')
    assert page.evaluate("db.entries.some(e => e.kind === 'Investment' && e.invest === 'Gold')")
    tab('Planner')

    # --- reminder recorded as a custom category ("＋ Custom…") -------------
    page.click('[data-action=new-rule]'); settle()
    fill({'title': 'Tuition', 'date': page.evaluate('today()'), 'amt': '800'})
    page.select_option('#form [name=rkind]', '__new')
    page.fill('#form input[name=rkind]', 'School fees')
    page.click('#form .btn.primary'); sheet_closed()
    t = page.evaluate("db.rules.find(r => r.title === 'Tuition')")
    assert t['kind'] == 'Expense' and t['category'] == 'School fees' and 'School fees' in page.evaluate("listOf('category')")
    page.locator('.card', has_text='Tuition').locator('[data-action=mark-paid]').click(); settle()
    assert page.input_value('#form [name=category]') == 'School fees'
    page.click('[data-action=close-sheet]'); sheet_closed()

    # --- credit card bill reminder: bill, part payment, settle ------------
    tab('Planner')
    page.click('[data-preset=card]'); settle()
    fill({'loan': 'SBI card', 'date': page.evaluate('addDays(today(), 5)'), 'total': '10000', 'min': '1000'})
    page.click('#form .btn.primary'); sheet_closed()
    card = page.locator('.cc-card', has_text='SBI card')
    assert 'Remaining' in card.inner_text() and '₹10,000' in card.inner_text()
    card.locator('[data-action=mark-paid]').click(); settle()
    assert page.input_value('#form [name=amount]') == '10000'
    page.fill('#form [name=amount]', '4000'); page.click('#form .btn.primary'); sheet_closed()
    r = page.evaluate("db.rules.find(r => r.card)")
    due = page.evaluate("currentDue(db.rules.find(r => r.card))")
    assert page.evaluate(f"billStatus(db.rules.find(r => r.card), '{due}').remaining") == 600000 and due not in r['paid']
    page.locator('.cc-card', has_text='SBI card').locator('[data-action=mark-paid]').click(); settle()
    assert page.input_value('#form [name=amount]') == '6000'
    page.click('#form .btn.primary'); sheet_closed()
    assert due in page.evaluate("db.rules.find(r => r.card).paid")         # fully paid → no more alerts

    # --- budgets -----------------------------------------------------------
    tab('More')
    page.click('[data-action=budgets]')
    fill({'b1': '2000', 'b7': '1000'})   # fields follow the category list: 1 = Food, 7 = Bills
    page.click('#form .btn.primary'); sheet_closed()
    assert page.evaluate('db.budgets') == {'Food': 200000, 'Bills': 100000}

    # --- theme --------------------------------------------------------------
    page.click('label:has([name=theme][value=dark]) span')
    assert page.evaluate('document.documentElement.dataset.theme') == 'dark'
    if shots:
        snap(page, tab)
    page.click('label:has([name=theme][value=light]) span')

    # --- restore a version-1 backup (from Kosh 0.1) ------------------------
    v1 = {'v': 1, 'entries': [{'id': '1-2-3', 'kind': 'Income', 'p': 500000, 'date': '2026-01-05'}],
          'rules': [{'id': '4-5-6', 'title': 'Rent', 'date': '2026-01-01', 'end': '', 'count': 0, 'lead': 2, 'time': '09:00', 'skip': []}]}
    page.evaluate('s => restoreData(s)', json.dumps(v1))
    page.click('#form .btn.danger'); sheet_closed()
    b = page.evaluate('db')
    assert b['v'] == 2 and b['rules'][0]['every'] == 'month' and b['rules'][0]['paid'] == [] and len(b['entries']) == 1
    page.evaluate("restoreData('{\"v\":9}')")
    assert 'not valid' in page.locator('#toast').inner_text()

    for t in ('Home', 'Ledger', 'Analysis', 'Planner', 'More'):
        tab(t)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), t
    assert not errors, errors
    browser.close()


def snap(page, tab):
    out = ROOT / 'checks/shots'
    out.mkdir(exist_ok=True)
    for theme in ('light', 'dark'):
        page.evaluate(f"commit(b => b.settings.theme = '{theme}'); applyTheme(false)")
        for t in ('Home', 'Ledger', 'Analysis', 'Planner', 'More'):
            tab(t)
            page.wait_for_timeout(1300)
            page.screenshot(path=str(out / f'{theme}-{t.lower()}.png'), full_page=True)
        tab('Home'); page.wait_for_timeout(500)
        page.click('.fab'); page.wait_for_timeout(700)
        page.screenshot(path=str(out / f'{theme}-sheet.png'))
        page.click('[data-action=close-sheet]'); page.wait_for_timeout(400)
    tab('More')


if __name__ == '__main__':
    with sync_playwright() as pw:
        run(pw, shots='--shots' in sys.argv)
    print('PASS: cash reconciliation, attribution, validation, edit/delete, reminders (monthly/weekly/yearly, skip, '
          'mark paid), budgets, theme, v1 backup upgrade, mobile width, no page errors')


# ---------------------------------------------------------------------------
# Google Drive backups, against a fake Android bridge + fake Drive.
# ---------------------------------------------------------------------------
FAKE_DEVICE = """
(() => {
  const drive = []; let email = '';
  const reply = (id, ok, v) => setTimeout(() => cloudResult(id, ok, v), 30);
  window.__drive = drive;
  window.Device = {
    read: () => localStorage.getItem('kosh') || '',
    save: s => { localStorage.setItem('kosh', s); return true; },
    alertsEnabled: () => true, permission() {}, chrome() {}, isNight: () => false,
    cloudAccount: () => email,
    cloud(op, arg, id) {
      if (op === 'signin') { email = 'ajay@example.com'; return reply(id, true, { email }); }
      if (op === 'signout') { email = ''; return reply(id, true, {}); }
      if (op === 'list') return reply(id, true, [...drive].reverse());
      if (op === 'backup') {
        const a = JSON.parse(arg);
        drive.push({ id: 'f' + drive.length, name: a.name, data: a.data, size: a.data.length,
                     createdTime: new Date(Date.now() + drive.length * 1000).toISOString(), appProperties: { entries: String(a.entries) } });
        let removed = 0; while (drive.length > a.keep) { drive.shift(); removed++; }
        return reply(id, true, { id: 'x', removed });
      }
      if (op === 'download') return reply(id, true, drive.find(f => f.id === arg).data);
      if (op === 'delete') { for (const x of JSON.parse(arg)) drive.splice(drive.findIndex(f => f.id === x), 1); return reply(id, true, {}); }
    },
  };
})();
"""


def cloud_test(pw):
    browser = pw.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    page = browser.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce').new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script(FAKE_DEVICE)
    page.goto(INDEX)
    page.wait_for_selector('#splash', state='detached')
    page.evaluate("commit(b => b.entries.push({id:'1-1', kind:'Income', p:100, date:today()}))")
    page.click('#nav button[data-value="More"]')

    page.click('[data-action=cloud-signin]')                       # sign in → first backup
    page.wait_for_function('db.settings.lastBackup > 0')
    assert 'ajay@example.com' in page.locator('.cloud-card').inner_text()

    page.click('[data-action=keep][data-value="-1"]')              # 15 → 14 … down to 2
    page.evaluate('commit(b => b.settings.backupKeep = 2); render()')
    for n in range(3):
        page.click('[data-action=backup-now]')
        page.wait_for_function('!cloudState.busy')
    assert page.evaluate('__drive.length') == 2                   # only newest 2 kept

    page.click('[data-action=backups]')
    page.wait_for_selector('.backup-row')
    assert page.locator('.backup-row').count() == 2
    page.locator('.backup-row .tick span').last.click()           # tick → does NOT restore
    assert not page.locator('text=Restore this backup?').is_visible()
    page.click('#deleteBackups')
    page.click('#form .btn.danger')
    page.wait_for_function('__drive.length === 1')

    page.evaluate("commit(b => b.entries = [])")                  # restore from Drive
    page.wait_for_selector('.backup-row')
    page.locator('.backup-row .title').first.click()
    page.wait_for_selector('text=Restore this backup?')
    page.click('#form .btn.danger')
    page.wait_for_function('db.entries.length === 1')
    assert page.evaluate('db.settings.backupKeep') == 2           # phone settings survive restore

    page.click('label:has([name=backupEvery][value=daily]) span') # schedule + reminder
    assert page.evaluate('db.settings.backupEvery') == 'daily'
    page.evaluate('commit(b => { b.settings.lastBackup = Date.now() - 2*864e5; b.settings.backupFrom = 0; })')
    assert page.evaluate('backupOverdue()')
    page.evaluate('autoBackup()')
    page.wait_for_function('!backupOverdue()')
    assert not errors, errors
    browser.close()
    print('PASS: Google sign-in, backup now, keep-newest pruning, list, tick-to-delete, restore, auto backup')


def recovery_and_theme_test(pw):
    browser = pw.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    page = browser.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce').new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(INDEX)
    page.wait_for_selector('#splash', state='detached')
    page.evaluate("commit(b => b.entries.push({id:'1-1', kind:'Income', p:100, date:today()}))")
    page.evaluate("commit(b => b.entries.push({id:'1-2', kind:'Income', p:200, date:today()}))")
    page.evaluate("localStorage.setItem('kosh', '{broken')")          # damage the latest save
    page.reload(); page.wait_for_selector('#splash', state='detached')
    assert page.evaluate('db.entries.length') == 1 and page.evaluate('recoveredFromBackup')
    page.click('#nav button[data-value="More"]')
    page.click('label:has([name=theme][value=anime]) span')            # anime scenery on/off
    assert page.evaluate("document.documentElement.dataset.theme") == 'anime'
    assert page.evaluate("document.querySelectorAll('#anime-sky .petal').length") == 18
    page.click('label:has([name=theme][value=dark]) span')
    assert not page.evaluate("document.querySelector('#anime-sky')")
    assert not errors, errors
    browser.close()
    print('PASS: damaged-save recovery, anime theme on/off')


if __name__ == '__main__':
    with sync_playwright() as pw:
        cloud_test(pw)
        recovery_and_theme_test(pw)
