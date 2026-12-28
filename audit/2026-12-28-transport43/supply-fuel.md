# Paying for supply movement on the Land map

In a fresh Land game, each real supply unit pays one fuel point on its first voluntary move of the operational stage. This includes an escorted move, a convoy move or a reaction. The engine takes the point from a friendly real supply unit at the starting hex, including the mover itself. The route total includes any separate escort costs.

Keep **Paid by** on **automatic** to let the engine draw fuel. To preserve a particular load, choose another eligible supply unit by number before previewing the move. Selecting a payer applies to the entire stack for this move. The next selection starts on automatic. The automatic option can use more than one source. Reactions draw automatically.

## API and replay

Use `Game.landWithSupplyFuel(slug, seed)` with a bigint seed for a new Land game in `land-runtime.mjs`. Both manual and automatic deployment work. `node land.mjs new save.json grazianis-offensive 53 --land` uses this constructor. New [HQ transport](attached-ui.md) games also apply the charge. Combined logistics is unchanged.

To reconstruct an old Land history, use `Game.newGame`. To continue any saved game, use `Game.load` and read `view.modules.supply_move_fuel`. An absent flag preserves the earlier behaviour. An actual initial HQ release save reloaded byte-for-byte in the updated engine and retained its historical movement cost.

## Reproduce the field check

Set `SANDFRONT_FUEL_SAVES` to a new directory. Run `node --test tests/rules46-land-supply.mjs`. Pass that directory to `python theatre3d/test-supply-fuel.py` as its first argument. An optional second argument names the directory for screenshots and a third selects a different offline HTML build.

A Graziani opening with seed 53 has three co-located supplies at C4218. The test moves Supply 16 to C4217 and checks the saved order and stocks.

| Game and order | Fuel left on Supply 16 | Fuel left on Supply 17 |
| --- | ---: | ---: |
| Fresh, automatic | 49 | 50 |
| Fresh, Supply 17 selected | 50 | 49 |
| Legacy, automatic | 50 | 50 |

The test also checks the quote for both units together, refusal of a nonlocal or enemy payer, and a return move after reloading in the same stage. The [R comparison](../../tests/rules45-hq-transport.mjs) covers the same one-hex route after an HQ releases trucks.
