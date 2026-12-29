"""Reach organisation by real orders. Restore the game, detach and rejoin in Chrome."""
from pathlib import Path
import subprocess
import sys
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1]) if len(sys.argv) > 1 else None
piece = 'unit:it:1-saharan-libyan-bn'
position = subprocess.check_output(['node', '--input-type=module', '-e', """
import {Game,LandOrders} from './land-runtime.mjs'
import {issue,view} from './tests/video-tools.mjs'
const game=Game.combinedWithOpening('grazianis-offensive',19n,true,{})
LandOrders.deploy(game)
for(let n=0;n<20;n++){
  const v=view(game)
  if(!v.pending&&!v.support&&v.clock.phase==='organisation')break
  issue(game,v.to_act,v.support?{campaign:'end'}:{'declare-initiative':{player_a:'axis'}})
}
process.stdout.write(game.save())
game.free()
"""], cwd=root)


def inspect(browser):
    page = browser.new_page(offline=True, viewport={'width':1280, 'height':720})
    page.set_default_timeout(45000)
    errors = []
    page.on('pageerror',lambda e:errors.append(str(e)))

    def capture(name):
        if out:
            out.mkdir(exist_ok=True, parents=True)
            page.screenshot(path=out / (name+'.png'))

    def pieces():
        return page.evaluate("JSON.parse(localStorage.getItem('cna:autosave')).pieces")

    try:
        page.goto((root/'Sandfront-3D.html').as_uri())
        page.get_by_label('Load a save',exact=True).set_input_files({
            'name':'organisation.json','mimeType':'application/json','buffer':position})
        go = page.get_by_placeholder('go to hex')
        go.fill('C0716')
        go.press('Enter')
        unit = page.locator(f'li[data-unit="{piece}"]')
        detach = unit.locator('[data-order="detach"]')
        expect(detach).to_contain_text('1 CP each')
        expect(detach).to_have_accessible_name('Detach · 1 CP each · 1 Saharan/Libyan Bn')
        original = pieces()
        parent = original[piece]['parent']
        assert original[piece]['attached_to'] == parent
        detach.click()
        rejoin = unit.locator('[data-order="attach"]')
        expect(rejoin).to_contain_text('Rejoin')
        expect(rejoin).to_contain_text('1 CP each')
        rejoin.scroll_into_view_if_needed()
        capture('separated')
        page.get_by_test_id('suggest').click()
        proposal = page.locator('[data-suggestion^="rejoin-"]')
        expect(proposal).to_have_count(1)
        expect(proposal).to_contain_text('1 CP each')
        expect(proposal).to_contain_text('C0716')
        expect(page.locator('[data-suggestion="pass"]')).to_have_count(0)
        expect(page.get_by_role('button',name='Finish organisation',exact=True)).to_be_visible()
        capture('orders')
        proposal.click()
        expect(detach).to_have_count(1)
        after = pieces()
        assert after[piece]['attached_to']==parent
        for unit_id in [piece,parent]:
            assert after[unit_id].get('cp_spent',0)-original[unit_id].get('cp_spent',0)==2
        assert not errors, errors
        print('PASS Saharan battalion leaves and rejoins its original parent, both pay one CP for each order')
    except Exception:
        print(errors)
        capture('failed')
        raise
    finally:
        page.close()


with sync_playwright() as pw:
    expect.set_options(timeout=35000)
    browser=pw.chromium.launch(channel='chrome', headless=True,
        args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    inspect(browser)
    browser.close()
