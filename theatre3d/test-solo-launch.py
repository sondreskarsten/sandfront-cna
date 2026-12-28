"""Exercise the untouched solo launch and a changed scenario on a desktop."""
import json
from pathlib import Path
import sys

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
BUILD = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT / 'Sandfront-3D.html'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def launch(browser, custom):
    side, enemy = ('cw', 'axis') if custom else ('axis', 'cw')
    scenario = 'italian-campaign' if custom else 'grazianis-offensive'
    size = (1440, 900) if custom else (1280, 720)
    page = browser.new_page(offline=True, viewport=dict(zip(('width', 'height'), size)))
    page.set_default_timeout(60000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    ui = page.get_by_test_id
    try:
        page.goto(BUILD.as_uri())
        expect(ui('player-side')).to_have_value('axis')
        expect(ui('solo-opponent')).to_contain_text('Commonwealth')
        expect(ui('solo-staff')).to_contain_text('Both armies deploy automatically')
        expect(ui('solo-staff')).to_contain_text('moves, attacks and retreats')
        expect(ui('play')).to_be_enabled()
        for selector in ('player-side', 'play', 'scenario', 'seed', 'combined', 'land-only', 'rules-reference',
                         'deploy', 'new-game'):
            expect(ui(selector)).to_be_in_viewport(ratio=1)
        assert ui('play').bounding_box()['y'] < ui('scenario').bounding_box()['y']
        if custom:
            ui('player-side').select_option('cw')
            ui('seed').fill('-1')
            expect(ui('play')).to_be_disabled()
            expect(ui('seed')).to_have_attribute('aria-invalid', 'true')
            ui('seed').fill('7')
            ui('rules-reference').locator('summary').click()
            ui('rommel-return').select_option(index=1)
            ui('rail-timing').select_option('truck')
            ui('scenario').select_option(scenario)
            expect(ui('rail-timing')).to_have_value('truck')
            expect(ui('seed')).to_have_value('7')
            ui('land-only').click()
            expect(ui('solo-staff')).not_to_contain_text('repairs')
            ui('combined').click()
            expect(ui('rules-reference').locator('summary')).to_contain_text('2 custom choices')
        expect(ui('player-side')).to_have_value(side)
        expect(ui('scenario')).to_have_value(scenario)
        expect(ui('solo-opponent')).to_contain_text('Axis' if custom else 'Commonwealth')
        expect(ui('solo-staff')).to_contain_text('support, routine repairs')
        seed = int(ui('seed').input_value())
        assert not page.evaluate("localStorage.getItem('cna:autosave')")
        if OUT:
            OUT.mkdir(exist_ok=True, parents=True)
            page.screenshot(path=OUT / f'solo-{side}.png')
        ui('play').click()
        page.wait_for_function("""side => {
            const command = JSON.parse(localStorage.getItem('cna:local-command'))
            const game = JSON.parse(localStorage.getItem('cna:autosave'))
            return command?.staff[side] && game?.sandfront?.actions.length > 0
        }""", arg=side)
        state = json.loads(page.evaluate("localStorage.getItem('cna:autosave')"))
        command = json.loads(page.evaluate("localStorage.getItem('cna:local-command')"))
        assert not (state['pending'] or {}).get('set-up') and len(state['log']) >= 38
        assert state['scenario'] == scenario and state['rng']['seed'] == seed
        assert state['ruleset']['F136'] == (2 if custom else 1)
        assert state['ruleset']['R-072'] == (1 if custom else 2)
        assert command['seats'] == {side: 'human', enemy: 'bot'} and command['autoLoss'][side]
        assert not errors, errors
        print('PASS', scenario, side, seed, 'auto-deployed, computer assigned and support underway')
    finally:
        page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    expect.set_options(timeout=25000)
    for changed in (False, True):
        launch(browser, changed)
    browser.close()
