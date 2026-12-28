# Supply transport in the Land game

Automatic deployment takes you straight into play. To choose where trucks start, use **Land game → Deploy manually** in Graziani’s Offensive, the Italian Campaign or the full campaign. The eligible on-map allocations come from the opening Graziani deployment. Combined operations uses its own truck groups and cargo. Other Land starts retain their existing quotas.

## Make a supply unit mobile

1. Choose **Stage trucks**. The suggested Benghazi allocation uses five medium and 25 heavy points. This leaves 95 medium in the Libya allocation. Light trucks contribute no transport capacity.
2. During organisation, find the supply unit at the convoy's location. Assign 30 for a real unit or six for a dummy. A partial load can draw the exact remainder from the local pool if it has enough points.
3. Move with a combat escort during movement or use the truck convoy phase. Having sufficient transport does not guarantee a legal route. Unassigned trucks stay behind.
4. To return capacity, select the supply unit and a friendly convoy at the same location during organisation. Returns become medium points, including capacity originally taken from heavy trucks. Detaching all to the local pool is a separate order.

Staging can preserve medium trucks for forming new supply units. A transfer from a staged convoy draws its medium trucks first under [the supplied rules update](https://github.com/sondreskarsten/sandfront-rules/pull/136).

## Checks

[Engine and R examples](../../tests/rules40-motorisation.mjs) exercise both sides, pool limits, partial assignment, movement thresholds, returns and save validation. [Desktop play](../../theatre3d/test-supply-transport.py) checks the receiver, reload and automatic setup. [Monthly losses](monthly.md) documents differences in the reference calculation.

[The automatic comparison](automatic.mjs) loads the game in the current working directory. Run the same script with Node 24 in both the reference checkout at [93f6a17](https://github.com/sondreskarsten/sandfront-cna/commit/93f6a178d3729d8599c22b706680e40942922a0d) and the checkout being compared. Use an absolute script path if the reference checkout does not include the probe.

```sh
node audit/2026-12-28-transport43/automatic.mjs 53
```

Each line records the scenario, module, seat, number of setup orders, digest of the opening save, highest-ranked first order and digest after applying it. All 18 rows at seed 53 matched across the reference and the b75946e0 engine. Each opening also round-tripped identically through save and reload. The comparison covers the opening and first order only.
