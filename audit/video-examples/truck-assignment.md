# Assigning first-line trucks

The [2:58:00 example](https://www.youtube.com/watch?v=1FnyNfSdzEE&t=10680s) includes redistributing trucks during reorganisation. The supplied §§8.97 and 53.11 require a recipient in the same hex. The reference implementation at `c62ff7e`, `R/movement.R` lines 1387–1424, takes a selected unit and convoy.

In the Combined Graziani opening with seed 9, T30 has ten light trucks and 76 fuel at C4707. There are thirteen friendly combat units or HQs there. Before the change, only `attach-T30` was offered. It assigned the trucks to 141st Infantry Regt HQ. No assignment could select the 142nd at the same position.

[The two checks](../../tests/video-truck-assignment.mjs) use the deployed opening without save edits. The first preserves the original T29–T43 command order and the original T30 recipient. The second checks every same-hex recipient, chooses `attach-T30-unit:it:142nd-infantry-regt-hq`, reloads and refuses immediate detachment. Commands for an enemy or distant recipient must leave the game unchanged.

The assignment moves the whole parked truck group. Existing rules for partial transport of personnel, cargo, previous actions and truck movement still apply.
