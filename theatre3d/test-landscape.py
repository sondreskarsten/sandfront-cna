"""Exercise the actual browser projection and native pointer routing offline."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(channel="chrome",headless=True)
    page=browser.new_page(viewport={"width":1380,"height":840})
    page.context.set_offline(True)
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("console",lambda m:errors.append(m.text[:280]) if m.type=="error" or "GL_INVALID" in m.text else None)
    page.goto((root/"Sandfront-3D.html").as_uri())
    control=page.get_by_test_id
    click=lambda k:control(k).click()
    saved=lambda:page.evaluate("localStorage.getItem('cna:autosave')")
    control("seed").fill("7")
    click("deploy")
    page.locator(".sf3-perspective").wait_for()
    before=saved()
    assert before
    cell=page.locator('.hexes polygon[data-hex="C4020"]')
    def centre():
        r=cell.bounding_box()
        return r["x"]+r["width"]/2,r["y"]+r["height"]/2
    def hit(x,y):
        actual=page.evaluate("([x,y])=>document.elementFromPoint(x,y)?.closest('[data-hex]')?.dataset.hex",[x,y])
        assert actual=="C4020", actual
    for angle in ["49°","68°","39°"]:
        expect(control("sf3-tilt")).to_have_text(angle)
        hit(*centre())
        click("sf3-tilt")
    expect(control("sf3-tilt")).to_have_text("49°")
    stroke=lambda:cell.evaluate("el=>getComputedStyle(el).stroke")
    assert stroke()=="none"
    click("sf3-grid")
    assert stroke()!="none"
    x,y=centre()
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(x-105,y-126,steps=4)
    page.mouse.up()
    page.wait_for_timeout(400)
    a,b=centre()
    print("Drag error",a-x+105,b-y+126)
    assert abs(a-x+105)<2 and abs(b-y+126)<2
    hit(a,b)
    page.mouse.move(a,b)
    page.mouse.wheel(0,-250)
    page.wait_for_timeout(700)
    c,d=centre()
    print("Zoom error",c-a,d-b)
    assert abs(c-a)<2 and abs(d-b)<2
    hit(c,d)
    page.mouse.click(c,d)
    expect(control("sf3-inspect")).to_be_visible()
    page.locator('g.stack.selected[data-hex="C4020"]').wait_for(state='attached')
    click("sf3-grid")
    assert stroke()=="none"
    page.get_by_role("button",name="Fit",exact=True).first.click()
    expect(page.locator("canvas.sf3-surface")).to_be_hidden()
    page.get_by_role("button",name="Front",exact=True).first.click()
    page.locator(".sf3-perspective").wait_for()
    hit(*centre())
    assert saved()==before
    assert not errors,errors
    print("PASS perspective angles, grid toggle, drag, wheel, selection, Fit, Front, unchanged save")
    browser.close()
