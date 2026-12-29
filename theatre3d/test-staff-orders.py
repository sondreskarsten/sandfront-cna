"""Desktop play using the ten unmodified positions made by tests/staff-positions.mjs."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright, expect

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')

root = Path(__file__).resolve().parents[1]
inputs, output = map(Path, sys.argv[1:3])
output.mkdir(exist_ok=True, parents=True)
roles = ['front', 'logistics', 'chief', 'rear', 'air',
         'front-axis', 'logistics-cw', 'chief-axis', 'rear-cw', 'air-cw']


def trial(browser, case):
    role, _, opposite = case.partition('-')
    side = opposite or ('cw' if role in ('chief', 'front') else 'axis')
    errors = []
    page = browser.new_page(viewport={'width': 1280, 'height': 720} if opposite else {'width': 1366, 'height': 768}, offline=True)
    page.set_default_timeout(90000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    t = page.get_by_test_id
    save = inputs / (case + '.json')
    original = save.read_text(encoding='utf-8')

    def snap(label):
        page.screenshot(path=output / (case + '-' + label + '.png'))

    def accepted():
        expected = (inputs / (case + '-done.json')).read_text(encoding='utf-8')
        page.wait_for_function("s=>localStorage.getItem('cna:autosave')!==s", arg=original)
        assert page.evaluate("localStorage.getItem('cna:autosave')") == expected, case
        assert not errors, errors
        snap('accepted')

    def unchanged():
        assert page.evaluate("localStorage.getItem('cna:autosave')") == original
        assert not errors, errors

    try:
        page.goto((root / 'Sandfront-3D.html').as_uri())
        if case == 'front':
            t('seed').fill('7')
            t('seed').blur()
            page.mouse.move(0, 0)
            expect(t('play')).to_be_enabled()
            page.evaluate('document.fonts.ready')
            snap('start')
        page.get_by_label('Load a save', exact=True).set_input_files(str(save))
        expect(t('role-open')).to_have_attribute('data-duty', role)
        native = role in ('chief','front')
        primary = (t('role-initiative').locator(f'[data-side="{side}"]') if role == 'chief'
                   else t('next-formation') if role == 'front' else t('role-action'))
        if role == 'front':
            expect(primary).to_have_attribute('aria-busy','false')
        if not native:
            expect(t('role-actions')).to_have_attribute('data-lead', role)
        links = t('field-links')
        expect(links.locator('[data-partner]')).to_have_count(2)
        expect(links.locator(f'[data-partner="{role}"]')).to_have_count(0)
        expect(primary).to_be_in_viewport(ratio=1)
        page.evaluate('document.fonts.ready')
        print(case, side, primary.inner_text(), links.inner_text(), flush=True)
        snap('orders')
        other = links.locator('[data-partner]').first
        desk = other.get_attribute('data-partner')
        other.click()
        expect(links.get_by_test_id('coordination-brief')).to_be_visible()
        if links.get_by_test_id('partner-locate').count():
            links.get_by_test_id('partner-locate').click()
            expect(t('duty-site')).to_have_attribute('data-duty', desk)
            expect(t('site-note')).to_contain_text(t('duty-site').get_attribute('data-location'))
            if role in ['front','rear']:
                page.wait_for_function('()=>document.querySelector(".sf3-active")')
                page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
                snap('location')
            page.get_by_label('Clear map highlight').click()
            expect(t('duty-site')).to_have_count(0)
        links.get_by_test_id('partner-report').click()
        expect(t('field-book')).to_be_visible()
        page.keyboard.press('Escape')
        links.get_by_test_id('partner-consult').click()
        expect(t('duty-report')).to_have_attribute('data-role', desk)
        expect(t('staff-links').locator('[data-partner]')).to_have_count(2)
        if case == 'front':
            expect(t('duty-report').locator('[data-site]').first).to_have_attribute('data-site','C4807')
            expect(t('duty-report').locator('[data-site]').first).to_contain_text('950 ammo')
        if role in ['front','rear']:
            snap('consult')
        t('duty-return').click()
        expect(t('duty-report')).to_have_attribute('data-role', role)
        page.keyboard.press('Escape')
        other.click()
        unchanged()
        # The original reader still opens as a full modal by default.
        t('role-open').click()
        expect(page.locator('dialog#command-staff:modal')).to_have_count(1)
        t('pin-staff').click()
        reader = t('reader')
        expect(reader).to_be_visible()
        expect(page.locator('dialog:modal')).to_have_count(0)
        expect(t('duty-report')).to_have_attribute('data-role', role)
        expect(page.locator('aside.side[inert]')).to_have_count(0)
        expect(t('duty-decision')).to_be_visible()
        expect(t('staff-links').locator('[data-partner]')).to_have_count(2)
        expect(t('staff-links').locator(f'[data-partner="{role}"]')).to_have_count(0)
        if case == 'front':
            for w, h in [(1280, 720), (1600, 900)]:
                page.set_viewport_size({'width': w, 'height': h})
                expect(primary).to_be_in_viewport(ratio=1)
                expect(page.locator('.sf3-active canvas.sf3-surface')).to_be_visible()
                page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
                rects = [node.bounding_box() for node in [reader, page.locator('main.board'), page.locator('aside.side')]]
                left, board, right = rects
                assert board['width'] >= 490 and left['x']+left['width'] <= board['x']+1, rects
                assert board['x']+board['width'] <= right['x']+1 and right['x']+right['width']<=w+1, rects
                assert reader.evaluate("e=>[e,...e.querySelectorAll('section, nav')].every(n=>n.scrollWidth<=n.clientWidth+2)")
                if w == 1280:
                    overview = t('overview')
                    expect(overview).to_have_attribute('aria-expanded','false')
                    overview.click()
                    expect(overview).to_have_attribute('aria-expanded','true')
                    overview.click()
                    expect(overview).to_have_attribute('aria-expanded','false')
                snap('pin-'+str(w))
            reader.locator('[data-duty="logistics"]').click()
            # Operation Crusader has different objectives from Graziani's Offensive.
            expect(t('staff-objectives')).to_have_count(0)
            t('fold-report').click()
            expect(reader).to_be_hidden()
            expect(t('reports')).to_have_text('Reopen report')
            t('reports').click()
            expect(t('duty-report')).to_have_attribute('data-role','logistics')
            unchanged()
            t('pin-staff').click()
            expect(page.locator('dialog#command-staff:modal')).to_have_count(1)
            expect(t('duty-report')).to_have_attribute('data-role','logistics')
            t('pin-staff').click()
            reader.locator('.book').click()
            expect(t('field-book').locator('[data-page=supplies]')).to_have_attribute('aria-pressed','true')
            search = page.get_by_label('Search field report')
            search.fill('C4807')
            t('pin-field').click()
            expect(page.locator('dialog:modal')).to_have_count(1)
            expect(search).to_have_value('C4807')
            t('pin-field').click()
            expect(search).to_have_value('C4807')
            reader.locator('[data-location=C4807]').first.click()
            expect(t('reading-location')).to_contain_text('Viewing C4807')
            snap('supply')
            unchanged()
        reader.get_by_role('button',name='Forces', exact=True).click()
        expect(reader.get_by_role('button',name='Forces',exact=True)).to_have_attribute('aria-pressed','true')
        expect(t('reserve-brief')).to_have_attribute('data-side',side)
        for summary in ('forces-arrivals','forces-off-map','forces-replacements','forces-held','forces-depots'):
            expect(t(summary)).to_be_visible()
        expect(t('forces-replacements')).not_to_contain_text('No production report')
        if role in ('rear','front'):
            snap('forces')
        reader.get_by_role('button',name='Staff',exact=True).click()
        unchanged()
        if role == 'chief':
            primary.click()
            expect(reader).to_have_count(0)
            expect(t('command-room')).to_have_count(0)
            expect(t('initiative-choice')).to_have_count(0)
            accepted()
            print('PASS', case, 'initiative order', flush=True)
            return
        if role == 'front':
            primary.click()
            expect(page.locator('.sf-guide')).to_contain_text('Selected at')
            unchanged()
            expect(reader).to_be_visible()
        if case == 'front':
            # A location search inspects a stack without changing the march.
            # The first explicit tick at another hex starts a new group.
            page.set_viewport_size({'width': 1280, 'height': 720})
            go = page.get_by_placeholder('go to hex')
            stack = t('stack-panel')
            guide = page.locator('.sf-guide')
            go.fill('C4807')
            go.press('Enter')
            expect(t('reading-location')).to_contain_text('Viewing C4807')
            expect(t('reading-location')).to_contain_text('Selected at C1014')
            # The pinned Front report and the compact order guide both track the lookup.
            for group in ('staff-links','field-links'):
                signal = t(group).locator('[data-partner=logistics]')
                expect(signal).to_contain_text('C4807')
                expect(signal).to_contain_text('3333 stock')
            snap('linked-staff')
            expect(stack.locator('.hex').first).to_have_text('C4807')
            expect(stack.locator('input.tick:checked')).to_have_count(0)
            reader.get_by_role('button',name='Field report',exact=True).click()
            search.fill('C4707')
            reader.locator('[data-location=C4707]').first.click()
            expect(stack.locator('.hex').first).to_have_text('C4707')
            expect(t('reading-location')).to_contain_text('Selected at C1014')
            t('pin-field').click()
            expect(page.locator('dialog:modal')).to_have_count(1)
            page.locator('dialog:modal [data-location=C4707]').first.click()
            expect(reader).to_have_count(0)
            expect(guide).to_contain_text('Selected at C1014')
            expect(t('site-note')).to_contain_text('Viewing C4707')
            t('site-note').get_by_role('button',name='Return to C1014').click()
            expect(stack.locator('.hex').first).to_have_text('C1014')
            expect(stack.locator('input.tick:checked')).to_have_count(1)
            selected_id = stack.locator('li[data-unit]:has(input.tick:checked)').get_attribute('data-unit')
            assert selected_id
            expect(page.locator('.sf3-supply')).to_have_attribute('data-unit',selected_id)
            t('reports').click()
            unchanged()
            snap('inspection-return')
            reader.get_by_role('button',name='Field report',exact=True).click()
            reader.locator('[data-page=supplies]').click()
            reader.locator('[data-location=C4807]').first.click()
            expect(t('reading-location')).to_contain_text('Selected at C1014')
            expect(t('sf3-plan')).to_be_visible()
            t('sf3-plan').click()
            expect(page.locator('aside.side[inert]')).to_have_count(1)
            draft = page.locator('#sf3-draft')
            expect(draft).to_be_visible()
            targets = t('sf3-choice').locator('option').evaluate_all("opts=>opts.map(o=>o.value).filter(Boolean)")
            assert targets
            t('sf3-choice').select_option(targets[0])
            expect(t('sf3-confirm')).to_be_enabled()
            chosen = t('sf3-choice').input_value()
            details = draft.inner_text()
            reader.locator('[data-location=C4807]').first.click()
            search.fill('C4807')
            search.press('Enter')
            narrow=page.locator('main.board').bounding_box()['width']
            t('fold-report').click()
            expect(reader).to_be_hidden()
            assert page.locator('main.board').bounding_box()['width']>narrow+260
            expect(t('sf3-choice')).to_have_value(chosen)
            expect(t('sf3-confirm')).to_be_enabled()
            snap('map-and-preview')
            t('reports').click()
            expect(search).to_have_value('C4807')
            expect(t('sf3-choice')).to_have_value(chosen)
            expect(draft).to_have_text(details, use_inner_text=True)
            unchanged()
            t('pin-field').click()
            expect(page.locator('dialog:modal')).to_have_count(1)
            page.keyboard.press('Escape')
            expect(reader).to_have_count(0)
            expect(draft).to_be_visible()
            t('reports').click()
            expect(t('duty-issue')).to_have_count(0)
            expect(t('duty-review')).to_have_count(0)
            reader.get_by_role('button',name='Forces',exact=True).click()
            expect(t('forces-review')).to_have_count(0)
            expect(t('forces-boxes')).to_have_count(0)
            reader.get_by_role('button',name='Staff',exact=True).click()
            expect(t('sf3-choice')).to_have_value(chosen)
            expect(t('sf3-confirm')).to_be_enabled()
            assert draft.inner_text()==details
            snap('preview')
            unchanged()
            t('sf3-cancel').click()
            expect(reader).to_be_visible()
            expect(page.locator('aside.side[inert]')).to_have_count(0)
            unchanged()
            go.fill('C4807')
            go.press('Enter')
            expect(stack.locator('.hex').first).to_have_text('C4807')
            stack.locator('input.tick').first.click()
            expect(stack.locator('input.tick:checked')).to_have_count(1)
            expect(guide).to_contain_text('C4807')
            expect(guide).not_to_contain_text('Selected at C1014')
            selected_id = stack.locator('li[data-unit]:has(input.tick:checked)').get_attribute('data-unit')
            expect(page.locator('.sf3-supply')).to_have_attribute('data-unit',selected_id)
            snap('new-member')
            pick = t('stack-picker')
            pick.get_by_role('button', name='Restore ticks', exact=True).click()
            whole = stack.locator('input.tick:checked').count()
            assert whole > 2, whole
            pick.get_by_role('button', name='Clear ticks').click()
            expect(stack.locator('input.tick:checked')).to_have_count(0)
            expect(pick.get_by_role('button', name='Clear ticks')).to_be_disabled()
            stack.locator('input.tick').first.click()
            expect(stack.locator('input.tick:checked')).to_have_count(1)
            expect(page.locator('.sf3-supply')).to_have_attribute('data-unit',selected_id)
            pick.scroll_into_view_if_needed()
            snap('small-group')
            expect(page.locator('aside.side')).not_to_contain_text('not with')
            expect(t('reading-location')).to_have_count(0)
            unchanged()
            go.fill('C1014')
            go.press('Enter')
            stack.locator('li[data-unit="unit:cw:29-in-hq"] input.tick').check()
            expect(stack.locator('input.tick:checked')).to_have_count(1)
        if role == 'front':
            destination = 'B5404' if opposite else 'C0915'
            t('sf3-plan').click()
            t('sf3-choice').select_option(destination)
            expect(t('sf3-confirm')).to_be_enabled()
            unchanged()
            snap('move')
            t('sf3-confirm').click()
            accepted()
            print('PASS', case, 'move to', destination, flush=True)
            return
        order = {'logistics': 'draw-C4102', 'rear': 'airworks.water.A10', 'air': 'sector.C3814',
                 'logistics-cw': 'pipe-C3532', 'rear-cw': 'railroad.unit:cw:1-2-ff.D3714',
                 'air-cw': 'sector.C4606'}[case]
        expect(primary).to_have_attribute('data-target', 'support')
        primary.click()
        review = t('reviewing-order')
        chosen = t('support').locator('.priority [data-campaign]')
        expect(review).to_be_visible()
        expect(chosen).to_have_attribute('data-campaign', order)
        expect(chosen).to_be_focused()
        rows = t('support').locator('[data-campaign]')
        assert rows.count() <= 11
        snap('choice')
        unchanged()
        if case == 'logistics':
            # Review a water order outside the player's current truck search.
            back = review.get_by_role('button', name='Back to list')
            back.click()
            search = t('support').get_by_label('Find order or hex')
            category = t('support').get_by_label('Order type')
            category.select_option(label='Motorisation')
            search.fill('C4216')
            expect(rows.first).to_contain_text('C4216')
            def visible_ids():
                return rows.evaluate_all('rows => rows.map(row => row.dataset.campaign)')
            before = visible_ids()
            assert order not in before
            primary.click()
            expect(review).to_contain_text('outside current filters')
            expect(chosen).to_have_attribute('data-campaign', order)
            expect(chosen).to_be_focused()
            back.click()
            expect(review).to_have_count(0)
            expect(search).to_have_value('C4216')
            expect(category).to_have_value('Motorisation')
            assert visible_ids() == before
        unchanged()
        if case == 'logistics':
            primary.click()
        if case == 'rear-cw':
            projects = t('duty-report').locator('.metrics > div').filter(has_text='Projects').locator('strong')
            expect(projects).to_have_text('0')
        chosen.click()
        if role == 'air':
            mission = 'C7.pin.day.C4606' if opposite else 'A9.pin.day.C3814'
            flight = t('support').locator(f'[data-campaign="{mission}"]')
            expect(flight).to_contain_text('bomb pts')
            flight.scroll_into_view_if_needed()
            expect(flight).to_be_in_viewport(ratio=1)
            snap('mission')
            flight.click()
            order = mission
        expect(reader).to_be_visible()
        if case == 'rear':
            # Axis Rear routes this airfield order to Air, which owns the receipt.
            expect(t('duty-journal')).not_to_contain_text('Human')
            reader.locator('[data-duty="air"]').click()
            expect(t('duty-report')).to_have_attribute('data-role', 'air')
        expect(t('duty-journal')).to_contain_text('Human')
        accepted()
        if case == 'rear-cw':
            expect(projects).to_have_text('1')
            t('desk-sites').click()
            project = t('duty-report').locator('[data-site="D3714"]')
            expect(project).to_contain_text('Demolish rail')
            expect(project).to_contain_text('Under way')
            expect(project).to_contain_text('1 stage left \xb7 D3714')
            print(case, 'Projects 0 -> 1', project.inner_text(), flush=True)
            project.scroll_into_view_if_needed()
            expect(project).to_be_in_viewport(ratio=1)
            snap('project')
        print('PASS', case, order, flush=True)
    except Exception:
        print(errors, page.locator('.sf-guide').all_inner_texts()[:1], flush=True)
        snap('failure')
        raise
    finally:
        page.close()


with sync_playwright() as pw:
    expect.set_options(timeout=45000)
    browser = pw.chromium.launch(channel='chrome', headless=True, args=[
        '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    try:
        for duty in sys.argv[3:] or roles:
            assert duty in roles, duty
            trial(browser, duty)
    finally:
        browser.close()
