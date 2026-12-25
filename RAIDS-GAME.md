# Desert raids

During movement, a Long Range Desert Group (LRDG) or Sonderkommando Almasy patrol can raid a target in its hex. A supply dump can also be one hex away: the patrol pays to enter that hex and may be spotted there before it raids (§§27.41, 27.42). Choose a raid before spending the patrol’s last movement points. A raid reveals the patrol. A survivor can keep moving if it has enough command points (CP).

A model controller reads the current view’s `raids` list, picks a listed `id` and submits `{"raid":"<id>"}` as a land order. Each item identifies the patrol and target hex. Refresh the view after each action. The controller checks the active side, pending decisions, movement eligibility and CP before accepting an order.

## Patrol targets

| Target | Cost | Outcome |
| --- | ---: | --- |
| Pipeline | 5 CP | On 1–4 the pipe breaks. A cut along a railway interrupts water service and leaves the track intact. One attempt per patrol per operations stage. |
| Airfield | 5 CP | On 1–2 the field loses one level, never its last (chart 24.18). Landing strips are immune. One attempt per field per game-turn. |
| Grounded aircraft | 5 CP | On 1–2 destroy 10%, rounded up. Choose the first aircraft model to hit. If that type runs out, losses continue through other squadrons. On 6 the patrol is lost. Flying boats are immune. |
| Airfield and aircraft | 10 CP | Roll for the runway first, then the grounded aircraft. Both attempts count toward their separate limits. |
| Supply dump | 5 CP | If guarded, first roll the guards’ raw defence or more with two dice or lose the patrol. A subsequent 6 also loses the patrol if guards are present. A survivor identifies a dummy or real dump. On 1–2 destroy 10% of each supply type, rounded up. |
| Unescorted trucks | 5 CP | On 1–2 destroy one truck point, its share of fuel and its cargo. The defender’s standing loss preference protects a truck class. Choose a load from the exposed class. |

| Convoy on its way | 5 CP | A patrol can lie in wait instead (§27.59). In the enemy’s truck convoy phase it halts the first unescorted convoy that passes within 4 CP of it, enters that hex, may be spotted, and raids on 1–2. The convoy pays 5 CP and stops there with the rest of its load. The patrol goes back if it has the CP. |

Major cities exclude desert patrol raids. A combat guard blocks every patrol target except a dump. Each patrol can attempt a given raid once per hex per operations stage. Convoy truck groups in the same hex are treated as one convoy. Stock in transit, attached carriers and abandoned trucks are excluded.

## Weekly supplies

Each game-turn a patrol draws 1 ammunition and 2 fuel points from a friendly dump in its hex, and water there or at an oasis or bir (§27.35). The draw can be ordered in any movement segment and is made by itself at the end of the game-turn where the hex allows it. A patrol that had no water in the game-turn is lost. One that had no ammunition and fuel waits where it is until it draws them.

## Special Air Service

The SAS Brigade can enter an unguarded Axis air facility and raid the aircraft for 3 CP, beyond its capability at the usual price in cohesion. Resolve guards through regular combat first. The brigade rolls once on table 27.93. Apply the percentage to each model across all its squadrons, rounding fractions up. One raid is allowed per month, with at least six whole operations stages between two raids. A lone SAS incursion leaves the facility available for sabotage. If the brigade stays through the next air phase the usual occupation check applies.

## Scope and interpretations

- A patrol that was not found by an enemy unit’s spotting try may go at once, through enemy zones and at the risk of being spotted there (§§27.34, 27.36).
- The SAS is seen on the map while it rides with a patrol; §27.88 would hide it. It raids in movement segments, not in the combat steps (§27.85).

- The supplied §27.55 requires a higher roll than the guard strength. Table 27.91 allows a tie. The table stands over the case text. The §27.52 addendum allows the rail water cut.
- The owner decides on an interception beforehand with the order to lie in wait, not while the enemy moves. A convoy with replacements aboard is let pass. Production drafts unload on arrival and are unavailable as convoy raid targets. The defender's standing preference decides the truck class, then the raider picks one of the loads that class carries (§27.58). The die modifier for replacements aboard has no use, because such trucks are let pass.
- The native land engine handles patrol formation, hidden movement, spotting and the raid on Rommel. These orders cover SAS sabotage at the unit’s current location. The SAS on foot in one hex with an LRDG patrol moves with it at a CPA of 30 (§27.88) and stands on the map after each move. Landings from the sea are in the operations orders (§27.83). The SAS needs no stores or water for three operations stages after it is brought by air, counting the stage it lands in (§27.84).
- For the raid on Rommel a patrol next to him first pays to enter his hex, where it may be spotted, and then raids (§27.41, §27.62).

Run `node --test test-raids-game.mjs` to exercise both sides, target restrictions, aircraft losses, dummy dumps, CP charges, repeat limits and save loading. The combined test places a controlled dump under the starting LRDG patrol at Jalo in Rommel’s Arrival.

