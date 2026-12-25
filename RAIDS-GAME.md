# Desert raids

During movement, a Long Range Desert Group (LRDG) or Sonderkommando Almasy patrol can raid a target in its hex. A supply dump can also be one hex away. Choose a raid before spending the patrol’s last movement points. A raid reveals the patrol. A survivor can keep moving if it has enough command points (CP).

A model controller reads the current view’s `raids` list, picks a listed `id` and submits `{"raid":"<id>"}` as a land order. Each item identifies the patrol and target hex. Refresh the view after each action. The controller checks the active side, pending decisions, movement eligibility and CP before accepting an order.

## Patrol targets

| Target | Cost | Outcome |
| --- | ---: | --- |
| Pipeline | 5 CP | On 1–4 the pipe breaks. A cut along a railway interrupts water service and leaves the track intact. One attempt per patrol per operations stage. |
| Airfield | 5 CP | On 1–2 the field loses one level. Landing strips are immune. One attempt per field per game-turn. |
| Grounded aircraft | 5 CP | On 1–2 destroy 10%, rounded up. Choose the first aircraft model to hit. If that type runs out, losses continue through other squadrons. On 6 the patrol is lost. Flying boats are immune. |
| Airfield and aircraft | 10 CP | Roll for the runway first, then the grounded aircraft. Both attempts count toward their separate limits. |
| Supply dump | 5 CP | If guarded, first beat the guards’ raw defence with two dice or lose the patrol. A subsequent 6 also loses the patrol if guards are present. A survivor identifies a dummy or real dump. On 1–2 destroy 10% of each supply type, rounded up. |
| Unescorted trucks | 5 CP | On 1–2 destroy one truck point, its share of fuel and its cargo. The defender’s standing loss preference protects a truck class. Choose a load from the exposed class. |

Major cities exclude desert patrol raids. A combat guard blocks every patrol target except a dump. Each patrol can attempt a given raid once per hex per operations stage. Convoy truck groups in the same hex are treated as one convoy. Stock in transit, attached carriers and abandoned trucks are excluded.

## Special Air Service

The SAS Brigade can enter an unguarded Axis air facility and raid the aircraft for 3 CP. Resolve guards through regular combat first. The brigade rolls once on table 27.93. Apply the percentage to each model across all its squadrons, rounding fractions up. One raid is allowed per month, with at least six operations stages between raids. A lone SAS incursion leaves the facility available for sabotage. If the brigade stays through the next air phase the usual occupation check applies.

## Scope and interpretations

- The supplied §27.55 requires a higher roll than the guard strength. Table 27.91 allows a tie. This implementation follows §27.55. The §27.52 addendum allows the rail water cut.
- Only on-map convoy attacks during the patrol’s own movement segment are available. Production drafts unload on arrival and are unavailable as convoy raid targets. Interception during the enemy convoy phase, the replacement-passenger die modifier and separate cargo selection within one mixed truck group are omitted.
- The native land engine handles patrol formation, hidden movement, spotting and the raid on Rommel. These orders cover SAS sabotage at the unit’s current location. They do not add a hidden joint SAS and LRDG move or a sea landing. The SAS needs no stores or water for three operations stages after it is brought by air, counting the stage it lands in (§27.84).
- For the raid on Rommel a patrol next to him first pays to enter his hex, where it may be spotted, and then raids (§27.41, §27.62).

Run `node --test test-raids-game.mjs` to exercise both sides, target restrictions, aircraft losses, dummy dumps, CP charges, repeat limits and save loading. The combined test places a controlled dump under the starting LRDG patrol at Jalo in Rommel’s Arrival.

