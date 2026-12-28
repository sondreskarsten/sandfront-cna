"""Inspect both legal dispatches and the enforced wait in a real offline campaign."""
from pathlib import Path
import json
import sys
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
saves = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else None
args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=args)
    page = browser.new_page(offline=True, viewport=dict(width=1280, height=720))
    page.set_default_timeout(45000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    test = page.get_by_test_id
    page.goto((root/'Sandfront-3D.html').as_uri())
    choices = test('sf3-choice')
    draft = page.locator('#sf3-draft')
    send = test('sf3-confirm')
    load = page.get_by_label('Load a save')

    def save():
        return page.evaluate("localStorage.getItem('cna:autosave')")

    def capture(name):
        if out:
            out.mkdir(exist_ok=True, parents=True)
            page.wait_for_timeout(600)
            page.screenshot(path=out/(name+'.png'))

    def open_orders(name):
        path = saves/(name+'.json')
        expected = json.loads(path.read_text(encoding='utf8'))
        load.set_input_files(path)
        # Adjacent saves can show the same Supply button. Wait for the new
        # position before clicking it, even when the file load is slow.
        page.wait_for_function("""([turn,stage,orders]) => {
            const s=JSON.parse(localStorage.getItem('cna:autosave'))
            return s?.clock.game_turn===turn && s.clock.stage===stage && s.log.length===orders
        }""", arg=[expected['clock']['game_turn'], expected['clock']['stage'], len(expected['log'])])
        expect(test('sf3-plan')).to_contain_text('Supply', timeout=60000)
        test('sf3-plan').click()
        expect(draft).to_be_visible()
        test('sf3-supply-site').select_option('')
        return save()

    before = open_orders('road')
    road = draft.locator('[data-kind=road]')
    road.click()
    expect(road).to_have_attribute('aria-pressed', 'true')
    expect(choices.locator('[value=road-T26-ammo]')).to_contain_text('4 ammo from Tripoli')
    expect(send).to_be_disabled()
    capture('inbound')
    choices.select_option('road-T26-ammo')
    expect(draft).to_contain_text('2 stages')
    expect(draft).to_contain_text('12 travel fuel')
    expect(draft).to_contain_text('6 aboard · 6 from Tripoli')
    expect(test('support')).not_to_contain_text('No local orders')
    expect(draft).to_contain_text('Unload at the depot')
    expect(page.locator('.sf3-orders-marks .destination[data-site=A2703]')).to_have_count(1)
    expect(send).to_be_enabled()
    draft.locator('[data-endpoint=A2703]').click()
    capture('road')
    test('sf3-all').click()
    expect(road).to_have_attribute('aria-pressed', 'true')
    choices.select_option('road-T26-ammo')
    expect(send).to_have_text('Dispatch to Nofilia')
    assert save() == before
    send.click()
    expect(draft).to_be_hidden()
    expect(test('log')).to_contain_text('Tripoli')
    assert save() != before

    before = open_orders('arrival')
    test('sf3-supply-site').select_option('A2703')
    expect(draft).to_contain_text('4 ammo')
    expect(draft).to_contain_text('Just arrived · 4 ammo. Reload next stage.')
    expect(choices.locator('[value=run-T26-A2405-ammo]')).to_have_count(0)
    capture('arrival')
    test('sf3-cancel').click()
    assert save() == before

    before = open_orders('onward')
    test('sf3-supply-site').select_option('A2703')
    expect(draft).not_to_contain_text('Just arrived')
    choices.select_option('run-T26-A2405-ammo')
    expect(draft).to_contain_text('6 CP')
    expect(draft).to_contain_text('1 water')
    expect(send).to_be_enabled()
    capture('onward')
    assert save() == before
    send.click()
    expect(draft).to_be_hidden()
    expect(test('log')).to_contain_text('A2703 → A2405')
    assert save() != before
    assert not errors, errors
    browser.close()
print('PASS two dispatches, uneditable quote, arrival hold and onward load')
