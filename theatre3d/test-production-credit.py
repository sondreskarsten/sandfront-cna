"""Offline production rail and §64.74 purchases without saved fixtures.
Usage: python theatre3d/test-production-credit.py [capture-directory] [Sandfront-3D.html]
"""
from pathlib import Path
import sys

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BUILD = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else ROOT/'Sandfront-3D.html'
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def exercise(browser, scenario, width, height):
    page = browser.new_page(offline=True, viewport=dict(width=width, height=height))
    page.set_default_timeout(60000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(BUILD.as_uri())
    test = page.get_by_test_id
    rail, credit = test('support'), test('production-credit')
    saved = lambda: page.evaluate("localStorage.getItem('cna:autosave')")

    def check(name):
        page.wait_for_timeout(400)
        assert rail.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        if OUT:
            page.screenshot(path=OUT/f'credit-{width}-{name}.png')

    test('combined').click()
    test('scenario').select_option(scenario)
    test('seed').fill('7')
    test('deploy').click()
    expect(test('clock')).to_contain_text('Production planning', timeout=90000)
    expect(rail).to_be_visible()
    before = saved()
    assert before
    if scenario == 'operation-crusader':
        expect(credit).to_have_count(0)
        expect(rail).not_to_contain_text('VP')
        order = rail.locator('[data-campaign^="buy-"]').first
        expect(order).to_contain_text('left')
        check('crusader')
        order.click()
        expect(rail).not_to_contain_text('VP')
        assert saved() != before
    else:
        buy = rail.locator('[data-campaign="buy-it16-5"]')
        expect(credit).to_contain_text('2401 unused production points')
        expect(credit).to_contain_text('§64.74')
        expect(rail).not_to_contain_text('878 unused')
        expect(buy).to_contain_text('−5 VP · 60 available')
        expect(rail.locator('[data-campaign="buy-it0-25"]')).to_contain_text('−25 VP · 1150 available')
        expect(rail.locator('[data-campaign="destination"]')).not_to_contain_text('VP')
        check('summary')
        credit.locator('summary').click()
        expect(credit.locator('p')).to_be_visible()
        expect(credit).to_contain_text('Axis infantry counts')
        expect(credit).to_contain_text('Commonwealth infantry, trucks and aircraft are exempt')
        check('explained')
        credit.locator('summary').press('Enter')
        expect(credit.locator('p')).to_be_hidden()
        assert saved() == before
        buy.click()
        expect(credit).to_contain_text('2396 unused production points')
        expect(rail).to_contain_text('5 scheduled')
        expect(test('log-entries')).to_contain_text('5 fewer unused replacement VP')
        way = test('sf3-way')
        expect(way).to_contain_text('5 × Italian CV L.3 or CV 33/35 arriving at Tripoli')
        expect(way).not_to_contain_text('it16')
        assert saved() != before
        check('paid')
        test('staff-pick').click()
        expect(test('clock')).to_contain_text('Game-Turn 26')
        expect(credit).to_contain_text('2396 unused production points')
        expect(buy).to_contain_text('−5 VP · 55 available')
    assert not errors, errors
    print(f'{scenario} {width}x{height} production credit passed')
    page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=ARGS)
    exercise(browser, 'short-campaign-game', 1280, 720)
    exercise(browser, 'short-campaign-game', 1440, 900)
    exercise(browser, 'operation-crusader', 1280, 720)
    browser.close()
