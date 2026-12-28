"""Offline flak orders. Generate flak.json with node tests/video-flak-review.mjs --fixtures DIR.
Usage: python theatre3d/test-flak-priority.py DIR [capture-directory] [Sandfront-3D.html]
"""
import json
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
FIX = Path(sys.argv[1]).resolve() / 'flak.json'
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else None
BUILD = Path(sys.argv[3]).resolve() if len(sys.argv) > 3 else ROOT / 'Sandfront-3D.html'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def trial(browser):
    page = browser.new_page(offline=True, viewport=dict(width=1280, height=720))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(30000)
    rail = page.get_by_test_id('support')
    log = page.get_by_test_id('log-entries')

    def snapshot(name):
        if OUT:
            OUT.mkdir(exist_ok=True, parents=True)
            page.screenshot(path=OUT / f'flak-1280-{name}.png')

    def saved():
        return page.evaluate("localStorage.getItem('cna:autosave')")

    def guns():
        return json.loads(saved())['sandfront']['air']['cw']

    def load(source):
        page.get_by_label('Load a save').set_input_files(source)
        page.locator('.sf3-perspective').wait_for()
        expect(rail).to_be_visible()
        expect(page.get_by_test_id('clock')).to_contain_text('Land support air')

    def resolve(order):
        page.get_by_test_id('support-end').click()
        expect(rail).to_be_hidden()
        expect(log.get_by_text('Axis · A16 Mine harbour C4807', exact=False)).to_be_visible()
        shots = [line.split(' AA vs Axis ')[1].split(' · ')[0] for line in
                 log.inner_text().splitlines() if ' AA vs Axis ' in line]
        assert shots == order, shots
        assert 'flakMissions' not in guns()
        print('Resolved', shots)

    def cmd(key):
        return rail.locator(f'[data-campaign="aa.{key}"]')

    try:
        page.goto(BUILD.as_uri())
        load(FIX)
        assert 'flakMissions' not in guns()
        page.get_by_label('Find order or hex').fill('Divide fire')
        cmd('plan').click()
        cmd('site.C4807').click()
        cmd('missions').click()
        cmd('pick.mine').click()
        expect(cmd('pick.mine')).to_have_count(0)
        expect(cmd('only')).to_be_visible()
        expect(cmd('done')).to_contain_text('First: Harbour mining')
        expect(rail).not_to_contain_text('A15')
        expect(rail).not_to_contain_text('A16')
        assert rail.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        assert guns()['flakMissions'] == {'C4807': {'groups': ['mine'], 'only': False}}
        priority = saved()
        snapshot('priority')
        cmd('only').click()
        expect(cmd('prefer')).to_be_visible()
        expect(cmd('done')).to_contain_text('Only: Harbour mining')
        assert guns()['flakMissions']['C4807']['only']
        cmd('done').click()
        cmd('back').click()
        resolve(['mine'])
        expect(log.get_by_text('Axis · A15 Bomb port C4807', exact=False)).to_contain_text('0 down')
        load(dict(name='priority.json', mimeType='application/json', buffer=priority.encode()))
        expect(cmd('done')).to_contain_text('First: Harbour mining')
        cmd('done').click()
        cmd('back').click()
        resolve(['mine', 'bomb'])
        log.get_by_text('26 AA vs Axis mine', exact=False).scroll_into_view_if_needed()
        snapshot('resolved')
        load(FIX)
        resolve(['port', 'mine'])
        assert not errors, errors
        print('PASS sealed flak priority at 1280x720')
    except Exception:
        snapshot('error')
        print('Panel', rail.all_text_contents(), 'errors', errors)
        raise
    finally:
        page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    trial(browser)
    browser.close()
