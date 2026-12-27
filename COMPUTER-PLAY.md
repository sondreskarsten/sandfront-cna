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

When a single formation holds a contested objective with no ammunition,
it may still have two subordinate headquarters with combat troops. If no
ordinary move is offered, the computer tries one detachment on a copy of
the game. It recommends the split only when the next search would send one
part directly to a stocked depot on a route without an interruption warning.
The other part holds the objective. Both orders still need engine approval.
The covering troops may still be out of ammunition, and transport losses
or breakdowns can occur on the march. Reaching the depot does not itself
issue ammunition.

Routes earn priority for closing with the enemy, entering contact and taking
unoccupied objectives. Disruption, long marches, fuel and interruptions
reduce their priority. At El Alamein in *The Last Chance*, Axis pushes onto
sheet E and the Commonwealth onto D. An empty Alexandria is no reason for
the Commonwealth to abandon the front.

The normal search asks about at most seven formations and tries at most six
stacking checks per search. A trial detachment allows one additional search
with the same limits. It considers the leading four first and varies
the next group by stage so blocked troops do not permanently hide reserves.
When all four leaders are short of supplies or holding position, the next
probe favours a fresh formation if one is available.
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

### Patrols and dummy tanks

Routine supply comes first. The computer considers a single patrol near the
front with water, ammunition and fuel at its formation hex. The scout giving
up one TOE point must have at least four. In contact it must have at least
six and belong to a formation. A dry or short stack cannot supply a new
computer patrol. In movement, the patrol can draw its weekly issue, attack
an offered target or lie in wait near the enemy. The order to lie in wait
does not establish that an enemy convoy passed or was intercepted.

The computer puts at most one dummy tank formation in the field at a time.
It keeps ten stores for the decoy separate from a conservative allowance
for all combat units and headquarters at the hex. It counts four stores
per combat TOE and one per headquarters, since the lower crew allowance
is not available in the commander's view. A legal placement can still be
a poor use of stock. For example, in the seed 1433256349 opening of
*The Last Chance*, D2831 had 98 stores for 69 combat TOE. The staff
retained the stores. It used surplus stores at E3001 for a Commonwealth
decoy. Human commanders can choose differently.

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
including orders that pause for a loss choice. `resolvedAssaults` counts
actual assault events attributed to the attackers. `batteries`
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
orders such as drawing supplies. `rearmed` counts changes from zero to
positive ammunition on the same combat counter across consecutive movement
observations. A unit can contribute again after running out.

For an attacking side that committed no forces, `noAssaultTargets` means
the engine gave it no targets. `declinedAttacks` means a target appeared
in the options. The latter does not establish that a joint order could
be paid. `siteOnlyHolds` counts holds with at least one battery whose
side could target only facilities. An attack on a nearby road or railway
can be legal even when it would harm the player's own supply line.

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

For a matched comparison use a trusted earlier copy of `land-orders.js`.
The runner loads this script as code, reads the same save twice and reports
both cumulative ledgers. Use a snapshot from the same engine build.

```powershell
git show a4f08ef:land-orders.js | Set-Content -Encoding utf8 ../checks/before.js
node test-computer-play.mjs --compare ../checks/before.js ../checks/stall-axis.json 2
```

For a stalled save with two combat regiments in a single disarmed formation
at an objective in contact, the following focused check compares the old
stop against the new detachment and march. It counts combat counters remaining
and arriving, movement costs and losses during the march. It stops before
the next supply issue. The separate policy test covers refused detachments,
withdrawals, guard-only cover, residual ammunition and route warnings.

```powershell
node --test test-computer-relief.mjs
git show d17dee1:land-orders.js | Set-Content -Encoding utf8 ../checks/prior.js
node test-computer-play.mjs --relief ../checks/prior.js ../checks/stall-axis.json
```
