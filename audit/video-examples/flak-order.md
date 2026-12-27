# Priority and divided anti-aircraft fire

The [4:16:56 explanation](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=15416s) permits a choice of target order. The later correction discusses dividing the AA points. These are independent decisions under §§46.0, 46.25–27 and the F114 B interpretation. The pinned reference `c62ff7e`, `R/sorties.R` lines 755–837, accepts the requested group sequence and uses the allocation in that sequence.

The incoming [implementation](https://github.com/sondreskarsten/sandfront-cna/blob/c3a0858242db56636f82b6f16faec1a2a4aaab74/crates/cna-support/src/air/combat.rs) sorted fighters first when asked, then moved them back behind the raid whenever a reserve existed. Keep raid first as the default. When fighters fire first, their share has already been deducted from the available points.

## Controlled reproductions

- [Rust probe](../../crates/cna-support/src/air/probes.rs), `peterhead_divided_flak_uses_the_selected_guns_once`. Six Bofors points face 22 Ju 88Ds and 12 Bf 109Es. A one-point fighter reserve with fighter priority fires 1 then 5. At reserves of zero or six only one attack occurs.
- [Air orders](../../tests/video-air-combat.mjs), `gun priority and a fighter reserve`. At C4029 plot 12 Ju 88Ds and optionally 12 Bf 109Es. Omit the opposing patrol to isolate the gun decision. Select `aa.plan`, `aa.site.C4029` and `aa.order.fighter`. Repeat the first two steps with `aa.split.1` and reload. Test both command sequences. With 24 ammunition both groups face fire, with 12 only fighters face fire, and with six in the full-fire case three points can fire. A lone bomber group still faces all six points when a fighter reserve exists.

The counts and fighter-first order are controls. The video does not specify a 5+1 split. The original filmed-raid checks still use the raid-first default. The commands select a class to prioritize or restrict fire to. They do not order several missions within the same class individually.

Run `cargo test -p cna-support peterhead_divided_flak` and `node --test tests/video-air-combat.mjs` with matching WebAssembly.
