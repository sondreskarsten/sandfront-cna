"""Integration tests for responsive selection and side changes. Uses an isolated browser profile."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright,expect
from test_september import axis_air
root=Path(__file__).resolve().parent
proof=Path(sys.argv[1]) if len(sys.argv)>1 else root
errors=[]
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='chrome',headless=True)
    def start():
        global p,T,panel
        p=b.new_page(viewport={'width':1440,'height':900})
        p.set_default_timeout(15000)
        p.context.set_offline(True)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto((root.parent/'Sandfront-3D.html').as_uri())
        T=p.get_by_test_id
        panel=p.locator('.sf3-supply')
    def snap(name):
        p.mouse.move(0,0)
        p.wait_for_timeout(420)
        p.screenshot(path=str(proof/('units-'+name+'.png')))
    def save():return p.evaluate("localStorage.getItem('cna:autosave')")
    start()
    T('seed').fill('7')
    T('deploy').click()
    axis_air(p)
    p.locator('.sf3-perspective').wait_for()
    p.locator('g.stack[data-stack="C3919"]').click()
    expect(panel).to_be_visible()
    before=save()
    panel.locator('button[data-status]').click()
    dossier=p.locator('#sf3-dossier')
    expect(dossier).to_be_visible()
    expect(dossier.locator('footer p')).to_contain_text('A check means no shortage')
    expect(dossier.locator('.d-captions b').nth(1)).to_have_text('No shortage')
    snap('opening-inspect')
    T('inspect-close').click()
    expect(dossier).to_be_hidden()
    assert save()==before
    T('support-end').click()
    expect(p.locator('.sf-guide')).to_contain_text('Commonwealth',ignore_case=True)
    expect(panel).to_be_hidden()
    expect(panel.locator('.sf3-roster button')).to_have_count(0)
    p.locator('g.stack[data-stack="C3922"]').click()
    expect(panel).to_be_visible()
    assert 'Aresca' not in panel.inner_text()
    print('PASS real handover after an accepted order and new friendly selection')
    p.close()
    start()
    p.get_by_label('Load a save').set_input_files(str(root/'units-example.json'))
    p.locator('.sf3-perspective').wait_for()
    before=save()
    T('sf3-focus').click()
    for i in range(3):p.locator('form.controls button[aria-label="Zoom in"]').click()
    f=p.locator('form.controls input')
    f.fill('D3701');f.press('Enter')
    expect(panel).to_be_visible()
    chooser=panel.locator('[data-list]')
    roster=panel.locator('.sf3-roster')
    rows=roster.locator('button')
    for w,h in [(1440,900),(390,844),(320,620),(844,390)]:
        p.set_viewport_size({'width':w,'height':h})
        p.wait_for_timeout(400)
        chooser.focus()
        p.keyboard.press('Enter')
        expect(roster).to_be_visible()
        expect(rows.first).to_be_focused()
        for key,row in [('End',rows.last),('Home',rows.first),('End',rows.last)]:
            p.keyboard.press(key)
            expect(row).to_be_focused()
            assert row.evaluate("""el=>{
                const rect=el.getBoundingClientRect()
                for(const parent of [el.closest('.sf3-roster'),el.closest('.board')]){
                    const r=parent.getBoundingClientRect()
                    if(rect.top<r.top-1||rect.bottom>r.bottom+1||rect.left<r.left-1||rect.right>r.right+1)return false
                }
                return rect.bottom<=innerHeight&&rect.right<=innerWidth
            }"""),(key,w,row.bounding_box(),roster.bounding_box())
        if w in (390,844):snap('roster-'+str(w))
        p.keyboard.press('Enter')
        expect(chooser).to_contain_text('8th Medium')
        expect(chooser).to_be_focused()
        panel.locator('[data-dismiss]').click()
        expect(panel).to_be_hidden()
        expect(rows).to_have_count(0)
        p.locator('[data-reopen]').click()
        expect(chooser).to_contain_text('8th Medium')
        chooser.click()
        p.keyboard.press('Home');p.keyboard.press('Enter')
        expect(chooser).to_contain_text('15th Light')
        expect(panel.locator('span[data-status] b').nth(1)).to_have_text('Shortage')
        if w==390:snap('depleted-phone')
        chooser.click()
        p.keyboard.press('Escape')
        expect(chooser).to_be_focused()
        expect(roster).to_be_hidden()
        expect(T('sf3-focus')).to_have_attribute('aria-pressed','true')
        print('PASS first and last row, keyboard, bounds and reopen',w,h)
    panel.locator('button[data-status]').click()
    expect(p.locator('#sf3-dossier')).to_be_visible()
    expect(p.locator('#sf3-dossier .d-captions b').nth(1)).to_have_text('Shortage')
    p.set_viewport_size({'width':390,'height':844})
    snap('depleted-inspect')
    assert T('inspect-return').evaluate("""el=>{
        const box=el.getBoundingClientRect(),modal=el.closest('dialog').getBoundingClientRect()
        return box.bottom<=modal.bottom && box.top>=modal.top && box.height>=40
    }"""),'Return button is clipped'
    # A refresh can arrive while the modal prevents manual orders. Exercise
    # the presentation receiver directly, without altering any game data.
    assert p.evaluate("""()=>{
        window.sandfrontUnitView({to_act:'axis',pieces:{}},()=>null)
        const dock=document.querySelector('.sf3-supply')
        return !document.querySelector('#sf3-dossier')&&dock.hidden&&!dock.hasAttribute('data-unit')&&
          !dock.querySelector('[data-piece]')&&!dock.innerHTML.includes('15th Light')&&
          document.querySelector('[data-reopen]').hidden&&document.querySelector('.sf3-tags').hidden&&
          document.querySelector('.sf3-surface').hidden&&!document.querySelector('[data-testid="sf3-inspect"]').title.includes('15th Light')
    }""")
    assert before==save()
    assert not errors,errors
    b.close()
    print('PASS inspector and dock removed synchronously on synthetic report refresh, save unchanged')
