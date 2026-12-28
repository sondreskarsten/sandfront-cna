# Replacement limits, open rulings and setup

The reference is [sandfront-rules 15c342c](https://github.com/sondreskarsten/sandfront-rules/tree/15c342cad04e06f800bce5d1847d7692d3af5384). The game baseline is `c32027e`. The paired checks used the rebuilt module with [the production change](../../crates/cna-support/src/pools.rs) from `4e929b7`. This is a targeted retest. It does not establish full parity or predict a new campaign score.

## Which orders changed

[R #98](https://github.com/sondreskarsten/sandfront-rules/pull/98) corrects the two-week limits on charts 20.66 and 20.78C. GT1 is the third week of September. Pairing weeks 1–2 and 3–4 therefore groups consecutive odd and even planning turns. The previous game counted the previous turn on every date. It wrongly blocked a new order when the previous half ended at its cap.

| Product | First purchase | Newly available purchase | Full half blocks | Next reset |
| --- | ---: | ---: | ---: | ---: |
| German armoured reconnaissance, 2 | GT48 | GT49 | GT50 | GT51 |
| German Pz IV F2 Special, 1 | GT82 | GT83 | GT84 | GT85 |
| Commonwealth Crusader Mk III, 6 | GT88 | GT89 | GT90 | GT91 |

[The regression](../../tests/rules-round20.mjs) failed on all three newly available orders before the correction. Afterward the production menu, issued orders and reloaded ledgers agree with those limits. Each purchase reduces unused quota by the quantity ordered. German deliveries are booked two turns ahead, Commonwealth deliveries four. The test also rejects an overbooked save while the campaign quota still has space. Earlier valid saves remain within the new limits because every pair already satisfied the stricter rolling check. No previous orders, stock or scores are rewritten.

The campaign endpoint remains different. Both sides of the comparison accept a GT107 Commonwealth 25-pounder due GT111. The R helper also accepts a GT108 order due GT112. The game ends at GT111 and rejects the later order without spending points. This is independent of the half-month correction.

## Which readings the game uses

[R #97](https://github.com/sondreskarsten/sandfront-rules/pull/97) leaves all three formal defaults unset. The R package uses A in play when no choice is supplied. The tested native paths follow A. No new switch was added.

| Point | Native and R with A | R with B |
| --- | --- | --- |
| F155, gun replacements | At E1430 a Commonwealth 25-pounder lot uncrates in one stage without a teacher. Native infantry still waits. | The guns wait without an instructor and progress with one. |
| F154, own ammunition | An Italian HQ with one 65/17 gun carries 4 rounds, enough for its costliest fire. | It carries 6, the sum of barrage and assault charges. |
| F147, Alexandria | A GT45.1 plan left unattempted still blocks a new plan at GT50.1. | A fresh plan is legal once, then immediately blocked. |

The raid test moves the clock on a saved position to isolate a missed window. It does not show that normal automatic resolution skips a raid. These tests exercise specific support calls and one Land Game order. They do not test a user interface for selecting variants.

## Deployment

[R #95](https://github.com/sondreskarsten/sandfront-rules/pull/95) changed the R setup player and placement rules. [The R check](setup.R) uses the printed map. [The game check](setup.mjs) deploys real combined games. Both use seed 7. They compare counts and listed locations, without assuming identical random streams.

* Independent Commonwealth trucks in light, medium and heavy order total 70, 275 and 60 for Short campaign, and 150, 480 and 170 for Operation Crusader. No extra Tobruk pool was counted. The R Short campaign finished with no unplaced quantities. The Crusader comparison uses R's opening quotas. This does not test the geographic distribution of those trucks.
* In The Last Chance all 14 listed Axis sites receive mines, including rough D2429, D2433 and D2533. The printed set has 11 real and 3 dummy fields. R and native setup both reach 18 real Axis fields and 10 real plus 5 dummy Commonwealth fields.
* The native commander stops at three Axis dummies when it may pass. Loading that decision and legally placing two more near Tobruk and two in the rear reaches the R player's seven. The [scenario](../../vendor/cna/data/scenarios/the-last-chance.json) makes both extra sets optional. Keep that distinction between the legal choices and the particular automatic deployment.

## Reading the inventory

[functions.csv](functions.csv) contains 1,618 runtime bindings. The 702 exports, 751 internal functions and 157 decision callbacks point to 1,610 distinct package closure sites. Eight more bindings are aliases in `sheet_makers`. [closures.csv](closures.csv) separately records 112 named local, 687 anonymous and 793 auxiliary sites. The auxiliary entries come from scripts outside R/. Data objects and imports do not count as functions. [steps.csv](steps.csv) maps 165 uses to 145 distinct action labels. Three new arrival rows reuse existing callbacks. A test mentions 828 binding names directly in call position according to the R parser. That count measures source references only.

* Compared with the previous game pin `de6548a`, 35 binding definitions changed and 46 appeared, including the eight aliases. Compared with the [first ledger](../2026-12-26-functions/README.md) at `293eaaf`, 120 changed and 81 appeared. The comparison uses parsed function definitions, excluding source location and comments. A function with unchanged text may use changed tables or callees.
* The first stage of Graziani's Offensive reached [630 bindings in Land Game](played-land.csv) and [833 in combined play](played-combined.csv) in R. The union was 884, leaving 734 unobserved. Both traces matched uninstrumented logs, units, strength, invariants and RNG. A trace includes rejected calls. It supplies no evidence that a native action or screen implements a rule.
* The current `status` column is scoped to [these paired checks](evidence.txt). Four rows have sampled agreement, eight are partial, and 1,606 have no new paired verdict. The `earlier_status` column preserves the prior ledger separately. Search by name there for its earlier evidence. A review path or panel is a lead, including for the [new names](routes.txt). The 30 log-sheet bindings lack a verified direct counterpart and have blank targets.
* Of the 81 additions or changes since `de6548a`, 73 have no new verdict, including all 30 log-sheet bindings. Filter for `sinceDe6548a != same` and empty `R_land` and `R_combined` to find the 45 changes missed by both R runs. Priority follow-ups include tow and repair eligibility, fighter reservations through interception, and variant-dependent anti-armour conversions. A separate review is needed before applying any version-specific reading.

## Reproduce from the game root

Use a rebuilt game containing the correction. Without `SANDFRONT_RULES`, Node checks recorded R outputs. With it set, both commands also verify those outputs against clean pinned source. The printed-map R setup and instrumented traces can take several minutes.

```powershell
$d = 'audit/2026-12-27-functions'
$tools = 'audit/2026-12-26-functions'
$env:RSCRIPT = (Get-Command Rscript).Source
$env:SANDFRONT_RULES = (Resolve-Path ../rules97).Path
node --test tests/rules-round20.mjs
node --test "$d/setup.mjs"
& $env:RSCRIPT --vanilla "$tools/inventory.R" $env:SANDFRONT_RULES $d
& $env:RSCRIPT --vanilla "$d/changes.R" ../rules ../rules85 $env:SANDFRONT_RULES
& $env:RSCRIPT --vanilla "$tools/playback.R" $env:SANDFRONT_RULES land $d
& $env:RSCRIPT --vanilla "$tools/playback.R" $env:SANDFRONT_RULES combined $d
python -X utf8 "$d/ledger.py"
```

The two additional R checkouts in the definition comparison are `293eaaf` and `de6548a`, in that order. The final command alone validates the saved inventory and reapplies evidence labels. Run it after both inventory and definition comparisons when rebuilding.
