"""Exercise the actual combined map with the D3612 supply controls."""
import json
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
FIX = Path(sys.argv[1]).resolve()
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else None
BUILD = Path(sys.argv[3]).resolve() if len(sys.argv) > 3 else ROOT / 'Sandfront-3D.html'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def trial(browser, mode, width, height):
    page = browser.new_page(offline=True, viewport=dict(width=width, height=height))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(35000)
    ui = page.get_by_test_id

    def save():
        return page.evaluate("localStorage.getItem('cna:autosave')")

    def capture(name):
        if OUT:
            OUT.mkdir(exist_ok=True, parents=True)
            page.wait_for_timeout(350)
            page.screenshot(path=OUT / f'fuel-{mode}-{name}-{width}.png')

    try:
        page.goto(BUILD.as_uri())
        page.get_by_label('Load a save').set_input_files(FIX / (mode + '.json'))
        page.locator('.sf3-perspective').wait_for()
        goto = page.get_by_placeholder('go to hex')
        goto.fill('D3612')
        goto.press('Enter')
        tank = page.locator('li[data-unit="unit:cw:6-rtr"] input.tick')
        expect(tank).to_be_visible()
        tank.check()
        before = save()
        assert before
        if mode in ('convoy','empty'):
            gap = ui('fuel-gap')
            expect(gap).to_contain_text('Short by 10 fuel.')
            expect(gap).to_contain_text('draw 0')
            expect(page.locator('polygon.reach')).to_have_count(0)
            expect(ui('sf3-plan')).to_contain_text('Need 10 more fuel')
            ui('sf3-plan').click()
            expect(page.locator('#sf3-draft')).to_contain_text('Short by 10 fuel')
            expect(ui('sf3-confirm')).to_be_disabled()
            expect(ui('sf3-confirm')).to_be_hidden()
            expect(ui('sf3-choice')).to_be_hidden()
            expect(ui('sf3-cancel')).to_have_text('Back to stack')
            capture('gap')
            assert before == save()
        else:
            plan = ui('sf3-plan')
            expect(plan).to_be_visible()
            plan.click()
            choice = ui('sf3-choice')
            choice.select_option('D3613')
            draft = page.locator('#sf3-draft')
            expect(ui('sf3-confirm')).to_be_enabled()
            if mode == 'first':
                expect(draft).to_contain_text('T15')
                expect(draft).to_contain_text('10 from 4th')
            else:
                expect(draft).not_to_contain_text('T15')
            assert before == save()
            capture('quote')
            ui('sf3-confirm').click()
            page.wait_for_function("prev => localStorage.getItem('cna:autosave') !== prev", arg=before)
            after = json.loads(save())
            assert after['pieces']['unit:cw:6-rtr']['location']['hex'] == 'D3613'
        assert not errors, errors
        print('PASS movement fuel', mode, width, flush=True)
    except Exception:
        capture('failure')
        print(errors, flush=True)
        raise
    finally:
        page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    for mode, width, height in (('first',1280,720), ('convoy',1440,900), ('private',1440,900)):
        trial(browser, mode, width, height)
    browser.close()
