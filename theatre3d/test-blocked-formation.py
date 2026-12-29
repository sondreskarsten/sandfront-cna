"""Use a fresh save from test-blocked-formation.mjs or test-dry-formation.mjs, offline in the desktop build."""
from pathlib import Path
import json
import sys
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]).resolve()
scenario = json.loads(source.read_text(encoding='utf8'))['scenario']
assert scenario in ('campaign-game', 'operation-crusader')
dry = scenario == 'operation-crusader'
site, destination = ('C4707', 'C4607') if dry else ('C4807', 'C4806')
leader = 'unit:cw:2-13-aus' if dry else 'unit:it:31st-gaf-s-di-c-hq'
label = '2/13 Aus' if dry else '31 GaF'
message = ('1st Royal Tank Regt is short of water and cannot move with this group.' if dry
           else '1st Tobruk CD Arty Group cannot move on its own.')
out = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else None
flags = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=flags)
    page = browser.new_page(offline=True, viewport=dict(width=1280, height=720))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(45000)
    expect.set_options(timeout=20000)
    page.goto((root / 'Sandfront-3D.html').as_uri())
    test = page.get_by_test_id
    current = lambda: page.evaluate("localStorage.getItem('cna:autosave')")
    page.get_by_label('Load a save').set_input_files(source)
    expect(page.locator('.sf3-perspective canvas.sf3-surface')).to_be_visible()
    expect(test('next-formation')).to_be_enabled()
    before = current()
    assert before
    local = test('local-formation')
    hint = test('movement-obstacle')
    stack = test('stack-panel')
    expect(hint).to_have_count(0)

    def show(hex_id):
        goto = page.get_by_placeholder('go to hex')
        goto.fill(hex_id)
        goto.press('Enter')
        expect(stack.locator('.hex').first).to_have_text(hex_id)

    def capture(name):
        if out:
            out.mkdir(parents=True, exist_ok=True)
            page.wait_for_timeout(450)
            page.screenshot(path=out / (name + '.png'))

    show(site)
    page.wait_for_timeout(550)
    box = page.locator(f'.base .hexes [data-hex="{site}"]').bounding_box()
    x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    assert page.evaluate("([x,y])=>document.elementFromPoint(x,y)?.closest('[data-hex]')?.dataset.hex", [x,y]) == site
    page.mouse.click(x, y)
    expect(stack.locator('input.tick:checked')).to_have_count(8 if dry else 23)
    expect(hint).to_contain_text(message)
    expect(test('sf3-plan')).to_have_text('Movement details · '+site)
    expect(test('sf3-plan')).to_have_accessible_name('Movement details · '+site)
    expect(page.locator('.sf-guide-title').locator('..')).to_contain_text('No route for this selection')
    expect(local).to_have_attribute('data-unit', leader)
    expect(local).to_contain_text(f'Show routes for {label} at {site}')
    expect(page.locator('polygon.reach')).to_have_count(0)
    capture('dry-blocked' if dry else 'blocked')
    advice = test('water-orders')
    if dry:
        advice.locator('summary').click()
        expect(advice).to_contain_text('Truck transport after combat')
        expect(advice).to_contain_text('next Supply distribution')
        for delegated in (True, False):
            test('commanders').click()
            test('staff-cw').set_checked(delegated)
            page.get_by_role('dialog').get_by_role('button', name='Close', exact=True).click()
            if not advice.evaluate('(element) => element.open'):
                advice.locator('summary').click()
            expect(advice).to_contain_text('Staff looks' if delegated else 'check Logistics')
            expect(advice).not_to_contain_text('check Logistics' if delegated else 'Staff looks')
            advice.scroll_into_view_if_needed()
            capture('water-staff' if delegated else 'water-manual')
            assert current() == before
        advice.locator('summary').click()
    else:
        expect(advice).to_have_count(0)
    local.focus()
    page.keyboard.press('Enter')
    expect(hint).to_have_count(0)
    expect(test('next-formation')).to_be_focused()
    # 2/13 Aus is short too, but can still march on foot.
    expect(advice).to_have_count(1 if dry else 0)
    if dry:
        expect(advice).to_contain_text('Plan a delivery')
        expect(test('water-status')).to_contain_text('Water shortage')
    expect(stack.locator('input.tick:checked')).to_have_count(1)
    expect(stack.locator(f'li[data-unit="{leader}"] input.tick')).to_be_checked()
    expect(page.locator('polygon.reach').first).to_be_attached()
    expect(page.locator('.sf3-supply')).to_have_attribute('data-unit', leader)
    assert current() == before
    capture('dry-mobile' if dry else 'mobile')
    expect(test('sf3-plan')).to_contain_text('Preview move')
    expect(test('sf3-plan')).to_have_accessible_name('Preview move · '+site)
    if dry:
        icon = page.locator('.sf3-supply [data-status] canvas')
        expect(icon).to_be_visible()
        name = icon.get_attribute('aria-label')
        assert 'Water' in name
        icon.evaluate("c => { c.width=c.width; c.dispatchEvent(new Event('contextlost')) }")
        expect(icon).to_be_hidden()
        expect(page.locator('.sf3-supply button[data-status]')).to_contain_text('Shortage')
        icon.evaluate("c => c.dispatchEvent(new Event('contextrestored'))")
        expect(icon).to_be_visible()
        expect(icon).to_have_attribute('aria-label', name)
        assert icon.evaluate("c => c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v => v!==0)")
        assert current() == before
        capture('water-recovered')
    test('sf3-plan').click()
    test('sf3-choice').select_option(destination)
    expect(test('sf3-confirm')).to_be_enabled()
    test('sf3-cancel').click()
    if not dry:
        page.keyboard.press('Escape')
        show('C0716')
        stack.locator('li[data-unit="unit:it:1-saharan-libyan-bn"] input.tick').check()
        expect(hint).to_contain_text('moves with Saharan Detachment HQ')
        expect(local).to_have_attribute('data-unit', 'unit:it:saharan-detachment-hq')
        local.click()
        expect(stack.locator('li[data-unit="unit:it:saharan-detachment-hq"] input.tick')).to_be_checked()
        expect(hint).to_have_count(0)
    assert current() == before
    assert not errors, errors
    print('PASS desktop', scenario, 'legal local leaders, unchanged autosave')
    browser.close()
