"""Start as either army and stop at the first field decision."""
from pathlib import Path
import json, sys
from playwright.sync_api import sync_playwright, expect
from test_september import axis_air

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
        assert state['sandfront']['actions'][:3] == [
            [38, 'axis', 'convoys', command] for command in ('dispatch-1-front', 'dispatch-2-front', 'end')]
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
        expect(test('losses-' + side)).to_be_checked()
        expect(test('find-formation')).to_be_checked()
        assert save() == before
        assert not errors, errors
        print('PASS resumed command', side)
    except Exception:
        photo('failed')
        print(errors, page.locator('body').inner_text()[:600])
        raise
    finally:
        page.close()


def watch(browser):
    """Pausing a computer should never act like taking over the seat."""
    page = browser.new_page(offline=True, viewport=dict(width=1280, height=720))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(30000)
    test = page.get_by_test_id

    def save():
        return page.evaluate("localStorage.getItem('cna:autosave')")

    def observing(side):
        expect(test('watch-phase')).to_have_text('Strategic air assignment')
        expect(test('take-seat')).to_contain_text(side)
        expect(page.locator('.sf-guide-title small')).to_have_text(side + ' · Computer')
        expect(page.locator('.sf3-services')).to_be_hidden()
        expect(test('pause-auto')).to_have_text('Resume')
        for key in ['support', 'staff-pick', 'support-end', 'review-decision', 'suggest', 'field-report']:
            expect(test(key)).to_have_count(0)
        expect(test('sf3-plan')).to_be_hidden()
        expect(page.get_by_text('Agent brief & orders')).to_have_count(0)

    try:
        page.goto(BUILD.as_uri())
        test('seed').fill('7')
        test('deploy').click()
        axis_air(page)
        expect(test('support')).to_be_visible()
        test('commanders').click()
        test('staff-axis').check()
        test('seat-axis').select_option('bot')
        test('seat-cw').select_option('bot')
        test('pace').select_option(label='1 second')
        page.keyboard.press('Escape')
        observing('Axis')
        page.wait_for_function("""() => {
            const c = JSON.parse(localStorage.getItem('cna:local-command'))
            return c?.paused && c?.pace === 1000 && c.seats.axis === 'bot' && c.seats.cw === 'bot'
        }""")
        before = save()
        booking = [[38, 'axis', 'convoys', 'end']]
        assert json.loads(before)['sandfront']['actions'] == booking
        page.reload()
        test('continue').click()
        observing('Axis')
        test('commanders').click()
        expect(test('pace').locator('option:checked')).to_have_text('1 second')
        page.keyboard.press('Escape')
        assert before == save()
        test('step-auto').click()
        observing('Commonwealth')
        page.wait_for_function("() => JSON.parse(localStorage.getItem('cna:autosave')).sandfront.actions.length === 2")
        after = save()
        assert json.loads(after)['sandfront']['actions'] == booking + [[38, 'axis', 'air-plan', 'end']]
        page.wait_for_timeout(1200)
        assert save() == after
        if OUT:
            page.screenshot(path=OUT / 'watch-paused.png')
        test('take-seat').click()
        expect(test('support')).to_be_visible()
        expect(test('pause-auto')).to_have_count(0)
        expect(test('staff-pick')).to_be_visible()
        assert save() == after
        if OUT:
            page.screenshot(path=OUT / 'watch-handover.png')
        test('commanders').click()
        expect(test('seat-cw')).to_have_value('human')
        expect(test('staff-cw')).not_to_be_checked()
        expect(test('seat-axis')).to_have_value('bot')
        assert not errors, errors
        print('PASS pause, Continue at one second, single order, explicit takeover', flush=True)
    except Exception:
        if OUT:
            page.screenshot(path=OUT / 'watch-failed.png')
        print(errors, page.locator('body').inner_text()[:600])
        raise
    finally:
        page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    trial(browser, 'axis', 1280, 720)
    trial(browser, 'cw', 1440, 900)
    watch(browser)
    browser.close()
