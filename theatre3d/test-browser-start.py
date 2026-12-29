"""Chrome smoke test. Pass OUTPUT for file and loopback play, or OUTPUT URL for Pages."""
import argparse
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
from threading import Thread

from playwright.sync_api import expect, sync_playwright


GAME = Path(__file__).resolve().parents[1] / 'Sandfront-3D.html'
PATH = '/sandfront-cna/'
FLAGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


class GamePage(BaseHTTPRequestHandler):
    """Serve only the Pages entry point, without exposing the working tree."""
    def do_GET(self):
        if self.path != PATH:
            self.send_error(404)
            return
        with GAME.open('rb') as source:
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(GAME.stat().st_size))
            self.end_headers()
            shutil.copyfileobj(source, self.wfile)


def play(browser, output, label, url):
    print('Opening', label, url)
    page = browser.new_page(viewport=dict(width=1440, height=900), offline=label == 'file')
    page.set_default_timeout(90000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    ui = page.get_by_test_id
    guide = page.locator('.sf-guide-title small')
    board = page.locator('.sf3-active canvas.sf3-surface')
    controls = ui('phase-controls')
    save = "localStorage.getItem('cna:autosave')"

    def capture(step):
        page.mouse.move(0, 0)
        page.evaluate('document.fonts.ready')
        page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')
        page.screenshot(path=output / f'{label}-{step}.png')

    try:
        response = page.goto(url)
        if label != 'file':
            assert response and response.status == 200, response
        expect(ui('player-side')).to_have_value('axis')
        expect(ui('scenario')).to_have_value('grazianis-offensive')
        expect(ui('combined')).to_have_attribute('aria-pressed', 'true')
        expect(ui('solo-opponent')).to_contain_text('Commonwealth')
        assert not page.evaluate(save)
        ui('seed').fill('7')
        ui('seed').blur()
        expect(ui('play')).to_have_accessible_name('Play vs computer')
        capture('start')
        ui('play').click()

        expect(guide).to_have_text('Axis · Human', timeout=150000)
        expect(board).to_be_visible()
        expect(page.locator('[data-deployed]')).to_contain_text('Both armies deployed · Support delegated')
        expect(ui('initiative-choice')).to_contain_text('Axis holds initiative')
        choices = controls.locator('[data-order="declare-initiative"]')
        expect(choices).to_have_text(['Axis moves first', 'Commonwealth moves first'])
        expect(choices.first).to_be_in_viewport(ratio=1)
        initial = json.loads(page.evaluate(save))
        assert initial['rng']['seed'] == 7 and initial['scenario'] == 'grazianis-offensive'
        assert initial['sandfront']['actions'] and not (initial['pending'] or {}).get('set-up')
        capture('orders')
        choices.first.click()
        for order in ('Finish organisation', 'Finish reserves'):
            button = controls.get_by_role('button', name=order, exact=True)
            expect(button).to_be_visible()
            expect(guide).to_have_text('Axis · Human')
            button.click()

        expect(ui('sf3-plan')).to_contain_text('Preview move')
        expect(ui('next-formation')).to_have_attribute('aria-busy', 'false')
        expect(guide).to_have_text('Axis · Human')
        before = page.evaluate(save)
        order_count = len(json.loads(before)['log'])
        capture('movement')
        ui('reports').click()
        reader = ui('reader')
        reader.locator('[data-duty="chief"]').click()
        goals = ui('staff-objectives')
        goals.locator('summary').click()
        expect(goals).to_contain_text('Tobruk')
        expect(goals.locator('button[data-goal]')).to_have_count(4)
        if label == 'file':
            goals.locator('[data-goal=C4021]').click()
            expect(ui('reading-location')).to_contain_text('Viewing C4021')
            expect(ui('reading-location')).to_contain_text('Selected at B5504')
            capture('goals')
            ui('reading-location').get_by_role('button',name='Selected at B5504').click()
        assert page.evaluate(save) == before
        reader.get_by_role('button', name='Forces', exact=True).click()
        expect(ui('reserve-brief')).to_have_attribute('data-side','axis')
        expect(ui('forces-off-map')).to_contain_text('Tripoli')
        expect(ui('forces-replacements')).not_to_contain_text('No production report')
        expect(ui('forces-boxes')).to_be_visible()
        ui('forces-boxes').click()
        expect(ui('off-map')).to_be_focused()
        expect(ui('off-map')).to_be_in_viewport()
        assert page.evaluate(save) == before
        capture('offmap')
        ui('forces-review').click()
        ui('reports').click()
        expect(reader).to_have_count(0)
        ui('sf3-plan').click()
        route = ui('sf3-choice').locator('optgroup[label="No listed warnings"] option').first
        destination = route.get_attribute('value')
        assert destination == 'B5404', destination
        ui('sf3-choice').select_option(destination)
        expect(ui('sf3-confirm')).to_have_text('Confirm move')
        expect(ui('sf3-confirm')).to_be_enabled()
        assert page.evaluate(save) == before
        capture('preview')
        ui('sf3-confirm').click()
        page.wait_for_function("n => JSON.parse(localStorage.getItem('cna:autosave')).log.length > n",
                               arg=order_count)
        expect(guide).to_have_text('Axis · Human')
        expect(ui('next-formation')).to_have_attribute('aria-busy', 'false')
        expect(ui('arrival')).to_have_text('Arrived at B5404.')
        expect(ui('movement-status')).to_contain_text('Libyan Parachute')
        expect(ui('arrival')).to_be_in_viewport()
        expect(page.locator('.sf3-supply')).to_have_attribute('data-unit','unit:it:libyan-parachute-regt-hq')
        capture('arrived')
        saved = page.evaluate(save)
        state = json.loads(saved)
        assert state['player_a'] == 'axis'
        move = state['log'][order_count]
        assert move['player'] == 'axis' and move['order']['move']['path'][-1] == destination, move
        # The browser records controllers asynchronously against the exact saved bytes.
        identity = hashlib.sha256(saved.encode()).hexdigest()
        page.wait_for_function("id => JSON.parse(localStorage.getItem('cna:local-command'))?.id === id",
                               arg=identity)
        clock = ui('clock').inner_text()
        page.reload()
        expect(ui('continue')).to_contain_text('Continue campaign')
        expect(page.locator('.sf-resume')).to_contain_text('Graziani’s Offensive')
        capture('continue')
        ui('continue').click()
        expect(guide).to_have_text('Axis · Human')
        expect(board).to_be_visible()
        expect(ui('clock')).to_have_text(clock)
        expect(ui('next-formation')).to_have_attribute('aria-busy', 'false')
        expect(ui('arrival')).to_have_count(0)
        expect(ui('log')).to_contain_text('Session log')
        capture('resumed')
        assert page.evaluate(save) == saved
        # Check the real off-map order path after a successful re-entry.
        # A known attachment, a valid engineer and its next spent stage
        # must not offer the same set of destinations.
        if label == 'file':
            ui('reports').click()
            reader.get_by_role('button', name='Forces', exact=True).click()
            ui('forces-boxes').click()
            boxes, transfers = ui('off-map'), ui('off-map-moves')
            attached = boxes.locator('button[data-unit="unit:it:131st-infantry-bn"]')
            engineer_id = "unit:it:203rd-engineer-bn"
            engineer = boxes.locator(f'button[data-unit="{engineer_id}"]')
            attached.click()
            expect(ui('transfer-limits')).to_contain_text('19.4')
            expect(ui('transfer-limits')).not_to_contain_text('unit:it:')
            capture('attached')
            expect(transfers.locator('[data-to]:disabled')).to_have_count(5)
            assert page.evaluate(save) == saved
            attached.click()
            engineer.click()
            expect(transfers.locator('[data-to]:enabled')).to_have_count(4)
            expect(transfers.locator('[data-to=tripoli]')).to_be_disabled()
            expect(ui('transfer-limits')).to_contain_text('8.8')
            assert page.evaluate(save) == saved
            destination = transfers.locator('[data-to=nofilia]')
            destination.scroll_into_view_if_needed()
            capture('transfer')
            destination.click()
            underway = boxes.locator(f'.transit [data-unit="{engineer_id}"] button')
            expect(underway).to_be_visible()
            transferred = page.evaluate(save)
            position = json.loads(transferred)
            assert position["log"][-1]["order"] == {"move-off-map":{"pieces":[engineer_id],"to":"nofilia"}}
            assert position['pieces'][engineer_id]['location']['transit']['done'] == 1
            if underway.get_attribute('aria-pressed') != 'true':
                underway.click()
            expect(ui('transfer-limits')).to_contain_text('203rd Engineer Bn')
            expect(ui('transfer-limits')).not_to_contain_text('unit:it:')
            expect(transfers.locator('[data-to]:disabled')).to_have_count(5)
            assert page.evaluate(save) == transferred
            ui('transfer-limits').scroll_into_view_if_needed()
            capture('spent')
        ui('commanders').click()
        expect(ui('seat-axis')).to_have_value('human')
        expect(ui('seat-cw')).to_have_value('bot')
        assert not errors, errors
        print('PASS', label, clock, move, 'resumed', identity)
    except Exception:
        print(label, errors, page.locator('.sf-guide').all_inner_texts())
        capture('failure')
        raise
    finally:
        page.close()


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('output', type=Path)
parser.add_argument('url', nargs='?')
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    expect.set_options(timeout=45000)
    chrome = pw.chromium.launch(channel='chrome', headless=True, args=FLAGS)
    try:
        if args.url:
            play(chrome, args.output, 'pages', args.url)
        else:
            play(chrome, args.output, 'file', GAME.as_uri())
            with ThreadingHTTPServer(('127.0.0.1', 0), GamePage) as server:
                Thread(target=server.serve_forever, daemon=True).start()
                try:
                    play(chrome, args.output, 'http', f'http://127.0.0.1:{server.server_port}{PATH}')
                finally:
                    server.shutdown()
    finally:
        chrome.close()
