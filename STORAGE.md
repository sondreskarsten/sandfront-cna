# Continuing a local campaign

The game saves a local position after deployment, loading a file and accepting an order. **Continue campaign** on the start screen reopens the latest committed position. Online play and the walkthrough leave the local slot untouched.

Most campaigns fit in the original `localStorage` slot named `cna:autosave`. The value is the plain JSON exported by **Save**, so older saves still work. If the browser refuses the write, the game saves the same string in IndexedDB. The database is `sandfront-autosave`, the object store is `positions` and the key is `cna:autosave`. The game preserves the JSON text verbatim, including the random number state.

During a large write the panel displays **Saving campaign…**. Wait for it to finish before closing or reloading. Writes run in order. The previous local copy stays in place until the IndexedDB transaction commits. Continue checks the local JSON first and uses IndexedDB when that slot is empty or inaccessible. A successful later save in local storage takes priority and clears the fallback.

If neither store accepts an update, the game displays **Autosave unavailable. Use Save to export your position.** The current session stays playable. **Save** downloads the current state even after an autosave failure. Use **Load** to restore the downloaded JSON. The next accepted order retries autosaving.

Browser storage is local to the browser profile and site. The standalone file and local server can have separate saves. Use **Save** before moving the file, switching browsers, clearing site data or ending a private browsing session. Simultaneous tabs share one local campaign slot. Keep a single active tab for a given campaign.

## Verification

Run `python test-storage.py` from the project root with Chrome and Python Playwright installed. The test exercises the current `Sandfront.html` with networking disabled and a temporary loopback server using `land/dist`. Rebuild both clients after UI changes using [the build instructions](BUILD.md).

The test loads a deployed game, verifies a small save byte for byte, and adds six million bytes of inert data to the campaign record to exceed the browser’s local quota. It checks two rapid orders, reload, Continue, a return to small saves, an injected IndexedDB transaction abort after a successful write request, the visible recovery warning, manual export and a later successful autosave.
