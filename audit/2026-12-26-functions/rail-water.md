# Railway water in The Last Chance

[The R reference at 55b3aee](https://github.com/sondreskarsten/sandfront-rules/tree/55b3aee28af5a06aa90682e9f28a034c3d5df2e4) and the combined game both support the El Alamein exception (§63.73) to the ordinary Commonwealth railway supply rule (§52.22). Run `node --test tests/rules-parity-rail-water.mjs` with `SANDFRONT_RULES` pointing at the clean R checkout. Set `RSCRIPT` if necessary. The R scenario loader defaults to its small example map. The probe explicitly loads the full printed map and compares it with the native deployment on GT102. The video topics are 2:30:55 and 2:31:03. The break location and opposing occupation are controlled inputs.

* Both setups show destroyed track at D3133, E3001 and E3101. The Axis starts with the same 76 railway water hexes from Tobruk in both engines. Changing only the setup-group parameter from 4 to 3 removes railway water for the Axis. Major-city wells continue to work.
* Cutting the water line at C4707 leaves only C4807 supplied on that railway. The track survives. The cut stays in effect on reload. Independently destroying the track or inserting an opposing unit at C4707 produces the same downstream supply loss. After track destruction at C4707, R drops C4807 from its railway list because it no longer has an incident edge. Sandfront retains that isolated endpoint. Both still supply water at Tobruk itself from the city well.
* The 17 Commonwealth water hexes on the military line back to Alexandria agree. E3002 still connects east to Alexandria.

## Different Commonwealth networks

R `rail_water` uses every major city with working track as a Commonwealth source. At this setup that includes a second component west of the break and other Egyptian tracks. For example, R includes D3714 and E0127. Sandfront uses the Alexandria–Mersa Matruh system and its extensions, and restricts the Commonwealth feeder to Alexandria. This follows the named origins in §63.73 and the railway definition in §8.7. It does not reproduce the extra R connections. The test verifies the difference separately. The track component is distinct from a city’s own unrestricted water supply.

These checks cover starting service, three kinds of interruption and persistence. The separate water tests cover new construction, repair and completion timing. No runtime rule was changed for this comparison.
