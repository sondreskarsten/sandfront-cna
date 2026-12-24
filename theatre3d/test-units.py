"""Capture live units, including supply issues after 48 real campaign orders."""
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parent
errors=[]
with TemporaryDirectory() as tmp, sync_playwright() as pw:
    position=Path(tmp)/'field.json'
    subprocess.run(['node',str(root/'unit-example.mjs'),str(position)],check=True)
    assert position.read_bytes()==(root/'units-example.json').read_bytes()
    b=pw.chromium.launch(channel='chrome',headless=True)
    def start():
        global p,T,panel
        p=b.new_page(viewport={'width':1440,'height':900})
        p.set_default_timeout(22000)
        p.context.set_offline(True)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('console',lambda a:errors.append(a.text[:180]) if a.type=='error' or 'Unit status unavailable' in a.text else None)
        p.goto((root.parent/'Sandfront-3D.html').as_uri())
        T=p.get_by_test_id
        panel=p.locator('.sf3-supply')
    def shot(key):
        p.mouse.move(0,0)
        p.wait_for_timeout(550)
        p.screenshot(path=str(root/('units-'+key+'.png')))
    def goto(h):
        f=p.locator('form.controls input')
        f.fill(h);f.press('Enter')
        p.wait_for_timeout(550)
    def choose(h):
        p.locator('g.stack[data-stack="'+h+'"]').click()
    def closeup(h):
        for i in range(3):p.locator('form.controls button[aria-label="Zoom in"]').click()
        goto(h)
    def save():return p.evaluate("localStorage.getItem('cna:autosave')")
    start()
    T('seed').fill('7')
    T('deploy').click()
    p.locator('.sf3-perspective').wait_for()
    before=save()
    assert before
    shot('opening')
    T('sf3-focus').click()
    shot('pano')
    choose('C3919')
    expect(panel).to_be_visible()
    shot('selected')
    panel.locator('button[data-list]').click()
    shot('roster')
    panel.locator('.sf3-roster button').last.click()
    closeup('C3919')
    shot('close')
    T('sf3-inspect').click()
    expect(p.locator('.d-kit')).to_be_visible()
    shot('inspect')
    p.keyboard.press('Escape')
    p.set_viewport_size({'width':390,'height':844})
    shot('phone')
    T('sf3-inspect').click()
    shot('phone-inspect')
    p.keyboard.press('Escape')
    p.set_viewport_size({'width':1440,'height':900})
    goto('C3922')
    choose('C3922')
    expect(panel).to_be_hidden()
    assert save()==before
    p.close()
    start()
    p.get_by_label('Load a save').set_input_files(str(position))
    p.locator('.sf3-perspective').wait_for()
    T('sf3-focus').click()
    before=save()
    assert before==position.read_text()
    closeup('D3701')
    shot('low')
    expect(panel).to_have_attribute('data-hex','D3701')
    expect(panel).to_be_visible()
    panel.locator('button[data-list]').click()
    expect(panel.locator('.sf3-roster button')).to_have_count(6)
    shot('low-roster')
    panel.locator('.sf3-roster button').filter(has_text='15th Light').click()
    def check(expected):
        expect(panel.locator('span[data-status]')).to_have_count(4)
        assert panel.locator('span[data-status]').evaluate_all('els=>els.map(e=>e.dataset.status)')==expected
    check(['low','empty','empty','empty'])
    shot('depleted')
    panel.locator('button[data-status]').click()
    expect(p.locator('#sf3-name')).to_contain_text('15th Light')
    shot('depleted-inspect')
    p.keyboard.press('Escape')
    panel.locator('button[data-list]').click()
    panel.locator('.sf3-roster button').filter(has_text='149th Anti').click()
    check(['low','empty','full','low'])
    shot('rations')
    T('sf3-inspect').click()
    shot('rations-inspect')
    p.keyboard.press('Escape')
    panel.locator('[data-next]').click()
    panel.locator('[data-prev]').click()
    expect(panel.locator('button[data-list]')).to_contain_text('149th Anti')
    panel.locator('[data-dismiss]').click()
    expect(panel).to_be_hidden()
    assert save()==before
    assert not errors,errors
    b.close()
    print('PASS local game, side filtering, responsive views, visual selection, physical stocks, two different conditions in one hex, save integrity')
