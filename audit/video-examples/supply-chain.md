# A shipment to Soluch

[Walkthrough at 1:14:41](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=4481s) ·
[1:32:10](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=5530s) ·
[1:42:15](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=6135s) ·
[1:58:15](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=7095s)

Run `node --test tests/video-supply-chain.mjs` with the current game build.
The convoy examples start in combined Graziani’s Offensive, seed 7. The route, port allocation and recipients are test choices. The walkthrough explains the chain and gives no historical manifest for this exercise. The test uses the published commands throughout, including an unchanged save for a smaller delivery.

## Opening balances

The two sides have separate stores before any convoy unloads. The replay uses every group 1 row under `sandfront-rules/scenarios.json`, adds the air-facility allowances and checks every resulting dump. It also checks the two Italian dummy locations and the one Commonwealth dummy.

| Side | Ammunition | Fuel | Stores | Water | On-map air facilities |
| --- | ---: | ---: | ---: | ---: | ---: |
| Axis | 3,950 | 12,400 | 3,750 | 500 | 26 |
| Commonwealth | 1,950 | 4,500 | 4,650 | 0 | 24 |

The air allowance splits into whole points over the active fields. For example Tobruk begins with a land dump of 200 ammunition, 2,000 fuel and 500 stores. The coincident air installation brings it to 246, 2,032 and 504, plus four water. The table above counts both allocations once.

Sidi Omar C3618 belongs to Egypt. The country check in the reference engine at de6548a (R/scenario.R, `air_facility_list` and `in_country`) and the supplied Graziani scenario both assign this strip to the Commonwealth. All three group 1 openings now place eight ammunition, ten fuel and two stores there. Only the opening allocation changes. Reloading an existing game uses its recorded ownership and stores.

The opening Amiriya airfield belongs at E3212. The group 1 list in §60.5 gives E2212. In reference checkout de6548a, `data-raw/map/probe_resolutions.csv` flags that disagreement with §61.33. The separate sheet E reading in `audit/round2/terrain-e.md` and the resulting `data-raw/maps/E_places.txt` put the named black dot at E3212. The reference parser reads the coordinates literally, producing E2212, E3212 and E3212 for groups 1, 2 and 3. The supplied `vendor/cna/data/map/places.json` and the correction attached to the Graziani airfield agree with the map reading. This check uses the location of the name and leaves settlement classification unchanged.

In new Graziani, Italian Campaign and full campaign starts the six-slot airfield and its nine ammunition, eleven fuel and two stores move together. No squadron starts there. Groups 2 and 3 keep their recorded airfields, with zero and six squadrons respectively. In both group 4 starts the six squadrons at E3212 have 136 ready aircraft in total. The separate E2212 dump keeps 200 ammunition, 600 fuel, 100 stores and 400 water. A saved campaign with the older E2212 airfield keeps that position and its allowance.

## Naval lift and port use

September's first B roll of 2 gives 10,000 tons. Every cargo line uses four tons per ammunition point, one eighth ton per fuel point and one ton per stores point. The sea orders become the current sailing. The three receipts each charge 24 internal units per ton after arrival.

| Port | Lane | Ammunition | Fuel | Stores | Tons | Port use |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Tobruk | 6 | 85 | 1,360 | 170 | 680 | 16,320 |
| Benghazi | 3 | 312 | 5,016 | 625 | 2,500 | 60,000 |
| Tripoli | 2 | 852 | 13,656 | 1,705 | 6,820 | 163,680 |

Three of Tobruk's five capacity levels are blocked. The remaining two accept 1,700 × 2/5 = 680 tons. Benghazi fills its entire 2,500 tons. The previous usage is visible during the next logistics window. All three budgets clear when the stage 2 harbour window opens. There is no second unloading of the stage 1 cargo.

The supplied setup description treats the first sailing as advance planning. The combined game takes the opening manifest at the first convoy window, after deployment. This replay establishes that the initial dumps are separate from those orders. It does not validate a predeployment scheduling screen.

## Truck and unit

Benghazi has 224 fuel left before landing. The ship adds 5,016. A two-truck load of 240 would have exceeded the earlier balance. T32 splits into 32 trucks staying behind and two moving with the fuel. The move to A4130 costs 6.5 movement points plus two for loading. The two trucks spend four fuel from their own tanks and retain the full cargo. In the next distribution window Soluch's artillery regiment rises from 34 to 36 fuel, the carried cargo drops from 240 to 238, and the local dump remains at 31. The order disappears once the issue is complete.

The earlier 100-gallon example concerns requisition paperwork. Under §49.11 one land point approximates 35 gallons. A separate truck branch unloads three points at Soluch, approximately 105 gallons. This illustrates a quantity that covers the request. No specific 100-gallon transfer, requisition UI, human staffing arrangement, or source lot identity is inferred.

## Opening aircraft and ground crews

The three group 1 starts compare every on-map facility, slot count and water designation with the supplied Graziani scenario. Squadron totals and refitted aircraft are checked by model, separating Malta from North Africa. The revised Sidi Omar strip holds C5, sixteen ready Blenheim Mk. I aircraft. Its ground support unit starts at the same hex.

Graziani begins with 143 Commonwealth aircraft on the map, in fifteen squadrons. The allowance in §60.42 is fourteen ground support units. With the active placement order, C15 at D3416 starts without one. All three Valentias remain there. One is ready, all three are armed and fuelled. The Italian opening uses 36 of its 39 allowed crews. This change leaves the additional crew rules for later stages in §34.82 intact. Earlier saves retain their original counters.

In stage two, the first eligible maintenance, the controlled comparison supplies D3416 equally in two copies of the campaign. Without a crew C15 retains one ready plane and spends nothing. Moving C14's crew alone to D3416 in the second copy permits maintenance by a borrowed crew. Two planes are ready after the roll. The job consumes one fuel, one water and two stores, including the basic service charge. The movement of the neighbouring crew is a fixture change.

To repeat the independent check from the game root, set `SANDFRONT_CREW_OPENING` to a new local save path and run `node --test --test-name-pattern "fourteen Commonwealth" tests/video-supply-chain.mjs`. Pass the reference checkout and that save path to `Rscript audit/video-examples/opening-crews.R`. The reference run at de6548a replays all 51 on-map squadrons in the same order. It compares every model, count, readiness and crew assignment and checks the §35.17 refusal at D3416 in a separate maintenance fixture.
