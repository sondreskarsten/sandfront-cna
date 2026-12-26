"""Rebuild Sandfront-3D.html first. Optional first argument captures the renders."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def inspect(browser, saves):
    page = browser.new_page(offline=True, viewport=dict(width=1280, height=720))
    page.set_default_timeout(90000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto((ROOT / 'Sandfront-3D.html').as_uri())
    test = page.get_by_test_id
    answer = test('sf3-answer')
    pending = test('pending')
    saved = lambda: page.evaluate("localStorage.getItem('cna:autosave')")

    def snap(name):
        if OUT:
            page.screenshot(path=OUT / (name+'.png'))

    def load(name, label, hex_id=None):
        page.locator('input[aria-label="Load a save"]').set_input_files(saves / (name+'.json'))
        expect(answer).to_contain_text(label, timeout=60000)
        if hex_id:
            locator = page.get_by_label('Go to hex')
            locator.fill(hex_id)
            locator.press('Enter')
        page.evaluate('scrollTo(0,0)')
        page.wait_for_timeout(900)

    def jump(panel):
        before = saved()
        assert before
        answer.click()
        expect(panel).to_be_focused()
        assert saved() == before

    load('forced-retreat', 'C3922')
    for width, height in [(1280,720),(1680,970),(320,680),(390,844)]:
        page.set_viewport_size(dict(width=width,height=height))
        page.wait_for_timeout(750)
        if width < 800:
            locator = page.get_by_label('Go to hex')
            locator.fill('C3922')
            locator.press('Enter')
            page.evaluate('scrollTo(0,0)')
        expect(page.locator('.sf3-active .sf3-surface')).to_have_attribute('data-waits','1',timeout=30000)
        expect(test('sf3-inspect')).to_be_visible()
        expect(test('sf3-plan')).to_be_visible()
        page.wait_for_timeout(500)
        snap('retreat-'+str(width))
        # Visible controls must be in bounds and reachable, including
        # after zooming in on a formation with its supply card open.
        blocked = page.evaluate("""() => [...document.querySelectorAll(
          '.sf3-tools button,.sf3-services button,.sf3-orders > button,.sf3-focus,form.controls button'
        )].filter(el=>{
          const r=el.getBoundingClientRect()
          if(!r.width||!r.height)return false
          return r.left<0||r.right>innerWidth||!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        }).map(el=>el.dataset.testid||el.title)""")
        assert not blocked, (width,blocked)
        if width < 800:
            test('sf3-view').click()
            expect(test('sf3-grid')).to_be_visible()
            snap('view-'+str(width))
            page.keyboard.press('Escape')
            expect(test('sf3-grid')).to_be_hidden()
            expect(test('sf3-view')).to_be_focused()
    before = saved()
    test('sf3-plan').click()
    expect(test('sf3-choice')).to_be_visible()
    test('sf3-choice').select_option('C3926')
    expect(test('sf3-confirm')).to_be_enabled(timeout=30000)
    snap('retreat-route')
    test('sf3-cancel').click()
    assert saved() == before
    jump(pending)
    expect(test('sf3-retreat-cost')).to_contain_text('10%')
    snap('retreat-detail')
    pending.locator('[data-order=pass]').click()
    expect(answer).to_contain_text('absorb 3',timeout=30000)
    expect(test('sf3-retreat-cost')).to_have_count(0)
    jump(pending)
    snap('stand-loss')
    load('patrol-loss','C3721','C3721')
    snap('patrol-loss')
    jump(pending)
    expect(pending.locator('[data-order=take-patrol-loss]')).to_have_count(2)
    page.set_viewport_size(dict(width=1280,height=720))
    load('harbour-damage','Alexandria')
    expect(page.locator('.sf3-surface')).to_have_attribute('data-waits','0')
    jump(pending)
    snap('harbour')
    load('escort','prisoner','C4021')
    snap('escort')
    jump(test('march-panel'))
    assert not errors, errors[:5]
    page.close()


with tempfile.TemporaryDirectory() as temp:
    subprocess.run(['node','theatre3d/test-field-decisions.mjs'],cwd=ROOT,
                   env=dict(os.environ,SANDFRONT_FIELD_SAVES=temp),check=True)
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome',headless=True,args=ARGS)
        inspect(chrome,Path(temp))
        chrome.close()
print('PASS field controls, retreat preview, pass and loss choice, patrol, harbour and escort')
