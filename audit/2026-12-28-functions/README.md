# R changes through 3a7317f and game decisions

The [R checkout](https://github.com/sondreskarsten/sandfront-rules/tree/3a7317f801a2e5466500f9679fcfa5083a1d14fc) was compared with the browser engine in game commit d87053a (#82). A second run used the calendar rebuild with unchanged JavaScript and WASM SHA256 3a58d2b63402ee3f3676d6ecaec3b1911a78f57d9f1acd21ae9db244356f1301. The #108 checks were also run separately on the Cairo build with WASM SHA256 7c084c2d80a1927993b969a2dcd24ef04388f1266eaeff63ddb0b647059865dd. Results below refer to these builds. Later integration work can change them.

## Decisions exercised

[The test](../../tests/rules-round21.mjs) uses the real game API and [a live R reference](oracle.R). Controlled saves isolate an order or phase. They do not demonstrate that every setup can be reached by normal play. R uses smaller examples, so the comparisons concern specific decisions.

| R change | Samples and measured outcome |
| --- | --- |
| #102, 8.37 | Anti-armour fire on clear ground at C3824 against tanks with fort levels 0, 1 and 2 shifted 0, −1 and −2 in both builds and R. Barrage and city exceptions remain unsampled. |
| #102, 15.53 | Three six-point battalions committed 6/6/6, 6/6/2, 4/3/3, 6/2/2 and 2/2/2. R counted a brigade for the first three and a battalion for the last two. In WASM the shifts were 7, 7, 7, 5 and 3 against five raw points. The last attack loses a further two shifts for falling below two-to-one. The two ten-point attacks isolate the two-shift shell effect. The game exposes the result, so formation size is inferred. Mixed anti-tank strength rows and F216 remain unsampled. |
| #102, 20.3 | With a loss dated 60/1 the road construction unit stayed out at 61/1 and returned at 62/1, at full strength in the game. R recorded the loss through elimination. WASM started with the loss already recorded, then issued initiative and both organisation passes. The other two counters and timing of loss detection remain unsampled. |
| #102, 32.66 | Moving the qualifying HQs on lane 2 from C2117 through C2116 to C2115 produced 21, 21 and 41 bomb points. Lane 1 and damage rolls remain unsampled. |
| #98, 20.66 | Attempting two German reconnaissance points on each turn 48–51 gave yes/no/yes/no at #82. R and the calendar rebuild both gave yes/yes/no/yes. The test requires the corrected result. No Commonwealth order or end date was sampled here. |
| #96, 44.11, 8.87, 54.12 | In Graziani both had five Malta levels. In Takali, Luqa, Safi, Hal Far, Kalafrana and Valetta order R gave 0/5/0/0/0/0 and the game 2/1/1/1/0/0. The Last Chance in R gave 6/6/6/6/3/1. The game omitted the six bases in that scenario. R recorded 15/10/26/10 flak at Tunis, Gabes, Tripoli and Tripolitania, with unlimited dump capacity in each. No corresponding AA field was set on the four game bases. This is a setup comparison. No live flak exchange or game dump limit was tested. The game also groups Tunis with Tunisia in support/map.rs. |
| #108, 19.8 | The 155th Schützen HQ took three 5 cm points on both GT74 and GT75 at #82 and in the calendar build. R refused GT74 and accepted GT75. The game used a stocked Crusader organisation decision with the clock and queued turn controlled after opening, outside the actual scenario calendar. The Cairo build matched R on both dates after restoring the same stock and replacement decision on each date. At GT57 the new eligibility check can reassign the stock and skip replacement entirely. |
| #108, 62.33 | Port Said, Kabrit, Abu Seier, Fayid, Ismailia, Deversoir and Ethiopia had maximum slots 3/9/9/9/9/9/999 in Crusader, versus R 3/9/1/1/0/0/0 under F218 A. Cairo matched R on all seven fields. Transfers and missions remain unsampled. |
| #115, 54.43 | R returned convoy schedule and convoy resolution for F206 B. At #82 the game calls rail_jobs in the convoy branch of support/orders.rs. This source observation does not establish a working Axis freight order or once-per-turn enforcement. See the separate rail investigation for game evidence. |

A separate group 2 R check used scenario_game("The Race for Tobruk", air=TRUE, strict=FALSE). All five Sunderland aircraft in the first squadron had base "Malta", although Kalafrana and Valetta both had zero active levels. R/setup-air.R line 227 explicitly uses this abstract base for flying boats. Luqa had six active levels and Takali two.

## Scope of the inventory

[changes.csv](changes.csv) compares parsed closures against #97 (15c342c) and #100 (09d4790). Of 1,684 current definitions, 66 were new and 71 changed since #97, with no removals. Since #100 the counts were 65 and 68. The four differences already present at #100 concern light trucks. Their code remained unchanged while #104 settled F152 on B. A closure comparison misses data changes and can miss the consequences of calls to changed functions. #96 and #98 predate both baselines and are represented separately above.

The list includes top-level functions and entries in random_orders, setup_orders and sheet_makers. A paired label names a directly sampled function even when the outputs differed. R only means the R function alone was called in this comparison. Unsampled includes helpers that may have run incidentally. Six functions were paired, one sampled in R alone and 130 unsampled. The review column gives a starting point in the game source.

| Review | Next game files under crates/cna-game/src or crates/cna-support/src | Remaining scope |
| --- | --- | --- |
| combat, terrain, state | combat/assault.rs, combat/terrain.rs, limits.rs, ammo.rs, rebuild.rs | #105 zero commitment before dry surrender, pinning, gun placement, losses, minefields and vehicle costs |
| air, guns | air/setup.rs, air/combat.rs, air/crews.rs, gun_points.rs | Refits, scramble, transfers, interception, anti-aircraft fire and deployment restrictions |
| orders, setup | setup.rs, placing.rs, land-orders.js at the game root | #110 abstract setup, pools and random order generators |
| replay | rng.rs and game log, tests/video-scenario-replays.mjs | 38 reenactment helpers and three dice wrappers. No equivalent script interpreter established |
| arrival, production, clock | arrival.rs, pools.rs, phases.rs, training.rs | Arrival leads, interruption, reinforcement and stage transitions |
| logistics, movement, works | rail.rs, orders.rs, works.rs, engineering.rs | Water, truck unloads, rail, projects, pin restrictions and breakdown |
| naval, convoy, special, patrol | fleet.rs, sea.rs, convoy.rs, chariot_raid.rs, patrol.rs | Port limits, shipping, raids, cargo and patrol eligibility |

## Version record

[Game issue 75](https://github.com/sondreskarsten/sandfront-cna/issues/75) predates a correction. The DEPARTURES test in crates/cna-rules/src/ruleset.rs at #82 already expects R-015 option 1. The issue maps that to F204 A. Option 2 has no mapped R reading there. F20 maps to R-001. Do not infer the rest from option numbers.

The six inst/variants CSVs at the R pin describe 116 points, including 90 marked code and 26 marked none. R/rulebook.R resolves the active choices and hashes sorted flag=choice lines with a final LF for the code subset. The base version and named variants are spi-1979, vassal-2.1.0 and valefisk-video. The issue also calls for optional JSON switches with stated defaults, the version and selections in the log, and display of departures and their sources at game start. Implementation, hash agreement, cross-version saved games and UI checks are outside this comparison.

## Reproduce

From the game root, use clean R checkouts in #97, #100 and current order. The inventory reads the local package namespace and data through the existing isolated loader. No package installation or data export is performed. Rscript and Git must be on PATH, or set RSCRIPT to the executable path for Node.

~~~sh
Rscript --vanilla audit/2026-12-28-functions/inventory.R /path/97 /path/100 /path/28
SANDFRONT_RULES=/path/28 SANDFRONT_DELTAS=1 node --test tests/rules-round21.mjs
~~~

Without SANDFRONT_RULES the tests use recorded values. SANDFRONT_DELTAS also prints the Malta and flak vectors. The integration tests now check all three exact vectors, including every facility.

## Integration after the inventory

The [combined engine](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52198789973) passed 21 checks with the live R oracle, combat and rail tests. The initial findings above describe the starting state. All four #102 examples, the #98 purchase sequence, #108 facilities and gun date, and early and late Malta and off-map flak values agreed on this build. Axis rail now has a shared naval window under F206 B, with F206 A available for the original operations timing. See [rail orders](../../tests/axis-rail.mjs), [combat checks](../2026-12-28-combat/README.md) and [the reference catalogue](../2026-12-28-versions/README.md). A sampled decision cannot establish that all callers of a function agree.
