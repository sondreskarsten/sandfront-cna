"""Fresh Combined starts in September 1940, seed 7. Never use on imported saves."""
import json

from playwright.sync_api import expect


def booking(page, scenario='grazianis-offensive'):
    expect(page.get_by_test_id('clock')).to_contain_text('Naval convoys')
    expect(page.locator('.sf-guide-title small')).to_have_text('Axis · Human')
    page.wait_for_function("""() =>
        JSON.parse(localStorage.getItem('cna:autosave'))?.sandfront?.queue[0]?.phase === 'convoys'""")
    game = json.loads(page.evaluate("localStorage.getItem('cna:autosave')"))
    assert game['scenario'] == scenario and game['rng']['seed'] == 7
    state = game['sandfront']
    assert state['september_opening'] is True and state['actions'] == []
    assert [(w['phase'], w['side'], w['lastSide']) for w in state['queue'][:3]] == [
        ('convoys', 'axis', True), ('air-plan', 'axis', False), ('air-plan', 'cw', True)]
    plans = state['convoys']['scheduled']
    assert [(p['turn'], p['tons'], p['sealed']) for p in plans.values()] == [
        (1, 10000, False), (2, 15000, False)]
    return len(game['log'])


def axis_air(page, scenario='grazianis-offensive'):
    # Finish the optional schedule without dispatching a convoy. No air order
    # has been issued and the same player must still own the next decision.
    ply = booking(page, scenario)
    page.get_by_test_id('support-end').click()
    expect(page.get_by_test_id('clock')).to_contain_text('Strategic air assignment')
    expect(page.locator('.sf-guide-title small')).to_have_text('Axis · Human')
    page.wait_for_function("""() =>
        JSON.parse(localStorage.getItem('cna:autosave')).sandfront.actions.length === 1""")
    state = json.loads(page.evaluate("localStorage.getItem('cna:autosave')"))['sandfront']
    assert state['actions'] == [[ply, 'axis', 'convoys', 'end']]
    assert state['convoys']['scheduled']['1']['sealed'] is True
    assert state['convoys']['scheduled']['2']['sealed'] is False
    assert state['convoys']['sailing'] == []
