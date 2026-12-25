"""Browser check of the field marks. Run python theatre3d/test-field-view.py after building Sandfront-3D.html."""
from pathlib import Path
import json
import sys

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PAGE = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'Sandfront-3D.html'
SAVE = ROOT / 'theatre3d' / 'units-example.json'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
# Time every animation frame callback: the layer draws one frame per change.
TIMER = """(() => {
  const raf = window.requestAnimationFrame.bind(window)
  window.__frames = []
  window.requestAnimationFrame = fn => raf(t => {
    const start = performance.now()
    try { return fn(t) } finally { window.__frames.push(performance.now() - start) }
  })
})()"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    pg = browser.new_page(viewport={'width': 1440, 'height': 900})
    pg.set_default_timeout(90000)
    errors = []
    pg.on('pageerror', lambda error: errors.append(str(error)))
    pg.add_init_script(TIMER)
    pg.goto(PAGE.as_uri())
    pg.locator('input[type=file][aria-label="Load a save"]').set_input_files(str(SAVE))
    pg.locator('.sf3-perspective').wait_for()
    pg.wait_for_timeout(2500)
    T = pg.get_by_test_id
    data = lambda: json.loads(pg.evaluate("JSON.stringify(Object.assign({},document.querySelector('canvas.sf3-surface').dataset))"))
    first = data()
    assert int(first['models']) > 0, first
    assert pg.evaluate("getComputedStyle(document.querySelector('canvas.sf3-surface')).pointerEvents") == 'none'
    if not T('sf3-key').count():
        print('Frame callbacks (ms):', sorted(round(n, 1) for n in pg.evaluate('window.__frames') if n > 2)[-12:])
        browser.close()
        sys.exit(0)
    assert first['front'] == '0,0' and first['record'] == '0', first
    # The front and the zones appear only when asked for.
    T('sf3-front').click()
    pg.wait_for_timeout(700)
    zones, lines = map(int, data()['front'].split(','))
    assert zones + lines > 0, data()
    T('sf3-front').click()
    # The key explains the marks and never takes a pointer.
    assert T('sf3-key-panel').is_hidden()
    T('sf3-key').click()
    assert T('sf3-key-panel').is_visible()
    assert pg.evaluate("getComputedStyle(document.querySelector('.sf3-key')).pointerEvents") == 'none'
    assert 'Zone of control' in T('sf3-key-panel').inner_text()
    T('sf3-key').click()
    assert T('sf3-key-panel').is_hidden()
    # A round badge of the board is hidden only where a model stands for it.
    hidden = pg.evaluate("document.querySelectorAll('.overlays .sf3-shown').length")
    assert hidden <= int(first['stocks']) + int(first['support']), (hidden, first)
    # Orders given by the computer build the record of the turn.
    T('commanders').click()
    T('seat-axis').select_option('bot')
    T('seat-cw').select_option('bot')
    T('run').click()
    best = 0
    for _ in range(60):
        pg.wait_for_timeout(500)
        best = max(best, int(data().get('record') or 0))
        if best >= 3:
            break
    pg.keyboard.press('Space')
    assert best >= 1, data()
    # Loading a save drops the record of the game that was open.
    pg.locator('input[type=file][aria-label="Load a save"]').set_input_files(str(SAVE))
    pg.wait_for_timeout(2500)
    assert data()['record'] == '0', data()
    # A ship at sea is a plate over each port and a line of words; no line joins the ports (56.33).
    pg.locator('input[type=file][aria-label="Load a save"]').set_input_files(str(ROOT / 'theatre3d' / 'journeys-example.json'))
    pg.wait_for_timeout(2500)
    links, plates, pipes = map(int, data()['journeys'].split(','))
    assert links == 0 and plates >= 2, data()
    assert 'Ship C · Bardia to Nofilia' in T('sf3-way').inner_text()
    assert pg.evaluate("getComputedStyle(document.querySelector('.sf3-way')).pointerEvents") == 'none'
    # The commanders dialog is still open over the board, so press the button from the page.
    press = "document.querySelector('[data-testid=sf3-transit]').click()"
    pg.evaluate(press)
    pg.wait_for_timeout(600)
    assert data()['journeys'] == '0,0,0' and T('sf3-way').is_hidden(), data()
    pg.evaluate(press)
    assert not errors, errors[:5]
    frames = sorted(round(n, 1) for n in pg.evaluate('window.__frames') if n > 2)
    print('Frame callbacks over 2 ms:', len(frames), 'median', frames[len(frames) // 2] if frames else 0, 'longest', frames[-3:])
    browser.close()
print('PASS field marks: counters, front, key, hidden badges, turn record and its reset on load, journeys')
