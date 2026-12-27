# Construction across organisation and support windows

Run `node --test tests/rules-parity-construction.mjs` with `SANDFRONT_RULES` pointing at the clean [R reference](https://github.com/sondreskarsten/sandfront-rules/tree/c62ff7e52f1923270bcadf5a9d7b40dfd5faf295). Set `RSCRIPT` if needed. The R test uses the full printed map and strict phases. The native comparison uses combined GT1 Graziani.

## When construction counts

At 3:05:43 the question is when a minefield becomes usable. In heat, both games charge 15 stores, 15 ammunition and 10 water for a real field. A dummy costs 3 stores and 10 water. The engineer at C4218 starts with zero stages credited. The project gets one credit at stage close. No field exists at the next initiative declaration. It appears at the following organisation phase. R enters the construction segment at that point. Sandfront publishes the completion on entering organisation, before the first support decision. Both release the finished project before movement.

The game test follows the actual 201st Engineer Battalion through these transitions, saves the counted project and reloads it before release. A controlled second site adds a supply dump at D3612 under the existing Commonwealth 7th Armoured Division HQ. Both sides build via normal orders, swapping real and dummy in the second branch. During training, supply distribution, engineering and harbour decisions and on return to the land turn, only the active player sees its own unrevealed field type. Previously a Commonwealth support decision could show the Axis answer and hide the Commonwealth answer because the underlying land turn still belonged to the Axis.

## What players can schedule

At 3:01:12, R's default organisation sequence is water, reorganisation, construction, training, supply distribution and tactical shipping. Water includes the immediate thirst check. The native GT1 controlled path opens Commonwealth training, Axis and Commonwealth supply, both engineering windows, harbour decisions with legal orders, then the normal land organisation turns. The underlying support queue includes both harbour entries. A window with no decisions completes automatically.

The supplied §48.0 ruling R-030 lets the players choose the sequence. Neither tested default offers all permutations. In Sandfront the player can issue water during distribution or leave it until that window closes. The public API will not take a new minefield order before that distribution closes. The limited-water control gives the C4218 stack ten water, empties local truck water and marks the well depleted. Water issue exhausts the ten. The later project cannot start. The smaller R fixture uses one engineer, which drinks two, leaving eight and also preventing a hot project. The R construction-only branch puts those same ten into construction before upkeep. This establishes the effect of ordering without claiming R's default calendar allows arbitrary rearrangement.

## Starting work during storms

At 2:15:45 rain prevents new construction. GT1 Graziani seed 1 puts B, C and D under rain. The C4218 checks exercise a real field, a dummy and a fortification, then vary the storm and the affected map sheet. On the old build the dummy consumed three stores despite no progress. Now the preview and the order both reject the start without payment. §29.42 bars sandstorm starts and §29.54 bars rainstorm starts. The existing §24.22 rule still leaves paid projects in place without credit for the affected stage. The separate §26 clearance order is unchanged.

The pinned R entry points disagree. `begin_construction`, used by the R player for these projects, checks the site weather and refuses both storms under §24.22. `start_project`, used for pipelines by the R player, accepts a minefield on the same input if called directly. The test records both outcomes and follows the former for new fields. This does not change the R package or credit either path with moving an existing project during a storm.
