"""Check the visible rulings against the actual saved campaign, entirely offline."""
from pathlib import Path
import json
import sys
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
BUILD = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT / 'Sandfront-3D.html'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def check(browser, width, height, option):
    page = browser.new_page(offline=True, viewport=dict(width=width, height=height))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BUILD.as_uri())
    ui = page.get_by_test_id
    ui('land-only').click()
    expect(ui('rules-reference')).to_have_count(0)
    ui('combined').click()
    ui('rules-reference').locator('summary').click()
    expect(ui('rail-timing')).to_have_value('naval')
    fields = {'gun-losses': 0, 'hunger-losses': 1, 'rommel-return': 0}
    restore = page.get_by_role('button', name='Restore defaults')
    expect(restore).to_have_count(0)
    for selector, initial in fields.items():
        assert ui(selector).evaluate('(el) => el.selectedIndex') == initial
        ui(selector).select_option(index=1-initial)
    ui('rail-timing').select_option('truck')
    expect(ui('rules-reference').locator('summary')).to_contain_text('4 custom choices')
    restore.click()
    expect(restore).to_have_count(0)
    expect(ui('rail-timing')).to_have_value('naval')
    for selector, initial in fields.items():
        assert ui(selector).evaluate('(el) => el.selectedIndex') == initial
        if option == 'truck':
            ui(selector).select_option(index=1-initial)
    def choice(flag):
        return 'B' if (flag == 'F122') != (option == 'truck') else 'A'
    keys = {}
    for mode in (('naval', 'truck') if option == 'truck' else ('truck', 'naval')):
        ui('rail-timing').select_option(mode)
        ui('readings-open').click()
        dialog = ui('readings')
        expect(dialog).to_be_visible()
        rows = dialog.locator('article')
        expect(rows).to_have_count(10)
        for flag in ('F118', 'F122', 'F136'):
            expect(dialog).to_contain_text(flag + ' ' + choice(flag))
        expect(rows.first).to_contain_text('F206 B' if mode == 'naval' else 'F206 A')
        expect(rows.first).to_contain_text('once per turn' if mode == 'naval' else 'each truck convoy')
        expect(dialog).to_contain_text('A · Own morale')
        expect(ui('reading-key')).to_be_in_viewport()
        keys[mode] = ui('reading-key').inner_text()
        visible_rows = rows.all_inner_texts()
        if OUT and mode == option:
            OUT.mkdir(exist_ok=True, parents=True)
            page.screenshot(path=OUT / f'rulings-{width}.png')
        if mode == option:
            dialog.get_by_role('button', name='Close').click()
        else:
            page.keyboard.press('Escape')
        expect(dialog).to_be_hidden()
        expect(ui('readings-open')).to_be_focused()
        assert not page.evaluate("localStorage.getItem('cna:autosave')")
    assert keys['naval'] != keys['truck']
    ui('new-game').click()
    page.wait_for_function("!!localStorage.getItem('cna:autosave')")
    saved = json.loads(page.evaluate("localStorage.getItem('cna:autosave')"))
    ref = saved['rule_reference']
    assert ref['version'] == 'spi-1979'
    assert ref['catalogue_commit'] == 'b57ee7261769b31a1d77d0549f502fcc23e14b4c'
    assert saved['modules']['chariot_deadline'] is True
    assert ref['rules_hash'] == keys[option]
    for row in visible_rows:
        assert any(f'{flag} {choice}' in row for flag, choice in ref['rulings'].items()), row
    assert saved['ruleset']['R-072'] == (2 if option == 'naval' else 1)
    assert saved['ruleset']['F75'] == 1
    for flag in ('F118', 'F122', 'F136'):
        assert saved['ruleset'][flag] == (2 if choice(flag) == 'B' else 1)
    assert not errors, errors
    page.close()
    print('PASS campaign readings, reference and save', width, option)


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    check(browser, 1280, 720, 'naval')
    check(browser, 1440, 900, 'truck')
    browser.close()
