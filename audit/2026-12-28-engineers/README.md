# Construction at a held site

The supplied R change [#134](https://github.com/sondreskarsten/sandfront-rules/pull/134) is commit `2fd1012`. The measured checkout also includes #135 and is pinned at `fb6ee2800846183cc8c0ea66e2fec4f9807ddc3c`. Run `node --test tests/rules-round28-engineers.mjs` from the root. Set `SANDFRONT_RULES_135` to that clean checkout and optionally `RSCRIPT` to the executable to regenerate and compare [oracle.json](oracle.json) with [oracle.R](oracle.R).

## Scope and evidence

The R fixture uses Commonwealth infantry at C2002 on the example map. The combined game uses deployed seed 7 counters repositioned to isolate construction at C3426 and C3427. These are controlled phase and supply edits. Each native result comes from the normal campaign or build order. A missing offer is also challenged with the direct command. The suite checks refusals leave the save untouched and successful orders survive reload.

| Gate | R reading | Native observation |
| --- | --- | --- |
| Friendly builder inside enemy control | `R/construction.R` 405 and `R/logistics.R` 433 use the unmodified zone. §10.26 permits movement relief only. | A declared hostile zone blocks real and dummy dumps, a minefield and a landing strip with the same builders present. Each succeeds outside control. Native minefield refusal cites §24.35 and R cites §24.36. |
| Crew and cost | `build_dump` requires one strength point. The second builder spends 3 CP for a real dump and the first can spend 2 on a dummy. | Both kinds refuse zero TOE. A parked truck or loose stores can pay 10 stores for a real dump. A dummy consumes none. |
| Dummy limit | `dummy_dump_ok` counts distinct sites, excluding carried stores. One dummy requires two real dumps, a second requires four. | Both sides use their own sites. Loose stock at a field site adds no slot. The other side's two real sites alone give no allowance. |

[Construction chart](../../vendor/cna/data/tables/construction.json), §24.17, scan p103, specifies any unit with one TOE, three CP and ten stores for a real dump, two CP for a fake and a maximum ratio of 0.5. These costs use the chart under R-018. F219 A is an inference in the supplied `data-raw/rulings.R` because enemy dummies may be secret (§§54.12, 27.55). The R-only alternative B allows a dummy with two enemy sites. Native play keeps A and does not expose a count across sides.

## Observed correction

In the earlier module `ca9e3b06`, a 1 Saharan/Libyan battalion with two CP remaining masked 1 Sahariano Camel Battalion with ten CP remaining in the same stack. The menu selected the first possible dummy builder and tested only that unit for a real dump. With ten stores on a parked truck the only project offered was the dummy. With ten loose stores there was no project. The R test uses a local stock of ten stores and accepts a named second builder for three CP, even at one strength point. The truck check separately exercises native payment.

The revised selection in `crates/cna-support/src/orders.rs` searches separately for each cost, retaining stack order, construction locks and the original order IDs. No extra stock, project, or save field is introduced. Native offers still stay within the existing CPA budget. R also allows the tired first builder to spend three through its disorganisation and cohesion checks (`R/movement.R` 719). This comparison does not claim parity for over-CPA work, all project types, undeclared zones, city reconstruction or all map terrain.

## Verification

Module `5fd4c294` passed the six native checks, the live R comparison, and all four existing tests in `tests/campaign-stop-work.mjs` and `test-map-works.mjs`. The previously saved C3426 position loaded byte-for-byte, offered the second battalion as builder and reloaded after payment.

Across the twelve gzip openings in `audit/2026-12-26-play/openings`, all 4,335 piece records had integer TOE. The native campaign stores `u32` strength (`crates/cna-game/src/piece.rs` 232), even though the support view reads a floating-point number. Both builds rejected an edited strength of 0.5 on load. The one-point threshold therefore retains all positive strengths in native campaign saves.

A separate before/after check loaded each opening in filename order. For `grazianis-offensive.json.gz` it also played the opening through training as in `checkGrazianiDemolition` in `tests/rules-parity-dumps.mjs`. The resulting logistics menu had seven dump projects on each build. Concatenating each loaded game's view then save, including the extra logistics view and save immediately after that opening, produced the same SHA-256 on both modules, `8a4f1b68ba881bc62776415c12394d66c1ae6b6e8397c078b3f6678ae4b65d28`.
