import os
from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':840})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto((Path(__file__).resolve().parents[1]/'src/main/assets/index.html').as_uri())
    def add(kind,amount,**fields):
        page.click('#add')
        page.select_option('[name=kind]',kind)
        page.fill('[name=amount]',str(amount))
        for k,v in fields.items():
            el=page.locator('[name='+k+']')
            if el.evaluate('e=>e.tagName')=='SELECT':el.select_option(v)
            else:el.fill(v)
        page.click('.primary')
        assert not page.locator('#sheet').is_visible()
    add('Opening cash',20000)
    add('Card purchase',2000,item='Family dinner',shop='Jaipur Kitchen',channel='Online order',platform='Swiggy',who='Wife',category='Food',food='Ordered delivery',fast='Fast food',loan='Daily card')
    add('Card bill payment',2000,loan='Daily card')
    add('Lend',5000,loan='Ravi')
    add('Repayment received',2000)
    add('SIP contribution',3000,loan='Education')
    page.reload()
    assert page.locator('.hero strong').inner_text()=='₹12,000'
    page.get_by_role('button',name='Analysis',exact=True).click()
    for word in ('Jaipur Kitchen','Swiggy','Wife','Fast food','Ordered delivery'):
        assert word in page.locator('main').inner_text()
    page.get_by_role('button',name='Planner',exact=True).last.click()
    page.get_by_text('＋ New reminder').click()
    page.fill('[name=title]','EMI');page.fill('[name=date]','2027-01-10')
    page.select_option('[name=mode]','After instalments')
    page.click('.primary')
    r=page.evaluate('db.rules[0]')
    assert r['lead']==2 and r['count']==6
    assert page.evaluate("dates(db.rules[0],'2027-01-01',10).map(d=>alertDay(d,2))")==[f'2027-{i:02}-08' for i in range(1,7)]
    page.get_by_text('Manage dates').click();page.fill('[name=skip]','2027-03-10');page.click('.primary')
    assert len(page.evaluate("dates(db.rules[0],'2027-01-01',10)"))==5
    page.reload()
    assert page.evaluate("dates(db.rules[0],'2027-02-01',10).at(-1)")=='2027-06-10'
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert not errors,errors
    browser.close()
    print('PASS: cash reconciliation, order attribution, reload, reminder boundaries, skip persistence, mobile width and page errors')
