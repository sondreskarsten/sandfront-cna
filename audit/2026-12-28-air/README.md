# Air maintenance, allocation and facility checks

Run from the root with the WASM built from 85d31db or its integrated successor.
Set SANDFRONT_RULES to the clean rules checkout at 3a7317f801a2e5466500f9679fcfa5083a1d14fc
and RSCRIPT to Rscript if absent from PATH. Run `node --test tests/air-delta.mjs tests/video-supply-chain.mjs`.
Without SANDFRONT_RULES the live R assertion skips. All other checks use fixed facts.
The local native run used 7ff0a735111fe84a2c593d11d51b539ede30c14d9b5a65a4ccc7545bce68ff16.

## Decisions and limits

* R/sorties.R add_planes checks Ethiopia in two steps. GT34 fails §36.53,
  GT35 allows it and Crusader fails §62.33 under F218 A. B accepts it.
  Native validation rejects a missing field and accepts the open field.
  The deployed Crusader check separately confirms the field is absent and C1
  can receive orders. These are facility and record checks. They do not
  exercise an equivalent of arbitrary R plane insertion or a flight to Ethiopia.
* §35.14 specifies stage fuel and water, turn stores and no repairs without
  upkeep. R/sorties.R supply_sgsus narrows this to active on-map counters.
  R/air.R sgsu_upkeep and R/logistics.R lines 745–747 place stores in
  stage 1. No later collection of missed stores appears in this sequence.
  R/sequence.R enter_step charges again at strategic maintenance only under
  F162 B. Stage marks expire at stage end. Native follows A for counted crews,
  retaining the existing opening maintenance skip and legacy uncounted behavior.
  No alternate ruling was enabled.
* R advances directly into each maintenance step to isolate the bill from
  evaporation. With logistics, fuel/water/stores deltas are 1/1/1, 1/1/0,
  1/1/0 and 0/0/0 for the four windows. Aircraft repair adds one store.
  Entering stage 2 directly with a repair therefore costs 1/1/1 compared
  with 1/1/2 at stage 1. An incomplete issue costs zero. A dry crew leaves
  five of six repaired while independent fuel and ammunition reach six.
  Native CAP verifies the strategic repair and fuel bill even after a missed
  third-stage issue. Older native code billed during refit, skipped dormant
  or absent squadrons and could withhold fuel and ammunition too.
* A native counter must be linked to a non-prize squadron, including a
  zero-plane squadron. A shared counter pays once. A missing or boxed counter
  pays nothing. Unlinked orphan pieces have no native upkeep owner. The
  §35.15 native control checks supply from another crew's truck at the field.
  R checks stock at its own holder. Cross-truck parity is unproven.
  R with logistics disabled repairs under abstract supply. A missing native
  ledger remains dry. These configurations have different meanings.
* The German extra crew threshold is 11 aircraft after the first counter.
  Both systems capture six local planes usable next turn after overrun and
  allow replacement in GT60 after loss in GT58. Native checks distant
  aircraft survive, and uses that surviving squadron for the replacement
  prompt. R tests the loss and replacement directly.

## Deployed borrowed crew control

In Graziani stage 2 moving C14's counter from D3516 to D3416 enables C15
to repair. The old charge of two stores becomes one. The same initial die
stream on wasm23full and 85d31db gives different draws after earlier
maintenance. Without and with C14, the old runs consumed 18 and 19 draws,
the new runs 14 and 15, measured by matching the next five campaign dice.
C15's last die thus moves from 5 to 3. The borrowed modifier gives 6 and 4,
or 40% and 60% of two pending, rounding up to one and two repairs.
Both die outcomes are tested independently against R refit_squadron.
No archived choices, fixtures or historical hashes changed.
