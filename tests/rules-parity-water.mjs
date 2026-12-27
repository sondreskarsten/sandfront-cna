// Run from the repository root with SANDFRONT_RULES pointing at the clean R checkout.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import '../land-runtime.mjs'
import '../sim-library.js'

const rules = process.env.SANDFRONT_RULES
assert.ok(rules, 'Set SANDFRONT_RULES to the local sandfront-rules checkout')
const git = (...args) => execFileSync('git', ['-C',rules,...args], {encoding:'utf8'}).trim()
assert.equal(git('rev-parse','HEAD'), 'de6548af9c1bcf41949cb8fa3475272d0b9eb062')
assert.equal(git('status','--porcelain','--','R','data','NAMESPACE','data-raw/json'), '', 'Use a clean oracle')

// Use the same isolated namespace as rules-parity.R. Minimal R states exercise the
// rules directly, without conflating setup AI, PRNG, or phase guards with adjudication.
const loader = fileURLToPath(new URL('../audit/2026-12-26-functions/load.R', import.meta.url))
const source = String.raw`
args <- commandArgs(TRUE)
source(args[2])
r <- load_rules(args[1])
map <- r$printed_map(c("B","C","D","E"))
at <- function(s, key, stage = NULL) {
  steps <- r$sequence_of_play(logistics = TRUE)
  i <- if (is.null(stage)) match(key, steps$key) else which(steps$key == key & steps$stage == stage)[1]
  stopifnot(!is.na(i))
  s$clock$step <- i
  s$clock$stage <- steps$stage[i]
  s
}
new <- function(turn = 1) r$game_new(map, turn = turn, logistics = TRUE)
foot <- function(h = "C3919", n = 4, nation = "Italian", name = "Infantry", s = new()) {
  r$add_custom_unit(s, name, nation, h, r$strength_of("m", n, nation), category = "infantry")
}
well <- function(h) {
  s <- at(foot(h), "water")
  place <- r$place_of(s, h)
  yield <- lapply(1:6, function(roll) {
    # R evaluates the second argument lazily. Observe the actual demand for a check die.
    checked <- FALSE
    reroll <- function() { checked <<- TRUE; 1 }
    a <- r$draw_from_well(s, "Infantry", roll, reroll())
    b <- r$draw_water(place, roll, 2)
    stopifnot(!b$depleted, b$water == sum(a$supplies$water))
    list(roll = roll, water = b$water, second = checked, dry = "depleted well" %in% a$works$kind)
  })
  list(hex = h, place = place, rows = yield)
}
draw <- function(s, d = 1, check = 2) r$draw_from_well(s, "Infantry", d, check)
wells <- function() {
  s <- at(foot("B3406"), "water")
  a <- draw(s, 6, 1)
  b <- r$start_weather(a, c(63, 2))
  c <- r$start_weather(b, c(63, 1))
  stock <- function(s) sum(s$supplies$water)
  dry <- function(s) "depleted well" %in% s$works$kind
  list(remaining = c(stock(a), stock(draw(b)), stock(draw(c,2))),
       dry = c(dry(a),dry(b),dry(c)), automatic = r$spend_water(s)$units$no_water,
       redraw = stock(draw(draw(s))))
}
denial <- function() {
  s <- at(foot("C4020"), "water")
  a <- r$treat_water(s, "Infantry", "poison", 1)
  enemy <- at(foot("C4020", nation = "Commonwealth"), "water")
  enemy$works <- a$works
  b <- draw(enemy)
  c <- r$treat_water(b, "Infantry", "sweeten", 4)
  d <- r$treat_water(c, "Infantry", "sweeten", 3)
  list(cp = c(a$units$cp_spent, c$units$cp_spent, d$units$cp_spent),
       denied = vapply(list(a,b,c,d), function(state) "poisoned well" %in% state$works$kind, FALSE),
       water = c(sum(b$supplies$water), sum(draw(d)$supplies$water)))
}
next_week <- function(s) {
  s <- r$clear_marks(s, "turn")
  s$clock$turn <- s$clock$turn + 1
  s
}
ration <- function() {
  s <- at(foot(n = 25), "stores")
  h <- "C3919"
  s <- r$add_dump(s, h, "axis", stores = 100, water = 1)
  refused <- tryCatch(r$set_half_rations(s, "Infantry"), rule_violation = function(e) e$case)
  s <- r$spend_stores(s)
  full <- 100 - sum(s$supplies$stores)
  s <- r$add_dump(next_week(s), h, "axis", stores = 50, water = 1)
  s <- r$spend_stores(r$set_half_rations(s, "Infantry"))
  limits <- r$supply_limits(s, "Infantry")
  half <- 50 - sum(s$supplies$stores)
  missed <- list()
  for (i in 1:6) {
    before <- sum(s$strength$toe)
    s <- r$spend_stores(next_week(s))
    missed[[i]] <- c(s$units$no_stores, before - sum(s$strength$toe))
  }
  s <- r$spend_stores(r$add_dump(next_week(s), h, "axis", stores = sum(s$strength$toe) * 4))
  list(refused = refused, full = full, half = half, missed = missed,
       restricted = c(!limits$may_exceed_cpa, !limits$may_enter_zoc),
       reset = c(s$units$no_stores, sum(s$supplies$stores)))
}
cooking <- function(level) {
  s <- at(foot(), "stores")
  s$units$cohesion <- level
  a <- r$spend_stores(r$add_dump(s, "C3919", "axis", stores = 32))
  b <- r$spend_stores(r$add_dump(next_week(a), "C3919", "axis", water = 1))
  state <- function(s) list(excess = r$supply_limits(s, "Infantry")$may_exceed_cpa,
                            cohesion = s$units$cohesion, stores = sum(s$supplies$stores), water = sum(s$supplies$water))
  list(level = level, dry = state(a), fed = state(b))
}
thirst <- function() {
  s <- at(foot(), "water")
  stages <- list()
  for (i in 1:3) {
    s$clock$stage <- i
    s <- r$spend_water(s)
    limits <- r$supply_limits(s, "Infantry")
    stages[[i]] <- list(dry = s$units$no_water, toe = sum(s$strength$toe),
                        barred = c(!limits$may_move, !limits$may_assault, !limits$may_exceed_cpa),
                        defence = limits$defence_multiplier)
  }
  stages
}
rounding <- function(n) {
  s <- at(foot(n = n), "stores")
  s <- foot(n = n, name = "Second", s = s)
  s <- r$spend_stores(next_week(r$spend_stores(s)))
  loss <- n - s$strength$toe
  stopifnot(length(loss) == 2, all(loss == r$starvation(n, 2)))
  list(toe = n, lost = loss, pooled = r$starvation(2 * n, 2))
}
evaporation <- function(turn) {
  side <- if (turn == 1) "axis" else "commonwealth"
  s <- r$add_dump(new(turn), "C3919", side, fuel = 100, water = 100)
  weekly <- r$spend_stores(at(s, "stores"))
  hot <- r$start_weather(weekly, c(44,1))
  stopifnot(hot$weather$kind == "hot")
  residual <- function(s) c(s$supplies$water, s$supplies$fuel)
  list(side = if (side == "axis") side else "cw", turn = turn, weekly = residual(weekly), hot = residual(hot))
}
drinking <- function(weather) {
  s <- foot()
  s <- foot(n = 25, name = "Second", s = s)
  s$weather$kind <- weather
  s <- r$spend_water(at(r$add_dump(s, "C3919", "axis", water = 10), "water"))
  stopifnot(sum(s$units$no_water) == 0)
  list(weather = weather, spent = 10 - sum(s$supplies$water))
}
errata <- jsonlite::read_json(file.path(args[1], "data-raw", "json", "errata_1979.json"))$errata
correction <- Filter(function(x) identical(x$id, "52.13"), errata)
stopifnot(length(correction) == 1)
road <- function() {
  from <- "C4020"
  to <- "C4021"
  s <- r$add_custom_unit(new(), "Trucks", "Italian", from, trucks = c(0,2,0))
  s <- r$put_supplies(s, from, "axis", "load", as.character(s$units$unit_id), fuel = 12)
  s <- r$add_dump(s, from, "axis", stores = 100, fuel = 10, water = 10)
  s <- r$add_dump(s, to, "axis")
  s <- r$spend_water(at(s, "water"))
  s <- at(s, "truck convoy")
  s$clock$player_a <- "axis"
  s <- r$load_supplies(s, "Trucks", stores = 16)
  loaded <- s$units$cp_spent
  s <- r$move_unit(s, "Trucks", to)
  moved <- s$units$cp_spent
  s <- r$load_supplies(s, "Trucks", stores = 16, unload = TRUE)
  refusal <- tryCatch(r$load_supplies(s, "Trucks", stores = 1), rule_violation = function(e) e$case)
  origin <- r$stock_of_dumps(s, from, "axis")
  list(cp = c(loaded, moved, s$units$cp_spent), water = origin$water, fuel = origin$fuel,
       on_board = sum(s$supplies$fuel[s$supplies$kind == "load"]),
       stores = c(origin$stores, r$stock_of_dumps(s, to, "axis")$stores), refusal = refusal)
}
unlimited <- function(h) {
  s <- at(foot(h), "water")
  place <- r$place_of(s, h)
  water <- r$draw_water(place, 6, 1)
  stopifnot(!water$depleted, is.infinite(water$water))
  denied <- tryCatch(r$treat_water(s, "Infantry", "poison", 1), rule_violation = function(e) e$case)
  after <- r$spend_water(s)
  upkeep <- r$spend_stores(at(after, "stores"))
  list(hex = h, free = r$water_source(s,h,"axis") == "unlimited", denied = denied,
       dry = after$units$no_water, missed = upkeep$units$no_stores,
       pasta = r$get_mark(upkeep, upkeep$units$unit_id, "no pasta") != 0, stores = sum(upkeep$supplies$stores))
}
pipe <- function(rail = FALSE) {
  side <- if (rail) "commonwealth" else "axis"
  nation <- if (rail) "Commonwealth" else "Italian"
  h <- if (rail) "D3133" else "C4707"
  end <- if (rail) "D3714" else "C4607"
  s <- r$add_custom_unit(new(), "Crew", nation, h, r$strength_of("m", 4, nation), category = "engineer")
  free <- function(s) r$water_source(s, end, side) %in% "unlimited"
  build <- function(s, target, stage, interrupt = FALSE) {
    s <- r$clear_marks(s, "stage")
    s$units$hex <- target
    s <- at(s, "construction", stage)
    s <- r$add_dump(s, target, side, stores = 9)
    cost <- tryCatch(r$start_project(s, "pipeline", "Crew"), rule_violation = function(e) e$case)
    stopifnot(identical(cost, "24.13"))
    s <- r$start_project(r$add_dump(s, target, side, stores = 1), "pipeline", "Crew")
    stopifnot(sum(s$supplies$stores) == 0)
    if (interrupt) s <- r$cut_pipeline(s, h, side)
    end_step <- at(s, "stage end", stage)
    next_segment <- function(x) {
      if (stage == 3) x$clock$turn <- x$clock$turn + 1L
      r$enter_step(at(x, "construction", stage %% 3L + 1L), NULL)
    }
    counted <- r$enter_step(end_step, NULL)
    stopifnot(nrow(counted$projects) == 1L, counted$projects$done == 1, !free(counted))
    built <- next_segment(counted)
    stopifnot(nrow(built$projects) == 0L)
    # The two standalone helpers both combine counting and release. Run
    # them on separate copies, never on the counted record.
    stopifnot(free(r$work_projects(end_step)) == free(built),
              free(r$progress_construction(end_step)) == free(built))
    end_step$units$cp_spent <- 1
    halted <- next_segment(r$enter_step(end_step, NULL))
    stopped <- r$stop_construction(s, "Crew")
    list(done = built, immediately = free(s),
         halted = list(jobs = nrow(halted$projects), connected = free(halted)),
         stopped = list(jobs = nrow(stopped$projects), stores = sum(stopped$supplies$stores)))
  }
  steps <- r$sequence_of_play(logistics = TRUE)
  stopifnot(identical(steps$key[steps$stage == 1 & steps$key %in% c("construction","water")],
                      c("water","construction")))
  isolation <- NULL
  if (!rail) {
    s <- build(s,h,1)$done
    isolated <- build(s,end,2,TRUE)$done
    isolation <- c(free(isolated), free(build(isolated,h,3)$done))
    s <- build(s,end,2)$done
  }
  cut <- r$cut_pipeline(s,h,side)
  restored <- build(cut,h,if (rail) 1 else 3)
  list(before = free(s), cut = free(cut), immediately = restored$immediately, restored = free(restored$done),
       halted = restored$halted, stopped = restored$stopped, isolation = isolation)
}
mixed <- function() {
  s <- foot()
  s <- r$add_custom_unit(s, "Armor", "German", "C3919", r$strength_of("Pz IV D", 4), category = "tank")
  s$weather$kind <- "hot"
  s <- r$spend_water(at(r$add_dump(s, "C3919", "axis", water = 10), "water"))
  pending <- r$get_mark(s, s$units$unit_id[2], "water due")
  paid <- r$charge_vehicle_water(s, s$units$unit_id[2])
  list(pending = pending, stock = sum(s$supplies$water), paid = sum(paid$supplies$water))
}
out <- list(unlimited = lapply(c("C4807","C0919"), unlimited), pipe = pipe(), rail = pipe(TRUE),
            heat = as.list(r$construction_plan("pipeline", "hot")),
            crew = vapply(c("engineer company","engineer battalion","engineer hq"), function(kind)
              r$construction_crew_ok("pipeline", data.frame(kind = kind, nation = "Commonwealth", toe = 1)),
              FALSE, USE.NAMES = FALSE),
            mixed = mixed(), erratum = correction[[1]], rounding = lapply(c(24,25), rounding),
            evaporation = lapply(c(1,46,47), evaporation), drinking = lapply(c("normal", "hot"), drinking),
            bir = well("B3406"), village = well("C4020"), wells = wells(), denial = denial(),
            ration = ration(), cooking = lapply(c(-9,-10,-11), cooking), thirst = thirst(), road = road())
cat(jsonlite::toJSON(out, auto_unbox = TRUE, na = "null"))
`
const oracle = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
  ['--vanilla','-',rules,loader], {input:source, encoding:'utf8'}))

const L = globalThis.SandLogistics
const hex = 'C3919'
const mapData = key => JSON.parse(readFileSync(new URL('../vendor/cna/data/map/' + key + '.json',import.meta.url)))[key]
const map = {hexes:mapData('hexes'),edges:mapData('hexsides'),places:mapData('places')}
function foot(h = hex, toe = 4, id = 'i', side = 'axis') {
  return {id, name:'Infantry', unit_type:'Infantry Bn-Eq', equivalent:'battalion', kind:'combat',
    side, nation:side === 'axis' ? 'it' : 'cw', location:{hex:h}, toe, cp_spent:0, cpa:'10'}
}
function context(pieces, phase = 'stores', dice = [], side = 'axis', turn = 1) {
  const effects = []
  const c = {side, turn, stage:1, group:1, scenario:'campaign-game', phase, map,
    view:{pieces:Object.fromEntries(pieces.map(p => [p.id,p])),weather:'normal',zoc:{}},
    effects, effect:e => effects.push(e), emit:() => {},
    roll:() => {
      assert.ok(dice.length, 'unexpected die in ' + phase)
      return dice.shift()
    }}
  c.logistics = L.create(c)
  for (const army of ['axis','cw']) Object.assign(c.logistics[army],{dumps:{},trucks:[],dummies:[]})
  return c
}
function issue(c) {
  L.begin(c)
  L.finish(c)
}
const offers = (c,id) => L.options(c).some(x => x.id === id)
function choose(c,id) {
  assert.ok(offers(c,id), 'missing ' + id)
  L.act(c,id)
}
function field(h, dice) {
  const c = context([foot(h)],'logistics',dice)
  L.begin(c)
  return c
}

test('2:22–2:25 | actual draw and depletion dice at both sites under the 52.13 correction', () => {
  const corrections = globalThis.SimLibrary.read('52.13').corrections.filter(x => x.id === '52.13')
  assert.equal(oracle.erratum.effect, 'override')
  assert.equal(corrections.length, 1)
  for (const key of ['kind','effect','text']) assert.equal(corrections[0][key], oracle.erratum[key])
  for (const site of [oracle.bir, oracle.village]) {
    const {hex:h, place, rows} = site
    assert.equal(map.hexes.find(x => x.id === h).settlement, place)
    assert.deepEqual(rows.map(x => x.roll), [1,2,3,4,5,6])
    assert.deepEqual(rows.filter(x => x.second).map(x => x.roll), place === 'bir' ? [4,5,6] : [5,6])
    for (const {roll,water,second,dry} of rows) {
      for (const check of [1,2]) {
        const dice = [roll,check]
        const c = field(h,dice)
        choose(c,'draw-'+h)
        assert.deepEqual(dice, second ? [] : [check])
        assert.equal(c.logistics.axis.dumps[h].water, water)
        assert.equal(!!c.logistics.wells[h].depleted, check === 1 && dry)
        assert.deepEqual(c.effects, [])
      }
    }
  }
})

test('2:24–2:25 | B3406 remains dry through rain elsewhere, then refills', () => {
  const h = 'B3406'
  const c = field(h,[6,1,2])
  choose(c,'draw-'+h)
  const water = () => L.available(c,h,'water')
  const dry = () => c.logistics.wells[h].depleted
  const stock = [water()], status = [dry()]
  for (const sheets of [['C','D'],['A','B']]) {
    c.stage++
    c.view.weather = {rainstorm:{sheets}}
    L.begin(c)
    status.push(dry())
    if (offers(c,'draw-'+h)) L.act(c,'draw-'+h)
    stock.push(water())
  }
  assert.deepEqual(status, oracle.wells.dry)
  assert.deepEqual(stock, oracle.wells.remaining)
})

test('52.13 | distinguish the R helper from the native order and automatic issue', () => {
  const h = 'B3406'
  const c = field(h,[1])
  choose(c,'draw-'+h)
  assert.equal(offers(c,'draw-'+h), false)
  assert.equal(L.available(c,h,'water'), 50)
  assert.equal(oracle.wells.redraw, 100)
  const automatic = field(h,[1])
  L.finish(automatic)
  assert.equal(automatic.logistics.axis.units.i.dry, 0)
  assert.equal(L.available(automatic,h,'water'), 49)
  assert.equal(oracle.wells.automatic, 1)
})

test('2:27–2:29 | field denial, discovery, two recovery attempts and restored draw', () => {
  const h = 'C4020'
  const c = field(h,[1,4,3,1])
  const denied = () => c.logistics.wells[h].poisoned
  choose(c,'poison-'+h)
  const status = [denied()]
  c.side = 'cw'
  c.stage++
  c.view.pieces = {b:foot(h,4,'b','cw')}
  L.begin(c)
  assert.equal(offers(c,'sweeten-'+h), false)
  choose(c,'draw-'+h)
  const stock = [L.available(c,h,'water')]
  status.push(denied())
  for (let attempt = 1; attempt <= 2; attempt++) {
    choose(c,'sweeten-'+h)
    status.push(denied())
  }
  choose(c,'draw-'+h)
  stock.push(L.available(c,h,'water'))
  assert.deepEqual(status, oracle.denial.denied)
  assert.deepEqual(stock, oracle.denial.water)
  const [deny,first,both] = oracle.denial.cp
  assert.deepEqual(c.effects.map(e => [e.piece,e.amount]), [['i',deny],['b',first],['b',both-first]])
})

function lose(c, unit) {
  const lost = c.effects.filter(e => e.kind === 'loss' && e.piece === unit.id).reduce((n,e) => n+e.amount,0)
  unit.toe -= lost
  return lost
}

test('2:03–2:05 | 25 TOE, half rations, six missed weeks and replenishment', () => {
  const r = oracle.ration
  const unit = foot(hex,25)
  const c = context([unit])
  const stock = L.deposit(c,hex,{stores:100,water:1})
  L.begin(c)
  assert.equal(r.refused, '51.23')
  assert.equal(offers(c,'half-'+hex), false)
  L.finish(c)
  assert.equal(100-stock.stores, r.full)
  c.turn++
  Object.assign(stock,{stores:50,water:1})
  L.begin(c)
  choose(c,'half-'+hex)
  L.finish(c)
  assert.equal(50-stock.stores, r.half)
  const limits = L.restrictions(c,['i'])
  assert.deepEqual([limits.noExcess,limits.noEnemyZoc], r.restricted)
  assert.equal(r.missed.length, 6)
  for (const expected of r.missed) {
    c.turn++
    c.effects.length = 0
    issue(c)
    assert.deepEqual([c.logistics.axis.units.i.short,lose(c,unit)], expected)
  }
  c.turn++
  stock.stores = unit.toe * 4
  issue(c)
  assert.deepEqual([c.logistics.axis.units.i.short,stock.stores], r.reset)
})

test('51.22 | half a point rounds up on each unit before stacking losses', () => {
  for (const {toe,lost,pooled} of oracle.rounding) {
    const units = [foot(hex,toe),foot(hex,toe,'j')]
    const c = context(units)
    issue(c)
    c.turn++
    issue(c)
    const losses = units.map(unit => lose(c,unit))
    assert.deepEqual(losses, lost)
    assert.notEqual(losses[0]+losses[1], pooled)
  }
})

test('2:05–2:06 | weekly fuel and water, then hot-stage evaporation of the remainder', () => {
  for (const {side,turn,weekly,hot} of oracle.evaporation) {
    const c = context([],'stores',[],side,turn)
    const stock = L.deposit(c,hex,{water:100,fuel:100})
    issue(c)
    assert.deepEqual([stock.water,stock.fuel], weekly)
    c.phase = 'logistics'
    c.view.weather = 'hot'
    issue(c)
    assert.deepEqual([stock.water,stock.fuel], hot)
  }
})

test('2:25–2:26 | Italian battalion cooking, missing water at the cohesion threshold, recovery', () => {
  for (const {level,dry,fed} of oracle.cooking) {
    const unit = foot()
    unit.cohesion = {level}
    const c = context([unit])
    const stock = L.deposit(c,hex,{stores:32})
    for (const row of [dry,fed]) {
      if (row === fed) {
        c.turn++
        stock.water = 1
      }
      issue(c)
      assert.deepEqual([stock.stores,stock.water], [row.stores,row.water])
      const flags = L.restrictions(c,['i'])
      assert.equal(flags.noExcess, !row.excess)
      // R rewrites the number temporarily. Native keeps a separate effective flag.
      assert.equal(flags.pastaDisorganised, row.cohesion === -26)
      assert.equal(unit.cohesion.level, level)
      if (row === fed) assert.equal(row.cohesion, level)
    }
  }
})

test('52.4 and 52.5 | unit water use, dry-stage restrictions and repeated strength loss', () => {
  for (const {weather,spent} of oracle.drinking) {
    const c = context([foot(),foot(hex,25,'j')],'logistics')
    const stock = L.deposit(c,hex,{water:10})
    c.view.weather = weather
    issue(c)
    assert.equal(10-stock.water, spent)
  }
  const unit = foot()
  const c = context([unit],'logistics')
  for (const [index,row] of oracle.thirst.entries()) {
    c.stage = index+1
    c.effects.length = 0
    issue(c)
    lose(c,unit)
    const flags = L.restrictions(c,['i'])
    assert.deepEqual([c.logistics.axis.units.i.dry,unit.toe], [row.dry,row.toe])
    assert.deepEqual([flags.noMove,flags.noAssault,flags.noExcess], row.barred)
    assert.equal(flags.defenceMultiplier, row.defence)
  }
})

test('53.24 and 53.25 | one road delivery accounts for water, carried fuel, CP and stores', () => {
  const r = oracle.road
  const from = 'C4020', to = 'C4021'
  const c = context([foot(to)],'convoy',[2,2])
  const origin = L.deposit(c,from,{stores:100,fuel:10,water:10,trucks:{medium:2}})
  const target = L.deposit(c,to,{ammo:0,stores:0,fuel:0,water:0})
  L.begin(c)
  const trucks = c.logistics.axis.trucks
  assert.equal(trucks[0].fuel, 12)
  const id = trucks[0].id
  const route = L.route(c,from,to)
  choose(c,'run-'+id+'-'+to+'-stores')
  const delivered = c.logistics.axis.trucks.find(t => t.hex === to)
  assert.equal(delivered.count, 2)
  assert.equal(delivered.fuel, r.on_board)
  assert.equal(delivered.cp, r.cp[2])
  assert.equal(route.cp, r.cp[1]-r.cp[0])
  assert.deepEqual([origin.water,origin.fuel], [r.water,r.fuel])
  assert.deepEqual([origin.stores,target.stores], r.stores)
  assert.equal(c.logistics.axis.received[to].stores, target.stores)
  assert.equal(r.refusal, '53.25')
  assert.equal(L.options(c).some(x => x.id.startsWith('run-'+delivered.id+'-')), false)
})

test('2:29–2:30 | inexhaustible water, distinct city and oasis upkeep', () => {
  for (const r of oracle.unlimited) {
    const h = r.hex
    const c = context([foot(h)])
    issue(c)
    const unit = c.logistics.axis.units.i
    assert.deepEqual([unit.short,unit.pasta], [r.missed,r.pasta])
    assert.equal(L.available(c,h,'stores'), r.stores)
    const water = field(h,[])
    assert.equal(r.denied, '52.16')
    assert.equal(offers(water,'poison-'+h), false)
    assert.equal(offers(water,'draw-'+h), false)
    assert.equal(L.available(water,h,'water') === Infinity, r.free)
    choose(water,'water-now')
    assert.equal(water.logistics.axis.units.i.dry, r.dry)
    assert.equal(L.available(water,h,'water'), Infinity)
  }
})

test('2:30–2:31 | build, cut and restore the field and railway water connections', () => {
  for (const rail of [false,true]) {
    const r = rail ? oracle.rail : oracle.pipe
    const side = rail ? 'cw' : 'axis'
    const upstream = rail ? 'D3133' : 'C4707'
    const end = rail ? 'D3714' : 'C4607'
    const crew = {...foot(upstream,4,'i',side),unit_type:'Engineer battalion'}
    const c = context([crew],'logistics',[],side)
    const connected = () => L.available(c,end,'water') === Infinity
    function build(h, restoration = false) {
      const d = L.deposit(c,h,{stores:9})
      assert.equal(offers(c,'pipe-'+h), false)
      d.stores++
      choose(c,'pipe-'+h)
      assert.equal(d.stores, 0)
      assert.equal(connected(), r.immediately)
      const fork = () => ({...c, logistics:structuredClone(c.logistics), works:structuredClone(c.works),
        view:{...c.view, workers_rested:[]}})
      if (!rail && h === end) {
        // A downstream segment can finish while the upstream feeder is cut.
        const island = fork()
        island.view.pieces = structuredClone(c.view.pieces)
        assert.equal(L.breakPipe(island,side,upstream,false),true)
        L.refresh(island)
        L.finish(island)
        island.view.workers_rested = ['i']
        globalThis.SandWorks.complete(island)
        assert.equal(island.works[0].left,0)
        globalThis.SandWorks.complete(island,null,[],true)
        assert.equal(island.works.length,0)
        const beforeRepair = L.available(island,end,'water') === Infinity
        island.stage++
        island.view.pieces.i.location.hex = upstream
        L.begin(island)
        L.deposit(island,upstream,{stores:10})
        choose(island,'pipe-'+upstream)
        L.finish(island)
        globalThis.SandWorks.complete(island)
        assert.equal(L.available(island,end,'water') === Infinity,false)
        globalThis.SandWorks.complete(island,null,[],true)
        assert.deepEqual(r.isolation,[false,true])
        assert.deepEqual([beforeRepair,L.available(island,end,'water') === Infinity], r.isolation)
      }
      if (restoration) {
        const halted = fork(), stopped = fork()
        globalThis.SandWorks.complete(halted)
        globalThis.SandWorks.complete(halted,null,[],true)
        assert.deepEqual({jobs:halted.works.length,connected:L.available(halted,end,'water') === Infinity}, r.halted)
        globalThis.SandWorks.act(stopped,'stop.i')
        assert.deepEqual({jobs:stopped.works.length,stores:L.available(stopped,h,'stores')}, r.stopped)
      }
      L.finish(c)
      c.view.workers_rested = ['i']
      globalThis.SandWorks.complete(c)
      assert.equal(c.works[0].left,0)
      assert.equal(connected(),false)
      globalThis.SandWorks.complete(c,null,[],true)
    }
    function relocate(h) {
      c.stage++
      crew.location.hex = h
      L.begin(c)
    }
    L.begin(c)
    if (!rail) {
      build(upstream)
      relocate(end)
      build(end)
    }
    assert.equal(connected(), r.before)
    assert.equal(L.breakPipe({...c,side:'axis'},side,upstream,rail), true)
    L.refresh(c)
    assert.equal(connected(), r.cut)
    if (!rail) relocate(upstream)
    build(upstream,true)
    assert.equal(r.immediately, false)
    assert.equal(connected(), r.restored)
  }
})

test('24.17, 24.21 and 52.24 | crew and extra heat costs before pipeline work', () => {
  const {crew,heat} = oracle
  const h = 'C4707'
  const pieces = [
    {unit_type:'Engineer company',equivalent:'company'},
    {unit_type:'Engineer battalion'},
    {kind:'hq',name:'Engineer ^E',unit_type:'Headquarters',equivalent:'headquarters'}
  ]
  assert.deepEqual(crew,[false,true,true])
  for (const [i,props] of pieces.entries()) {
    const c = context([{...foot(h,1,'i','cw'),...props}],'logistics',[],'cw')
    c.view.weather = 'hot'
    L.begin(c)
    const d = L.deposit(c,h,{stores:heat.stores,water:heat.water-1})
    assert.equal(offers(c,'pipe-'+h),false)
    d.water++
    assert.equal(offers(c,'pipe-'+h),crew[i])
    if (!crew[i]) continue
    choose(c,'pipe-'+h)
    assert.deepEqual([d.stores,d.water],[0,0])
    assert.equal(c.works[0].left,heat.stages)
  }
})

test('2:31 | hot water for one infantry battalion and four tank points', () => {
  const r = oracle.mixed
  const tank = {...foot(hex,4,'t'),nation:'de',unit_type:'Tank Bn-Eq'}
  const c = context([foot(),tank],'logistics')
  const d = L.deposit(c,hex,{water:10})
  c.view.weather = 'hot'
  issue(c)
  const reserved = c.logistics.axis.units.t.issue
  assert.equal(reserved, r.pending)
  assert.equal(d.water + reserved, r.stock)
  assert.equal(d.water, r.paid)
  c.phase = 'convoy'
  issue(c)
  assert.equal(d.water, r.stock)
})
