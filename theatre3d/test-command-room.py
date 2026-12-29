"""Exercise both local commands from actual staff handover positions."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
saves, out = (Path(arg).resolve() for arg in sys.argv[1:3])
out.mkdir(exist_ok=True,parents=True)
duties = ['chief','logistics','rear','air','front']
errors = []

def trial(browser,side,file):
    page = browser.new_page(offline=True,viewport=dict(width=1280,height=720))
    page.set_default_timeout(30000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    t = page.get_by_test_id
    room = t('command-room')
    def snap(name):
        page.screenshot(path=out/(side+'-'+name+'.png'))
    def saved():
        return page.evaluate("localStorage.getItem('cna:autosave')")
    try:
        page.goto((root/'Sandfront-3D.html').as_uri())
        page.get_by_label('Load a save',exact=True).set_input_files(str(saves/file))
        expect(t('role-open')).to_be_visible()
        expect(t('role-open')).to_have_attribute('data-duty','front')
        start = saved()
        assert start and start==(saves/file).read_text(encoding='utf8')
        expect(page.locator('.sf-guide-title small')).to_have_text(('Axis' if side=='axis' else 'Commonwealth')+' · Human')
        if side=='axis': snap('map')
        t('role-open').click()
        expect(room).to_be_visible()
        expect(room.locator('nav button')).to_have_count(5)
        unique=set()
        for d in duties:
            button=room.locator(f'nav [data-duty="{d}"]')
            button.click()
            expect(t('duty-report')).to_have_attribute('data-role',d)
            expect(t('duty-decision')).to_have_count(int(d=='front'))
            expect(room.locator('.metrics strong')).to_have_count(3)
            unique.add(room.locator('.metrics').inner_text())
            assert not room.evaluate('e=>e.scrollWidth>e.clientWidth+2')
            if (side,d) in [('axis','logistics'),('axis','front'),('cw','air')]: snap(d)
        assert len(unique)==5
        assert saved()==start
        if side=='axis':
            room.locator('[data-duty="chief"]').click()
            t('duty-option').click()
            expect(t('raids')).to_have_js_property('open',True)
            t('raids').locator('summary').click()
            t('role-open').click()
        room.locator('[data-duty="air"]').click()
        expect(t('air-ready')).to_have_attribute('aria-pressed','true')
        expect(room.locator('.sample')).to_contain_text('mapped ·')
        expect(t('air-legs')).to_have_count(0)
        t('desk-sites').click()
        rows = room.locator('[data-site]')
        more = room.get_by_test_id('more-sites')
        if side=="axis":
            expect(rows).to_have_count(4)
            more.click()
            assert rows.count() > 4
        stack = room.locator('[data-stack]').first
        stack.locator('summary').click()
        expect(stack.locator('.observation').first).to_be_visible()
        stack.scroll_into_view_if_needed()
        snap('base')
        print(side, rows.count(), 'visible bases,', room.locator('[data-stack]').count(), 'shared')
        assert saved()==start
        t('air-prep').click()
        expect(t('air-prep')).to_have_attribute('aria-pressed','true')
        t('air-ready').click()
        room.locator('.book').click()
        expect(t('field-book').locator('[data-page="air"]')).to_have_attribute('aria-pressed','true')
        page.keyboard.press('Escape')
        t('role-open').click()
        room.locator('[data-duty="logistics"]').click()
        room.locator('[data-site]').first.click()
        expect(room).to_have_count(0)
        assert saved()==start
        t('role-open').click()
        room.get_by_text('Assign roles',exact=True).click()
        expect(t('role-roster').locator('input')).to_have_count(10)
        t('roster-'+side+'-front').fill('Morgan')
        t('roster-'+side+'-rear').fill('Casey')
        if side=='axis': snap('roster')
        t('run').click()
        expect(t('role-open')).to_contain_text('Morgan')
        t('role-open').click()
        t('duty-review').click()
        expect(room).to_have_count(0)
        assert saved()==start
        if side=='axis':
            t('role-open').click()
            expect(t('duty-issue')).to_have_text('Finish assaults')
            expect(room.locator('[data-duty="rear"]')).to_contain_text('Next · Reserve release')
            expect(room.locator('.focus')).to_contain_text('Casey')
            t('duty-issue').click()
        else:
            t('phase-controls').locator('[data-order="pass"]').click()
        expect(t('role-open')).to_have_attribute('data-duty','rear')
        expect(t('role-open')).to_contain_text('Casey')
        t('role-open').click()
        room.locator('[data-duty="front"]').click()
        expect(t('duty-journal')).to_contain_text('Human')
        t('duty-return').click()
        expect(t('duty-decision')).to_be_visible()
        page.keyboard.press('Escape')
        assert saved()!=start and 'Morgan' not in saved()
        page.wait_for_function("""() => JSON.parse(localStorage.getItem('cna:local-command')||'{}').journal?.length===1""")
        page.reload()
        t('continue').click()
        expect(t('role-open')).to_contain_text('Casey')
        t('role-open').click()
        room.locator('[data-duty="front"]').click()
        expect(t('duty-journal')).to_contain_text('Human')
        if side=='axis': snap('handover')
        page.keyboard.press('Escape')
        t('commanders').click()
        page.get_by_label('Hide the board for hot-seat handover').check()
        t('run').click()
        t('phase-controls').locator('[data-order="pass"]').click()
        expect(t('role-open')).to_have_attribute('data-duty','logistics')
        t('role-open').click()
        expect(t('duty-decision')).to_be_visible()
        page.keyboard.press('Escape')
        t('reports').click()
        t('reader').get_by_role('button',name='Forces',exact=True).click()
        expect(t('reserve-brief')).to_be_visible()
        incoming='cw-296.json' if side=='axis' else 'axis-172.json'
        t('game-panel').locator('input[type=file]').set_input_files(str(saves/incoming))
        expect(t('curtain')).to_be_visible()
        expect(t('curtain')).to_have_attribute('data-side', 'cw' if side=='axis' else 'axis')
        expect(page.locator('.app[inert]')).to_have_count(1)
        for hidden in ('role-open', 'role-actions', 'role-initiative', 'field-links', 'staff-links',
                       'coordination-brief', 'site-note', 'duty-site', 'command-room', 'duty-journal', 'reader', 'reports', 'field-book', 'reserve-brief'):
            expect(t(hidden)).to_have_count(0)
        expect(t('curtain')).not_to_contain_text('Morgan')
        expect(t('curtain')).not_to_contain_text('Casey')
        t('curtain').click()
        expect(t('role-open')).to_be_visible()
        t('role-open').click()
        expect(room).not_to_contain_text('Morgan')
        expect(room).not_to_contain_text('Casey')
        expect(t('duty-journal')).not_to_contain_text('Human')
        assert not errors,errors
        print('PASS',side,'five reports, field book, map focus, roster, live transition and restore')
    except Exception:
        snap('failure')
        print(errors,page.locator('body').inner_text()[:640])
        raise
    finally:
        page.close()

with sync_playwright() as pw:
    expect.set_options(timeout=30000)
    browser=pw.chromium.launch(channel="chrome",headless=True,args=[
        "--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    try:
        trial(browser,'axis','axis-172.json')
        trial(browser,'cw','cw-296.json')
    finally:
        browser.close()
