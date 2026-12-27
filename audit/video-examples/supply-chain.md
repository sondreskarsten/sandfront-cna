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

Amiriya remains disputed. The active group 1 schedule and the reference facility list use E2212. The gazetteer, vendor Graziani record and later scenario lists use E3212. The Sidi Omar change leaves that separate choice untouched.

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
