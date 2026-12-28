# Named editions and actual strength

The edition probe accepts both the current and archived rules checkouts. It pins R collation to C so sorting does not depend on the host locale. Run from the repository root with SANDFRONT_RULES set to the clean R checkout and RSCRIPT set if needed.

```sh
node --test tests/edition-parity.mjs tests/rule-reference.mjs
```

## Formation update at 0311d0d

The [formation update](https://github.com/sondreskarsten/sandfront-rules/commit/0311d0d0121504ce8ebb7a83788c0328b8b4078b) changes the historical player and truck handling. The named edition check and the catalogue probe use that checkout's R functions. The 98 active flags and 64 profile hashes matched the previous revision. Both generated files matched byte for byte. Regeneration with `--write` still requires the original catalogue revision. This preserves the provenance of older saves.

The checks for [formation movement](../../tests/rules40-formation.mjs) exercise a separate question. An unchanged profile hash cannot establish that order handling stayed the same.

## Current reference at d7b9bb4

[editions.R](editions.R) checks 117 catalogue points, 98 with code effects.
The sole edition override remains F130 B for Vassal. The UI and
`combinedWithReadings` use the SPI projection below when all readings keep
their defaults. The [catalogue generator](catalogue.R) also checks the six
native overrides with every combination of the six binary axes.

| R game | Unmodified rules hash | With the six observed native overrides |
|---|---|---|
| spi-1979 | 99431f51dc252c9b768df55c5d50b086 | e3db1fdad9de0f68323d506213568030 |
| valefisk-video | 99431f51dc252c9b768df55c5d50b086 | e3db1fdad9de0f68323d506213568030 |
| vassal-2.1.0 | 904ead70cb611e6edc8ec6dad490e5a6 | 9b6731a179a983e5ec7315fd13fc1cf6 |

## Archived reference at 3a7317f

The earlier comparison used browser engine f192013 and commit
`3a7317f801a2e5466500f9679fcfa5083a1d14fc`.

[editions.R](editions.R) checks the complete resolved choices for each R game against points.csv and version_readings.csv. It checks 116 catalogue points, including 90 marked as code effects. The only edition override is F130 B for vassal-2.1.0, attributed to text-edition-2021 §11.32. Valefisk has no override. In holders.csv the video supports F130 A (claim V472, 5:33:29) and F206 B (section M of the errata). A shared key identifies shared active readings at this pin. It does not establish that every narrated choice was implemented.

| R game | Unmodified rules hash | With the six observed native overrides |
|---|---|---|
| spi-1979 | 1d6948c3cda758a82ed768febd4cc245 | 2b07ad8d746573ffcabffa9edb979fcf |
| valefisk-video | 1d6948c3cda758a82ed768febd4cc245 | 2b07ad8d746573ffcabffa9edb979fcf |
| vassal-2.1.0 | 71112c98fa3532b4f1685e28eec65f2e | 9eb014c72e799fe51820bec291c719c8 |

Only the SPI projection in this table is recorded by the legacy combined constructors. The last column uses reading-profiles-legacy.json and keeps the default train and returning-fire readings. The Vassal projection is an R comparison only. Loading an altered version label, F130 value or hash regenerates the original native reference. The [native reference](../../crates/cna-game/src/readings.rs) has no F130 switch.

## Engine measurements

[Paired tests](../../tests/edition-parity.mjs) isolate real campaign infantry, gun and tank counters with supply units on clear ground in controlled land saves. The native engine resolves the orders. R uses the corresponding strength and chart functions. Values below refer to the basic assault differential before shifts, barrage points before shifts, and phasing anti-armour fire at shift zero.

| Case | SPI and video in R | Vassal in R | Native |
|---|---:|---:|---:|
| 47/32 gun, 8 raw, roll 21, points / damage | 1 / 0 | 80 / 23 | 1 / 0 |
| 18/25-pounder, 48 raw barrage | 5 | 480 | 5 |
| Assault 12 against 5 raw | 0 | 70 | 0 |
| Assault 6 against 5 raw | 1 | 1 | 1 |
| Assault 4 against 3 raw | 1 | 1 | 0 |
| Assault 5 against 4 raw | 1 | 1 | 5 |

R/strength.R lines 179–185 multiply raw above four by ten under B and divide by ten with half-up rounding under A. [Native strength](../../crates/cna-rules/src/strength.rs) uses A. Combat callers include barrage.rs lines 112 and 140 and assault.rs lines 367, 426, 1313 and 1348. Both R readings preserve raw points when both sides have fewer than ten in close assault. Native first zeroes each side at four or below. This independent discrepancy remains under every edition. R/battle.R lines 987–988 pass the raw pair to assault_differential. These checks do not compare complete loss or retreat outcomes.

A separate run of R's seed-4 example confirms a game-level difference. In all three games the first matching shot at C3520 did zero damage. The second at C3020 used eight raw and roll 34. It did one damage in SPI and video and 25 in Vassal. To reproduce in a fresh R process with the same environment, run the following.

```r
source("audit/2026-12-26-functions/load.R")
r <- load_rules(Sys.getenv("SANDFRONT_RULES"))
for (version in r$versions()$version) {
  sim <- r$simulate_game(stages=2, seed=4, logistics=FALSE, air=FALSE, version=version)
  print(c(sim$settings$version, sim$settings$rules_hash))
  print(head(grep("raw points on .* damage", sim$game$log$text, value=TRUE), 3))
}
```
