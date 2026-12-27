// Run from the repository root with SANDFRONT_RULES pointing at the clean R checkout.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import {Game, LandOrders} from '../land-runtime.mjs'
import '../sim-library.js'

const rules = process.env.SANDFRONT_RULES
assert.ok(rules, 'Set SANDFRONT_RULES to the local sandfront-rules checkout')
const git = (...args) => execFileSync('git', ['-C',rules,...args], {encoding:'utf8'}).trim()
assert.equal(git('rev-parse','HEAD'), '55b3aee28af5a06aa90682e9f28a034c3d5df2e4')
assert.equal(git('status','--porcelain','--','R','data','NAMESPACE','data-raw/json'), '', 'Use a clean oracle')

// Use the same isolated namespace as rules-parity.R. Minimal R states exercise the
// rules directly, without conflating setup AI, PRNG, or phase guards with adjudication.
const loader = fileURLToPath(new URL('../audit/2026-12-26-functions/load.R', import.meta.url))
const source = String.raw`
args <- commandArgs(TRUE)
source(args[2])
r <- load_rules(args[1])
side <- function(x) if (identical(x, "commonwealth")) "cw" else x
at_step <- function(s, key) {
  steps <- r$sequence_of_play(logistics = s$options$logistics)
  i <- match(key, steps$key)
  stopifnot(!is.na(i))
  s$clock$step <- i
  s$clock$stage <- steps$stage[i]
  s
}
campaign <- function(turn) {
  s <- r$game_new(turn = turn, logistics = TRUE)
  s$options$scenario <- "Full campaign"
  s$options$group <- 5
  s$options$setup_group <- r$scenario_group("Full campaign")$group
  at_step(s, "convoy schedule")
}
opening <- function(name = NULL, german = FALSE, axis_first = c(5, 2)) {
  turn <- if (is.null(name)) 32 else 1
  s <- r$game_new(turn = turn)
  if (german) {
    s <- r$add_custom_unit(s, "German tank", "German", "C2002", r$strength_of("Pz IV D", 1))
  } else if (is.null(name)) {
    s <- r$add_custom_unit(s, "Italian infantry", "Italian", "C2002", category = "infantry")
  } else {
    all <- r$scenario_list()
    row <- all[all$name == name, ]
    stopifnot(nrow(row) == 1, row$start_turn == turn, row$start_stage == 1)
    s$options$scenario <- name
    s$options$start <- c(row$start_turn, row$start_stage)
    s$options$group <- row$group
    s$options$setup_group <- r$scenario_group(name)$group
  }
  # R consumes each pair Commonwealth first. Record the native Axis-first order.
  dice <- rev(axis_first)
  ratings <- c(r$initiative_rating("axis", turn, germans = german),
               r$initiative_rating("commonwealth", turn))
  held <- r$start_initiative(s, dice)
  list(ratings = ratings, dice = rev(dice), totals = rev(dice) + ratings,
       ordinary = side(r$initiative(turn, germans = german, rolls = dice)),
       grant = side(r$scenario_initiative(s)), holder = side(held$clock$initiative),
       adverse = side(r$initiative(turn, germans = german, rolls = c(6, 1))),
       granted = side(r$start_initiative(s, c(6, 1))$clock$initiative),
       choices = vapply(c("axis","commonwealth"), function(first)
         side(r$choose_player_a(at_step(held, "declaration"), first)$clock$player_a), "", USE.NAMES = FALSE))
}
weather <- function(dice) {
  w <- r$start_weather(r$game_new(), dice)$weather
  list(kind = w$kind, sections = w$sections)
}
record <- function(file, key) {
  records <- jsonlite::read_json(file.path(args[1], "data-raw", "json", file))[[key]]
  hit <- Filter(function(row) identical(row$id, "20.72"), records)
  stopifnot(length(hit) == 1)
  hit[[1]]
}
erratum <- record("errata_1979.json", "errata")
draw <- function(turn) {
  lead <- r$replacement_lead("Commonwealth")
  due <- turn + lead
  s <- campaign(turn)
  dice <- c(3, 4, 5)
  infantry <- if (turn <= 3) 12 else 5
  planned <- r$production_turn(s, "Commonwealth", due)
  pts <- r$infantry_and_trucks(planned, dice, infantry)
  pool <- r$roll_production(s, dice, infantry, arrival = due)$pool
  stopifnot(nrow(pool) > 0, all(pool$arrives_turn == due), !any(pool$arrived),
            pts$arrives_turn == due)
  amounts <- vapply(c("Light trucks","Medium trucks","Heavy trucks","Infantry"),
    function(name) sum(pool$points[pool$item == name]), 0, USE.NAMES = FALSE)
  stopifnot(all(amounts == c(pts$light, pts$medium, pts$heavy, pts$infantry)))
  list(turn = turn, planned = planned, due = due, amounts = amounts,
       stages = r$split_by_stage(sum(amounts)))
}
equipment <- function() {
  s <- campaign(30)
  book <- function(turn, points, item = "Crusader Mk I", arrival = NULL) {
    s$clock$turn <- turn
    result <- tryCatch(r$plan_replacements(s, "Commonwealth", item, points, arrival),
                       rule_violation = function(e) e)
    if (inherits(result, "rule_violation")) return(list(refused = result$case))
    s <<- result
    new <- result$pool[nrow(result$pool), ]
    list(points = new$points, due = new$arrives_turn)
  }
  list(early = book(30, 1), printed = book(31, 5, arrival = 39),
       first = book(31, 5), full = book(34, 1), reset = book(35, 1),
       last = book(76, 1), expired = book(77, 1),
       edge = book(107, 1, "25-pounder"), beyond = book(108, 1, "25-pounder"))
}
out <- list(equipment = equipment(), graziani = opening("Graziani's Offensive"), campaign = opening("Full campaign"),
            ordinary = opening(german = TRUE, axis_first = c(2, 6)),
            german = opening(german = TRUE, axis_first = c(1, 6)),
            italian = opening(axis_first = c(1, 6)),
            germanControl = opening(german = TRUE, axis_first = c(3, 2)),
            italianControl = opening(axis_first = c(3, 2)),
            storm = weather(c(63, 6)), clear = weather(21),
            printed = record("rules_19-24.json", "rules")$params,
            correction = erratum[c("effect", "params", "resolves")],
            draws = lapply(c(2,3,30,31,46,47,102,103,107), draw))
cat(jsonlite::toJSON(out, auto_unbox = TRUE, na = "null"))
`
const oracle = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
  ['--vanilla','-',rules,loader], {input:source, encoding:'utf8'}))

const diceFor = (events, purpose) => events.flatMap(e =>
  e['die-rolled']?.purpose === purpose ? [e['die-rolled'].value] : [])
function issue(game, side, order) {
  const answer = JSON.parse(game.apply(side, JSON.stringify(order)))
  assert.ok(Array.isArray(answer.ok), JSON.stringify(answer.illegal))
  return answer.ok
}
const declare = player_a => ({'declare-initiative':{player_a}})
function checkDecision(game, events, row) {
  const rolled = row.grant === null
  assert.deepEqual(diceFor(events,'initiative'), rolled ? row.dice : [])
  assert.deepEqual(events.filter(e => e['initiative-determined']),
    [{'initiative-determined':{holder:row.holder,rolled}}])
  const view = JSON.parse(game.view())
  assert.equal(view.initiative, row.holder)
  assert.equal(view.to_act, row.holder)
}
function checkRatings(row, turn, situation) {
  const table = JSON.parse(readFileSync(new URL('../vendor/cna/data/tables/initiative-ratings.json', import.meta.url)))
  const axis = table.axis.find(x => x.situation === situation)
  const cw = table.commonwealth.find(x => x.turns.from <= turn && turn <= x.turns.to)
  assert.deepEqual([axis.rating,cw.rating], row.ratings)
  assert.deepEqual(row.dice.map((d,i) => d + row.ratings[i]), row.totals)
}
for (const [slug, seed, key] of [
  ['grazianis-offensive', 1n, 'graziani'],
  ['campaign-game', 5n, 'campaign']
]) test('GT1 ' + slug + ' grants Axis initiative before weather', () => {
  const row = oracle[key]
  checkRatings(row, 1, 'no-german-combat-units')
  assert.deepEqual(row.dice, [5,2])
  assert.deepEqual(row.totals, [6,5])
  assert.equal(row.ordinary, 'axis')
  assert.equal(row.grant, 'axis')
  assert.equal(row.holder, 'axis')
  assert.equal(row.adverse, 'cw')
  assert.equal(row.granted, 'axis') // CW rolls 6 vs Axis 1. The grant still wins.
  const game = Game.newGame(slug,seed)
  try {
    const setup = []
    LandOrders.deploy(game, undefined, (_side,_order,events) => setup.push(...events))
    checkDecision(game, setup, row)
    const events = issue(game, row.holder, declare('axis'))
    const view = JSON.parse(game.view())
    assert.equal(view.player_a, row.choices[0])
    if (key === 'graziani') {
      assert.deepEqual(diceFor(events,'weather'), [6,3])
      assert.deepEqual(diceFor(events,'storm location'), [6])
      assert.deepEqual(oracle.storm, {kind:'rainstorm',sections:['B','C','D']})
      assert.deepEqual(view.weather, {[oracle.storm.kind]:{sheets:oracle.storm.sections}})
    } else {
      assert.deepEqual(diceFor(events,'weather'), [2,1])
      assert.deepEqual(diceFor(events,'storm location'), [])
      assert.equal(oracle.clear.kind, 'normal')
      assert.equal(view.weather, oracle.clear.kind)
    }
  } finally { game.free() }
})

test('GT32 controlled initiative with German combat or Italian combat alone', () => {
  // Reuse the final legal CW deployment decision. Neither hypothetical
  // force mix nor the seed-32 roll is inferred from the video.
  const opening = Game.newGame('rommels-arrival',32n)
  let setup
  try {
    LandOrders.deploy({
      view:() => opening.view(),
      placements:id => opening.placements(id),
      apply(side,order) {
        if (side === 'cw' && order === '"pass"') setup = JSON.parse(opening.save())
        return opening.apply(side,order)
      }
    })
  } finally { opening.free() }
  assert.ok(setup?.pending['set-up'])
  setup.clock.game_turn = 32
  setup.clock.stage = 1
  delete setup.pieces['unit:de:rommel']
  assert.equal(setup.rng.draws, 0)
  const italian = structuredClone(setup)
  for (const [id,p] of Object.entries(italian.pieces)) {
    if (p.nation === 'de' && p.location?.hex) delete italian.pieces[id]
  }
  const combatants = state => Object.values(state.pieces).filter(p =>
    p.side === 'axis' && p.kind === 'combat' && p.location?.hex)
  assert.ok(combatants(setup).some(p => p.nation === 'de'))
  assert.deepEqual([...new Set(combatants(italian).map(p => p.nation))], ['it'])

  function check(state, seed, row, dice, totals, winner) {
    checkRatings(row,32,state === italian ? 'no-german-combat-units' : 'german-land-combat-units-no-rommel')
    assert.deepEqual(row.dice, dice)
    assert.deepEqual(row.totals, totals)
    assert.equal(row.grant, null)
    assert.equal(row.ordinary, winner)
    assert.equal(row.holder, winner)
    state.rng.seed = seed
    const game = Game.load(JSON.stringify(state))
    try {
      checkDecision(game, issue(game,'cw','pass'), row)
      assert.deepEqual(row.choices, ['axis','cw'])
      for (const first of row.choices) {
        const branch = Game.load(game.save())
        try {
          issue(branch,row.holder,declare(first))
          const view = JSON.parse(branch.view())
          assert.equal(view.initiative, row.holder)
          assert.equal(view.player_a, first)
        } finally { branch.free() }
      }
    } finally { game.free() }
  }
  check(setup,32,oracle.ordinary,[2,6],[5,9],'cw')
  // The 1/6 observation alone cannot distinguish these ratings.
  check(setup,70,oracle.german,[1,6],[4,9],'cw')
  check(italian,70,oracle.italian,[1,6],[2,9],'cw')
  // A one-pip Axis lead changes the winner between the same two cases.
  check(setup,0,oracle.germanControl,[3,2],[6,5],'axis')
  check(italian,0,oracle.italianControl,[3,2],[4,5],'cw')
})

test('20.72 keeps the printed rule and the 1979 override separate', () => {
  const {record, corrections} = globalThis.SimLibrary.read('20.72')
  assert.deepEqual(record.params, oracle.printed)
  assert.deepEqual(oracle.printed, {lead_months:2,table_month:'arrival'})
  const [correction] = corrections.filter(c => c.id === '20.72')
  assert.deepEqual(oracle.correction, {
    effect:'override',params:{lead_months:1,table_month:'planning'},resolves:['F25']
  })
  const {effect,params,resolves} = correction
  assert.deepEqual({effect,params,resolves}, oracle.correction)
})

function production(turn, roll) {
  const c = {scenario:'campaign-game',group:1,turn,stage:1,phase:'production',side:'cw',
    view:{pieces:{},replacement_room:{}},emit:()=>{},effect:()=>{},roll}
  c.convoys = globalThis.SandConvoys.create(c)
  c.production = globalThis.SandProduction.create(c)
  return c
}

test('20.72 and 20.78 use the planning band and schedule four turns ahead', () => {
  const p = globalThis.SandProduction
  const turns = oracle.draws.map(row => row.turn)
  assert.deepEqual(turns, [2,3,30,31,46,47,102,103,107])
  for (const [index,row] of oracle.draws.entries()) {
    const {turn,planned,due,amounts,stages} = row
    const label = 'GT' + turn
    assert.equal(planned, turn, label)
    assert.equal(due, turn + 4, label)
    // Make each side of a chart change distinguishable with identical dice.
    if ([3,31,47,103].includes(turn)) assert.notDeepEqual(amounts,oracle.draws[index-1].amounts,label)
    const dice = [3,4,5,...(turn < 3 ? [] : turn === 3 ? [6,6] : [2,3])]
    const c = production(turn, () => {
      assert.ok(dice.length, 'unexpected die at ' + label)
      return dice.shift()
    })
    p.begin(c)
    assert.equal(dice.length, 0, label)
    const draw = c.production.cw.roll
    assert.deepEqual([...draw.draws, draw.infantry], amounts, label)
    assert.equal(draw.due, due, label)
    p.finish(c)
    const lots = c.production.cw.incoming
    assert.ok(lots.length && lots.every(x => x.due === due), label)
    const total = matches => lots.filter(matches).reduce((n,x) => n+x.n,0)
    assert.deepEqual(['light','medium','heavy','cwInf'].map(id => total(x => x.id === id)), amounts, label)
    assert.deepEqual([1,2,3].map(stage => total(x => x.stage === stage)), stages, label)
  }
})

test('20.72 planning windows for manual Commonwealth orders and campaign end', () => {
  const p = globalThis.SandProduction
  const c = production(30, () => 1)
  const r = oracle.equipment
  function book(turn, n, id = 'cw15') {
    c.turn = turn
    p.begin(c)
    const order = 'buy-' + id + '-' + n
    const allowed = p.options(c).some(o => o.id === order)
    if (allowed) p.act(c, order)
    p.finish(c)
    if (!allowed) return null
    const lots = c.production.cw.incoming.filter(x => x.id === id && x.due === turn+4)
    assert.ok(lots.length, 'missing equipment at GT' + (turn+4))
    return {points:lots.reduce((total,x) => total + x.n,0), due:lots[0].due}
  }
  // A GT30 purchase would arrive inside the GT31-76 availability band.
  // A GT76 purchase arrives outside. Both decisions use the planning turn.
  assert.deepEqual(r.early, {refused:'20.66'})
  assert.equal(book(30,1), null)
  assert.deepEqual(r.printed, {refused:'20.63'}) // R labels an explicit eight-turn request this way.
  assert.deepEqual(book(31,5), r.first)
  assert.deepEqual(r.full, {refused:'20.61'})
  assert.equal(book(34,1), null)
  assert.deepEqual(book(35,1), r.reset)
  assert.deepEqual(book(76,1), r.last)
  assert.deepEqual(r.expired, {refused:'20.66'})
  assert.equal(book(77,1), null)
  assert.deepEqual(book(107,1,'cw3'), r.edge)
  // The bare R planner accepts a due date after campaign end. Guard the
  // exact difference here and record it separately in the ledger.
  assert.deepEqual(r.beyond, {points:1,due:112})
  assert.equal(book(108,1,'cw3'), null)
})
