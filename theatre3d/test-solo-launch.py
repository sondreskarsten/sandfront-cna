"""Exercise the untouched solo launch and a changed scenario on a desktop."""
import hashlib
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
        page.evaluate("""() => {
            window.setupMounted = false
            new MutationObserver(() => {
                if (document.querySelector('[data-testid=setup]')) window.setupMounted = true
            }).observe(document.getElementById('app'), {subtree:true, childList:true})
        }""")
        ui('play').click()
        page.wait_for_function("""side => {
            const command = JSON.parse(localStorage.getItem('cna:local-command'))
            const game = JSON.parse(localStorage.getItem('cna:autosave'))
            return command?.staff[side] && game?.sandfront?.actions.length > 0
        }""", arg=side)
        guide = page.locator('.sf-guide-title small')
        leader = 'Commonwealth' if custom else 'Axis'
        expect(guide).to_have_text(leader + ' · Human', timeout=150000)
        assert not page.evaluate('window.setupMounted'), 'fresh solo launch mounted the placement tray'
        expect(ui('pause-auto')).to_have_count(0)
        expect(ui('clock')).to_contain_text('organisation' if custom else 'initiative')
        deployed = page.locator('.sf-guide [data-deployed]')
        expect(deployed).to_contain_text('Both armies deployed')
        expect(deployed).to_contain_text('Support delegated')
        expect(deployed).to_be_in_viewport(ratio=1)
        expect(ui('phase-controls').locator('button').first).to_be_in_viewport(ratio=1)
        expect(ui('opening-transit').locator('summary')).to_be_visible()
        expect(ui('off-map')).to_be_hidden()
        expect(ui('lane-strip')).to_be_hidden()
        if custom:
            expect(ui('phase-controls').locator('[data-order="pass"]')).to_have_text('Finish organisation')
        else:
            expect(ui('phase-controls').locator('[data-order="declare-initiative"]')).to_have_text(
                ['Axis moves first', 'Commonwealth moves first'])
        # Wait for both the final order and its matching controller record.
        page.wait_for_function("""async () => {
            const json = localStorage.getItem('cna:autosave')
            const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json))
            const hex = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('')
            return JSON.parse(localStorage.getItem('cna:local-command'))?.id === hex
        }""")
        original = page.evaluate("localStorage.getItem('cna:autosave')")
        state = json.loads(original)
        command = json.loads(page.evaluate("localStorage.getItem('cna:local-command')"))
        assert command['id'] == hashlib.sha256(original.encode()).hexdigest()
        assert command['finishAssaults'] is True
        assert not (state['pending'] or {}).get('set-up') and len(state['log']) >= 38
        assert state['scenario'] == scenario and state['rng']['seed'] == seed
        assert state['ruleset']['F136'] == (2 if custom else 1)
        assert state['ruleset']['R-072'] == (1 if custom else 2)
        assert command['seats'] == {side: 'human', enemy: 'bot'} and command['autoLoss'][side]
        if OUT:
            page.screenshot(path=OUT / f'orders-{side}.png')
        if custom:
            # A controller change ends the initial briefing, even if reversed.
            ui('commanders').click()
            ui('seat-axis').select_option('human')
            ui('seat-axis').select_option('bot')
            ui('run').click()
            expect(page.locator('.sf-commanders')).to_be_hidden()
            expect(deployed).to_have_count(0)
        page.reload()
        expect(ui('continue')).to_be_visible()
        expect(page.locator('.sf-resume')).to_contain_text('The Italian Campaign' if custom else 'Graziani’s Offensive')
        if OUT:
            page.screenshot(path=OUT / f'continue-{side}.png')
        ui('continue').click()
        expect(guide).to_have_text(leader + ' · Human')
        expect(ui('pause-auto')).to_have_count(0)
        expect(ui('clock')).to_contain_text('organisation' if custom else 'initiative')
        assert original == page.evaluate("localStorage.getItem('cna:autosave')")
        expect(deployed).to_have_count(0)
        if not custom:
            # Keep both Continue checks above at the original decision. Switch to
            # a fresh Land game to verify dismissal on an actual human order.
            page.get_by_title('Campaign selection').click()
            ui('land-only').click()
            ui('play').click()
            expect(guide).to_have_text('Axis · Human')
            expect(deployed).to_contain_text('Both armies deployed')
            expect(deployed).not_to_contain_text('Support delegated')
            ui('phase-controls').locator('[data-order="declare-initiative"][data-side="axis"]').click()
            expect(ui('clock')).to_contain_text('organisation')
            expect(deployed).to_have_count(0)
        assert not errors, errors
        print('PASS', scenario, side, seed, 'auto-deployed, computer assigned, support complete and first decision restored')
    except Exception:
        if OUT:
            page.screenshot(path=OUT / f'failed-{side}.png')
        raise
    finally:
        page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    expect.set_options(timeout=25000)
    for changed in (False, True):
        launch(browser, changed)
    browser.close()
