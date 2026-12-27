"""Issue and undo a real arrival-stage exchange through the offline 3D map."""
from pathlib import Path
import sys

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SAVES, OUT = map(Path, sys.argv[1:3])
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def exercise(browser, width, height, reset):
    page = browser.new_page(offline=True, viewport=dict(width=width, height=height), has_touch=True)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.set_default_timeout(45000)
    page.goto((ROOT/'Sandfront-3D.html').as_uri())
    test = page.get_by_test_id
    draft, options, confirm = page.locator('#sf3-draft'), test('sf3-choice'), test('sf3-confirm')
    saved = lambda: page.evaluate("localStorage.getItem('cna:autosave')")

    def check(name):
        expected = (SAVES/(name+'.json')).read_text(encoding='utf8')
        assert saved() == expected, f'{name} save differs from native orders on {width}px'

    def choose(key, capture=False, cancel=False):
        before = saved()
        test('sf3-plan').tap()
        if test('sf3-all').is_visible():
            test('sf3-all').tap()
        expect(options.locator(f'option[value="{key}"]')).to_have_count(1)
        if options.is_visible():
            options.select_option(key)
        expect(confirm).to_be_enabled()
        if key in ('stage-light-1','swap-medium-3-1'):
            expect(draft.locator('b')).to_contain_text('E1730')
        if key == 'swap-medium-3-1':
            expect(options.locator('option[value="swap-medium-1-1"]')).to_have_count(0)
            expect(draft).to_contain_text('8/8/8')
        assert saved() == before, 'Preview spent an order'
        if capture:
            page.wait_for_timeout(450)
            box = confirm.bounding_box()
            assert box and box['x'] >= 0 and box['x']+box['width'] <= width+1
            assert box['y'] >= 0 and box['y']+box['height'] <= height+1
            page.screenshot(path=OUT/f'{key}-{width}.png')
        (test('sf3-cancel') if cancel else confirm).tap()
        expect(draft).to_be_hidden()
        if cancel:
            assert saved() == before
        else:
            page.wait_for_function("before => localStorage.getItem('cna:autosave') !== before", arg=before)

    page.get_by_label('Load a save').set_input_files(SAVES/'start.json')
    expect(test('sf3-plan')).to_be_visible(timeout=60000)
    check('start')
    choose('stages', capture=True)
    choose('stage-light-1', capture=True)
    check('selected')
    page.reload()
    test('continue').click()
    expect(test('sf3-plan')).to_be_visible(timeout=60000)
    check('selected')
    choose('swap-medium-3-1', cancel=True)
    choose('swap-medium-3-1', capture=True)
    if reset:
        choose('stages-reset', capture=True)
    choose('back')
    before = saved()
    finish = test('support-end').is_visible()
    end = test('support-end' if finish else 'staff-pick')
    expect(end).to_contain_text('Finish' if finish else 'End')
    end.click()
    page.wait_for_function("before => localStorage.getItem('cna:autosave') !== before", arg=before)
    check('restored' if reset else 'exchanged')
    assert not errors, errors
    page.close()
    print('PASS',width,'resumed GT5 stage exchange, exact booking, reset',reset,flush=True)


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    exercise(browser, 1280, 800, reset=False)
    exercise(browser, 390, 844, reset=True)
    browser.close()
