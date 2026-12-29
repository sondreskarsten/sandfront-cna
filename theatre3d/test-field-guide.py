"""Rebuild Sandfront-3D.html first. Optional first argument captures the renders."""
import json
import re
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def inspect(browser, saves):
    page = browser.new_page(offline=True, viewport=dict(width=1280, height=720))
    page.set_default_timeout(90000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    # Count clears of the actual terrain canvas. A price change is overlay only.
    page.add_init_script('''{
        const proto=WebGL2RenderingContext.prototype,clear=proto.clear;
        window.terrainClears=0;
        proto.clear=function(...args){
          if(this.canvas.classList?.contains('sf3-surface'))window.terrainClears++;
          return clear.apply(this,args);
        }
    }''')
    page.goto((ROOT / 'Sandfront-3D.html').as_uri())
    test = page.get_by_test_id
    answer = test('sf3-answer')
    pending = test('pending')
    saved = lambda: page.evaluate("localStorage.getItem('cna:autosave')")

    def snap(name):
        if OUT:
            page.screenshot(path=OUT / (name+'.png'))

    def load(name, label, hex_id=None):
        page.locator('input[aria-label="Load a save"]').set_input_files(saves / (name+'.json'))
        expect(answer).to_contain_text(label, timeout=60000)
        if hex_id:
            locator = page.get_by_label('Go to hex')
            locator.fill(hex_id)
            locator.press('Enter')
        page.evaluate('scrollTo(0,0)')
        page.wait_for_timeout(900)

    def jump(panel):
        before = saved()
        assert before
        answer.click()
        expect(panel).to_be_focused()
        assert saved() == before

    # Comparing even the two non-playable combinations never starts or
    # changes a campaign. Test both keyboard and touch-sized layouts.
    plan = test('sequence')
    for width, height in [(1280,720),(390,844),(320,680)]:
        page.set_viewport_size(dict(width=width, height=height))
        prior = saved()
        seed = test('seed').input_value()
        test('sequence-open').click()
        expect(plan).to_be_visible()
        expect(plan).to_contain_text('146 steps')
        expect(test('sequence-step')).to_have_count(6)
        def choose(name):
            plan.get_by_role('button', name=re.compile(name + "$")).click()
        choose('Stage 1')
        expect(test('sequence-step')).to_have_count(46)
        expect(plan.get_by_role('button',name='Stage 1')).to_have_css('background-color','rgb(239, 193, 126)')
        snap('sequence-' + str(width))
        choose('Air')
        expect(plan).to_contain_text('128 steps')
        expect(plan).to_contain_text('Reference only')
        expect(test('sequence-step')).to_have_count(41)
        choose('Logistics')
        expect(plan).to_contain_text('124 steps')
        expect(test('sequence-step')).to_have_count(40)
        choose('Air')
        expect(plan).to_contain_text('142 steps')
        expect(test('sequence-step')).to_have_count(45)
        choose('Stage 3')
        expect(test('sequence-step').last).to_contain_text('140')
        choose('End')
        expect(test('sequence-step').last).to_contain_text('142')
        assert plan.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        if width==1280:
            page.keyboard.press('Escape')
        else:
            choose('Close')
        expect(plan).to_be_hidden()
        expect(test('sequence-open')).to_be_focused()
        expect(test('combined')).to_have_attribute('aria-pressed','true')
        assert saved()==prior and seed==test('seed').input_value()
    page.set_viewport_size(dict(width=1280, height=720))
    for name,line in [('manifest','L2 · Tripoli · stage 2 · 100 ammo, 10 fuel, 1000 stores'),
                      ('sailing','Sailing · Tripoli · 1401.25 t')]:
        page.locator('input[aria-label="Load a save"]').set_input_files(saves / (name+'.json'))
        report = test('support').get_by_text(line, exact=True)
        expect(report).to_be_visible(timeout=30000)
        lane = test('lane-strip').locator('[data-lane="2"]')
        expect(lane).to_contain_text('Tripoli')
        expect(lane).to_contain_text('stage 2')
        if name=='manifest':
            expect(test('support')).to_contain_text('13598.75 t left of 15000 t')
        before=saved()
        for width,height in [(1280,720),(390,844),(320,680),(1024,768)]:
            page.set_viewport_size(dict(width=width,height=height))
            strip = test('lane-strip')
            root = 'main' if width==1280 else 'aside'
            expect(page.locator(root).get_by_test_id('lane-strip')).to_be_visible()
            expect(lane).to_contain_text('Tripoli')
            assert strip.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
            way = test('sf3-way')
            if way.is_visible():
                a, b = strip.bounding_box(), way.bounding_box()
                assert a['x']>=b['x']+b['width'] or a['y']>=b['y']+b['height'], (width,a,b)
            report.scroll_into_view_if_needed()
            expect(report).to_be_in_viewport()
            assert report.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
            snap(name+'-'+str(width))
            assert saved()==before
    page.set_viewport_size(dict(width=1280, height=720))
    page.get_by_label('Load a save').set_input_files(saves / 'trucks.json')
    expect(test('sf3-plan')).to_contain_text('Supply')
    before=saved()
    truck='attach-T30-unit:it:142nd-infantry-regt-hq'
    for width,height in [(1280,720),(320,680),(390,844)]:
        page.set_viewport_size(dict(width=width,height=height))
        page.evaluate('scrollTo(0,0)')
        test('sf3-plan').click()
        test('sf3-supply-site').select_option('C4707')
        options=test('sf3-choice')
        recipients=options.locator('option').evaluate_all(
            "xs=>xs.filter(x=>x.value==='attach-T30'||x.value.startsWith('attach-T30-')).map(x=>x.text)")
        assert len(recipients)==len(set(recipients))==13,recipients
        options.select_option(truck)
        expect(options.locator('option:checked')).to_have_text('T30 → 142nd Infantry Regt HQ')
        expect(page.locator('#sf3-draft [data-detail]')).to_contain_text('142nd Infantry Regt HQ')
        confirm=test('sf3-confirm')
        expect(confirm).to_have_text('Assign trucks')
        expect(confirm).to_be_enabled()
        expect(confirm).to_be_in_viewport()
        assert saved()==before
        page.wait_for_timeout(450)
        snap('trucks-'+str(width))
        if width!=390:
            test('sf3-cancel').click()
            assert saved()==before
    confirm.click()
    expect(page.locator('#sf3-draft')).to_be_hidden()
    expect(test('log')).to_contain_text('142nd Infantry Regt HQ')
    trucks=json.loads(saved())['sandfront']['logistics']['axis']['trucks']
    park=next(t for t in trucks if t['id']=='T30')
    assert park['attached']=='unit:it:142nd-infantry-regt-hq'
    page.set_viewport_size(dict(width=1280, height=720))
    load('forced-retreat', 'C3922')
    for width, height in [(1280,720),(1680,970),(320,680),(390,844)]:
        page.set_viewport_size(dict(width=width,height=height))
        page.wait_for_timeout(750)
        if width < 800:
            locator = page.get_by_label('Go to hex')
            locator.fill('C3922')
            locator.press('Enter')
            page.evaluate('scrollTo(0,0)')
        expect(page.locator('.sf3-active .sf3-surface')).to_have_attribute('data-waits','1',timeout=30000)
        expect(test('sf3-inspect')).to_be_visible()
        expect(test('sf3-plan')).to_be_visible()
        # The battalion reports no shortage despite carrying zero water.
        # Both facts must remain distinct with or without the canvas strip.
        dock = page.locator('.sf3-supply')
        expect(dock.locator('[data-list]')).to_have_text('1st KRRC')
        expect(dock.locator('span[data-status] b').nth(1)).to_have_text('No shortage')
        expect(test('field-stocks')).to_contain_text('Carried')
        expect(test('field-stocks')).to_contain_text('0 water')
        expect(test('water-status')).to_contain_text('No water shortage')
        assert test('field-stocks').evaluate('el=>el.scrollWidth<=el.clientWidth')
        page.wait_for_timeout(500)
        snap('retreat-'+str(width))
        # Visible controls must be in bounds and reachable, including
        # after zooming in on a formation with its supply card open.
        blocked = page.evaluate("""() => [...document.querySelectorAll(
          '.sf3-tools button,.sf3-services button,.sf3-orders > button,.sf3-focus,form.controls button'
        )].filter(el=>{
          const r=el.getBoundingClientRect()
          if(!r.width||!r.height)return false
          return r.left<0||r.right>innerWidth||!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        }).map(el=>el.dataset.testid||el.title)""")
        assert not blocked, (width,blocked)
        if width == 1280:
            legal = json.loads((saves / 'retreat-hexes.json').read_text())
            drawn = page.locator('polygon.reach')
            expect(drawn).to_have_count(len(legal))
            assert sorted(drawn.evaluate_all('els => els.map(el => el.dataset.hex)')) == legal
            expect(page.locator('.reach-labels .cp')).to_have_count(0)
            expect(page.locator('polygon.reach.low[data-hex=C3822]')).to_have_count(1)
            # Buq Buq is visible beside the coastal road at this size.
            dest=page.locator('.base .hexes [data-hex=C3926]')
            before=saved()
            calls=page.evaluate('window.terrainClears')
            dest.hover(force=True)
            expect(test('route-quote')).to_contain_text('5 CP')
            expect(test('route-quote')).to_contain_text('11 fuel')
            expect(test('route-quote')).to_contain_text('Buq Buq')
            assert test('route-quote').bounding_box()['height'] >= 24
            snap('hover-quote')
            page.mouse.move(5,5)
            expect(test('route-quote')).to_have_count(0)
            print('Terrain clears over pointer entry and exit',page.evaluate('window.terrainClears')-calls,flush=True)
            assert saved()==before
        if width < 800:
            test('sf3-view').click()
            expect(test('sf3-grid')).to_be_visible()
            snap('view-'+str(width))
            page.keyboard.press('Escape')
            expect(test('sf3-grid')).to_be_hidden()
            expect(test('sf3-view')).to_be_focused()
    before = saved()
    test('sf3-plan').click()
    expect(test('sf3-choice')).to_be_visible()
    test('sf3-choice').select_option('C3926')
    expect(test('sf3-confirm')).to_be_enabled(timeout=30000)
    expect(page.locator('#sf3-draft')).to_contain_text('Standing costs 3 damage')
    expect(page.locator('#sf3-draft [role=status] b')).to_be_visible()
    expect(test('sf3-compare')).to_contain_text('save 4 CP')
    snap('retreat-route')
    test('sf3-compare').click()
    expect(test('sf3-choice')).to_have_value('C3822')
    expect(test('sf3-compare')).to_contain_text('C3926')
    snap('retreat-short')
    test('sf3-choice').select_option('C3821')
    expect(page.locator('#sf3-draft')).to_contain_text('Enemy control')
    test('sf3-choice').select_option('C1624')
    expect(page.locator('#sf3-draft')).to_contain_text('25 DP')
    snap('retreat-risk')
    test('sf3-cancel').click()
    assert saved() == before
    jump(pending)
    expect(test('sf3-retreat-cost')).to_contain_text('10%')
    expect(test('pass-consequence')).to_contain_text('Standing costs 3 damage')
    snap('retreat-detail')
    # Changing the commander's loss preference must change the promise
    # before standing. Neither inspection nor delegation commits the order.
    stand = pending.locator('[data-order=pass]')
    side = json.loads(before)['pending']['forced-retreat']['side']
    expect(stand).to_have_text('Stand and allocate losses')
    for delegated in (True, False):
        test('commanders').click()
        test('losses-'+side).set_checked(delegated)
        page.keyboard.press('Escape')
        jump(pending)
        if delegated:
            expect(stand).to_have_text('Stand with default losses')
            expect(test('pass-consequence')).to_contain_text('Staff will assign default losses if possible')
            stand.scroll_into_view_if_needed()
            snap('stand-delegated')
        else:
            expect(stand).to_have_text('Stand and allocate losses')
            expect(test('pass-consequence')).to_contain_text('Choose which units')
        assert saved() == before
    stand.click()
    expect(answer).to_contain_text('absorb 3',timeout=30000)
    expect(test('sf3-retreat-cost')).to_have_count(0)
    jump(pending)
    expect(test('loss-tally')).to_contain_text('Remove 2 strength · absorb 4 damage')
    snap('stand-loss')
    before=saved()
    inputs=pending.locator('.loss-list input')
    accept=pending.locator('[data-order=take-losses]')
    inputs.first.fill('1')
    expect(accept).to_be_disabled()
    expect(test('loss-tally')).to_contain_text('Absorb 1 more')
    inputs.last.fill('1')
    expect(test('loss-tally')).to_contain_text('Exactly covers')
    assert saved()==before
    snap('exact-loss')
    accept.click()
    expect(test('loss-tally')).to_have_count(0)
    assert saved()!=before
    load('forced-retreat','C3922')
    test('sf3-plan').click()
    test('sf3-choice').select_option('C3822')
    test('sf3-confirm').click()
    expect(test('sf3-confirm')).to_be_hidden()
    expect(test('log')).to_contain_text('C3822')
    load('patrol-loss','C3721','C3721')
    snap('patrol-loss')
    before = saved()
    side = json.loads(before)['pending']['patrol-loss']['side']
    test('commanders').click()
    test('seat-'+side).select_option('bot')
    page.keyboard.press('Escape')
    expect(test('take-seat')).to_be_visible()
    expect(answer).to_have_count(0)
    expect(pending).to_have_count(0)
    expect(page.locator('.sf3-surface')).to_have_attribute('data-waits','0')
    test('take-seat').click()
    expect(answer).to_contain_text('C3721')
    assert saved()==before
    jump(pending)
    expect(pending.locator('[data-order=take-patrol-loss]')).to_have_count(2)
    page.set_viewport_size(dict(width=1280,height=720))
    load('harbour-damage','Alexandria')
    expect(page.locator('.sf3-surface')).to_have_attribute('data-waits','0')
    jump(pending)
    snap('harbour')
    load('escort','prisoner','C4021')
    camp = test('prisoner-camp').and_(page.locator('[data-hex="C4021"]'))
    expect(camp).to_be_hidden()
    expect(test('prisoner-camp').and_(page.locator('[data-hex="C3921"]'))).to_have_count(0)
    snap('escort')
    test('terrain-3d').click()
    expect(camp).to_be_visible()
    expect(camp).to_have_attribute('aria-label','12 prisoner points at C4021. 3 guards here, 3 needed to march all.')
    # Keep the troop allowance and stack badge readable beside the camp.
    snap('escort-flat')
    overlaps = camp.evaluate("""e=>{
        const c=e.getBoundingClientRect()
        const stack=document.querySelector('[data-stack="C4021"]')
        return [...stack.querySelectorAll(':scope > [data-unit]:not(.under), :scope > .badge')].flatMap(el=>{
            const b=el.getBoundingClientRect()
            return b.bottom<=c.top || c.right<=b.left || b.right<=c.left || c.bottom<=b.top
                ? [] : [{stack:b.toJSON(),camp:c.toJSON()}]
        })
    }""")
    assert not overlaps, overlaps
    expect(test('prisoner-camp').and_(page.locator('[data-hex="C3921"]'))).to_have_count(0)
    test('terrain-3d').click()
    expect(camp).to_be_hidden()
    jump(test('march-panel'))
    expect(test('escort-march')).to_contain_text('12 marching · 3 guards')
    expect(test('escort-camp')).to_contain_text('0 remaining · 0 guards')
    snap('guard-detail')
    count = page.get_by_label('Points to march from C4021')
    before = saved()
    count.fill('11')
    expect(test('escort-camp')).to_contain_text('1 remaining · 0 guards')
    expect(test('march-panel')).to_contain_text('1 left unguarded at C4021')
    snap('guard-split')
    count.fill('10')
    expect(test('escort-camp')).to_contain_text('2 remaining · 1 guard')
    expect(test('march-panel')).to_contain_text('2 stay under guard')
    assert saved() == before

    # G8. Compare two routes out of the same enemy zone. Neither
    # planning nor cancelling the withdrawal may spend any fuel.
    page.locator('input[aria-label="Load a save"]').set_input_files(saves / 'withdrawal.json')
    expect(pending).to_have_attribute('data-kind','retreat-before-assault',timeout=60000)
    expect(camp).to_have_count(0)
    search = page.get_by_label('Go to hex')
    search.fill('C3824')
    search.press('Enter')
    defenders = ['unit:cw:'+name for name in ('1-krrc','3-cldgds','4-rha','7-med','3-rha','1-rtr')]
    for piece in defenders:
        page.locator(f'li.piece[data-unit="{piece}"] input.tick').check()
    expect(page.locator('li.piece input.tick:checked')).to_have_count(6)
    before = saved()
    for width,height in [(1280,720),(390,844)]:
        page.set_viewport_size(dict(width=width,height=height))
        page.evaluate('scrollTo(0,0)')
        page.wait_for_timeout(700)
        test('sf3-plan').click()
        choices = test('sf3-choice')
        choices.select_option('C3924')
        expect(choices.locator('option:checked')).to_contain_text('6 CP · 41 fuel')
        expect(test('sf3-confirm')).to_be_enabled(timeout=30000)
        draft = page.locator('#sf3-draft')
        expect(draft).to_contain_text('2 CP to break contact · 4 CP moving.')
        expect(draft).to_contain_text('32 for units + 9 for carriers.')
        assert draft.evaluate('el=>el.scrollWidth<=el.clientWidth')
        # The selected route must fit beside the desktop card or above
        # the phone card. A visible price alone is insufficient.
        page.wait_for_timeout(400)
        occluded = draft.evaluate("""panel=>{
          const card=panel.getBoundingClientRect()
          return ['C3824','C3925','C3924'].filter(id=>{
            const r=document.querySelector('.base .hexes [data-hex='+id+']').getBoundingClientRect()
            return r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight||
              (r.bottom>=card.top&&r.right>=card.left&&r.top<=card.bottom&&r.left<=card.right)
          })
        }""")
        assert not occluded,(width,occluded)
        snap('withdrawal-'+str(width))
        test('sf3-cancel').click()
        assert saved() == before
    test('sf3-plan').click()
    choices.select_option('C3825')
    expect(choices.locator('option:checked')).to_contain_text('3 CP · 41 fuel')
    expect(draft).to_contain_text('2 CP to break contact · 1 CP moving.')
    test('sf3-confirm').click()
    expect(test('sf3-confirm')).to_be_hidden()
    expect(test('log')).to_contain_text('C3825')
    after = json.loads(saved())
    ledger = after['sandfront']['logistics']['cw']
    assert [ledger['units'][p]['fuel'] for p in defenders[2:]] == [11,11,11,50]
    assert [t['fuel'] for t in ledger['trucks'] if t.get('rider') in defenders] == [30,15]
    for p in defenders:
        assert after['pieces'][p]['location']['hex']=='C3825' and after['pieces'][p]['cp_spent']==3
    assert not errors, errors[:5]
    page.close()


with tempfile.TemporaryDirectory() as temp:
    subprocess.run(['node','--test','tests/video-truck-assignment.mjs'],cwd=ROOT,
                   env=dict(os.environ,SANDFRONT_TRUCK_SAVE=str(Path(temp)/'trucks.json')),check=True)
    subprocess.run(['node','--test','--test-name-pattern','1:43:37','tests/video-supply-chain.mjs'],cwd=ROOT,
                   env=dict(os.environ,SANDFRONT_FIELD_SAVES=temp),check=True)
    subprocess.run(['node','--test','--test-name-pattern','5:07:45','tests/video-ground.mjs'],cwd=ROOT,
                   env=dict(os.environ,SANDFRONT_RETREAT_SAVE=str(Path(temp)/'withdrawal.json')),check=True)
    subprocess.run(['node','theatre3d/test-field-decisions.mjs'],cwd=ROOT,
                   env=dict(os.environ,SANDFRONT_FIELD_SAVES=temp),check=True)
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome',headless=True,args=ARGS)
        inspect(chrome,Path(temp))
        chrome.close()
print('PASS field controls, retreat preview, pass and loss choice, patrol, harbour and escort')
