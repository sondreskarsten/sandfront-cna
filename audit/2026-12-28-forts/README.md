# Fortifications, barrage and anti-armour fire

## Reproduce

Run `node --test tests/fort-parity.mjs` from the repository root. Set SANDFRONT_RULES to the clean supplied R checkout 3a7317f801a2e5466500f9679fcfa5083a1d14fc and optionally RSCRIPT to run [the live probe](probe.R). Without that checkout the [native tests](../../tests/fort-parity.mjs) use the same recorded results. All 13 checks passed with live R and the integrated WASM SHA256 0705a45f50ced33e0630e84d8c43779e9aa3ccb1398c5e7f0907ca09c8fafa3c.

The earlier §8.37 check in tests/rules-round21.mjs covers three clear-ground shifts against tanks. This comparison runs R fire_anti_armor and fire_barrage on printed_map and submits sealed native orders on the same hex pairs. The R probe records the arguments and results of the original chart functions by delegation. Each engine uses isolated test positions. R uses custom ratings to match the native actual points after conversion. The native game uses seed 1 and R takes the observed reading 63. These comparisons concern specific fire orders and outcomes, not an entire scenario replay.

## Terrain and city checks

The R change c1794a3 (#102) limits terrain chart footnote 12 to barrage shifts. [Native terrain handling](../../crates/cna-game/src/combat/terrain.rs) agrees in all 24 shots below. Each entry gives the signed shift and then either the damage points for one actual anti-armour point or the final pin state for four actual barrage points.

| Fire path and fortification | Anti-armour at tank | Barrage at tank | Barrage at infantry |
| --- | --- | --- | --- |
| C3823 to C3824, clear 0 | 0, 4 | 0, pin | 0, pin |
| Same, level 1 | −1, 1 | 0, pin | −1, pin |
| Same, level 2 | −2, 1 | 0, pin | −2, clear |
| C4708 to C4807, Tobruk | −3, 1 | −2, clear | −2, clear |
| E1729 to E1829, Cairo | −2, 1 | −2, clear | −2, clear |
| E3513 to E3613, Alexandria | −2, 1 | −2, clear | −2, clear |
| Cairo reduced to level 1 | −1, 1 | −1, pin | −1, pin |
| Cairo reduced to level 0 | 0, 4 | 0, pin | 0, pin |

Tobruk also takes the slope shift for anti-armour (§14.33). A separate seven-point infantry barrage rolls a pin at the same −2 shift in all four city controls. Level 3 Cairo and Alexandria ignore it. Level 2 Tobruk and Cairo reduced to 2 retain it (§25.24).

## A remaining difference under §50.12

Detailed logistics was checked separately. Each position submits two TOE points of anti-armour fire against the target hex. The native defender seals an empty assignment. R fires into an occupied hex without an explicit withholding decision. This matters to interpretation because the rules distinguish target eligibility from the choice of hex.

| Occupants and personal ammunition | R units surrendered | Native units surrendered |
| --- | --- | --- |
| Dry tank | Tank | Tank |
| Dry infantry | Infantry | None |
| Both dry | Both | Tank |
| Only tank has one round | None | None |
| Only infantry has one round | None | Tank |

R/battle.R:265–269 and 614–620 at 3a7317f checks stock across the hex, including private loads via R/logistics.R:146–153, and any prior firing. It surrenders all opposing occupants on the dry branch before checking armour presence or withholding. [Native anti-armour resolution](../../crates/cna-game/src/combat/assault.rs) checks the individual unarmed status and armour protection on the phasing shot. Neither engine’s result alone resolves the text.

The supplied data-raw/json/errata_1979.json §50.12 limits the trigger to anti-armour fire and close assault. It does not explicitly define which bystanders count as attacked. The supplied data-raw/map/sentence_map.csv §§14.11–14.13 and 14.21 limit eligible targets and protect withheld units. §14.12 directs phasing fire at a hex and return fire at assaulting armour. §14.23 allows reassignment if no armour is present. The R test in tests/testthat/test-unused-checks.R:65–77 covers a tank alone. It does not adjudicate the mixed cases. The tests preserve both measured outcomes without broadening surrender or treating an empty assignment as a ruling on withholding.

Each accepted shot costs six rounds, including surrender cases (§14.24). The native sealed order debits the shooter once, and the save and view round-trip at seal and reveal. A roadless ridge C4213 to C4313 bars the order in both engines (§14.34) and the native save stays byte-identical. On return fire the active tank retains one round after committing 14 to assault. The opposing guns pay six in open terrain. An assault down the tracked escarpment from C4020 to C4121 is exempt under chart 14.6. R refuses the direct return shot. Native accepts the sealed allocation but makes no shot or debit. These payment checks do not extend the native surrender result to dry attackers in return fire.
