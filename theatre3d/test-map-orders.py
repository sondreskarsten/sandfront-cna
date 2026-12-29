"""Offline map order checks after building Sandfront-3D.html. Optional capture directory in argv[1]."""
from pathlib import Path
import json
import sys

from playwright.sync_api import expect, sync_playwright
from test_september import axis_air

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
errors = []


def point(page, site):
    box = page.locator(f'.base .hexes [data-hex="{site}"]').bounding_box()
    x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
    actual = page.evaluate("([x,y]) => document.elementFromPoint(x,y)?.closest('[data-hex]')?.dataset.hex", [x,y])
    assert actual == site, (x,y,actual,site)
    return x, y


def exercise(browser, width, height, support):
    phone = width < 800
    page = browser.new_page(viewport=dict(width=width,height=height), has_touch=phone)
    page.set_default_timeout(60000)
    page.context.set_offline(True)
    page.on('pageerror',lambda error: errors.append(str(error)))
    page.goto((ROOT/'Sandfront-3D.html').as_uri())
    test = page.get_by_test_id
    saved = lambda: page.evaluate("localStorage.getItem('cna:autosave')")

    def snap(step):
        if OUT:
            page.wait_for_timeout(480)
            page.screenshot(path=str(OUT/f'{step}-{width}.png'))

    def hit(h):
        (page.touchscreen.tap if phone else page.mouse.click)(*point(page,h))

    def press(name):
        button = test('sf3-'+name)
        (button.tap if phone else button.click)()

    def check_camera(scale):
        # Wait for the compact preview to collapse and for the two
        # ResizeObserver consumers (SVG map and 3D board) to settle.
        if phone:
            expect(page.locator('.body.sf3-expanded')).to_have_count(0)
        page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))")
        expect(test('map')).to_have_attribute('data-scale',scale)
        expect(page.locator('.sf3-active.sf3-perspective canvas.sf3-surface')).to_be_visible()
        expect(test('sf3-camera')).to_have_attribute('aria-pressed','true')
        # No Axis destinations should survive either handover. The public
        # movement trace remains, but a new reaction has no selection yet.
        expect(page.locator('polygon.reach, .sf3-orders-marks polygon')).to_have_count(0)
        expect(test('hover-path')).to_have_count(0)
        expect(test('route-quote')).to_have_count(0)
        expect(test('sf3-route-trace')).to_have_count(0)
        expect(page.locator('#sf3-routes button')).to_have_count(0)
        expect(test('field-stocks')).to_have_count(0)  # standalone Land Game

    test('seed').fill('7')
    if not support:
        test('land-only').click()
    test('deploy').click()
    page.locator('.sf3-perspective').wait_for()
    if support:
        axis_air(page)
    else:
        test('suggest').click()
        page.locator('[data-suggestion="first-axis"]').click()
        for _ in range(4):
            if 'movement' in test('clock').inner_text():
                break
            page.locator('[data-order="pass"]').first.click()
        expect(test('clock')).to_contain_text('movement')

    before = saved()
    assert before
    page.evaluate('window.scrollTo(0,0)')
    hit('C4020')
    plan = test('sf3-plan')
    expect(plan).to_be_visible(timeout=30000)
    snap('support' if support else 'movement')
    if not support and not phone:
        panel = page.locator('aside.side .panels')
        panel.evaluate("el => el.scrollTop = el.scrollHeight")
        def shift_click(site):
            page.keyboard.down('Shift')
            try:
                hit(site)
            finally:
                page.keyboard.up('Shift')
        shift_click('C4021')
        trace = test('custom')
        expect(test('send-path')).to_be_in_viewport(ratio=1)
        expect(test('undo-path')).to_be_in_viewport(ratio=1)
        expect(test('trace-cost')).to_contain_text('1 CP · 1 fuel')
        snap('traced')
        # Two identical endpoints with different paths must not share a price.
        shift_click('C4020')
        shift_click('C4021')
        expect(trace).to_contain_text('C4021 → C4020 → C4021')
        expect(test('trace-cost')).to_have_count(0)
        expect(trace).to_contain_text('No quote')
        test('undo-path').click()
        test('undo-path').click()
        expect(test('trace-cost')).to_contain_text('1 CP · 1 fuel')
        test('undo-path').click()
        expect(test('send-path')).to_have_count(0)
        assert saved() == before
    press('plan')
    draft = page.locator('#sf3-draft')
    target = 'B5331' if support else 'C4021'
    expect(page.locator('aside.side')).to_have_attribute('inert', '')
    expect(test('commanders')).to_be_disabled()
    if phone:
        page.locator('.body.sf3-expanded').wait_for()
    if support:
        expect(draft).to_contain_text('B5331')
        expect(draft).not_to_contain_text('C4020')
        expect(draft).to_contain_text('strategic missions')
        expect(test('support-preview')).to_contain_text('Preview · B5331 · 9 ready')
        if not phone:
            # Late clicks cannot execute or end the phase while drafting.
            page.locator('[data-campaign="assign.A36"]').evaluate('el=>el.click()')
            test('support-end').evaluate('el=>el.click()')
            expect(test('sf3-confirm')).to_be_enabled(timeout=30000)
            assert saved() == before
        expect(test('support')).not_to_contain_text('No local orders')
        expect(test('stack-panel').locator('.hex').first).to_have_text('B5331')
    else:
        expect(draft).to_contain_text('C4020')
        # Sample the real town labels in CSS pixels. The old lateral
        # fallback put Fort Capuzzo across Sollum's white polygon.
        page.locator('canvas.sf3-tags').evaluate("""canvas=>{
          const c=canvas.getContext('2d'),clear=c.clearRect,text=c.fillText
          c.clearRect=function(...args){
            window.townLabels=[]
            return clear.apply(c,args)
          }
          c.fillText=function(name,x,y,...args){
            if(window.townLabels&&['Fort Capuzzo','Sollum'].includes(name)){
              const p=c.getTransform().transformPoint({x,y}),b=canvas.getBoundingClientRect()
              window.townLabels.push({name,x:b.left+p.x*b.width/canvas.width,
                y:b.top+p.y*b.height/canvas.height,a:c.measureText(name).width/2})
            }
            return text.call(c,name,x,y,...args)
          }
        }""")
        hit(target)
        expect(draft).to_contain_text('Sollum')
        expect(draft).to_contain_text('1 fuel')
        summary = draft.locator('[role=status] b')
        expect(summary).to_be_visible()
        expect(summary).to_contain_text('Fort Capuzzo → Sollum')
        # Halfaya may exert control across the approach to Sollum. The
        # other one-CP option has the same price but no listed warning.
        expect(test('sf3-compare')).to_have_text('Compare C3920 · 1 CP · no listed warning')
        expect(draft).to_contain_text('may stop you early')
        expect(test('hover-path')).to_have_count(1)
        page.wait_for_function("window.townLabels?.some(t=>t.name==='Sollum')")
        expect(page.locator('.sf3-orders-marks .destination')).to_have_attribute('data-site','C4021')
        collision = page.locator('.sf3-orders-marks .chosen').evaluate("""el=>{
          const b=el.getBoundingClientRect()
          return window.townLabels.find(t=>t.name!=='Sollum'&&t.x+t.a>b.left&&
            t.x-t.a<b.right&&t.y+6>b.top&&t.y-6<b.bottom)
        }""")
        assert not collision, collision
    expect(test('sf3-confirm')).to_be_enabled(timeout=20000)
    expect(page.locator(f'.sf3-orders-marks .chosen[data-site="{target}"]')).to_have_count(1)
    assert before == saved()
    snap('assignment' if support else 'route')
    routes = draft.locator('#sf3-routes')
    if support or phone:
        expect(test('sf3-routes')).to_be_hidden()
    else:
        press('routes')
        expect(routes).to_be_visible()
        expect(test('sf3-routes')).to_have_attribute('aria-expanded','true')
        expect(test('sf3-compare')).to_be_hidden()
        # One step east could be interrupted. The other one-CP choice
        # carries no listed warning. Continuing past Sollum costs two CP more.
        data = routes.locator('button').evaluate_all("""rows=>rows.map(row=>[
          row.dataset.route,...Array.from(row.children).slice(1).map(s=>s.textContent)
        ])""")
        assert data == [
            ['C4021','1','1','1','clear · May stop early'],
            ['C3920','1','1','1','clear · No listed warning'],
            ['C4121','3','1','2','clear · May stop early']
        ], data
        expect(routes.locator('[aria-pressed=true]')).to_have_attribute('data-route',target)
        trace = test('sf3-route-trace')
        expect(trace).to_have_count(0)
        snap('compare')
        pinned = test('hover-path').get_attribute('points')
        expect(trace).to_have_count(0)
        routes.locator('[data-route="C4121"]').hover()
        expect(trace).to_have_attribute('data-site','C4121')
        expect(draft.locator('[data-trace-hint]')).to_have_text('Tracing C4121')
        via = trace.locator('polyline').get_attribute('points')
        assert len(via.split()) == 3 and via.startswith(pinned+' '), (via,pinned)
        expect(test('sf3-choice')).to_have_value(target)
        expect(test('hover-path')).to_have_attribute('points',pinned)
        expect(page.locator('.sf3-orders-marks .destination')).to_have_attribute('data-site',target)
        assert saved() == before
        snap('trace')
        page.mouse.move(5,5)
        expect(trace).to_have_count(0)
        routes.locator('[data-route="C3920"]').focus()
        expect(trace).to_have_attribute('data-site','C3920')
        expect(draft.locator('[data-trace-hint]')).to_have_text('Tracing C3920')
        across = trace.locator('polyline').get_attribute('points')
        assert len(across.split()) == 2 and across != pinned
        expect(test('sf3-choice')).to_have_value(target)
        expect(test('hover-path')).to_have_attribute('points',pinned)
        expect(test('sf3-confirm')).to_be_enabled()
        snap('focus')
        page.keyboard.press('Tab')
        expect(trace).to_have_attribute('data-site','C4121')
        for hex_id in ['C4121','C3920',target]:
            row = routes.locator(f'[data-route="{hex_id}"]')
            if hex_id == target:
                row.press('Enter')
            else:
                row.click()
            expect(row).to_be_focused()
            expect(trace).to_have_count(0)
            expect(test('hover-path')).to_have_attribute('points',{'C4121':via,'C3920':across,target:pinned}[hex_id])
            expect(routes.locator('[aria-pressed=true]')).to_have_attribute('data-route',hex_id)
            expect(test('sf3-choice')).to_have_value(hex_id)
            expect(page.locator('.sf3-orders-marks .destination')).to_have_attribute('data-site',hex_id)
            expect(test('sf3-confirm')).to_be_enabled()
            assert saved() == before
        press('routes')
        expect(routes).to_be_hidden()
        expect(test('sf3-compare')).to_be_visible()
    if phone:
        press('cancel')
    else:
        page.keyboard.press('Escape')
    expect(draft).to_be_hidden()
    expect(routes.locator('button')).to_have_count(0)
    expect(page.locator('.sf3-orders-marks polygon')).to_have_count(0)
    if support:
        expect(test('support-preview')).to_have_count(0)
        expect(page.locator('aside.side')).not_to_have_attribute('inert', '')
        expect(test('commanders')).to_be_enabled()
        expect(test('support')).to_contain_text('C4020 · 9 ready')
        expect(test('stack-panel').locator('.hex').first).to_have_text('C4020')
    assert before == saved()
    press('plan')
    if not support:
        test('sf3-choice').select_option('C3921')
        expect(test('sf3-compare')).to_be_hidden()
        test('sf3-choice').select_option(target)
        if not phone:
            press('routes')
            routes.locator('[data-route="C3921"]').click()
            expect(test('sf3-choice')).to_have_value('C3921')
            routes.locator('[data-route="C4021"]').click()
            expect(test('sf3-choice')).to_have_value(target)
            routes.locator('[data-route="C3921"]').focus()
            expect(test('sf3-route-trace')).to_have_attribute('data-site','C3921')
            expect(test('sf3-choice')).to_have_value(target)
        selected_scale = test('map').get_attribute('data-scale')
    expect(test('sf3-confirm')).to_be_enabled(timeout=20000)
    assert before == saved()
    press('confirm')
    page.wait_for_function("before=>localStorage.getItem('cna:autosave')!==before",arg=before)
    expect(draft).to_be_hidden()
    expect(draft).not_to_contain_text(target)
    after=json.loads(saved())
    if support:
        expect(test('log')).to_contain_text('A36')
    else:
        # First order stops before entry. Commonwealth declines control.
        # Moving again requires another explicit order by the Axis.
        assert after['pending']['declare-zoc']['hexes'] == ['C3922']
        expect(test('log')).to_contain_text('ZOC of C3922 to be declared')
        pending = test('pending')
        expect(pending).to_contain_text('stopped before entering')
        expect(plan).to_be_hidden()
        check = pending.locator('input[data-hex="C3922"]')
        expect(check).to_be_checked()
        guide = page.locator('.sf-guide')
        expect(guide.locator('h2')).to_have_text('Control at C3922')
        expect(test('resume-quote')).to_have_count(0)
        expect(guide).to_contain_text('Clear the box to withhold control')
        expect(guide.locator('.sf-guide-title button')).to_contain_text('10.16')
        expect(test('review-decision')).to_have_count(0)
        # The shortcut mounts on the next rendered frame after the handover.
        expect(test('sf3-answer')).to_be_visible(timeout=30000)
        check_camera(selected_scale)
        snap('zone')
        check.uncheck()
        pending.locator('[data-order="declare-zoc"]').click()
        expect(pending).to_be_hidden()
        # The verified handover now names the actual stack location and
        # offers a shortcut. Re-select it on the map to test both paths.
        expect(guide.locator('h2')).to_have_text('March interrupted · C4020', timeout=30000)
        expect(test('interrupted-march')).to_be_enabled()
        stopped=saved()
        if not phone:
            test('interrupted-march').click()
            expect(test('resume-quote')).to_contain_text('Preview again to C4021')
            expect(test('role-actions').get_by_role('button', name='Find stopped formation')).to_have_count(0)
            snap('resume-shortcut')
            test('resume-quote').click()
            expect(test('sf3-choice')).to_have_value(target)
            expect(test('sf3-confirm')).to_be_enabled()
            assert saved()==stopped, 'Looking up the last destination sent an order'
            press('cancel')
            assert saved()==stopped
        page.evaluate('window.scrollTo(0,0)')
        hit('C4020')
        expect(plan).to_be_visible()
        assert saved()==stopped, 'Selecting a halted formation sent an order'
        if not phone:
            # After the camera returns from a control decision, a tap on
            # the ground must not spend the halted group's movement.
            hit(target)
            expect(test('sf3-choice')).to_have_value(target)
            expect(test('sf3-confirm')).to_be_enabled()
            assert saved()==stopped, 'Destination after contact sent an unconfirmed order'
            snap('check-resumed-destination')
            press('cancel')
            assert saved()==stopped
        press('plan')
        test('sf3-choice').select_option(target)
        expect(test('sf3-compare')).to_be_hidden()
        expect(test('sf3-confirm')).to_be_enabled(timeout=20000)
        press('confirm')
        expect(test('pending')).to_have_attribute('data-kind','reaction', timeout=30000)
        after=json.loads(saved())
        assert 'reaction' in after['pending']
        expect(guide.locator('h2')).to_have_text('React to movement')
        expect(test('resume-quote')).to_have_count(0)
        expect(guide.locator('.sf-guide-title button')).to_contain_text('8.5')
        check_camera(selected_scale)
        expect(test('log')).to_contain_text('fuel')
        expect(plan).to_be_hidden()
    snap('assigned' if support else 'reaction')
    if support and not phone:
        expect(test('support')).to_contain_text('Back to land support')
        expect(test('support')).to_contain_text('1 squadron set aside')
        expect(test('support')).to_contain_text('Ready at top 6 fields')
        # A queued second click still belongs to the outgoing commander,
        # even when the next commander can see the same board.
        assigned=saved()
        expect(test('staff-pick')).to_contain_text('End strategic air assignment')
        test('staff-pick').evaluate('el=>{el.click();el.click()}')
        page.evaluate('() => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))')
        open_board=json.loads(saved())
        actions=open_board['sandfront']['actions']
        assert actions[len(after['sandfront']['actions']):]==[[len(after['log']),'axis','air-plan','end']], actions[-2:]
        expect(test('to-act')).to_contain_text('Commonwealth')
        expect(test('clock')).to_contain_text('Strategic air assignment')
        expect(test('curtain')).not_to_be_visible()
        # Replay that exact handoff with a private board.
        page.get_by_label('Load a save').set_input_files(
            dict(name='assigned.json', mimeType='application/json', buffer=assigned.encode()))
        expect(test('to-act')).to_contain_text('Axis')
        assert json.loads(saved())['sandfront']['actions']==after['sandfront']['actions']
        test('commanders').click()
        page.get_by_label('Hide the board for hot-seat handover').check()
        test('run').click()
        expect(test('staff-pick')).to_contain_text('End strategic air assignment')
        # Both clicks arrive before the first order has completed.
        test('staff-pick').evaluate('el=>{el.click();el.click()}')
        curtain=test('curtain')
        expect(curtain).to_have_attribute('data-side','cw',timeout=30000)
        expect(page.locator('.app')).to_have_attribute('inert','')
        covered=saved()
        assert json.loads(covered)['sandfront']['actions']==actions
        for key in ['Tab','Shift+Tab','Tab']:
            page.keyboard.press(key)
            assert not page.evaluate("!!document.activeElement.closest('.app')")
        for key in ['Enter','Space']:
            curtain.evaluate('el=>el.blur()')
            test('field-report').evaluate('el=>{el.focus();el.click()}')
            assert not page.evaluate("!!document.activeElement.closest('.app')")
            page.keyboard.press(key)
            expect(page.locator('dialog[open]')).to_have_count(0)
            expect(curtain).to_be_visible()
            assert saved()==covered
        snap('handover')
        curtain.click()
        expect(page.locator('.app')).not_to_have_attribute('inert','')
        expect(test('to-act')).to_contain_text('Commonwealth')
        expect(test('clock')).to_contain_text('Strategic air assignment')
        expect(test('field-report')).to_be_enabled()
        assert saved()==covered
    if width == 320 and not support:
        # A deliberate change of presentation must survive a resize too.
        test('terrain-3d').tap()
        expect(test('terrain-3d')).to_have_attribute('aria-pressed','false')
        page.set_viewport_size(dict(width=390,height=844))
        expect(test('map')).to_have_attribute('data-scale',selected_scale)
        expect(test('terrain-3d')).to_have_attribute('aria-pressed','false')
        expect(page.locator('.sf3-surface')).to_be_hidden()
        expect(guide.locator('h2')).to_have_text('React to movement')
        assert json.loads(saved()) == after
    page.close()
    print('PASS',width,'support assignment' if support else 'move, zone question, fuel and reaction',flush=True)


def support_sites(browser):
    """Real multi-site offers keep the unselected markers while changing focus."""
    page = browser.new_page(offline=True, viewport=dict(width=1280, height=720))
    page.set_default_timeout(60000)
    page.on('pageerror',lambda error: errors.append(str(error)))
    page.goto((ROOT/'Sandfront-3D.html').as_uri())
    test = page.get_by_test_id
    for save, choice, site, quoted in [
        ('service-assigned', 'sector.D3714', 'D3714', 'enemy units'),
        # The corrected coastal network allows the ship to use coast hexes.
        ('service-cargo', 'sail-A-C4321', 'C4321', '110 CP · continue next stage'),
    ]:
        page.get_by_label('Load a save').set_input_files(ROOT/'theatre3d'/(save+'.json'))
        # The previous board stays mounted while the selected file loads.
        page.locator(f'[data-campaign="{choice}"]').first.wait_for(state='attached')
        page.locator('.sf3-active').wait_for()
        expect(test('sf3-plan')).to_be_visible()
        test('sf3-plan').click()
        before = page.evaluate("localStorage.getItem('cna:autosave')")
        assert before
        marker = page.locator(f'.sf3-orders-marks > polygon[data-site="{site}"]').element_handle()
        test('sf3-choice').select_option(choice)
        expect(test('sf3-confirm')).to_be_enabled()
        expect(page.locator('#sf3-draft')).to_contain_text(quoted)
        expect(page.locator(f'.sf3-orders-marks .chosen[data-site="{site}"]')).to_have_count(1)
        assert marker.evaluate('el=>el.isConnected'), 'The base markers should be drawn once per draft'
        if OUT:
            page.wait_for_timeout(480)
            page.screenshot(path=str(OUT/(save+'.png')))
        test('sf3-cancel').click()
        expect(page.locator('.sf3-orders-marks polygon')).to_have_count(0)
        assert page.evaluate("localStorage.getItem('cna:autosave')")==before
        print('PASS support preview',save,choice,flush=True)
    page.close()


def convoy_distances(browser):
    """Read the active commander's flight range without issuing an order."""
    import subprocess
    position=json.loads(subprocess.check_output(['node','--input-type=module','-e',"""
import {Game,LandOrders} from './land-runtime.mjs'
import assert from 'node:assert/strict'
const g=Game.combinedGame('grazianis-offensive',7n)
try{
 let v=LandOrders.deploy(g).view, axis
 for(let i=0;i<100;i++){
   if(v.support?.key==='convoys' && v.to_act==='axis'){
     axis=g.save()
     assert.ok(JSON.parse(g.apply('axis',JSON.stringify({campaign:'end'}))).ok)
     v=JSON.parse(g.view())
     continue
   }
   if(v.support?.key==='convoys' && v.to_act==='cw'){
     const row=g.reaches('cw').find(x=>x.lane===6)
     assert.ok(row && row.guns===null)
     process.stdout.write(JSON.stringify({axis,row}))
     break
   }
   const {order}=LandOrders.candidates(g,v)[0]
   assert.ok(JSON.parse(g.apply(v.to_act,JSON.stringify(order))).ok)
   v=JSON.parse(g.view())
 }
}finally{g.free()}
"""],cwd=ROOT))
    page=browser.new_page(offline=True,viewport=dict(width=1440,height=900))
    page.set_default_timeout(45000)
    page.on('pageerror',lambda error: errors.append(str(error)))
    page.goto((ROOT/'Sandfront-3D.html').as_uri())
    def open_axis():
        page.get_by_label('Load a save').set_input_files(
            dict(name='convoy-range.json',mimeType='application/json',buffer=position['axis'].encode()))
        # Loading the saved position rebuilds the terrain and the command bar.
        # Wait for the new side, including when replacing the open CW position.
        expect(page.get_by_test_id('to-act')).to_contain_text('Axis',timeout=45000)
    test=page.get_by_test_id
    panel=test('lane-reach')
    pick=panel.locator('[data-lane="6"]')
    open_axis()
    pick.click()
    expect(test('lane-marks')).to_have_count(1)
    finish=test('support-end')
    if not finish.count():
        finish=test('staff-pick')
        expect(finish).to_contain_text('End naval convoys')
    finish.click()
    expect(test('to-act')).to_contain_text('Commonwealth')
    expect(test('lane-marks')).to_have_count(0)
    expect(pick).to_have_attribute('aria-pressed','false')
    saved=lambda: page.evaluate("localStorage.getItem('cna:autosave')")
    before=saved()
    assert before
    pick.click()
    expect(pick).to_have_attribute('aria-pressed','true')
    expect(panel).not_to_contain_text('AA points')
    for field,figure in position['row']['figures']:
        expect(test('lane-marks').locator(f'[data-rally="{field}"] text')).to_have_text(f'+{figure}')
    expect(pick).to_contain_text('1 base in range')
    marked=test('lane-strip').locator('[aria-current="true"]')
    expect(marked).to_have_attribute('data-lane','6')
    best=panel.locator('[data-base]').first
    expect(best).to_have_attribute('data-base','E3614')
    expect(best.locator('summary')).to_contain_text('Search · Strike')
    selected=panel.locator('[data-base="D3516"]')
    expect(selected.locator('summary')).to_contain_text('Out of range')
    selected.locator('summary').click()
    expect(selected).to_contain_text('69 to Derna + 38 = 107 hexes')
    expect(selected).to_contain_text('Search 75, out of range')
    panel.evaluate("el=>el.scrollIntoView({block:'center'})")
    if OUT:
        page.wait_for_timeout(450)
        page.screenshot(path=OUT/'convoy-range-1440.png')
    pick.click()
    expect(test('lane-marks')).to_have_count(0)
    expect(marked).to_have_count(0)
    assert saved()==before
    pick.click()
    expect(test('lane-marks')).to_have_count(1)
    open_axis()
    expect(test('lane-marks')).to_have_count(0)
    expect(pick).to_have_attribute('aria-pressed','false')
    page.close()
    print('PASS convoy range from D3516, acting side and unchanged save',flush=True)


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome',headless=True,args=ARGS)
    for width,height in [(320,680),(390,844),(1340,800)]:
        for support in (False,True):
            exercise(browser,width,height,support)
    # At this width the draft blocks the lateral Sollum plaque while the
    # town immediately above blocks its original top position.
    exercise(browser,1280,720,False)
    support_sites(browser)
    convoy_distances(browser)
    browser.close()
assert not errors, errors
