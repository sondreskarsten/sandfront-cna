"""PATROL_HANDOVER_SAVES=<folder> node --test tests/patrol-handover.mjs
Then python theatre3d/test-patrol-handover.py <folder> <built HTML> [capture folder].
"""
from pathlib import Path
import sys

from playwright.sync_api import expect, sync_playwright

SAVES, BUILD = map(Path, sys.argv[1:3])
OUT = Path(sys.argv[3]) if len(sys.argv) > 3 else None
FLAGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def capture(page, name):
    if OUT:
        OUT.mkdir(exist_ok=True, parents=True)
        page.screenshot(path=OUT / ('patrol-handover-' + name + '.png'))


def exercise(page, name):
    ui = page.get_by_test_id
    case = 'single' if name == 'manual' else name
    target = 'C3721' if case == 'multi' else 'C3320'

    def unchanged(position):
        expected = (SAVES / (position + '.json')).read_text(encoding='utf8')
        assert page.evaluate("localStorage.getItem('cna:autosave')") == expected, position

    page.goto(BUILD.resolve().as_uri())
    page.get_by_label('Load a save').set_input_files(SAVES / 'start.json')
    expect(page.locator('.sf3-perspective canvas.sf3-surface')).to_be_visible(timeout=90000)
    panel = ui('patrol-panel')
    row = panel.locator('li[data-unit="unit:it:1-sahariano-camel-bn"]')
    row.get_by_role('checkbox').check()
    expect(row.locator('[data-points]')).to_have_value('2')
    search = page.get_by_placeholder('go to hex')
    search.fill(target)
    search.press('Enter')
    page.wait_for_timeout(550)
    if target not in ui('patrol-target').inner_text():
        box = page.locator(f'.base .hexes [data-hex="{target}"]').bounding_box()
        page.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
    expect(ui('patrol-target')).to_have_text('Target: ' + target)
    if case == 'excluded':
        ui('patrol-exclude').get_by_role('checkbox').check()
    unchanged('start')
    panel.locator('[data-order="patrol"]').click()
    pending = ui('pending')
    if case == 'excluded':
        expect(ui('log-entries')).to_contain_text('C3320')
        expect(pending).to_have_count(0)
        unchanged('excluded-done')
        return

    expect(pending).to_have_attribute('data-kind', 'patrol-report')
    unchanged(case + '-report')
    # Imported positions start manual. Enable solo losses on the reporting
    # side, then pause the computer immediately on its next turn.
    ui('commanders').click()
    expect(ui('losses-cw')).not_to_be_checked()
    ui('seat-axis').select_option('bot')
    if name != 'manual':
        ui('losses-cw').check()
    ui('pace').select_option('1000')
    ui('run').click()
    page.wait_for_function("""enabled => {
      const cfg=JSON.parse(localStorage.getItem('cna:local-command'))
      return cfg?.seats?.axis==='bot' && cfg.autoLoss?.cw===enabled
    }""", arg=name != 'manual')
    expect(ui('pause-auto')).to_have_count(0)
    unchanged(case + '-report')
    if case == 'single':
        pending.scroll_into_view_if_needed()
        expect(pending).to_contain_text('within two points')
        strength = pending.get_by_label('Strength told')
        expect(strength).to_have_value('6')
        expect(strength).to_have_attribute('min', '4')
        expect(strength).to_have_attribute('max', '8')
        strength.fill('8')
        strength.blur()
        if name != 'manual':
            capture(page, 'report')
    page.evaluate("""() => {
      const observer=new MutationObserver(()=>{
        const button=document.querySelector('[data-testid=pause-auto]')
        if(button?.textContent.trim()==='Pause'){
          observer.disconnect()
          button.click()
        }
      })
      observer.observe(document.body,{childList:true,subtree:true})
    }""")
    pending.locator('[data-order="describe-to-patrol"]').click()
    if case == 'multi':
        expect(pending).to_have_attribute('data-kind', 'patrol-loss')
        expect(ui('pause-auto')).to_have_count(0)
        choices = pending.locator('[data-order="take-patrol-loss"]')
        expect(choices).to_have_count(2)
        unchanged('multi-loss')
        pick = pending.locator('[data-order="take-patrol-loss"][data-unit="unit:cw:3-rha"]')
        pending.scroll_into_view_if_needed()
        expect(pick).to_be_in_viewport(ratio=1)
        capture(page, 'loss')
        pick.click()
    expect(ui('pause-auto')).to_have_text('Resume')
    expect(pending).to_have_count(0)
    unchanged(case + '-done')


if __name__ == '__main__':
    expect.set_options(timeout=20000)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True, args=FLAGS)
        for case in ['single', 'multi', 'excluded', 'manual']:
            page = browser.new_page(offline=True, viewport=dict(width=1366, height=768))
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            try:
                exercise(page, case)
                assert not errors, errors
                print('PASS patrol', case, flush=True)
            except Exception:
                capture(page, 'error-' + case)
                print(case, errors)
                raise
            finally:
                page.close()
        browser.close()
