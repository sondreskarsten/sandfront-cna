"""Offline desktop exercise. First run node tests/video-tripoli-review.mjs --fixtures DIR."""
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import sys

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
FIX = Path(sys.argv[1]).resolve()
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else None
BUILD = Path(sys.argv[3]).resolve() if len(sys.argv) > 3 else ROOT / 'Sandfront-3D.html'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
MODEL = 'M13/40'


def expected_saves():
    """Compare every byte, including RNG, order history and the campaign ledger."""
    source = """
    import {Game} from './land-runtime.mjs'
    import {readFileSync} from 'node:fs'
    import {join} from 'node:path'
    import {createHash} from 'node:crypto'
    const weapon='M13/40', hashes={}
    const digest=g=>createHash('sha256').update(g.save()).digest('hex')
    for(const [name,stage] of [['start',0],['mid',3],['arrived',6],['ready',6]]){
      const game=Game.load(readFileSync(join(process.argv[1],'tripoli-'+name+'.json'),'utf8'))
      hashes[name]=digest(game)
      if(name!=='arrived'){
        const order=stage===6?{'repair-tripoli':{weapon}}:{'tow-tripoli':{weapon,stage,points:4}}
        const result=JSON.parse(game.apply('axis',JSON.stringify(order)))
        if(!result.ok)throw Error(JSON.stringify(result.illegal))
        hashes[name+'-after']=digest(game)
      }
      game.free()
    }
    console.log(JSON.stringify(hashes))
    """
    return json.loads(subprocess.check_output(
        ['node', '--input-type=module', '-e', source, str(FIX)], cwd=ROOT))


def trial(browser, width, height, hashes):
    page = browser.new_page(offline=True, viewport=dict(width=width, height=height))
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.set_default_timeout(30000)
    panel = page.get_by_test_id('tripoli')
    tow = panel.locator('[data-order="tow-tripoli"]')
    repair = panel.locator('[data-order="repair-tripoli"]')

    def snapshot(name):
        if OUT:
            OUT.mkdir(exist_ok=True, parents=True)
            page.wait_for_timeout(500)
            page.screenshot(path=OUT / f'tripoli-{width}-{name}.png')

    def saved(name, orders):
        page.wait_for_function(
            "n => JSON.parse(localStorage.getItem('cna:autosave'))?.log?.length === n",
            arg=orders)
        raw = page.evaluate("localStorage.getItem('cna:autosave')")
        digest = sha256(raw.encode()).hexdigest()
        assert digest == hashes[name], (name, digest, hashes[name])
        return json.loads(raw)

    def load(name):
        path = FIX / f'tripoli-{name}.json'
        orders = len(json.loads(path.read_bytes())['log'])
        page.get_by_label('Load a save').set_input_files(path)
        page.locator('.sf3-perspective').wait_for()
        state = saved(name, orders)
        expect(panel).to_be_visible()
        expect(panel).to_contain_text(MODEL)
        panel.scroll_into_view_if_needed()
        expect(panel).to_be_in_viewport()
        assert panel.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        return state

    def waiting():
        expect(panel.locator('[data-order="tow-tripoli"]:enabled')).to_have_count(0)
        expect(panel.locator('[data-order="repair-tripoli"]:enabled')).to_have_count(0)

    try:
        page.goto(BUILD.as_uri())
        for name, stage in [('start', 1), ('mid', 4)]:
            state = load(name)
            expect(tow).to_be_enabled()
            expect(repair).to_have_count(0)
            expect(tow).to_contain_text(f'stage {stage} of 6')
            quantity = panel.get_by_role('spinbutton')
            expect(quantity).to_have_value('4')
            for amount in ['0', '1.5', '5']:
                quantity.fill(amount)
                expect(tow).to_be_disabled()
            quantity.fill('4')
            expect(tow).to_be_enabled()
            saved(name, len(state['log']))
            snapshot(name)
            tow.click()
            after = saved(name+'-after', len(state['log'])+1)
            waiting()
            expect(panel).to_contain_text(f'Stage {stage} of 6')
            assert after['tripoli']['lots'] == [
                dict(stage=stage, points=4, towed=4, nation='it', weapon=MODEL)]
            axis = after['sandfront']['logistics']['axis']
            assert axis['vehicleFuel'] == [
                dict(hex=f'Tripoli:{stage}', points=4, fuel=16, origin='axis', weapon=MODEL)]
            snapshot(name+'-after')

        arrived = load('arrived')
        assert arrived['tripoli']['lots'][0]['towed'] == 4
        waiting()
        expect(panel).to_contain_text('Repair next stage')
        snapshot('arrived')
        saved('arrived', len(arrived['log']))

        ready = load('ready')
        expect(repair).to_be_enabled()
        expect(tow).to_have_count(0)
        expect(panel).to_contain_text('4 fuel and 4 stores')
        snapshot('ready')
        repair.click()
        after = saved('ready-after', len(ready['log'])+1)
        waiting()
        assert after['tripoli'] == dict(
            lots=[dict(stage=6, points=2, towed=0, nation='it', weapon=MODEL)],
            rolled=[MODEL], repaired={MODEL: 2})
        axis = after['sandfront']['logistics']['axis']
        assert axis['vehicleFuel'] == [
            dict(hex='Tripoli', points=2, fuel=8, origin='axis', weapon=MODEL)]
        old = ready['sandfront']['logistics']['axis']['dumps']['Tripoli']
        assert axis['dumps']['Tripoli'] == dict(old, fuel=old['fuel']-4+8, stores=old['stores']-4)
        expect(panel).to_contain_text(f'2 {MODEL} · Tripoli reserve')
        expect(panel).to_contain_text('Awaiting next repair phase')
        snapshot('repaired')
        saved('ready-after', len(ready['log'])+1)
        assert not errors, errors
        print('PASS Tripoli', width, height)
    except Exception:
        snapshot('error')
        print('Panel', panel.all_text_contents(), 'errors', errors)
        raise
    finally:
        page.close()


if __name__ == '__main__':
    reference = expected_saves()
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
        try:
            trial(chrome, 1280, 720, reference)
            trial(chrome, 1440, 900, reference)
        finally:
            chrome.close()
