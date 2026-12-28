"""QUIET_PATROL_SAVES=<folder> node --test tests/quiet-patrol.mjs
Then python theatre3d/test-quiet-patrol.py <folder> <built HTML> [capture folder].
"""
from pathlib import Path
import sys
from playwright.sync_api import expect, sync_playwright

saves, html = map(Path, sys.argv[1:3])
out = Path(sys.argv[3]) if len(sys.argv) > 3 else None
args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def exercise(browser, scenario):
    page = browser.new_page(offline=True, viewport=dict(width=1440, height=900))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(30000)
    test = page.get_by_test_id
    page.goto(html.resolve().as_uri())
    page.get_by_label('Load a save').set_input_files(saves/(scenario+'.json'))
    expect(page.locator('.sf3-perspective')).to_be_visible()
    finish = test('phase-controls').get_by_role('button', name='Finish patrols', exact=True)
    expect(finish).to_be_enabled()
    guide = page.locator('.sf-guide')
    if scenario == 'available':
        expect(test('patrol-panel')).to_be_visible()
        expect(guide).not_to_contain_text('No patrols available')
        expect(guide).not_to_contain_text('2 fuel')
    else:
        expect(guide).to_contain_text('No patrols available')
        expect(guide).to_contain_text('2 fuel and 1 ammo')
        expect(test('patrol-panel')).to_have_count(0)
        locator = page.get_by_label('Go to hex')
        for hex_id, control in [('C4613', 'loss-order'), ('C4606', 'surrender-controls')]:
            locator.fill(hex_id)
            locator.press('Enter')
            expect(test(control).first).to_be_visible()
        expect(finish).to_be_enabled()
    page.wait_for_function("!!localStorage.getItem('cna:autosave')")
    actual = page.evaluate("localStorage.getItem('cna:autosave')")
    assert actual == (saves/(scenario+'.json')).read_text(encoding='utf8'), 'Review changed the position'
    if out:
        out.mkdir(exist_ok=True, parents=True)
        page.screenshot(path=out/('patrol-'+scenario+'.png'))
    if scenario == 'empty':
        finish.click()
        page.wait_for_function("JSON.parse(localStorage.getItem('cna:autosave'))?.clock?.game_turn===58")
        actual = page.evaluate("localStorage.getItem('cna:autosave')")
        assert actual == (saves/'finished.json').read_text(encoding='utf8'), 'Finish differed from an engine pass'
    assert not errors, errors
    page.close()
    print('PASS patrol controls', scenario)


if __name__ == '__main__':
    expect.set_options(timeout=30000)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True, args=args)
        for case in ['available', 'empty']:
            exercise(browser, case)
        browser.close()
