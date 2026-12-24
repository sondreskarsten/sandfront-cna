"""Autosave regression. Run against a freshly built Sandfront.html and land/dist."""
import json
import os
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
LOCAL = "localStorage.getItem('cna:autosave')"
DATABASE = """async () => {
  const open = indexedDB.open('sandfront-autosave',1);
  return await new Promise((resolve,reject) => {
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = db.transaction('positions').objectStore('positions').get('cna:autosave');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result || null);
      db.close();
    };
  });
}"""


def check(browser, url, offline):
    context = browser.new_context(viewport={"width": 1380, "height": 840})
    context.set_offline(offline)
    page = context.new_page()
    page.set_default_timeout(30000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)
    click = lambda k: page.get_by_test_id(k).click()
    panel = page.get_by_test_id("game-panel")
    warning = page.get_by_test_id("autosave-warning")
    pending = page.get_by_test_id("autosave-pending")
    mode = "offline" if offline else "served"

    def load(raw):
        panel.locator("input[type=file]").set_input_files(
            {"name": "campaign.json", "mimeType": "application/json", "buffer": raw.encode()}
        )

    def download():
        with page.expect_download() as event:
            click("save")
        return event.value.path().read_text(encoding="utf-8")

    def stored_actions(count):
        page.wait_for_function(
            "async n => {const raw=await (" + DATABASE + ")();"
            "return !!raw && JSON.parse(raw).sandfront.actions.length===n;}", arg=count
        )
        pending.wait_for(state="detached")
        assert not warning.count()

    try:
        page.get_by_test_id("seed").fill("7")
        click("deploy")
        page.get_by_test_id("support").wait_for()
        small = page.evaluate(LOCAL)
        assert json.loads(small)["combined"]
        assert small == download(), "localStorage must contain the original engine JSON"
        page.reload()
        click("continue")
        panel.wait_for()
        assert download() == small

        # Keep the real game, RNG and order history intact. Inert extra data
        # in the campaign record takes this fixture over Chrome's 5 MiB limit.
        large = small.replace('"sandfront":{', '"sandfront":{"sizeFixture":"' + "z" * 6_000_000 + '",', 1)
        assert len(large) > 6_000_000
        load(large)
        before = len(json.loads(small)["sandfront"]["actions"])
        stored_actions(before)
        assert page.evaluate(LOCAL) is None
        click("staff-pick")
        click("staff-pick")
        stored_actions(before + 2)
        latest = download()
        assert len(latest) > 6_000_000
        assert page.evaluate(DATABASE) == latest
        page.reload()
        click("continue")
        panel.wait_for()
        stored_actions(before + 2)
        assert download() == latest, "Continue must load the latest IndexedDB order"

        # A newer small save takes priority. The large backup is retired.
        load(small)
        page.wait_for_function("raw => " + LOCAL + "===raw", arg=small)
        page.wait_for_function("async () => !(await (" + DATABASE + ")())")
        page.reload()
        click("continue")
        panel.wait_for()
        assert download() == small

        # Reject localStorage then abort an IDB write after put. A premature
        # 'saved' on request success would wrongly erase the last good position.
        page.evaluate("""() => {
          const write = Storage.prototype.setItem;
          Storage.prototype.setItem = function (k, v) {
            if (k === 'cna:autosave') throw new DOMException('full','QuotaExceededError');
            return write.call(this,k,v);
          };
          const put = IDBObjectStore.prototype.put;
          window.allowWrites = () => { IDBObjectStore.prototype.put = put; };
          IDBObjectStore.prototype.put = function (...args) {
            const request = put.apply(this,args);
            if (this.name === 'positions') {
              request.addEventListener('success', () => this.transaction.abort(), {once:true});
            }
            return request;
          };
        }""")
        click("staff-pick")
        warning.wait_for()
        assert "Use Save" in warning.inner_text()
        assert page.evaluate(LOCAL) == small
        assert "Autosaved" not in panel.inner_text()
        assert len(json.loads(download())["sandfront"]["actions"]) == before + 1
        if os.environ.get("SANDFRONT_CAPTURE_STORAGE"):
            page.screenshot(path=str(Path(tempfile.gettempdir()) / f"Sandfront-storage-{mode}.png"))

        # A later successful fallback must clear the warning and replace the
        # old local save. On reload the quota override goes away.
        page.evaluate("window.allowWrites()")
        click("staff-pick")
        stored_actions(before + 2)
        assert page.evaluate(LOCAL) is None
        recovered = download()
        page.reload()
        click("continue")
        panel.wait_for()
        assert download() == recovered == page.evaluate(LOCAL)
        assert not errors, errors
        print("PASS", mode, "plain JSON, oversized fallback, rapid orders, Continue, rollback, export and recovery", flush=True)
    finally:
        context.close()


if __name__ == "__main__":
    launch = ("import {gameServer} from './server.mjs'; const s=gameServer();"
              "s.listen(0,'127.0.0.1',()=>console.log(s.address().port))")
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("SANDFRONT_")}
    server = subprocess.Popen(["node", "--input-type=module", "-e", launch], cwd=ROOT,
                              env=env, stdout=subprocess.PIPE, text=True)
    try:
        url = "http://127.0.0.1:" + server.stdout.readline().strip() + "/"
        with sync_playwright() as play:
            browser = play.chromium.launch(channel="chrome", headless=True)
            check(browser, (ROOT / "Sandfront.html").as_uri(), True)
            check(browser, url, False)
            browser.close()
    finally:
        server.terminate()
        server.wait()
