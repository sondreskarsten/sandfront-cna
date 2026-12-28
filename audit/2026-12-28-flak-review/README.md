# 4:16:56 · Who chooses the first flak target?

Keep **Partial**. The firing player can prioritize or restrict fire to a
class. The same player cannot independently select the first of two
different bomber missions in that class.

The [test](../../tests/video-flak-review.mjs) opens Operation Crusader,
seed 7, in the combined game at 900af86. Two Axis squadrons send twelve
Ju 88Ds each to Tobruk. A15 bombs the port and A16 mines the harbour.
Reversing just the Axis orders reverses which group takes the first shot.
With Commonwealth bomber-only fire, the first group loses two planes
and aborts three. The second loses one and aborts one. Two attacks cost
80 ammunition. Two port-bombing squadrons instead face one attack costing
40. Low-only fire spends zero. Dividing fire with zero reserved for
fighters spends 40 against whichever raid the Axis assigned first.

In cna-support/src/air, orders.rs offers class priorities and fighter
reserves. combat.rs groups these missions separately and retains encounter
order within each class. The comparison with R fb6ee28 uses the same
aircraft types and mission pair on an example map with different guns.
R/sorties.R fire_flak accepts either group alone or both in either order
with the attacking orders fixed, consistent with 46.0#11–12 and 46.27.
This establishes a choice gap independently of F114 allocation. The test
compares order control. It makes no claim about matching dice or recreating
the filmed engagement.

Set SANDFRONT_RULES_135 to the clean R checkout and RSCRIPT to the Rscript
executable if needed. Without the checkout only the R comparison skips.

~~~sh
node --test tests/video-flak-review.mjs tests/video-air-combat.mjs
~~~
