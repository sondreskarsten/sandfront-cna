# Ports and shore storage

Run `node --test tests/rules-parity-ports.mjs` with `SANDFRONT_RULES` pointing to [the clean R reference at c62ff7e](https://github.com/sondreskarsten/sandfront-rules/tree/c62ff7e52f1923270bcadf5a9d7b40dfd5faf295). Set `RSCRIPT` to the Rscript executable if needed. The times below identify the topics in the walkthrough. Coordinates, amounts and orders are controlled examples.

## Shipping capacity and what fits ashore

| Control | Observed result |
| --- | --- |
| 1:42:15 · §§55.13–16 | With a dump already at Mersa Matruh, shipping 250 stores from Alexandria fills the receiving port and charges both ends. Arrival does not restore space. The next operations stage does. A second delivery brings the initial one store to 501. The R check runs `ship_supplies` and leaves the actual stage-end step. |
| 1:43:37 · §§56.21–25 | In GT1 plan 100 ammo, 10 fuel and 1,000 stores for GT2 lane 2, stage 2. The Axis summary lists all three and the stage. Departure shows 1,401.25 tons. The first stage lands nothing. The next one posts the full cargo to Tripoli and records the same weight. This checks native summaries and events. Browser layout and persistent history are outside the test. |
| 1:56:42 · §§55.13, 56.34 | Ship A loads 250 ammunition at Tripoli, sails to Nofilia and unloads. These actions cost 5, 25 and 5 CP. The native port limit allows 25 ammo per stage. Two stages fill the 50-point allowance at the site. Another stage restores the port allowance but cannot create room ashore. The ship retains 200. |
| §54.13 loose stock | Without a dump, Mersa Matruh accepts 50 stores and refuses one more, even on the next stage. A coastal ship at Nofilia with fuel must keep it aboard. With a built dump the same port can accept 800 fuel in a stage. |
| §54.13 prior contents | With 40 ammo in loose storage or 2,490 at the built dump, each location can accept ten. An order prepared for ten and restored with one more already ashore can only land nine. Rejected orders leave the ship, shore, CP, port usage, messages and effects unchanged. |

The tactical and coastal tests run the native support module with shipping phases separated. The R fixture provides finite Alexandria stock to isolate the port quota. The native campaign treats Alexandria as an unlimited source. The controls compare the destination and tonnage in that case.

## Differences kept explicit

The R coastal action tries to unload the whole shipment. With no built dump at Nofilia it rejects 250 ammo under §54.13 but unloads 50 in one operation without recording inbound tonnage. Native coastal movement allows partial discharge and keeps the 100-ton port cap each stage. The 25-point action checks comparable cost and storage.

At Mersa Matruh R allows a 250-ton inbound shipment followed by a 250-ton outbound one within the same stage. Native shipping spends one shared port allowance, so the outbound trip must wait until the next stage. The tests preserve this distinction. Strategic Axis landings follow their existing separate unload path. A previously saved built dump has no provenance field to indicate how it was created and stays a dump.
