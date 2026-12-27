# Commonwealth arrival stages

[§20.74](../../sandfront-rules/sandfront_rules_19-24.json) balances the total arriving in each stage. §20.72 and its correction govern the planning date and §20.76 governs the arrival cities. The pinned [F156 A ruling](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/data-raw/rulings.R#L210) infers owner choice of types within the balanced totals. The text does not specify a user interface.

## Paired test

Set `SANDFRONT_RULES` to the clean rules checkout at `55b3aee28af5a06aa90682e9f28a034c3d5df2e4`. Set `RSCRIPT` if Rscript is outside PATH. Run from the game root.

The five tests passed against the `90138dd` engine build (WASM blob `f6364ea4c50a11d91a6428d420d3ad17c477d2c4`). Five relevant existing production tests also passed, covering supply balances and score, purchase dates, short campaign recommendations, Commonwealth city limits and scheduled trucks. Before the change, the native options had no `stages` command. The new command is optional and carries zero staff priority. Unedited saves have the original draw shape. An edited draw records a `stageMix` only until production closes. Validation checks each type total and all three stage totals, and rejects malformed or stale choices.

```
node --test tests/rules-parity-stages.mjs
```

[The R scheduler](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/arrivals.R#L103-L121) caps cumulative landings using [split_by_stage](https://github.com/sondreskarsten/sandfront-rules/blob/55b3aee28af5a06aa90682e9f28a034c3d5df2e4/R/replacements.R#L279). Its implementation consumes the pool in row order. In a controlled R pool of ten medium trucks and ten infantry, reversing the two rows gives two different type mixes. Each lands 7, 7 and 6 points. Sandfront can select both results from the same starting mix. The R test exercises both arrival orders and checks duplicate calls at every stage. It does not establish a separate R action for editing the stage mix.

| Controlled 20-point booking | Medium trucks by stage | Infantry by stage |
| --- | --- | --- |
| Historical Sandfront default | 3 / 4 / 3 | 4 / 3 / 3 |
| R trucks first | 7 / 3 / 0 | 0 / 4 / 6 |
| R infantry first | 0 / 4 / 6 | 7 / 3 / 0 |

The controlled replay of the examples at 1:38:05, 1:41:08 and 3:33:50 use GT5 and five dice showing 2. They combine 2 equipment points with 15 infantry and 14 trucks, due GT9. With truck splitting enabled, 28 arrive at E1730 and 3 at E3613. Swapping one stage 1 equipment point for one stage 3 infantry point keeps the totals 11 / 10 / 10. The equipment starts training one point each in stages 2 and 3. Its availability moves from stages 31 and 32 of the campaign to stages 32 and 33. No extra purchase or VP charge is needed.

## Game and map replay

Start the combined campaign with seed 7, call `LandOrders.deploy(game)` and follow the first recommendation until the first Commonwealth production window. [The final test](../../tests/rules-parity-stages.mjs) does this through actual `Game.apply` orders. The initial roll gives 2 light and 18 medium, due GT5. The staff offers to finish as usual. Save this state for a browser replay.

In the integrated 3D client, open the map order preview with `sf3-plan`, select each command by value in `sf3-choice` and wait for `sf3-confirm` to enable. Confirm it and reopen the preview if needed. The identifiers are Playwright test IDs. If the preview has a site filter, start with all sites.

| Command | Expected result |
| --- | --- |
| `stages` | Choose arrival stages opens the stage list. |
| `stage-light-1` | One light truck in stage 1 is selectable at E1730. Only exchanges with another type in a different stage are valid. |
| `swap-medium-3-1` | Exchange one truck at E1730. Light changes from 1 / 1 / 0 to 0 / 1 / 1. Medium changes from 6 / 6 / 6 to 7 / 6 / 5. |
| `back` | Leave the mix editor with changes retained. |
| Finish production | Use the phase finish button outside the preview. Review the GT5 incoming rows. The combined shares stay 7 / 7 / 6. |

A separate branch can use `stages-reset` after the exchange to recover the original allocation. The [map order view](../../theatre3d/map-orders.js) links an order by its supplied hex. When a type is booked in multiple cities, the link identifies the first applicable lot in that stage. The exchange applies to the type total. Existing destinations and the Alexandria truck limit are unchanged. The Node test exercises game commands and save loading. Rendering requires a separate browser check.
