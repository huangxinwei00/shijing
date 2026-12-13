"""Optional regression suite using an isolated Chromium profile and local files."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = (Path(__file__).resolve().parents[1] / 'index.html').as_uri()
errors = []


def open_site(context, fragment=''):
    page = context.new_page()
    page.set_default_timeout(4000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(URL + fragment)
    return page


def stored(page):
    return page.evaluate('JSON.parse(localStorage.getItem("shijing-v1"))')


def settle(page):
    page.evaluate('async()=>{flushPosition();await locked(()=>{})}')


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome')
    ctx = browser.new_context(offline=True, viewport={'width': 1200, 'height': 740})
    a = open_site(ctx)
    a.click('a[href="#mine"]')
    a.wait_for_selector('#backup')
    assert a.evaluate('Object.keys(db.items).length') == 0 and stored(a) is None
    a.click('.brand')
    a.fill('#query', '關关雎鸠')
    assert a.locator('article').count() == 1
    a.fill('#query', '')
    a.click('[data-flip="1"]')
    a.wait_for_function('page===1')
    a.evaluate('scrollTo(0,530)')
    a.wait_for_function('scrollY===530')
    a.locator('article:nth-child(5) a').evaluate('link=>link.click()')
    a.wait_for_selector('#note')
    a.click('text=返回目录')
    a.wait_for_function('route==="home"')
    assert a.evaluate('page===1 && Math.abs(scrollY-530)<3'), a.evaluate('[page,scrollY,views.get("home")]')
    a.click('a[href="#mine"]')
    a.click('article a')
    a.click('text=返回我的学习')
    a.wait_for_selector('#backup')
    assert a.url.endswith('#mine')
    row = dict(star=True, note='saved', pos=999, state=2, time=1)
    raw = json.dumps(dict(version=1, trad=False, vertical=False, items={'1': row, '2': None}))
    a.evaluate('(s)=>localStorage.setItem("shijing-v1",s)', raw)
    a.reload()
    settle(a)
    assert raw in a.evaluate('Object.values(localStorage)')
    assert stored(a)['items']['1']['pos'] == 0 and '2' not in stored(a)['items']
    a.goto(URL+'#read/1')
    a.wait_for_selector('#note')
    settle(a)
    assert a.input_value('#note') == 'saved' and a.inner_text('#warning')
    first = stored(a)['items']['1']['time']
    a.click('#layout')
    a.click('#script')
    settle(a)
    assert stored(a)['items']['1']['time'] == first
    b = open_site(ctx, '#read/1')
    b.fill('#note', 'second tab')
    b.wait_for_function('document.querySelector("#jump").value==="2"')
    settle(b)
    a.select_option('#jump', '1')
    settle(a)
    settle(b)
    assert stored(a)['items']['1']['note'] == 'second tab'
    assert stored(a)['items']['1']['pos'] == 1
    a.evaluate('document.querySelector("#note").focus({preventScroll:true})')
    b.fill('#note','remote change')
    settle(b)
    a.fill('#note','local change')
    settle(a)
    assert a.evaluate('Object.keys(localStorage).some(k=>k.includes("-conflict-")&&localStorage[k].includes("remote change"))')
    b.close()
    a.select_option('#jump','1')
    settle(a)
    a.click('text=背诵练习')
    a.select_option('#practicePos','2')
    a.click('#next')
    a.click('#script')
    assert a.evaluate('exercise().shown===1')
    a.click('text=默写练习')
    a.fill('#answer','草稿')
    a.click('#script')
    assert a.input_value('#answer') == '草稿'
    settle(a)
    assert stored(a)['items']['1']['pos']==1 and stored(a)['items']['1']['practicePos']==2
    a.click('text=返回阅读')
    a.wait_for_selector('#jump')
    assert a.input_value('#jump')=='1'
    a.click('a[href="#mine"]')
    a.wait_for_selector('#backup')
    a.set_viewport_size({'width':375,'height':760})
    assert a.evaluate('document.documentElement.scrollWidth<=innerWidth')
    with a.expect_download() as export:
        a.click('#backup')
    path = export.value.path()
    saved = json.loads(path.read_text('utf8'))
    assert saved['items']['1']['note']=='local change'
    a.once('dialog',lambda dialog:dialog.accept())
    a.set_input_files('#file',path)
    a.wait_for_function('Object.keys(localStorage).some(k=>k.includes("-before-import-"))')
    settle(a)
    assert stored(a)==saved
    a.goto(URL+'#read/1')
    a.wait_for_selector('#note')
    settle(a)
    a.evaluate('localStorage.setItem("shijing-v1","{bad")')
    a.reload()
    a.fill('#note','in memory')
    settle(a)
    assert a.evaluate('localStorage["shijing-v1"]')=='{bad'
    assert a.evaluate('getRecord(1).note')=='in memory'
    a.evaluate('(s)=>localStorage.setItem("shijing-v1",s)',raw)
    a.add_init_script('Storage.prototype.setItem=()=>{throw Error("full")}')
    a.reload()
    settle(a)
    assert a.evaluate('localStorage["shijing-v1"]')==raw
    assert a.input_value('#note')=='saved' and a.inner_text('#warning')
    browser.close()
    assert not errors,errors
    print('PASS: offline navigation, recovery, storage failure, cross-tab edits, exercises, mobile layout, backup import/export')
