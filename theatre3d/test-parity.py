"""Offline differential test. Run python theatre3d/test-parity.py after building both HTML files."""
from pathlib import Path
import json
import sys

from playwright.sync_api import sync_playwright, expect
from test_september import booking


ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'Sandfront.html'
NEW = ROOT / 'Sandfront-3D.html'


def open_game(browser, path, errors):
    pg = browser.new_page(viewport={'width': 1280, 'height': 800})
    pg.context.set_offline(True)
    pg.set_default_timeout(45000)
    pg.on('pageerror', lambda error: errors.append(str(error)))
    pg.on('console', lambda msg: errors.append(msg.text[:300]) if msg.type == 'error' else None)
    pg.goto(path.as_uri())
    pg.evaluate('document.fonts.ready')
    return pg


def saved(pg):
    # Compare the JSON strings, including the full-width random number state.
    raw = pg.evaluate("localStorage.getItem('cna:autosave')")
    assert raw
    return raw


def geography(pg):
    # Compare all polygons, labels, settlement coordinates, terrain classes, feature
    # paths (including uphill direction) and every section of every transport link.
    data = pg.locator('svg.map .base').evaluate("""base => {
        const list = (selector, fields) => Array.from(base.querySelectorAll(selector),
            node => fields.map(k => k === 'text' ? node.textContent : node.getAttribute(k)))
        return {
            hexes:list('.hexes polygon',['data-hex','points','class']),
            sides:list('.hexsides path',['data-a','data-b','data-up','class','d']),
            routes:list('.routes path',['class','d']),
            settlements:list('.settlements > *',['data-hex','class','cx','cy','x','y','width','height','r']),
            areas:list('.place-areas polygon',['data-hex','points']),
            labels:list('.labels text',['class','x','y','text'])
        }
    }""")
    assert len(data['hexes']) == len({h[0] for h in data['hexes']}) == 7073
    assert all(h[1] and len(h[1].split()) == 6 for h in data['hexes'])
    assert len(data['sides']) == 4776 and len(data['routes']) == 10
    assert data['settlements'] and data['areas'] and data['labels']
    return data


def overlay(pg):
    return pg.locator('svg.map').evaluate("""svg => {
        const list = (selector,fields) => Array.from(svg.querySelectorAll(selector),
            n => fields.map(k => n.getAttribute(k)))
        return {
            camera:svg.getAttribute('viewBox'),
            stacks:list('g.stack',['data-stack','data-hex','data-count','transform']),
            units:list('g.stack [data-unit]',['data-unit','data-hex','transform']),
            reach:list('polygon.reach',['data-hex','data-cp','data-dp','data-short','points']),
            march:list('[data-testid="hover-path"]',['points']),
            flights:list('[data-testid="flight-line"] path',['d','transform'])
        }
    }""")


def require_3d(pg):
    expect(pg.get_by_test_id('terrain-3d')).to_have_attribute('aria-pressed', 'true', timeout=45000)
    surface = pg.locator('.board.sf3-active canvas.sf3-surface')
    surface.wait_for()
    assert surface.evaluate("""c => c.width>100 && c.height>100 &&
        getComputedStyle(c).pointerEvents === 'none'""")


def relief_recovery(pg, capture=None):
    # The SVG is the hit surface, including during loss of a backing store.
    # A synthetic loss here cannot reproduce an OS graphics reset. Clear the
    # actual pixels to ensure the test fails if nothing redraws the relief.
    before, markers = saved(pg), overlay(pg)
    relief = pg.locator('canvas.relief')
    def ink():
        return relief.evaluate("""c => {
            const ctx=c.getContext('2d'), d=ctx.getImageData(0,0,c.width,c.height).data
            let land=0, sea=0
            for(let i=0;i<d.length;i+=4*73) {
                if(d[i] > d[i+2]+32 && d[i]>165) land++
                if(d[i+2] > d[i]+30 && d[i+2]>105) sea++
            }
            return [land,sea]
        }""")
    assert min(ink())>20
    relief.evaluate("""c => {c.width=c.width; c.dispatchEvent(new Event('contextlost'))}""")
    expect(relief).to_be_hidden()
    assert ink()==[0,0]
    base = pg.locator('svg.map .base')
    for selector, colour in (('.terrain-sea','rgb(82, 139, 151)'),('.terrain-desert','rgb(232, 203, 152)')):
        tile = base.locator('polygon'+selector+':not(:hover)').first
        expect(tile).to_have_css('fill',colour)
        expect(tile).to_have_css('fill-opacity','1')
    assert saved(pg)==before and markers==overlay(pg)
    if capture:
        capture('fallback')
    relief.evaluate("c => c.dispatchEvent(new Event('contextrestored'))")
    expect(relief).to_be_visible()
    assert min(ink())>20
    assert saved(pg)==before and markers==overlay(pg)
    if capture:
        capture('restored')


def toggle(pg):
    require_3d(pg)
    before, markers = saved(pg), overlay(pg)
    # Exclude the toggle itself. The terrain's visible pixels should change.
    clip = {'x': 60, 'y': 155, 'width': 590, 'height': 300}
    pg.get_by_test_id('terrain-3d').click()
    expect(pg.get_by_test_id('terrain-3d')).to_have_attribute('aria-pressed', 'false')
    pg.locator('.board.sf3-active').wait_for(state='detached')
    assert saved(pg) == before and markers == overlay(pg)
    relief_recovery(pg)
    flat = pg.screenshot(clip=clip)
    pg.get_by_test_id('terrain-3d').click()
    require_3d(pg)
    assert pg.screenshot(clip=clip) != flat, 'Terrain toggle has no visible effect'
    assert saved(pg) == before and markers == overlay(pg)


def point(pg, hex_id):
    # Resolve the SVG hex on screen, then exercise normal pointer routing through
    # the counter graphics and the movement preview, without dispatching JS events.
    rect = pg.locator(f'svg.map .hexes [data-hex="{hex_id}"]').bounding_box()
    x, y = rect['x'] + rect['width']/2, rect['y'] + rect['height']/2
    hit = pg.evaluate("([x,y]) => document.elementFromPoint(x,y)?.closest('[data-hex]')?.dataset.hex", [x,y])
    assert hit == hex_id, (hex_id, hit)
    return x, y


def exercise(browser, path, errors, perspective=False):
    result = {}
    for mode in ('combined', 'land'):
        pg = open_game(browser, path, errors)
        click = lambda name: pg.get_by_test_id(name).click()
        pg.get_by_test_id('seed').fill('7')
        if mode == 'land':
            click('land-only')
        click('deploy')
        pg.locator('svg.map g.stack').first.wait_for(state='attached')
        pg.get_by_test_id('clock').wait_for()
        if path == NEW:
            require_3d(pg)
            # Overhead projection uses identical screen coordinates to the original.
            # Perspective picking and navigation are covered by test-landscape.py.
            if not perspective:
                click('sf3-camera')
            expect(pg.get_by_test_id('sf3-camera')).to_have_attribute('aria-pressed',str(perspective).lower())
        if mode == 'combined':
            result['map'] = geography(pg)
            if path == NEW:
                toggle(pg)
        result[mode + ' deployment'] = overlay(pg)
        assert result[mode + ' deployment']['units']
        history = [saved(pg)]
        assert bool(json.loads(history[0]).get('combined')) == (mode == 'combined')
        if mode == 'combined':
            # Keep the raw save at each of the recommended September orders
            # in the base / overhead / perspective comparison.
            ply = booking(pg)
            for i, command in enumerate(('dispatch-1-front', 'dispatch-2-front', 'end'), 1):
                click('staff-pick')
                pg.wait_for_function("n => JSON.parse(localStorage.getItem('cna:autosave')).sandfront.actions.length === n", arg=i)
                history.append(saved(pg))
                assert json.loads(history[-1])['sandfront']['actions'][-1] == [ply, 'axis', 'convoys', command]
            expect(pg.get_by_test_id('clock')).to_contain_text('Strategic air assignment')
            expect(pg.locator('.sf-guide-title small')).to_have_text('Axis · Human')
            for _ in range(40):
                if pg.locator('.sf-guide h2').inner_text() == 'Land support air':
                    break
                if pg.get_by_test_id('staff-pick').count():
                    click('staff-pick')
                else:
                    click('suggest')
                    pg.locator('[data-suggestion]').first.click()
                history.append(saved(pg))
            else:
                raise AssertionError('Land support air never opened')
            pg.locator('[data-campaign^="sector."]').first.click()
            history.append(saved(pg))
            assert json.loads(history[-1])['sandfront']['air']['axis']['target']
            click('staff-pick')
            pg.get_by_test_id('flight-line').first.wait_for(state='attached')
            history.append(saved(pg))
            assert json.loads(history[-1])['sandfront']['air']['axis']['orders']
            result['air routes'] = overlay(pg)
            assert result['air routes']['flights']
        else:
            click('suggest')
            pg.locator('[data-suggestion="first-axis"]').click()
            history.append(saved(pg))
            # The Axis may plot a strike on the fleet before the ships sail (32.73).
            for _ in range(4):
                if 'movement' in pg.get_by_test_id('clock').inner_text():
                    break
                pg.locator('[data-order="pass"]').first.click()
                history.append(saved(pg))
            assert 'movement' in pg.get_by_test_id('clock').inner_text()
            start = point(pg, 'C4020')
            pg.mouse.click(*start)
            pg.locator('polygon.reach[data-hex="C4021"]').wait_for(state='attached')
            end = point(pg, 'C4021')
            result['hit points'] = [start, end]
            pg.mouse.move(*end)
            pg.get_by_test_id('hover-path').wait_for(state='attached')
            result['move preview'] = overlay(pg)
            assert saved(pg) == history[-1]
            pg.mouse.click(*end)
            history.append(saved(pg))
            # The zone of Halfaya reaches Sollum: its owner is asked, and the column goes on (10.16).
            assert 'declare-zoc' in json.loads(history[-1])['pending']
            pg.locator('[data-order="declare-zoc"]').click()
            history.append(saved(pg))
            pg.mouse.click(*point(pg, 'C4020'))
            pg.locator('polygon.reach[data-hex="C4021"]').wait_for(state='attached')
            pg.mouse.click(*point(pg, 'C4021'))
            history.append(saved(pg))
            assert 'reaction' in json.loads(history[-1])['pending']
            assert 'fuel' in pg.get_by_test_id('log').inner_text()
            result['reaction'] = overlay(pg)
            pg.get_by_test_id('pending').locator('[data-order="pass"]').click()
            history.append(saved(pg))
            assert 'reaction' not in (json.loads(history[-1]).get('pending') or {})
        assert all(a != b for a, b in zip(history, history[1:])), 'An order did not advance the save'
        result[mode + ' saves'] = history
        assert not pg.evaluate("performance.getEntriesByType('resource').some(r=>r.name.startsWith('http'))")
        print(path.name, mode, len(history)-1, 'orders,', len(result[mode + ' deployment']['units']), 'counters', flush=True)
        pg.close()
    return result


def reload_save(browser, path, raw, errors):
    pg = open_game(browser, path, errors)
    pg.get_by_label('Load a save').set_input_files({
        'name': 'position.json', 'mimeType': 'application/json', 'buffer': raw.encode('utf-8')
    })
    pg.get_by_test_id('clock').wait_for()
    if path == NEW:
        require_3d(pg)
    assert saved(pg) == raw, 'Cross-loading a position changed the game'
    pg.close()


def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        baseline = exercise(browser, BASE, errors)
        rendered = exercise(browser, NEW, errors)
        oblique = exercise(browser, NEW, errors, True)
        for name, expected in baseline.items():
            actual = rendered[name]
            if name == 'hit points':
                # Browser layout can differ by a fractional pixel after transform removal.
                # point() verifies the exact target for both camera projections.
                for a,b in zip(expected,actual,strict=True):
                    assert max(abs(x-y) for x,y in zip(a,b))<.01, (a,b)
                continue
            assert expected == oblique[name], f'Perspective changed {name}'
            if isinstance(expected, dict):
                for group, values in expected.items():
                    assert values == actual[group], f'{name} / {group} changed'
            else:
                assert len(actual) == len(expected), name
                for i, item in enumerate(expected):
                    assert actual[i] == item, f'{name} changed at step {i}: {str(item)[:65]} -> {str(actual[i])[:65]}'
        reload_save(browser, NEW, baseline['combined saves'][-1], errors)
        reload_save(browser, BASE, rendered['land saves'][-2], errors)
        browser.close()
    assert not errors, errors
    print('PASS geometry, hit targets, routes, movement, reaction, raw saves, toggle and cross-loading')


def check_recovery(out):
    """Exercise a real WebGL interruption and the separate 2D relief layer."""
    out.mkdir(exist_ok=True, parents=True)
    flags = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True, args=flags)
        errors = []
        pg = open_game(browser, NEW, errors)

        def capture(label):
            pg.wait_for_timeout(450)
            pg.screenshot(path=str(out / (label + '.png')))

        try:
            pg.get_by_test_id('seed').fill('7')
            pg.get_by_test_id('deploy').click()
            require_3d(pg)
            pg.locator('svg.map g.stack').first.wait_for(state='attached')
            pg.get_by_test_id('clock').wait_for()
            button = pg.get_by_test_id('terrain-3d')
            capture('before')
            before, markers = saved(pg), overlay(pg)
            for active in (True, False):
                if not active:
                    button.click()
                    expect(button).to_have_attribute('aria-pressed', 'false')
                pg.evaluate("""() => {
                    const gl = document.querySelector('.sf3-surface').getContext('webgl2')
                    window.probe = gl.getExtension('WEBGL_lose_context')
                    window.probe.loseContext()
                }""")
                expect(button).to_be_disabled(timeout=20000)
                expect(button).to_have_attribute('aria-pressed', 'false')
                relief_recovery(pg, capture if active else None)
                pg.wait_for_timeout(250)
                pg.evaluate("() => window.probe.restoreContext()")
                expect(button).to_be_enabled(timeout=30000)
                expect(button).to_have_attribute('aria-pressed', str(active).lower(), timeout=30000)
                if active:
                    require_3d(pg)
                    capture('back-in-3d')
                assert before == saved(pg) and markers == overlay(pg)
                print('PASS', '3D' if active else '2D', 'preserved view, counter positions and exact autosave')
            assert not errors, errors
        except Exception:
            capture('failed')
            raise
        finally:
            browser.close()


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--recovery':
        check_recovery(Path(sys.argv[2]))
    else:
        main()
