# 4:16:56 · Choosing which bomber mission the guns engage first

The firing player can now rank missions at an AA site without knowing
the opponent's flight orders. Open the gun position in the air assignment
menu, select **Set bomber mission priority**, then add missions in order.
The list applies immediately. By default other bomber missions follow in
encounter order. **Fire only at listed bomber missions** withholds fire
even against a lone unlisted mission. It does not restrict fighters or
low-flying groups. Existing class and fighter reserve controls still apply.

This is a sealed standing order for the current air window. The choices
are the same with or without incoming raids. No additional decision
interrupts automatic play. Without a mission list the previous grouping,
dice sequence and fire orders remain unchanged. With a list the guns group
bomb aims together and distinguish harbour mining, reconnaissance, transport
and airdrops. A diving bomber on a bombing run stays in the low group.
Transfers are exempt under this grouping. Day and night resolve separately.

## Reproduction

Set SANDFRONT_RULES_135 to clean R fb6ee28 and RSCRIPT to the Rscript
executable if needed. Without that checkout only the R comparison skips.

~~~sh
node --test tests/video-flak-review.mjs tests/video-air-combat.mjs
~~~

For a desktop check, run `node tests/video-flak-review.mjs --fixtures DIR`.
Open `DIR/flak.json` at the Commonwealth air window. Select C4807 in
the gun menu, pick harbour mining first and finish the window. The mining
raid now takes the first shot. Reloading the same opening and finishing
without assigning priority puts port bombing first.

The [test](../../tests/video-flak-review.mjs) opens Operation Crusader,
seed 7. At Tobruk, A15 bombs the port and A16 mines the harbour with
twelve Ju 88Ds each. Before the change (900af86), only reversing the
Axis assignment order reversed the first shot. With the same incoming
orders the Commonwealth can now choose either group, or both in either
order, as in R fire_flak (46.0#11–12, 46.27). The R example uses a
different map and gun strength to compare group selection. It does not
compare dice or reproduce the filmed engagement.

In this position each engagement costs 40 ammunition. A second bombing
aim joins the first for one bill. Suppression reduces the 26 AA to 23.
A five-point fighter reserve leaves 21 for the first raid. Withholding
that raid does not increase the fighter allocation. The tests also check
editing across reload, per-site reset, sealed menus and the original
automatic single-target response.
