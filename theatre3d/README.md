# Sandfront in 3D

Open [Sandfront-3D.html](../Sandfront-3D.html) offline. **Combined operations** remains the main game. Pick **Full campaign** for the 111-turn game discussed in the [caption review](../audit.html), or leave Graziani’s Offensive selected for a shorter start. Choose **Play vs computer** to deploy both armies and delegate support. The examples below use seed 7 and **Play both sides** to keep both armies under manual control.

## Preview orders on the map

Graziani’s Offensive with seed 7 opens Combined operations at **Strategic air assignment**. Choose **Order · B5331** to see squadron A36 and its base. Setting it aside for strategic missions costs its land support this game turn. **Confirm order** assigns it. To leave it available instead, choose **Cancel**, then finish the phase in the orders panel. Naval convoys come later.

- During support, select a site and open **Orders** to see choices there. A gold outline marks a location referenced by an order. Some actions apply across the theatre. Choose **All orders** to see those and options elsewhere. Picking an order with one location centres the map there. Read the description before confirming.
- During movement, select a friendly stack. Check the pieces and payer in the orders panel, then choose **Preview move**. Tap a shaded destination or use the list to pin a route. Check the movement cost in CP, fuel, cohesion risk and possible interruptions. **Confirm move** uses the same route and settings as the regular controls. Reaction, rail and retreat use the same preview when available.
- **Cancel** or Escape discards a preview. The camera may stay at the place you examined. Outside the preview, clicking an empty reachable hex still moves immediately. Shift-click and Enter still plot and send a custom route. On a phone the map expands while you preview. Use Tab, the destination list and the confirmation button for keyboard control.

## Using the campaign map

The opening view looks across a continuous landscape. Drag to pan and scroll to zoom. Use **go to hex** to visit Tobruk at C4807, Siwa at C0127, or the fields north of Cairo at E2132.

- **Panorama** expands the map. Use the four-corner button on a phone. The orders panel, close-up facts and gold side bars disappear. In Miniatures, bronze represents Axis units and blue represents Commonwealth units. A flag marks an HQ. The discs show visible pieces in a stack. One disc means one piece, two discs mean 2–4, three mean 5–9 and four mean 10 or more. This describes stack size only. Choose **Show orders** or press Escape for exact labels and counts.
- **Grid** reveals the faint boundaries, which start hidden. Hover, selection, reachable positions and order previews still use the original cells. **123** controls cell numbers separately.
- **Perspective** switches between the oblique camera and an overhead projection with the original screen coordinates. The angle button cycles through 49°, 68° and 39°. Names stay upright.
- **Miniatures** switches to the original counters over the terrain. Select a stack and choose **Inspect** to rotate and zoom the displayed unit. Use the stack panel for individual pieces. Escape returns to play.
- **3D** switches to the original board for exact printed terrain and edge symbols. **Fit** shows the complete campaign with rust squares for Axis stacks and blue circles for Commonwealth stacks. At close range the original symbols return. **Front** returns to the action. Browsers without WebGL 2 retain the playable flat board.
- Use **Save** before changing local files or addresses. Both views use the same JSON format. Browsers can keep local autosaves separate by file or site.

[Panorama](world-pano.png) · [Orders](world-front.png) · [Grid](world-grid.png) · [Phone](world-phone.png) · [Phone panorama](world-phone-pano.png)

[Siwa](world-spring.png) · [Bir el Gubi](world-bir.png) · [Tobruk](world-port.png) · [Cairo](world-cairo.png) · [Delta](world-delta.png)

### Reading a formation

In **Combined operations**, the strip attached to a friendly formation’s seal shows the lowest reported level in each category. One member can lack fuel while another lacks ammunition. A question mark warns of missing information. A compact exclamation mark beside a seal means the stack has a reported problem. When a specific member is in focus, **Stack** marks alerts for the whole formation, even when that member is clear. Zoom in or select it for more detail.

Select a friendly stack to see the condition of a named ground unit or HQ. Its model and equipment follow the name on the card. The stack seal continues to summarize the whole formation. Use the arrows or open the name to choose another unit. On a keyboard use Enter to open, the arrow keys or Home and End to navigate, Enter to choose and Escape to close the list. **Unit supplies** reopens a dismissed card at the same unit. These controls leave the pieces ticked for movement unchanged.

| Symbol | Meaning |
|---|---|
| Gold jerrycan | Carried fuel compared with standard issue at current strength. An exclamation mark highlights even a small deficit. |
| Blue drop | A check in the drop and an upright drum mean no water shortage is reported. A warning and a fallen drum with a red band signal a missed issue for people or vehicles. The unit can carry zero water and still draw from shared supplies. Delivering cargo and issuing water are separate actions. |
| Copper rounds | Carried ammunition compared with standard issue. A slash indicates an empty load. Shared supplies may still support firing. |
| Shield | A check means no reported restrictions. An amber exclamation mark signals restrictions. A fractured red shield signals a reported ammunition block, breakdown or loss of combat strength. Eligibility depends on the action. |

Only fuel and ammunition have quantity gauges. The dash means no issue applies. A question mark means there is insufficient information to assess coverage. Nearby shared stocks are excluded from carried amounts. **Inspect unit** shows current restrictions beside the model. Expand **Field report** for quantities and more context. At close zoom supplies appear beside a single known unit or the named member of a stack. The number of containers is illustrative. The game withholds enemy supply information and clears the inspection when a new command report arrives.

The indicators use the local Combined operations view, including when served from the loopback server. Abstract Land games retain their existing displays. Enable **Grid** in Panorama or return to orders for movement costs.

### Reading the battle

The figure on a hex is the predominant fighting arm among every piece there, taken from the view the page already holds. The seal on the banner shows the same arm, also when a headquarters lies on top of the stack. A unit the tables give no type is read from its name. Field artillery, anti-tank, light anti-aircraft and heavy anti-aircraft guns have their own models. Engineers ride a tractor with a blade, a supply column is a canvas-topped lorry, a raiding party an open desert car.

A strip under each seal reads, left to right: three stripes in the nation's colours, strength in three steps, then letters for engaged (E), contact (C), pinned (P) and reserve (R), and any cohesion or morale below zero. Strength is the stack's current points against its full points, in steps of full, above three fifths, above three tenths and below. A headquarters has no strength of its own and is left out. A strength the game withholds leaves the steps undrawn. Select a stack to read how many pieces of each arm it holds. The strip stays on the seal in Panorama.

| On the ground | Meaning |
|---|---|
| Sandbag ring, roofed bunker, stone walls | Fortification level 1, 2 and 3 where the game records a changed level |
| Wire on pickets with a warning board and a pennant | A minefield, the pennant in its owner's colour. One design serves all, so it cannot tell a real field from a dummy |
| Scorched hull with its turret beside it | Destroyed tanks of the acting side in the hex |
| Small grey tank off the road | Broken-down vehicles |
| Awning over a pit, with a lifting frame | Temporary and major repair sites of the acting side |
| Trestles and spoil | Construction, or a cut road |
| Bent rails around a crater | A cut railway |
| Wire pen with a watch post | Prisoners held in the hex |
| Four stacks of cans, boxes, crates and drums | Fuel, ammunition, stores and water at a dump of the acting side, each in bands of none, under 50, under 500 and more |
| Lorry beside a formation or town | Trucks present. Two, two and three axles stand for under 10, under 60 and more trucks |
| One, two or three grey aircraft | Aircraft ready at a base of the acting side: under 10, under 40 and more |

A round badge of the board is hidden where one of these models stands for the same fact.

**Front** draws zones of control as dashed hexes in the colour of the army that exerts them, and a pale dashed line where the two armies face each other: across a shared hexside, or through one empty hex between them. It is a reading aid computed from the pieces on the map and has no rules effect.

Orders leave a still record on the map: an arrow for a move, a dotted one for rail, a dashed one for a retreat, a line from each firing unit to a burst on its target, a red arrow and star for an assault, a red number for points lost, a ring with a bar for a unit removed, and plates for a breakdown and an arrival. A prisoner march is drawn in sand dashes along the hexes the game reports it took, an escapees' walk the same way, a tow in brown dots and an airlift between two hexes in pale blue dashes. The newest order is drawn at full strength and the earlier orders of the same operations stage, by either side, fainter. The stage before stays until the first order of the new stage. It draws the same events the log prints, is not saved, and starts empty when a game is opened. A firer the game withholds gives a burst with no line, and a move is drawn only while the view names one of its pieces.

A gold plate over a hex names the answer it waits for: an assault to resolve, a forced retreat and its length, a zone to declare or a reaction. **Key** lists every mark. In Panorama a line at the top repeats whose decision the game waits for, the newest log entries and any weather other than normal.

**Under way** shows what the acting side has travelling from one place to another over more than one stage: Axis coastal ships at sea, convoys sailing or planned on a lane, truck shipments in transit, replacements due or sent on from one place to another, escapees due back, units between two off-map places, broken trucks towed to Tripoli, and prisoners gone off the map. Those with no destination hex are in the list only. The game reports an origin, a destination and how far along each is, and nothing between, so nothing is placed between. No line joins origin and destination. A line on the map is kept for what something else in the game can act on where it is drawn, and none of these can be met between their ends on the map: a coastal ship cannot be attacked (56.33, 58.1), a convoy is bombed on a lane that is not on the map (56.11, 56.13), and prisoners marched off the map by A2802 are out of reach until they leave play. Prisoners on the map are a pen on the hex they stand in, where guards, escape and an enemy unit entering act on them, and their march is in the record of the stage. A teal plate over the destination, and over the origin, gives progress in the game's own units. A panel lists every journey in words, also those with neither end on the map. The pipeline is drawn as a pale blue line through the hexes it is laid in. Online play hands the 3D view no report, so these additions appear in local play only.

### Air and naval resources

Choose **Air** or **Navy** under the camera tools. The buttons appear at playable 3D zoom when your side has units to report. Choose the active button again or close the card to restore the ground view. Small screens open Panorama for more map space. Use Show orders or the four-corner control to return.

Choose a name to open the roster or use the arrows to switch units. The location recentres the map. A map ribbon belongs to the displayed unit. A plus sign counts other units at that base. Choose another ribbon to focus it, or choose the active ribbon or **Inspect unit** to rotate the model and open its detailed report. These controls do not issue orders. Off-map bases and crossings are available in the roster and inspector. The roster only shows the current commander's units.

| View | What the artwork shows |
| --- | --- |
| Air | Fuel cans and ammunition racks show how many aircraft are fuelled and armed relative to squadron strength. An outlined aeroplane is idle. A solid aeroplane and blue streamers indicate assignments. The shield and signal flag show how many are ready for another order. Readiness can be zero even with fuel and ammunition. |
| Coastal shipping | Deck loads depict freight, including water, fuel, ammunition and stores. The ship gauge shows the fraction of hold capacity used. Chevrons and the stern signal show remaining movement. An anchor and bow signal show port access. Waves indicate a voyage in progress. |
| Commonwealth fleet | Turrets and AA mounts distinguish weapon ratings. Light is up to a quarter of the fleet maximum, medium is above that and below maximum, and heavy is maximum. The anchor changes to waves at sea. The shield and pennant reflect station duty and restrictions. |

Only measured values get a gauge. A question mark means an incomplete report. Representative silhouettes and load bands simplify the equipment. Ships use nearby water for display, with a dotted line back to the reported coastal hex when needed. All orders still use that hex. Fuel carried as freight has no bearing on a ship's propulsion. The game does not report a personal water balance for a pilot or a shell inventory for a warship.

**Try a live position** with Load a save. In [the A7 flight](service-assigned.json), open Air and choose A7, then compare [A7 after combat](service-air.json). In [the coastal run](service-cargo.json), open Navy and unload the ammunition at Nofilia. The hold and movement gauges fall and the port reaches its limit. In [the fleet](service-fleet.json) compare HMS Barham in Alexandria with [its station at sea](service-sea.json).

[Squadron](service-assigned-inspect.png) · [Coastal cargo](service-cargo.png) · [Warship](service-sea.png) · [Phone roster view](service-fleet-phone.png)

[Fresh formation](units-close.png) · [Two shortages](units-rations.png) · [Stack comparison](units-low-roster.png) · [Empty racks](units-depleted-inspect.png) · [Phone](units-phone.png)

### Reading the land

A pool ringed with palms marks an oasis. Look for the hoist and stone rim of a well at C4108. Jetties and beacons identify ports. Irrigation channels and cultivated strips mark the Delta, reeds indicate swamp and pale fractured ground identifies salt marsh. Look for broken wheel tracks, a solid road bed or railway sleepers as you follow a route. Gaps in the heavier road and rail textures indicate unfinished construction.

Each interior uses its own source record, place data and a repeatable layout keyed by hex ID. Models and surface patterns are shared across the map. The route layer uses the supplied connections, so roads, tracks and rails can cross any terrain. Overlapping routes fan apart between their shared endpoints for readability. For custom builds, a hex record can also specify a visual overlay such as `"modifiers":{"lake":true,"road":true,"track":true,"rail":true,"angle":0}`. Rotate in sixths of a turn with angle 0–5. These visual layers have no rules effect. No standalone lake flags appear in the supplied campaign. The water in Siwa represents its recorded oasis.

### Field atlas

Open [the interactive atlas](../Sandfront-Atlas.html) independently, or choose **Atlas** in the game. The selector covers all 152 named game positions. The 13 matched locations appear in both views. The other 139 are marked **Campaign only**. In the game, **Go to hex** moves the camera to the selected position. Use the plus and minus buttons for 1x to 4x zoom. Drag either enlarged map independently. The middle button resets the zoom.

**Grid** traces all original playable cells including Malta. **Extent** shows an approximate mainland perimeter on the geographic map. It uses the same 12-point geographic alignment as the relief, with a simplified outline, and excludes the Malta inset. It is a visual reference only. The coastal road, rail, track and river markings on the campaign map use game edges. The geographic rivers follow Natural Earth. **Save maps** exports the full displayed layers, selected location and coordinates. Select Campaign or Geography first to save only that map.

### Inspect a hex

Zoom in on the 3D board to reveal terrain and settlement details under the pointer. Move the pointer off the board to read the centre hex. Closer zoom reveals features and gold bars along marked sides. **Hex** opens all six sides of the centre hex. For a first look, jump to **C4020** at Fort Capuzzo and zoom in.

In **Compare** or **Campaign**, zoom to 4× and choose **+ Hex** for the selected town or tap any campaign cell. In Hex, tap a neighboring cell or a direction row, or enter an ID and choose **Inspect**. Try **A1233** east to **B1201** across the sheet join, **A4826** west at the map edge, and **M0506** on Malta. The minus button returns to 4× at the original town. Press **0** outside the ID field to reset. **Go to** moves the game camera only when you choose it. Saving from Hex exports the campaign map and the current inspected cell.

The terrain crop magnifies the existing campaign artwork. Direction labels use the printed terrain and reconciled sheet joins. Multiple features can share a side. A blank feature list makes no claim about traversability. The higher endpoint appears only when known. The map does not predict orders, unit presence or current supply.

[3D detail](rounds/09.board.png) · [Hex detail](rounds/09.zoom.png) · [Phone](rounds/09.phone.png)

The separate Sandfront-Rounds archive contains nine full PNG map pairs and a review gallery. Open its index.html after extraction. Each edition includes a build record, review and a snapshot of the changed source modules. The snapshots use the common base game, elevation.js and atlas-texture.js from this release. The archive records the accepted render from each round. The regular game ZIP includes smaller previews and the final full maps. Editions 08 and 09 also include standalone builds, positions, peer challenges, final recommendations and release audits in the review archive. The earlier editions have single reviews.

[Before](before-fit.png) / [Updated Fit](fit.png) / [Compare](compare.png) / [Game atlas](ingame-atlas.png) / [Phone atlas](phone-atlas.png) / [Benghazi jump](jump.png)

The campaign covers eastern Libya and northern Egypt. All 7,010 mainland-sheet cells and the 63 cells of the separate Malta sheet keep their original coordinates. The game compresses the region and places Malta in the northwest corner. Valletta's game location M0805 is classified as sea by the original board. Its geographic marker sits at the actual town. The reference map spans 13 to 34 degrees east and 28 to 37 degrees north in an equirectangular projection. Its distance bar applies at 32.5 degrees north. The two maps have different extents and scales.

### What the landscape means

Broad relief now comes from 144 Mapzen elevation tiles. A thin plate spline uses twelve mainland town pairs to sample elevations at game positions. This lets Cyrenaica rise above the coast and shows the depression inland from the Egyptian coast. The game determines which cells are land or water. Where those masks disagree, the renderer samples the nearest land elevation for a dry cell. Malta is excluded from the mainland fit. Hexside slopes and escarpments still add local detail. Visual height is exaggerated. Dunes, vegetation, buildings and field patterns are illustrative. Modern relief data does not establish the exact wartime shoreline or land use.

The [matched towns](atlas-places.json) and [input checksums](atlas-sources.json) document the alignment. Terrain Tiles was accessed on 2026-12-24 from [AWS Open Data](https://registry.opendata.aws/terrain-tiles/). Global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. Global ETOPO1 terrain data from the U.S. National Oceanic and Atmospheric Administration. European terrain produced using Copernicus data and information funded by the European Union, EU-DEM layers. See [terrain attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). Land, rivers, lakes and town coordinates are from [Natural Earth 1:10m](https://www.naturalearthdata.com/downloads/10m-physical-vectors/).

The [review notes](visual-review.md) record the design changes. Scenery continues outside the playable boundary. Only original cells and links determine legal destinations, costs, supply and combat.

The camera projects the existing interactive board over the terrain. The same projection converts drag and zoom gestures back to map coordinates. The renderer reads the visible map and unit markers and never writes orders or saves.

## Which strategy-game conventions fit?

An overhead campaign view works well for reading the front, recognizing formations, following routes and finding supply points. A change of scale carries most of the benefit. From far away, read the whole theatre. Closer in, identify towns, ports, formations and supply markers. At a selected position, inspect the stack and issue the existing orders.

| Existing concept | How the 3D view represents it | Where to check exact values |
|---|---|---|
| Units, formation HQs and stacks | A miniature represents the displayed branch, with side color, HQ tag and stack count. A figure is illustrative and has no fixed conversion to soldiers. | Switch to counters or open the stack for individual strength, cohesion and movement. |
| Stores, water, fuel and ammunition | Supply markers stay visible. Unoccupied sites can show a warehouse, vehicle or aircraft where the board already displays a matching marker. Wells, towns and ports help locate supply routes. | Use the selected hex and field report. A building conveys neither a quantity nor ownership. |
| Roads, rail, escarpments and desert | Relief follows the existing terrain and edges. Movement and reaction continue to use the original map. | Use the route preview, legal orders and movement costs. |
| Air and naval operations | The Air and Navy filters show friendly aircraft, coastal cargo and fleet duty. | Check the original mission, convoy and port panels for legal orders and losses. |
| Campaign turns | The existing weekly clock, operational stages and changing player roles remain in control. | Check the active phase and orders. Camera controls do not advance time. |

City yields, automatic faction-wide resource pooling, territorial borders inferred from units, new settlement actions and real-time battles would change the simulation. This edition introduces none of them. No additional information about hidden pieces is requested. The full campaign has the same discrepancies as the original game, detailed in [the review](../audit.html).

## Local model play

From the extracted Sandfront directory, run `node server-3d.mjs` and open [the local server](http://127.0.0.1:8765/). It serves the 3D page under the original security policy and keeps the original player endpoints. See [model play](../AGENT_PLAY.md) for configuration. The CLI and the order format are unchanged. The display reads the visible board. Agents can still work directly with structured orders without rendering.

## Rebuild and verify

The original [build notes](../BUILD.md) describe the base game. This add-on embeds Three.js 0.180.0 with its MIT license and uses esbuild 0.25.10. To regenerate the new files, start in the extracted root with Node, Python, Playwright and Chrome available.

```powershell
Set-Location theatre3d
npm.cmd ci
node build.mjs
Set-Location ..
node theatre3d/test-air-reader.mjs
node theatre3d/test-naval-reader.mjs
node theatre3d/service-examples.mjs theatre3d
python theatre3d/test-services.py
python theatre3d/test-service-controls.py
node theatre3d/test-field-state.mjs
node theatre3d/test-journeys.mjs
python theatre3d/test-field-view.py
python theatre3d/test-map-orders.py
node theatre3d/test-unit-reader.mjs
node theatre3d/test-unit-state.mjs
node theatre3d/test-unit-gear.mjs
python theatre3d/test-unit-icons.py
python theatre3d/test-units.py
python theatre3d/test-unit-controls.py
node theatre3d/test-interiors.mjs
node theatre3d/test-centres.mjs
python theatre3d/world-check.py
python theatre3d/test-modifiers.py
python theatre3d/test-landscape.py
python theatre3d/test-parity.py
python theatre3d/test-delivery.py
python theatre3d/test-atlas.py
node theatre3d/test-facts.mjs
```

The unit test replays 48 accepted orders for Graziani’s Offensive and checks two different regiments in D3701. Save your own game first. Choose **Load a save** on the start screen, select [the example position](units-example.json) and visit D3701. You can reproduce the position with `node theatre3d/unit-example.mjs position.json`. The local client observes the same view that the game passes to the interface, together with the field report of the acting side. The renderer uses a separate empty logistics ledger to calculate reference issues. No additional order is applied to the game.

The centre check samples land and sea at all 7,073 positions. The landscape test checks grid visibility, the three angles, pointer selection, drag and zoom anchoring, Fit, Front and the unchanged save. The parity test compares both cameras with the original game offline. It covers the polygons, 4,662 edge path records, ten route groups, settlements, captions, movement hit targets, reach costs, an enemy reaction, a flight line, reciprocal save loading, and 19 Combined plus six Land orders. This is a differential sample of play. The delivery test runs the served full campaign with and without WebGL. It uses an empty model configuration and verifies the status endpoint without contacting an external model.

The atlas test checks all 13 matched labels against the original SVG, visits all 51 locations, compares saves, exercises the three display modes and verifies the offline PNG download.

For an optional GIS refresh only, install NumPy, SciPy, rasterio, pyshp, shapely and requests alongside Python Playwright. Run `python theatre3d/atlas-data.py`, then `python theatre3d/atlas-rivers.py`, `python theatre3d/atlas-extent.py`, `python theatre3d/bake.py`, `python theatre3d/world-bake.py` and `python theatre3d/world-check.py` from the extracted game directory after installing the Node dependencies. The first step fetches public geographic data into a local .gis cache. The next steps prepare river paths and the mainland outline. The bake step renders the two backgrounds in Chrome with the original game as the source of the campaign geometry. The shipped data modules are already built. Playing, exporting and normal rebuilds work without a GIS download.
