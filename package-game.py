"""Build, unpack and smoke-test a portable Sandfront release with no installed npm dependencies."""
from pathlib import Path
import json
import os
import subprocess
import tempfile
import zipfile

root = Path(__file__).resolve().parent
dist = root/'target'/'distribution'
dist.mkdir(parents=True,exist_ok=True)
top = """
build-engine.ps1 Cargo.toml Cargo.lock crates/LICENSE NOT_SIMULATED.md vendor/cna/REVISION
RUST-INTEGRATION.md verify-rust.mjs tests/combined.mjs
COMBINED.md AIR-GAME.md CONVOY-GAME.md PRODUCTION-GAME.md LOGISTICS-GAME.md
campaign.js campaign-soak.mjs works-game.js WORKS-GAME.md raids-game.js RAIDS-GAME.md test-raids-game.mjs STORAGE.md test-storage.py test-operations.mjs test-accounting.mjs air-game.js convoy-game.js production-game.js logistics-game.js land/combined.patch
test-campaign.mjs test-air-game.mjs test-convoy-game.mjs test-production-game.mjs test-logistics-game.mjs
AGENT_PLAY.md BUILD.md CLASSIC.md CLASSIC-AGENTS.md LAND-COVERAGE.md README.md
Sandfront.html index.html classic.html gazala.png favicon.svg
advisor.js art.js balance.mjs build-data.mjs bundle.mjs cli.mjs engine.js fonts.css history.js
land-batch.js land-orders.js land-runtime.mjs land-soak.mjs land.css land.mjs
rules.js server.mjs sim-data.js sim-library.css sim-library.js style.css terrain.js theatre.css theatre.js ui.js
package-game.py test-bridge.mjs test-browser.py test-engine.mjs test-land-bridge.mjs test-land.mjs
test-library.mjs test-orders.mjs test-simulation.py test-finish.py examples/llm-match.json
examples/campaign-game-7-last-order.json examples/campaign-game-7.json examples/first-run.jsonl examples/finish-run.jsonl
land/calendar.patch land/victory.patch land/italian.patch land/index.html
land/LICENSE land/LICENSE-DATA land/NOT_SIMULATED.md land/THIRD-PARTY.txt
land/package-lock.json land/package.json land/svelte.config.js land/tsconfig.app.json
land/tsconfig.json land/tsconfig.node.json land/vite.config.ts land/fixtures/graziani-victory.json
land/dist/cna_web_bg.wasm land/dist/index.css land/dist/land.js
""".split()
files = {root / n for n in top}
for pattern in ('theatre3d/service-*.json','crates/**/*.rs','crates/*/Cargo.toml','vendor/cna/rulings/*.md',
                'tests/games/*','web/tests/fixtures/*','fonts/*.woff2','fonts/*-LICENSE.txt','sandfront-rules/*.json',
                'vendor/cna/data/**/*.json','land/src/*.svelte','land/src/*.css',
                'land/src/*.ts','land/src/pkg/cna_web*'):
    files.update(root.glob(pattern))
assert len(list(root.glob('sandfront-rules/*.json'))) == 20
assert (root/'land/dist/cna_web_bg.wasm').read_bytes() == (root/'land/src/pkg/cna_web_bg.wasm').read_bytes()
with tempfile.TemporaryDirectory(dir=root) as work:
    archive = Path(work)/'Sandfront.zip'
    target = Path(work)/'Sandfront'
    with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for f in sorted(files):
            assert f.is_file() and f.resolve().is_relative_to(root)
            z.write(f, 'Sandfront/'+f.relative_to(root).as_posix())
    with zipfile.ZipFile(archive) as z:
        assert z.testzip() is None
        z.extractall(work)
    subprocess.run(['node','bundle.mjs'], cwd=target, check=True)
    assert (root/'Sandfront.html').read_bytes() == (target/'Sandfront.html').read_bytes()
    def cli(*args):
        return json.loads(subprocess.check_output(['node','land.mjs',*args],cwd=target))
    assert len(cli('list')['scenarios'])==9
    opening=cli('new','combined.json','grazianis-offensive','7')
    assert opening['rules']=='combined' and opening['phase']=='convoys'
    assert cli('report','combined.json','supplies','Tobruk')['rows'][0]['hex']=='C4807'
    assert cli('options','combined.json','Tripoli')['count']>0
    answer=json.dumps(dict(side=opening['side'],ply=opening['ply'],ids=[opening['recommended']]))
    assert cli('play','combined.json',answer)['ply']==opening['ply']+1
    assert cli('new','smoke.json','grazianis-offensive','7','--land')['ply']==56
    assert cli('play','smoke.json','{"side":"axis","ply":56,"ids":["first-axis"]}')['ply']==57
    if os.environ.get('CHECK_RELEASE_BROWSER') == '1':
        subprocess.run(['python','test-simulation.py'],cwd=target,check=True)
        subprocess.run(['python','test-finish.py'],cwd=target,check=True)
    print('Verified',len(files),'files,',archive.stat().st_size,'bytes, identical offline rebuild and working CLI')
    archive.replace(dist/'Sandfront.zip')
