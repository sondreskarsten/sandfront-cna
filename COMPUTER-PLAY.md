# How the computer chooses a ground move

The computer takes the first staff suggestion. Both sides use the acting
commander's view and the engine's reachability and payment checks. A unit
can have movement points left and still lack a legal route or fuel.

On an ordinary movement segment the staff now prefers supplied formations
near the front, counting troops attached to each headquarters. It keeps a
sole formation on a listed objective and keeps units in contact for combat
unless a scheduled withdrawal takes precedence. Other formations can join
friends at the front if the engine's stacking check allows it.

Routes earn priority for closing with the enemy, entering contact and taking
unoccupied objectives. Disruption, long marches, fuel and interruptions
reduce their priority. At El Alamein in *The Last Chance*, Axis pushes onto
sheet E and the Commonwealth onto D. An empty Alexandria is no reason for
the Commonwealth to abandon the front.

The normal search asks about at most seven formations and tries at most six
stacking checks per decision. It considers the leading four first and varies
the next group by stage so blocked troops do not permanently hide reserves.
It stops looking for voluntary moves after five unattached leaders or units
are marked moved in the first cycle. An interrupted move may take multiple
orders. Clearing an illegal stack still has its own search. A human can use
the normal controls to issue other legal orders.

## What the final report counts

Unspent capability points (CP) expire between operational stages under §6.16.
They never accumulate as victory points. In the long campaigns, eligible
unused replacement points earn victory points under §64.74. The archived
example in `examples/campaign-game-7.json` records 2,247 of those points
for Axis and 870 for the Commonwealth. Benghazi adds 75 for Axis.
Changing which units move can affect losses and replacement needs. It
does not change that scoring rule.

The staff still uses the quartermaster for local issues and truck dispatch
and the production menu for advised purchases. It does not spend replacements
merely to reduce the unused balance. It cannot guarantee an open supply
line, a favourable assault, or sustained contact throughout a campaign.

## Reproduce a match

Run these from the game root with the same engine build and seed.

```powershell
node --test test-computer-play.mjs
node test-computer-play.mjs the-last-chance 3 7
node test-computer-play.mjs campaign-game 3 7
```

Arguments are the scenario slug, maximum operational stages and seed.
The first match above with three stages finishes the short scenario. Three
stages of the full campaign cover only its opening turn. Different choices
can lead to different subsequent rolls even from the same initial seed.

Each JSON line gives cumulative counts after a stage. `moves` counts accepted
voluntary move orders. `steps` and `cp` use the actual hex events for those
orders, once per moving group at each step. The CP total excludes combat,
refunds and any multiplier for the size of a stack. `fuel` sums the engine's movement
payment reports. `crossings` counts steps across map sheet boundaries in
either direction. `assaults` counts accepted orders to resolve an assault,
including orders that pause for a loss choice. `batteries`
counts plotted barrage rows. `supply` and `convoy` count bulk orders, each of
which can perform several deliveries. `purchases` counts production buy
orders. These counts do not measure casualties or ownership of objectives.

In the seed 7 campaign opening, turn one offers no `buy-` orders. The
earliest eligible turns in the bundled replacement tables are 2 for Italian
units, 3 for Commonwealth equipment and 38 for German units. The Commonwealth
truck routing option is a separate decision.
