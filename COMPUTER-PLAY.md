# How the computer chooses a ground move

The computer takes the first staff suggestion. Both sides use the acting
commander's view and the engine's reachability and payment checks. A unit
can have movement points left and still lack a legal route or fuel.

On an ordinary movement segment the staff now prefers supplied formations
near the front. It measures strength, shortages and ammunition across
combat troops attached to each headquarters. An empty headquarters cannot
cover a listed objective. It keeps a sole combat formation on a listed
objective and normally keeps units in contact for combat. A formation
completely out of ammunition can leave contact to approach a stocked depot
when another combat formation covers its position. Prisoner guards cannot
provide that cover. Scheduled withdrawals take precedence. Other formations can join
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

Before bulk truck dispatch, the staff considers quoted emergency deliveries
for depleted troops near objectives. It can return empty trucks to a better
stocked depot after deliveries. The quartermaster still handles routine
issues and dispatch. The production menu advises purchases according to
losses, timing and shipping capacity. The staff does not spend replacements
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

## Investigate inactivity

The readiness snapshot covers combat units of the acting side at its first
uninterrupted movement decision in the indicated stage. An older stamp
means the latest stage has no fresh observation. Carried amounts exclude
nearby stocks. Low carried fuel alone does not show that a unit is immobile.
`deliveries` counts individual truck runs outside the bulk operation,
`returns` counts empty truck movements, and `raids` includes patrol support
orders such as drawing supplies.

Use a private scratch directory outside the checkout for checkpoints. They
contain both armies' orders. The runner replaces `rotation.json` every three
completed stages and `stall-<side>.json` when the staff leaves movement
without a unit marked moved. Inspect an existing file or play from it.

```powershell
node test-computer-play.mjs campaign-game 20 7 ../checks
node test-computer-play.mjs --inspect ../checks/rotation.json
node test-computer-play.mjs --resume ../checks/rotation.json 3
```

On a movement decision, inspection enumerates unmoved, unattached combat
units and headquarters with attachments, excluding garrisons. It compares
the staff's probes with the engine's route lists. For each nonempty list
it tries one move on an independent copy, preferring a route into a zone
of control. Acceptance of a move does not guarantee an uninterrupted trip
or a legal end of segment. An empty list does not establish why movement
is unavailable. Sealed decisions report the acting side's options only.
Resuming counts from the loaded decision through the next stage boundary
as one stage, with a fresh ledger and no inferred seed.
