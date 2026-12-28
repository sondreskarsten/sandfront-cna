"""Desktop §59.63 Land trucks from a real start. No fixture injection.

Run python theatre3d/test-supply-transport.py [capture-directory] [Sandfront-3D.html].
"""
import json
from pathlib import Path
import sys

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
BUILD = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT / 'Sandfront-3D.html'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
UNIT = 'supply:axis:6'
SITE = 'A4827'


def capture(page, step):
    if OUT:
        page.screenshot(path=OUT / f'trucks-{step}.png')


def saved(page):
    raw = page.evaluate("localStorage.getItem('cna:autosave')")
    assert raw
    return json.loads(raw)


def exposed(button):
    # A control can exist but be clipped inside the scrollable order rail.
    expect(button).to_be_enabled()
    button.scroll_into_view_if_needed()
    assert button.evaluate("""el => {
        const {left,right,top,bottom}=el.getBoundingClientRect()
        return [left+6,right-6].every(x=>[top+5,bottom-5].every(y=>
            el.contains(document.elementFromPoint(x,y))))
    }"""), button


def check_balance(state, medium, heavy, held):
    trucks = dict(light=0, medium=medium, heavy=heavy)
    assert state['supply_convoys'] == {'axis': [dict(pool=2, hex=SITE, trucks=trucks, eliminated=False)]}
    assert state['starting_pool_left'] == {'axis': {'2': 95}}
    piece = state['pieces'][UNIT]
    assert piece['location'] == {'hex': SITE} and piece['load'] == {'ammo': 10, 'fuel': 10}
    assert piece.get('motorised', 0) == held and piece['cp_spent'] == 0


def manual(page):
    ui = page.get_by_test_id
    ui('seed').fill('53')
    ui('land-only').click()
    page.get_by_text('Deploy manually', exact=True).click()
    expect(page.locator('.sf3-perspective canvas.sf3-surface')).to_be_visible(timeout=90000)
    stage, card, commit = ui('stage-trucks'), ui('starting-stores'), ui('commit-stores')
    exposed(stage)
    original = saved(page)
    stage.click()
    expect(card.get_by_label('Truck allocation')).to_have_value('2')
    expect(card.get_by_label('Medium · 100')).to_have_value('5')
    heavy = card.get_by_label('Heavy · 25')
    expect(heavy).to_have_value('25')
    heavy.fill('26')
    expect(commit).to_be_disabled()
    assert saved(page) == original
    heavy.fill('25')
    expect(card).to_contain_text('30 transport points here')
    expect(card).to_contain_text('95 medium points left')
    expect(card).to_contain_text('Ready at ' + SITE)
    exposed(commit)
    capture(page, 'stage')
    commit.click()
    expect(card).to_be_hidden()
    staged = saved(page)
    check_balance(staged, 5, 25, 0)
    assert staged['motorisation'] == original['motorisation']
    assert staged['log'][-1] == {'player': 'axis', 'order': {'place-starting-trucks': {
        'pool': 2, 'hex': SITE, 'trucks': dict(light=0, medium=5, heavy=25)}}}
    ui('form-supply').click()
    expect(card).to_contain_text('95 medium points')
    card.get_by_role('button', name='Cancel').click()
    assert saved(page) == staged
    page.get_by_text('Auto-deploy remaining forces').click()
    expect(ui('clock')).to_contain_text('initiative', timeout=90000)
    expect(stage).to_have_count(0)
    find = ui('find-supply-transport')
    expect(find).to_have_count(0)
    page.locator('[data-order="declare-initiative"][data-side="axis"]').click()
    expect(ui('clock')).to_contain_text('organisation')
    expect(find).to_contain_text(SITE)
    before = saved(page)
    check_balance(before, 5, 25, 0)
    row = page.locator('[data-testid="supply-transport"][data-row="1"]')
    assign = row.locator('[data-order="assign-convoy"]')
    give_back = row.locator('[data-order="return-convoy"]')
    points = row.get_by_label('Points')
    receiver = ui('stack-panel').locator(f'li[data-unit="{UNIT}"]')

    def inspect(medium, heavy, held):
        if not row.count():
            exposed(find)
            find.click()
        expect(row).to_contain_text('Convoy 1 · ' + SITE)
        expect(row).to_contain_text(f'{medium} medium · {heavy} heavy available')
        label = f'Supply 6 · {held}/30'
        target = row.get_by_test_id('transport-receiver')
        status = receiver.get_by_test_id('supply-transport-held')
        for indicator in (target, status):
            expect(indicator).to_be_visible()
            expect(indicator).to_have_attribute('data-piece', UNIT)
        expect(target).to_have_text(label)
        expect(status).to_have_text(label + ' transport')
        expect(row).to_contain_text('Transport ready' if held else '30 short')
        if held:
            expect(row).to_contain_text('combat escort')
        expect(ui('stack-panel').locator('.hex')).to_have_text(SITE)
        expect(receiver.get_by_role('checkbox')).to_be_checked()
        expect(receiver.get_by_test_id('load')).to_have_text('ammo 10 · fuel 10')
        expect(points).to_have_value('30')
        assert row.evaluate('el => el.scrollWidth <= el.clientWidth+1')
        position = saved(page)
        check_balance(position, medium, heavy, held)
        assert position['motorisation'] == before['motorisation']
        return position

    def transfer(button, amount):
        previous = saved(page)
        points.fill('31')
        expect(button).to_be_disabled()
        assert saved(page) == previous
        points.fill('30')
        exposed(button)
        capture(page, 'assign' if amount > 0 else 'return')
        button.click()
        expect(button).to_have_count(0)
        state = saved(page)
        assert state['log'][len(previous['log']):] == [{'player': 'axis', 'order': {
            'transfer-supply-transport': dict(piece=UNIT, convoy=1, points=amount)}}]

    assert inspect(5, 25, 0) == before
    expect(give_back).to_have_count(0)
    expect(row).to_contain_text('Assign 5 medium and 25 heavy')
    transfer(assign, 30)
    assigned = inspect(0, 0, 30)
    expect(row).to_contain_text('Returns add 30 medium')
    receiver.scroll_into_view_if_needed()
    expect(receiver.get_by_test_id('supply-transport-held')).to_be_in_viewport(ratio=1)
    if OUT:
        receiver.screenshot(path=OUT / 'trucks-receiver.png')
    page.reload()
    ui('continue').click()
    expect(ui('clock')).to_contain_text('organisation')
    assert inspect(0, 0, 30) == assigned
    expect(assign).to_have_count(0)
    transfer(give_back, -30)
    inspect(30, 0, 0)
    expect(row).to_contain_text('Assign 30 medium and 0 heavy')
    expect(give_back).to_have_count(0)
    if OUT:
        row.screenshot(path=OUT / 'trucks-returned.png')
    ui('phase-controls').locator('[data-order="pass"]').click()
    expect(page.locator('.sf-guide-title small')).to_have_text('Commonwealth · Human')
    for name in ('find-supply-transport', 'supply-transport', 'supply-transport-held'):
        expect(ui(name)).to_have_count(0)
    print('Land', SITE, UNIT, '5 medium + 25 heavy, 30 held, reload, 30 medium returned. No hex points spent.')


def solo(page):
    ui = page.get_by_test_id
    ui('play').click()
    expect(page.locator('.sf-guide-title small')).to_have_text('Axis · Human', timeout=150000)
    expect(ui('clock')).to_contain_text('initiative')
    state = saved(page)
    assert not (state['pending'] or {}).get('set-up')
    assert not state.get('supply_convoys')
    assert not any('place-starting-trucks' in item['order'] for item in state['log'])
    for name in ('stage-trucks', 'starting-stores', 'find-supply-transport', 'supply-transport'):
        expect(ui(name)).to_have_count(0)
    print('Default solo auto-deployed to Axis initiative without staging or paying for trucks.')


with sync_playwright() as pw:
    if OUT:
        OUT.mkdir(exist_ok=True, parents=True)
    expect.set_options(timeout=12000)
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    for exercise in (manual, solo):
        page = browser.new_page(offline=True, viewport=dict(width=1366, height=768))
        page.set_default_timeout(60000)
        errors = []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        try:
            page.goto(BUILD.as_uri())
            exercise(page)
            assert not errors, errors
        except Exception:
            capture(page, 'failed-' + exercise.__name__)
            print(errors)
            raise
        finally:
            page.close()
    browser.close()
