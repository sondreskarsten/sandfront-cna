# R #128, #129 and #133 movement and flak checks

Pinned checkout fb6ee2800846183cc8c0ea66e2fec4f9807ddc3c. From the game root, set
SANDFRONT_RULES_135 to that clean checkout and RSCRIPT to Rscript if needed.

~~~sh
node --test tests/rules-round28-air.mjs tests/rules-round28-motion.mjs tests/video-raiders.mjs tests/video-air-pins.mjs
~~~

The two R comparisons skip without the checkout. The native tests use the
same recorded expectations either way. All 18 passed with live R on the
integrated WASM 9417e827c9ecaeeb20ab5f8cf1ddb2048cc59d78f74c46c806e1ba528f3bd39e.
Before 884b744 the 50 CP march refusal and the raid at 41 CP spent both
failed the corrected section assertion. The orders were already refused.
The supplied sentences identify the limit in 27.37#1. Section 27.38#1
concerns fuel and breakdown. Only the citation changed.

* F150 has no selected default in inst/variants/points.csv. R plays A.
  Against six heavy flak points of strength (18 AA), a roll of 66 downs
  two of twelve strafing Hurricanes. With a single grade-four pilot, R
  fire_flak recorded him down in 8 of 40 trials at seed 1 and in none
  with F150 B. Native sector and strafe orders use reading A. The pilot
  was hit in 22 of all 132 ordered draws, exactly 2/12. The native test
  fixes subsequent recovery dice at six. It compares selection, not RNG
  streams. There is no native owner-choice switch for B.
* Under 10.29 a lone HQ cannot enter a vacant enemy-controlled hex. With
  attached combat units the destination appears and movement succeeds.
  This tests legal_moves and move_unit against reachable and apply. It
  does not compare reenactment script priorities.
* A formed LRDG patrol moving under ordinary orders passes watched steps
  on 4 and 3 and is eliminated on 6, including on a second watched step.
  R refuses a missing die under 27.43. Native draws internally. Both
  refuse ordinary entry into enemy armour and a direct vehicle descent
  from C3425 to C3526. Native cites 8.1x and 8.4x respectively where R
  uses 27.42 and 27.32. The longer native path to C3526 succeeds.
* Both allow an air-pinned short march in clear territory and refuse
  entry into an enemy zone (native 41.9, R 41.91). R also refuses a
  manually barrage-pinned unit under 12.44. A synthetic native movement
  save with combat.pinned set allowed movement. Native clears that
  combat state at reserve release (combat/segment.rs), so this probe
  establishes no legal route to that state. No movement change proposed.

The R examples use the example map except for the printed cliff. The
native tests isolate deployed counters and controlled rolls, including
a declared enemy zone and a recorded air pin. These are focused order
comparisons. They do not exhaust the later refusal tests, reaction,
supply, or commando exceptions.
