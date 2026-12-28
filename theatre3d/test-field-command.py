"""Start as either army and stop at the first field decision."""
from pathlib import Path
import json, sys
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
BUILD = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT / 'Sandfront-3D.html'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def trial(browser, side, width, height):
    page = browser.new_page(offline=True, viewport=dict(width=width, height=height))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(60000)
    test = page.get_by_test_id

    def photo(step):
        if OUT:
            OUT.mkdir(exist_ok=True, parents=True)
            page.screenshot(path=OUT / f'command-{side}-{step}.png')

    def save():
        return page.evaluate("localStorage.getItem('cna:autosave')")

    try:
        page.goto(BUILD.as_uri())
        test('seed').fill('7')
        test('player-side').select_option(side)
        photo('launch')
        test('play').click()
        decision = test('initiative-choice') if side == 'axis' else page.locator('.sf-guide.cw h2', has_text='Organise forces')
        expect(decision).to_be_visible(timeout=120000)
        expect(test('pause-auto')).to_have_count(0)
        page.wait_for_timeout(700)
        before = save()
        state = json.loads(before)
        print(side, state['clock'], len(state['log']), len(state['sandfront']['actions']), flush=True)
        assert len(state['log']) >= 38 and len(state['sandfront']['actions']) >= 14
        photo('handover')
        assert not errors, errors
        page.reload()
        test('continue').click()
        expect(decision).to_be_visible()
        test('commanders').click()
        other = 'cw' if side == 'axis' else 'axis'
        expect(test('seat-' + side)).to_have_value('human')
        expect(test('seat-' + other)).to_have_value('bot')
        expect(test('staff-' + side)).to_be_checked()
        assert save() == before
        assert not errors, errors
        print('PASS resumed command', side)
    except Exception:
        photo('failed')
        print(errors, page.locator('body').inner_text()[:600])
        raise
    finally:
        page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    trial(browser, 'axis', 1280, 720)
    trial(browser, 'cw', 1440, 900)
    browser.close()
