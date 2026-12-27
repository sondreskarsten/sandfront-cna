"""Replay the last order of a campaign in Chrome and compare its save to Node."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
import os
import sys

root = Path(__file__).resolve().parent
before = Path(sys.argv[1]) if len(sys.argv)>1 else root/'examples'/'campaign-game-7-last-order.json'
assert before.name.endswith('-last-order.json')
expected = before.with_name(before.name.replace('-last-order.json','.json'))
assert expected.is_file(), 'Keep the final position beside the last-order checkpoint'

with sync_playwright() as p, TemporaryDirectory() as work:
    browser = p.chromium.launch(channel='chrome', headless=True)
    for width,height in [(1280,800),(390,844)]:
        errors=[]
        page = browser.new_page(viewport=dict(width=width,height=height), has_touch=width<500, is_mobile=width<500)
        page.context.set_offline(True)
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('console',lambda msg: errors.append(msg.text[:300]) if msg.type=='error' else None)
        page.goto((root/'Sandfront.html').as_uri())
        btn = page.get_by_test_id
        page.get_by_label('Load a save').set_input_files(before)
        btn('to-act').wait_for(state='attached')
        if btn('staff-pick').is_visible():
            btn('staff-pick').click()
        else:
            btn('suggest').click()
            page.locator('[data-suggestion]').first.click()
        report=btn('end-dialog')
        report.wait_for()
        title=report.locator('h2').inner_text()
        assert title
        if before == root/'examples'/'campaign-game-7-last-order.json':
            points=btn('points')
            for side,total,unused,territory in [('axis',2322,2247,75),('cw',870,870,0)]:
                line=points.locator(f'[data-side="{side}"]').inner_text()
                assert f'{total} points' in line and f'{unused} unused replacements' in line, line
                assert f'{territory} from objectives' in line, line
            assert points.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
        assert report.evaluate('d=>d.scrollWidth<=d.clientWidth+1')
        assert '\u00e2\u20ac' not in report.inner_text()
        page.evaluate("document.fonts.ready")
        if os.getenv('SANDFRONT_CAPTURE')=='1':
            page.screenshot(path=Path(os.getenv('SANDFRONT_PROOF',root))/f'Sandfront-finish-{width}.png')
        if report.locator('details').count():
            group=report.locator('details').first
            group.locator('summary').click()
            assert group.locator('li').first.is_visible()
            assert report.evaluate('d=>d.scrollWidth<=d.clientWidth+1')
            group.locator('summary').click()
        page.keyboard.press('Escape')
        report.wait_for(state='hidden')
        with page.expect_download() as download:
            btn('save').click()
        target=Path(work)/f'{width}.json'
        download.value.save_as(target)
        assert target.read_bytes()==expected.read_bytes(), 'Browser final save differs from terminal'
        page.reload()
        btn('continue').click()
        report.wait_for()
        assert report.locator('h2').inner_text()==title
        assert not errors, errors
        print('PASS',width,'offline final decision, exact save, reload and report',title, flush=True)
        page.close()
    browser.close()
