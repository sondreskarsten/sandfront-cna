//! Least-CP truck routes and the vehicles that use them.
use crate::data::data;
use crate::ledger::{KINDS, Kind, Lot, Plot, Stock, Transit, Truck, Wreck};
use crate::map::{Edge, feature::*, map, on_map};
use crate::raids::Ambush;
use crate::record::num;
use crate::run::{Res, Run, ensure, plural};
use crate::view::{Piece, Weather};
use indexmap::IndexMap;
use serde::Serialize;
use std::cell::RefCell;
use std::collections::hash_map::DefaultHasher;
use std::collections::{HashMap, HashSet};
use std::hash::{Hash, Hasher};
use std::rc::Rc;

#[derive(Debug, Clone, Serialize)]
pub struct Route {
    pub cp: f64,
    pub bp: f64,
    pub storm: f64,
    pub path: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct Leg {
    pub hex: String,
    pub cp: f64,
    pub bp: f64,
    pub storm: f64,
}

struct Node {
    hex: usize,
    cp: f64,
    bp: f64,
    storm: f64,
    prev: Option<usize>,
}

pub struct Plans {
    nodes: Vec<Node>,
    best: IndexMap<usize, usize>,
}

impl Plans {
    pub fn leg(&self, h: usize) -> Option<Leg> {
        self.best.get(&h).map(|&n| self.at(n))
    }
    fn at(&self, n: usize) -> Leg {
        let q = &self.nodes[n];
        Leg { hex: map().ids[q.hex].clone(), cp: q.cp, bp: q.bp, storm: q.storm }
    }
    /// The way to a hex, from the start.
    pub fn way(&self, h: usize) -> Vec<Leg> {
        let mut out = vec![];
        let mut at = self.best.get(&h).copied();
        while let Some(n) = at {
            out.push(self.at(n));
            at = self.nodes[n].prev;
        }
        out.reverse();
        out
    }
    pub fn legs(&self) -> impl Iterator<Item = Leg> {
        self.best.values().map(|&n| self.at(n))
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum Search {
    Light,
    Medium,
    Demolition,
}

pub struct Net {
    key: u64,
    pub blocked: HashSet<usize>,
    roads: HashSet<(usize, usize)>,
    damaged: HashSet<usize>,
    closed: HashSet<usize>,
    /// Minefields a convoy drives into: true for its own side's (8.37).
    mines: HashMap<usize, bool>,
    /// Hexes where engineers lead it through.
    guided: HashSet<usize>,
    rain: Vec<u8>,
    sand: Vec<u8>,
    plans: RefCell<HashMap<(usize, Search), Rc<Plans>>>,
}

thread_local!(static NETS: RefCell<Vec<Rc<Net>>> = const { RefCell::new(vec![]) });

pub struct Cost {
    pub cp: f64,
    pub bp: f64,
    pub sandy: bool,
}

impl Net {
    pub fn blocks(&self, h: &str) -> bool {
        map().id(h).is_some_and(|i| self.blocked.contains(&i))
    }
    pub fn paved(&self, a: usize, b: usize) -> bool {
        self.roads.contains(&(a, b))
    }
    /// The motorised cost of one hexside, or `None` where trucks cannot go.
    pub fn cost(&self, from: usize, edge: &Edge, light: bool) -> Option<Cost> {
        let m = map();
        let (a, b) = (m.at(from)?, m.at(edge.to)?);
        let f = edge.features;
        let on = |bit: u16| f & bit != 0;
        let sheet = m.ids[edge.to].as_bytes()[0];
        // A sandstorm spares the delta (§29.41).
        let (wet, sandy) = (self.rain.contains(&sheet), self.sand.contains(&sheet) && b.terrain != "delta");
        let through = on(RAILROAD) && !self.closed.contains(&from) && !self.closed.contains(&edge.to);
        let paved = on(ROAD) || self.paved(from, edge.to);
        let road = paved && !self.damaged.contains(&from) && !self.damaged.contains(&edge.to);
        let track = on(TRACK | UNFINISHED) || paved && (!road || wet);
        let near = |t: &str| a.terrain == t || b.terrain == t;
        if light && b.terrain == "desert"
            || !road && !through && (b.terrain == "swamp" || wet && near("delta"))
            || !light && !road && !track && near("salt-marsh")
            || !road && !through && (on(MAJOR_RIVER) || wet && on(MINOR_RIVER))
            || wet && !road && on(WADI)
            || on(ESCARPMENT) && (edge.up || !road && !track)
        {
            return None;
        }
        let dry = road && !wet;
        // §8.37: a track halves the terrain and the hexsides, but not the way
        // down an escarpment. Swamp has the road's price by rail, and by a wet
        // road that of a track through clear ground.
        let half = if track && !dry { 0.5 } else { 1. };
        let ground = data().ground.get(if b.terrain == "swamp" { "clear" } else { &b.terrain });
        let (mut cp, mut bp) = if dry || b.terrain == "swamp" && !road {
            (0.5, 0.5)
        } else {
            (ground.map_or(2., |g| (g.cp * half).max(0.5)), ground.map_or(0., |g| g.breakdown * half))
        };
        if on(ESCARPMENT) {
            cp += 8.;
            bp += 6.;
        }
        if !dry {
            for (bit, price, points) in [(SLOPE, if edge.up { 4. } else { 2. }, 2.), (RIDGE, 4., 2.), (MINOR_RIVER, 6., 1.)] {
                if on(bit) {
                    cp += price * half;
                    bp += points * half;
                }
            }
            if on(WADI) && wet {
                cp += 2.;
                bp = 0.5;
            } else if on(WADI) {
                cp += 4. * half;
                bp += 8. * half;
            }
        }
        let mut mines = 0.;
        if let Some(&own) = self.mines.get(&edge.to) {
            // Without engineers an enemy field takes the whole allowance.
            match (own, self.guided.contains(&edge.to)) {
                (true, true) => {}
                (true, false) => mines = 4.,
                (false, true) => {
                    mines = 4.;
                    bp += 2.;
                }
                (false, false) => return None,
            }
        }
        // Chart 54.2 note (F152 B): even a track costs light trucks
        // one extra point per hex and terrain feature crossed. A wet
        // road is still a road here, but a destroyed one is a track.
        if light && !road {
            bp += 1. + f64::from((f & (RIDGE | SLOPE | WADI | ESCARPMENT | MINOR_RIVER | MAJOR_RIVER)).count_ones());
        }
        Some(Cost { cp: if sandy { 2. * cp } else { cp } + mines, bp, sandy })
    }
    /// §54.14 measures medium truck CP to the enemy. Its occupied hex
    /// and ZOC must count in the measurement even though a real convoy
    /// may not enter them. Keep the survey separate from dispatch plans.
    pub fn remote_dump(&self, from: &str, enemies: Vec<&str>) -> bool {
        if enemies.is_empty() {
            return true;
        }
        let plans = self.search(from, Search::Demolition);
        enemies.into_iter().filter_map(|h| map().id(h)).all(|id| {
            plans.best.get(&id).is_none_or(|&n| plans.nodes[n].cp >= 20.)
        })
    }
    pub fn reach(&self, from: &str, light: bool) -> Rc<Plans> {
        self.search(from, if light { Search::Light } else { Search::Medium })
    }
    fn search(&self, from: &str, mode: Search) -> Rc<Plans> {
        let Some(start) = map().id(from) else { return Rc::new(Plans { nodes: vec![], best: IndexMap::new() }) };
        let max = match mode { Search::Light => 40, Search::Medium => 30, Search::Demolition => 20 };
        let light = mode == Search::Light;
        if let Some(p) = self.plans.borrow().get(&(start, mode)) {
            return p.clone();
        }
        let mut buckets: Vec<Vec<usize>> = vec![vec![]; max * 4 + 1];
        let mut plans = Plans {
            nodes: vec![Node { hex: start, cp: 0., bp: 0., storm: 0., prev: None }],
            best: IndexMap::from([(start, 0)]),
        };
        buckets[0].push(0);
        let limit = max as f64;
        for b in 0..buckets.len() {
            let mut i = 0;
            while i < buckets[b].len() {
                let q = buckets[b][i];
                i += 1;
                let (here, cp, bp, storm) = { let n = &plans.nodes[q]; (n.hex, n.cp, n.bp, n.storm) };
                if plans.best[&here] != q || cp >= limit {
                    continue;
                }
                let Some(cell) = map().at(here) else { continue };
                for e in &cell.adj {
                    if mode != Search::Demolition && self.blocked.contains(&e.to) {
                        continue;
                    }
                    let Some(cost) = self.cost(here, e, light) else { continue };
                    let (cp, bp) = (cp + cost.cp, bp + cost.bp);
                    if cp > limit || plans.best.get(&e.to).is_some_and(|&o| {
                        let old = &plans.nodes[o];
                        old.cp < cp || old.cp == cp && old.bp <= bp
                    }) {
                        continue;
                    }
                    let n = plans.nodes.len();
                    plans.nodes.push(Node { hex: e.to, cp, bp, storm: storm + if cost.sandy { cost.cp } else { 0. }, prev: Some(q) });
                    plans.best.insert(e.to, n);
                    buckets[(cp * 4. + 0.5).floor() as usize].push(n);
                }
            }
        }
        let plans = Rc::new(plans);
        self.plans.borrow_mut().insert((start, mode), plans.clone());
        plans
    }
    /// The same ground with other hexes closed.
    pub fn reopened(&self, blocked: HashSet<usize>) -> Net {
        Net {
            key: 0, blocked, roads: self.roads.clone(), damaged: self.damaged.clone(), closed: self.closed.clone(),
            mines: self.mines.clone(), guided: self.guided.clone(),
            rain: self.rain.clone(), sand: self.sand.clone(), plans: RefCell::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Hop {
    pub cp: f64,
    pub cost: f64,
    water: f64,
    count: f64,
    to: String,
    from: String,
    truck: String,
    pub arrived: f64,
    pub stages: f64,
}

/// A convoy loaded and sent in one order.
#[derive(Debug, Clone)]
pub struct Job {
    pub count: f64,
    pub kind: Option<Kind>,
    pub keep: bool,
    pub n: f64,
    pub from: String,
    pub to: String,
    pub cp: f64,
    pub cost: f64,
    pub extra: f64,
    pub water: f64,
    pub leg: Leg,
    pub stages: f64,
}

/// A plotted route with every charge worked out.
#[derive(Debug, Clone)]
pub struct Quote {
    pub from: String,
    pub to: String,
    pub cp: f64,
    pub cost: f64,
    pub water: f64,
    pub count: f64,
    extra: f64,
    pub kind: Option<Kind>,
    pub n: f64,
    leg: Leg,
    unload: bool,
    fuel_at_source: f64,
    water_at_source: f64,
    use_fuel: f64,
    use_water: f64,
}

pub struct RoadInfo {
    pub length: f64,
    pub elapsed: f64,
    pub unit: f64,
    pub budget: f64,
}

pub fn road_info(t: &Truck) -> RoadInfo {
    let q = t.transit.get().unwrap();
    let unit = t.count * data().load(&t.class).fuel_capacity;
    let left = q.left.num();
    let length = q.length.get().copied().filter(|&n| n != 0.).unwrap_or(if t.hex == "Tunisia" { 4. } else { 2. });
    RoadInfo {
        length,
        elapsed: q.elapsed.get().copied().unwrap_or((length - left).max(0.)),
        unit,
        budget: q.budget.get().copied().unwrap_or(left * unit),
    }
}

impl<'a> Run<'a> {
    pub fn routing(&self) -> Rc<Net> {
        let enemy = self.enemy_hexes();
        let barred = self.zones();
        let v = self.v;
        let (rain, sand) = match &v.weather {
            Weather::Storm { rainstorm, sandstorm } => {
                let sheets = |s: &Option<crate::view::Sheets>| s.iter().flat_map(|s| &s.sheets).map(|x| x.as_bytes()[0]).collect();
                (sheets(rainstorm), sheets(sandstorm))
            }
            Weather::Name(_) => (vec![], vec![]),
        };
        let mut hash = DefaultHasher::new();
        let mines: Vec<(&str, bool)> = v.minefields.iter().map(|(h, f)| (h.as_str(), f.side == self.side)).collect();
        let guided: Vec<&str> = mines.iter().map(|m| m.0)
            .filter(|h| self.own().any(|p| p.hex() == Some(h) && p.leads_through_mines())).collect();
        (self.side, &rain, &sand, &enemy, &barred, &v.built_hexsides.roads, &v.destroyed_roads, &v.destroyed_railroads, &mines, &guided)
            .hash(&mut hash);
        let key = hash.finish();
        NETS.with(|nets| {
            let mut nets = nets.borrow_mut();
            if let Some(net) = nets.iter().find(|n| n.key == key) {
                return net.clone();
            }
            let m = map();
            let set = |list: &[String]| list.iter().filter_map(|h| m.id(h)).collect::<HashSet<_>>();
            let mut blocked = set(&barred);
            blocked.extend(enemy.iter().filter_map(|h| m.id(h)));
            let roads = v.built_hexsides.roads.iter().filter_map(|[a, b]| Some((m.id(a)?, m.id(b)?)))
                .flat_map(|(a, b)| [(a, b), (b, a)]).collect();
            let net = Rc::new(Net {
                key, blocked, roads, damaged: set(&v.destroyed_roads), closed: set(&v.destroyed_railroads), rain, sand,
                mines: mines.iter().filter_map(|&(h, own)| Some((m.id(h)?, own))).collect(),
                guided: guided.iter().filter_map(|h| m.id(h)).collect(),
                plans: RefCell::default(),
            });
            if nets.len() == 4 {
                nets.remove(0);
            }
            nets.push(net.clone());
            net
        })
    }
    pub fn route(&self, from: &str, to: &str, class: &str) -> Option<Route> {
        if !crate::ledger::TYPES.contains(&class) {
            return None;
        }
        let plans = self.routing().reach(from, class == "light");
        let mut q = &plans.nodes[*plans.best.get(&map().id(to)?)?];
        let mut out = Route { cp: q.cp, bp: q.bp, storm: q.storm, path: vec![] };
        while let Some(prev) = q.prev {
            out.path.push(map().ids[q.hex].clone());
            q = &plans.nodes[prev];
        }
        out.path.reverse();
        Some(out)
    }
    pub fn reach_draft(&self, from: &str, class: &str) -> Option<Rc<Plans>> {
        let net = self.routing();
        if !crate::ledger::TYPES.contains(&class) || map().cell(from).is_none() || net.blocks(from) {
            return None;
        }
        Some(net.reach(from, class == "light"))
    }

    pub(crate) fn breakdown(&mut self, id: &str, bp: f64, storm: f64, cp: f64) -> Res<f64> {
        let hot = self.v.hot();
        let c = &self.v.clock;
        let phase = format!("{}/{}/{}", self.status(), c.phase, c.half);
        let t = self.truck_mut(id)?;
        // §§21.37, 29.45: half of the points of this phase, not of the stage.
        if !t.phase.is(&phase) {
            t.phase.set(phase);
            t.phase_cp.set(0.);
            t.storm = 0.;
        }
        t.phase_cp.set(t.phase_cp.num() + cp);
        t.bp += bp;
        t.storm += storm;
        if t.bp <= 3. {
            return Ok(0.);
        }
        let bands = &data().breakdown;
        let column = bands.iter().position(|(top, _)| top.is_none_or(|n: f64| t.bp.ceil() <= n)).unwrap() as f64;
        let sandy = t.storm > 0. && t.storm >= t.phase_cp.num() / 2.;
        let column = (bands.len() as f64 - 1.).min(column - 2. + f64::from(u8::from(hot)) + f64::from(u8::from(sandy)));
        if column <= t.column {
            return Ok(0.);
        }
        t.column = column;
        let d = self.roll()? * 10. + self.roll()?;
        let pct = crate::data::result(&bands[column as usize].1, d);
        let t = self.truck_mut(id)?;
        let n = if pct == 10. && t.count == 1. { 0. } else { (t.count * pct / 100.).ceil() };
        if n != 0. {
            let (mut cargo, fuel) = (t.cargo.clone(), t.fuel);
            t.lose(n);
            for k in KINDS {
                *cargo.slot(k) -= t.cargo.get(k);
            }
            let mut w = Wreck { hex: t.hex.clone(), class: t.class.clone(), count: n, ..Wreck::default() };
            w.cargo.set(cargo);
            w.fuel.set(fuel - t.fuel);
            let note = format!("{} · {} {} truck points broke down on {} (§21.38).", w.hex, num(n), w.class, num(d));
            self.mine().wrecks.push(w);
            self.emit(note);
        }
        Ok(n)
    }
    fn drive_fee(&self, t: &Truck, prior: f64, cp: f64, count: f64) -> f64 {
        self.blocks(prior, cp) * data().load(&t.class).fuel_rate * count
    }
    pub fn plotted_leg(&self, from: &str, light: bool, path: &[String], with_combat: bool) -> Option<Leg> {
        let m = map();
        let net = self.routing();
        let mut leg = Leg { hex: from.into(), ..Leg::default() };
        for h in path {
            let a = m.id(&leg.hex)?;
            let edge = m.at(a)?.adj.iter().find(|e| m.ids[e.to] == *h)?;
            if !with_combat && net.blocks(h) {
                return None;
            }
            let cost = net.cost(a, edge, light)?;
            leg.hex.clone_from(h);
            leg.cp += cost.cp;
            leg.bp += cost.bp;
            if cost.sandy {
                leg.storm += cost.cp;
            }
        }
        Some(leg)
    }
    /// For an optional move the carriers must be able to follow. Quote
    /// their incremental fuel separately from their riders' own tanks.
    pub fn carrier_fuel(&self, ids: &[String], cp: f64, path: &[String]) -> Option<f64> {
        let s = self.me();
        if !ids.iter().any(|id| s.units.get(id).is_some_and(|u| u.carrier.is_some())) {
            return Some(0.);
        }
        let now = self.status();
        let mut need = 0.;
        let mut fuel = 0.;
        let mut origin = "";
        for id in crate::data::unique(ids.iter().cloned()) {
            let Some(t) = s.carrier(&id) else { continue };
            let from = self.v.piece(&id).and_then(Piece::hex)?;
            if s.units[&id].thirsty() {
                return None;
            }
            origin = from;
            let prior = if t.driving.is(&now) { t.drive.num() } else { 0. };
            let bill = self.drive_fee(t, prior, cp, t.count);
            fuel += bill;
            need += (bill - t.fuel - t.cargo.fuel).max(0.);
            self.plotted_leg(from, t.class == "light", path, true)?;
        }
        (need == 0. || need <= self.stocked(origin, Kind::Fuel)).then_some(fuel)
    }
    pub fn dismount(&mut self, id: &str, reason: &str) -> Res<()> {
        let Some(rider) = self.truck_mut(id)?.rider.clear() else { return Ok(()) };
        let p = self.v.piece(&rider);
        if let Some(u) = self.ledger.army_mut(p.map_or(self.side, |p| p.side)).units.get_mut(&rider) {
            u.carrier.clear();
        }
        if let Some(p) = p.filter(|p| p.fights()) {
            self.effect("motorise", &rider, 0.);
            self.emit(format!("{} · dismounted from {id} · {reason}.", p.name));
        }
        Ok(())
    }
    pub fn escort(&mut self, ids: &[String], cp: f64, path: &[String], forced: bool) -> Res<()> {
        if path.is_empty() || !(cp > 0.) {
            return Ok(());
        }
        let trucks: Vec<(String, String)> = self.me().trucks.iter()
            .filter_map(|t| Some((t.id.clone(), t.attached.clone().filter(|a| ids.contains(a))?))).collect();
        if trucks.is_empty() {
            return Ok(());
        }
        let m = map();
        let net = self.routing();
        let now = self.status();
        for (id, leader) in trucks {
            let t = self.truck_mut(&id)?;
            if !t.driving.is(&now) {
                t.reset_drive(&now);
            }
            let light = t.class == "light";
            let p = self.v.piece(&leader);
            let name = p.map_or("", |p| p.name.as_str());
            let from = p.and_then(Piece::hex).map_or_else(|| self.truck(&id).map(|t| t.hex.clone()), |h| Ok(h.to_owned()))?;
            let (mut bp, mut storm) = (0., 0.);
            let mut here = from.clone();
            let mut block = "";
            let mut marsh: Option<String> = None;
            for h in path {
                let a = m.id(&here);
                let edge = a.and_then(|a| m.at(a)).and_then(|c| c.adj.iter().find(|e| m.ids[e.to] == *h));
                let Some(cost) = edge.and_then(|e| net.cost(a.unwrap(), e, light)) else {
                    let track = edge.is_some_and(|e| e.features & (TRACK | ROAD | UNFINISHED) != 0 || net.paved(a.unwrap(), e.to));
                    if edge.is_some() && !track && !light && m.terrain(h) == Some("salt-marsh") {
                        marsh = Some(h.clone());
                    } else {
                        block = "impassable truck route";
                    }
                    break;
                };
                bp += cost.bp;
                if cost.sandy {
                    storm += cost.cp;
                }
                here.clone_from(h);
            }
            let t = self.truck(&id)?;
            let fuel = self.drive_fee(t, t.drive.num(), cp, t.count);
            let issued = t.rider.get().and_then(|r| self.me().units.get(r)).is_some_and(|u| u.issue != 0.);
            let water = if t.drive.num() != 0. || issued { 0. } else { t.count * self.v.daily() };
            let extra = (fuel - t.fuel - t.cargo.fuel).max(0.);
            let draw = (water - t.cargo.water).max(0.);
            let ridden = t.rider.is_some();
            if block.is_empty() && extra > self.stocked(&from, Kind::Fuel) {
                block = "fuel";
            }
            if block.is_empty() && draw > self.stocked(&from, Kind::Water) {
                block = "water";
            }
            if !block.is_empty() {
                if ridden {
                    ensure(forced, format!("§53.22 {id} cannot carry {name} · {block}."))?;
                    self.dismount(&id, block)?;
                }
                let t = self.truck_mut(&id)?;
                t.hex.clone_from(&from);
                t.attached = None;
                t.moved.set(true);
                self.emit(format!("{from} · {id} left behind{} · {block}.", if forced { " in withdrawal" } else { "" }));
                continue;
            }
            self.draw_from(&from, Kind::Fuel, extra)?;
            self.draw_from(&from, Kind::Water, draw)?;
            let t = self.truck_mut(&id)?;
            let tank = (fuel - extra).min(t.fuel);
            t.fuel -= tank;
            t.cargo.paid(Kind::Fuel, fuel - extra - tank);
            t.cargo.paid(Kind::Water, water - draw);
            t.cp += cp;
            t.drive.set(t.drive.num() + cp);
            t.hex = marsh.clone().unwrap_or_else(|| here.clone());
            t.moved.set(true);
            if let Some(marsh) = marsh {
                let rider = self.truck(&id)?.rider.get().cloned();
                if let Some(rider) = &rider {
                    self.dismount(&id, "salt marsh")?;
                    self.effect("marsh", rider, 0.);
                }
                let t = self.truck_mut(&id)?;
                if let Some(rider) = rider.filter(|_| p.is_some_and(|p| p.carriable == "gun")) {
                    t.guns.set(rider);
                }
                t.abandoned.set(now.clone());
                t.attached = None;
                self.emit(format!("{marsh} · {id} abandoned in salt marsh. An adjacent engineer can recover it."));
                continue;
            }
            if self.breakdown(&id, bp, storm, cp)? != 0. && ridden {
                self.dismount(&id, "truck breakdown")?;
            }
            self.emit(format!("{id} followed {name} to {here} · {} fuel, {} water.", num(fuel), num(water)));
        }
        self.mine().trucks.retain(|t| t.count > 0.);
        Ok(())
    }

    pub fn reserve(&self, h: &str, k: Kind) -> f64 {
        let free = self.unlimited(h, k);
        if !free && (self.me().loose.at(h).is_some() && k != Kind::Water || !self.me().dumps.contains_key(h)) {
            return 0.;
        }
        (self.stocked(h, k) - self.me().received.get(h).map_or(0., |r| r.get(k))).max(0.)
    }
    /// What the pieces at a hex still want, and what the hex can spare.
    pub fn demand(&self, list: &[&Piece], h: &str) -> (Stock, Stock) {
        let s = self.me();
        let (mut out, mut surplus) = (Stock::default(), Stock::default());
        for p in list {
            let blank = crate::run::unit_for(p);
            let u = s.units.get(&p.id).unwrap_or(&blank);
            out.ammo += (2. * p.face.full_shot - u.ammo).max(0.);
            out.stores += p.stores_need();
            out.fuel += (p.fuel_issue() - u.fuel).max(0.);
            out.water += 3. * self.water_need(p) + if p.pasta() { 1. } else { 0. };
        }
        for k in KINDS {
            let oasis = k == Kind::Stores && map().settlement(h) == Some("oasis");
            let have = if oasis { f64::INFINITY } else { self.stocked(h, k) };
            let loaded = s.trucks.iter().filter(|t| t.hex == h && t.parked()).fold(0., |n, t| n + t.cargo.get(k));
            let need = (out.get(k) - loaded).max(0.);
            let received = s.received.get(h).map_or(0., |r| r.get(k));
            *surplus.slot(k) = (self.reserve(h, k) - (need - received).max(0.)).max(0.);
            *out.slot(k) = (need - have).max(0.);
        }
        (out, surplus)
    }
    pub fn split(&mut self, id: &str, n: f64) -> Res<String> {
        let t = self.truck(id)?.clone();
        if n == t.count {
            return Ok(id.into());
        }
        let new = self.park(&t.hex, &t.class, n, None)?.ok_or("Invalid truck count.")?;
        let fuel = (t.fuel * n / t.count).floor();
        let m = self.truck_mut(&new)?;
        m.fuel = fuel;
        (m.cp, m.bp, m.storm, m.column) = (t.cp, t.bp, t.storm, t.column);
        if let Some(&n) = t.drive.get() {
            m.drive.set(n);
        }
        if let Some(stage) = t.driving.get() {
            m.driving.set(stage.clone());
        }
        if let Some(phase) = t.phase.get() {
            m.phase.set(phase.clone());
            m.phase_cp.set(t.phase_cp.num());
        }
        if let Some(&moved) = t.moved.get() {
            m.moved.set(moved);
        }
        let t = self.truck_mut(id)?;
        t.fuel -= fuel;
        t.count -= n;
        Ok(new)
    }
    fn unladen(&mut self, id: &str, h: &str) -> Res<()> {
        self.mark_loose(h);
        let t = self.truck_mut(id)?;
        t.staged.clear();
        let cargo = std::mem::take(&mut t.cargo);
        let s = self.mine();
        s.stock(h, &cargo);
        s.remember(h, &cargo);
        Ok(())
    }
    // §§52.42, 52.45. A park can still take a load when the only
    // cargo is its own driving water. Keep staged stock for local issue.
    pub(crate) fn can_load_convoy(&self, t: &Truck) -> bool {
        t.cargo.total() == 0. || (on_map(&t.hex) && !t.staged.yes() && t.rider.is_none()
            && t.cargo.total() == t.cargo.water && t.cargo.water <= t.count * self.v.daily())
    }
    pub fn shipment(&self, t: &Truck, to: &str, leg: &Leg, kind: Option<Kind>, mut n: f64, outgoing: &Stock) -> Option<Job> {
        let row = data().load(&t.class);
        let keep = matches!(kind, Some(Kind::Water | Kind::Fuel)) && !self.has_dump(to);
        let cp = leg.cp + if kind.is_none() { 0. } else if keep { 2. } else { 4. };
        if t.cp + cp > row.cpa_convoy || !self.can_load_convoy(t) || t.attached.is_some() || !t.parked() || t.moved.yes() {
            return None;
        }
        let daily = self.v.daily();
        let mut count = t.count.min(((outgoing.water + t.cargo.water) / daily).floor());
        let per_truck = (leg.cp / 5.).ceil();
        let more = (per_truck - (t.fuel / t.count).floor()).max(0.);
        if more != 0. {
            count = count.min((outgoing.fuel / more).floor());
        }
        if count == 0. {
            return None;
        }
        if let Some(k) = kind {
            let source = outgoing.get(k);
            let room = if keep { f64::INFINITY } else { (self.yard(to, k) - self.held(to, k)).max(0.) };
            let overhead = match k {
                Kind::Water => daily,
                Kind::Fuel => more,
                _ => 0.,
            };
            let lift = row.get(k);
            if t.cargo.water > 0. {
                // §54.2 checks room at loading. Water already aboard
                // occupies space until the trucks spend CP. For a water
                // delivery the issue is taken from the combined load.
                let limits = |c: f64| {
                    let aboard = t.cargo.water.min(c * daily);
                    let capacity = if k == Kind::Water { c * (lift - daily) }
                        else { ((c - aboard / row.water) * lift + 1e-8).floor() };
                    let cost = c * overhead - if k == Kind::Water { aboard } else { 0. };
                    (capacity, n.min(room).min(source - cost))
                };
                // Lift increases with group size, available stock can
                // fall. Test both truck counts around their crossing.
                let (mut lo, mut hi) = (1., count);
                while lo < hi {
                    let mid = ((lo + hi) / 2.).floor();
                    let (deck, need) = limits(mid);
                    if deck < need { lo = mid + 1.; } else { hi = mid; }
                }
                let (deck, need) = limits(lo);
                let (prev, want) = limits(lo - 1.);
                (count, n) = if lo > 1. && prev.min(want) >= deck.min(need) {
                    (lo - 1., prev.min(want))
                } else {
                    (lo, deck.min(need))
                };
            } else {
                count = count.min((n.min(room) / lift).ceil()).min((source / (lift + overhead)).ceil());
                n = n.min(room).min(source - count * overhead).min(count * lift);
            }
            if n <= 0. || count == 0. {
                return None;
            }
        }
        let cost = per_truck * count;
        Some(Job {
            count, kind, keep, n, from: t.hex.clone(), to: to.into(), cp, cost,
            extra: (cost - (t.fuel * count / t.count).floor()).max(0.),
            water: count * daily, leg: leg.clone(), stages: 0.,
        })
    }
    pub fn dispatch(&mut self, id: &str, job: &Job) -> Res<Option<String>> {
        let now = self.status();
        let class = self.truck(id)?.class.clone();
        // Pay before splitting. The moving trucks use their share first
        // and the trucks left at the source retain all unused water.
        let aboard = self.truck_mut(id)?.cargo.paid(Kind::Water, job.water);
        let dest = self.split(id, job.count)?;
        self.draw_from(&job.from, Kind::Water, job.water - aboard)?;
        self.draw_from(&job.from, Kind::Fuel, job.extra)?;
        self.truck_mut(&dest)?.fuel += job.extra - job.cost;
        if let Some(k) = job.kind {
            self.draw_from(&job.from, k, job.n)?;
            *self.truck_mut(&dest)?.cargo.slot(k) = job.n;
        }
        let (from, to) = (&job.from, &job.to);
        let caught = if job.stages != 0. { None } else { self.ambush_on(from, to, &class)? };
        let (cut, back, halted);
        let (job, to) = match &caught {
            Some(a) => {
                cut = Job { leg: a.leg.clone(), keep: true, cp: job.cp - job.leg.cp + a.leg.cp, ..job.clone() };
                back = job.count * ((job.leg.cp / 5.).ceil() - (a.leg.cp / 5.).ceil());
                halted = a.leg.hex.clone();
                self.refuel(&dest, back)?;
                (&cut, &halted)
            }
            None => (job, to),
        };
        let t = self.truck_mut(&dest)?;
        if job.stages != 0. {
            let mut q = Transit::default();
            q.left.set(job.stages);
            q.to.set(to.clone());
            q.loaded.set(now);
            q.length.set(job.stages);
            q.elapsed.set(0.);
            q.budget.set(job.cost);
            q.personnel.set(job.kind.is_none());
            t.moved.set(true);
            t.transit.set(q);
            let load = job.kind.map_or("replacements".into(), |k| format!("{} {k}", num(job.n)));
            self.emit(format!("{from} → {to} · {} trucks loaded with {load} · {} stages of travel from next stage.",
                num(job.count), num(job.stages)));
            return Ok(Some(dest));
        }
        t.hex.clone_from(to);
        t.cp += job.cp;
        t.moved.set(true);
        t.drive.set(t.drive.num() + job.leg.cp);
        t.driving.set(now);
        let lost = self.breakdown(&dest, job.leg.bp, job.leg.storm, job.leg.cp)?;
        let t = self.truck_mut(&dest)?;
        let delivered = job.kind.map(|k| t.cargo.get(k));
        if t.count == 0. {
            self.mine().trucks.retain(|t| t.id != dest);
        } else if job.kind.is_some() {
            if job.keep {
                t.staged.set(true);
            } else {
                self.unladen(&dest, to)?;
            }
        }
        let load = job.kind.map_or(String::new(), |k| format!(", {} {k}", num(delivered.unwrap())));
        let arrived = job.count - lost;
        self.emit(format!("{from} → {to} · {} {class} truck{}{load}, {} CP, {} fuel, {} water.",
            num(arrived), plural(arrived), num(job.cp), num(job.cost), num(job.water)));
        if let Some(a) = &caught {
            self.ambushed(&dest, a)?;
        }
        Ok(None)
    }
    fn ambush_on(&mut self, from: &str, to: &str, class: &str) -> Res<Option<Ambush>> {
        if self.x.raids.as_deref().is_none_or(|s| s.watch.list().is_empty()) {
            return Ok(None);
        }
        let way = self.reach_draft(from, class).and_then(|p| Some(p.way(map().id(to)?))).unwrap_or_default();
        self.waylaid(&way)
    }
    /// The fuel a convoy halted on its way has left.
    fn refuel(&mut self, id: &str, n: f64) -> Res<()> {
        let t = self.truck_mut(id)?;
        t.fuel = (t.fuel + n).min(t.count * data().load(&t.class).fuel_capacity);
        Ok(())
    }
    pub fn manual_quote(&self, t: &Truck, plan: &Plot, leg: &Leg) -> Option<Quote> {
        let row = data().load(&t.class);
        let (from, to, count) = (&t.hex, &leg.hex, plan.count);
        let kind = Kind::parse(&plan.kind);
        let loaded = t.cargo.total() != 0.;
        if count > t.count || count == 0. || loaded && (count != t.count || plan.kind != "aboard") || leg.cp == 0. || to.is_empty() || from == to {
            return None;
        }
        let unload = !plan.keep && (kind.is_some() || loaded);
        let cp = leg.cp + if kind.is_some() { 2. } else { 0. } + if unload { 2. } else { 0. };
        if t.cp + cp > row.cpa_convoy {
            return None;
        }
        let cost = self.drive_fee(t, t.drive.num(), leg.cp, count);
        let water = if t.drive.num() != 0. { 0. } else { count * self.v.daily() };
        let extra = (cost - (t.fuel * count / t.count).floor()).max(0.);
        let (use_fuel, use_water) = (t.cargo.fuel.min(extra), t.cargo.water.min(water));
        let (fuel_at_source, water_at_source) = (extra - use_fuel, water - use_water);
        if fuel_at_source > self.stocked(from, Kind::Fuel) || water_at_source > self.stocked(from, Kind::Water) {
            return None;
        }
        let room = |k: Kind| if plan.keep { f64::INFINITY } else { self.yard(to, k) - self.held(to, k) };
        let used = |k: Kind| match k {
            Kind::Fuel => use_fuel,
            Kind::Water => use_water,
            _ => 0.,
        };
        if loaded && KINDS.into_iter().any(|k| t.cargo.get(k) - used(k) > room(k).max(0.)) {
            return None;
        }
        let mut n = 0.;
        if let Some(k) = kind {
            let running = match k {
                Kind::Water => water_at_source,
                Kind::Fuel => fuel_at_source,
                _ => 0.,
            };
            let max = (count * row.get(k)).min(room(k)).min(self.reserve(from, k)).min(self.stocked(from, k) - running);
            if max <= 0. || plan.amount > max {
                return None;
            }
            n = if plan.amount != 0. { plan.amount } else { max };
        }
        Some(Quote {
            from: from.clone(), to: to.clone(), cp, cost, water, count, extra, kind, n, leg: leg.clone(), unload,
            fuel_at_source, water_at_source, use_fuel, use_water,
        })
    }
    pub fn send_manual(&mut self, id: &str, q: &Quote) -> Res<(String, f64)> {
        let t = self.truck(id)?;
        let (class, prior) = (t.class.clone(), t.drive.num());
        let Some(a) = self.ambush_on(&q.from, &q.to, &class)? else { return self.send(id, q) };
        // §27.59. Halted short of its goal, the convoy keeps what it carries.
        let spent = |leg: f64| self.blocks(prior, leg) * data().load(&class).fuel_rate * q.count;
        let back = spent(q.leg.cp) - spent(a.leg.cp);
        let short = Quote {
            to: a.leg.hex.clone(), leg: a.leg.clone(), unload: false,
            cp: q.cp - q.leg.cp + a.leg.cp - if q.unload { 2. } else { 0. }, ..q.clone()
        };
        let out = self.send(id, &short)?;
        if out.1 != 0. {
            self.refuel(&out.0, back)?;
            self.ambushed(&out.0, &a)?;
        }
        Ok(out)
    }
    fn send(&mut self, id: &str, q: &Quote) -> Res<(String, f64)> {
        let now = self.status();
        let m = self.split(id, q.count)?;
        self.draw_from(&q.from, Kind::Fuel, q.fuel_at_source)?;
        self.draw_from(&q.from, Kind::Water, q.water_at_source)?;
        let t = self.truck_mut(&m)?;
        t.cargo.paid(Kind::Water, q.use_water);
        t.cargo.paid(Kind::Fuel, q.use_fuel);
        t.fuel += q.extra - q.cost;
        if let Some(k) = q.kind {
            self.draw_from(&q.from, k, q.n)?;
            *self.truck_mut(&m)?.cargo.slot(k) += q.n;
        }
        let t = self.truck_mut(&m)?;
        t.hex.clone_from(&q.to);
        t.cp += q.cp;
        t.drive.set(t.drive.num() + q.leg.cp);
        t.driving.set(now);
        t.moved.set(true);
        let lost = self.breakdown(&m, q.leg.bp, q.leg.storm, q.leg.cp)?;
        let t = self.truck_mut(&m)?;
        let count = t.count;
        let cargo = crate::run::parts(&t.cargo);
        if q.unload && count != 0. {
            self.unladen(&m, &q.to)?;
        } else if t.cargo.total() != 0. {
            t.staged.set(true);
        }
        let s = self.mine();
        if count == 0. {
            s.trucks.retain(|t| t.id != m);
        }
        if s.plot.get().is_some_and(|p| p.id == id) {
            s.plot.clear();
        }
        let load = if cargo.is_empty() { String::new() } else { format!(" · {}{cargo}", if q.unload { "unloaded " } else { "carrying " }) };
        let broken = if lost != 0. { format!(" · {} lost", num(lost)) } else { String::new() };
        self.emit(format!("{} → {} · {m} · {} trucks · {} CP, {} fuel, {} water{load}{broken}.",
            q.from, q.to, num(count), num(q.cp), num(q.cost), num(q.water)));
        Ok((m, count))
    }
    pub fn truck_hop(&mut self, id: &str, to: &str, count: f64, commit: bool) -> Res<Option<Hop>> {
        let Ok(t) = self.truck(id).cloned() else { return Ok(None) };
        if count == 0. || !crate::run::quantity(count) || t.attached.is_some() || !t.parked() || t.cargo.total() != 0.
            || t.moved.yes() && t.drive.num() == 0.
        {
            return Ok(None);
        }
        if !on_map(&t.hex) {
            let Some(q) = self.road_quote(&t, to, count, None) else { return Ok(None) };
            let truck = if commit { self.dispatch(id, &q)? } else { None }.unwrap_or_else(|| id.into());
            return Ok(Some(Hop { cp: 0., cost: q.cost, water: 0., count, to: to.into(), from: t.hex, truck, arrived: count, stages: q.stages }));
        }
        let leg = self.reach_draft(&t.hex, &t.class).and_then(|p| p.leg(map().id(to)?));
        let Some(leg) = leg.filter(|_| map().terrain(to) != Some("sea")) else { return Ok(None) };
        let plan = Plot { count, kind: "empty".into(), ..Plot::default() };
        let Some(mut q) = self.manual_quote(&t, &plan, &leg) else { return Ok(None) };
        if t.cp + q.cp + 4. > data().load(&t.class).cpa_convoy {
            return Ok(None);
        }
        q.cp += 4.;
        // Trucks with replacements aboard drive on: a patrol that met a
        // convoy of them would be lost (§27.58).
        let (truck, arrived) = if commit { self.send(id, &q)? } else { (id.into(), count) };
        Ok(Some(Hop { cp: q.cp, cost: q.cost, water: q.water, count, to: to.into(), from: q.from, truck, arrived, stages: 0. }))
    }

    /// 8.84. Fuel for an off-map move is held in transit.
    fn complete_road(&mut self, id: &str) -> Res<()> {
        let t = self.truck(id)?;
        let h = t.hex.clone();
        let row = data().load(&t.class);
        let budget = t.transit.get().map_or(0., |q| q.budget.num()).max(0.);
        let tank = budget.min((t.count * row.fuel_capacity - t.fuel).max(0.));
        let spare = budget - tank;
        // A column turning back can recover more than fits in its tanks.
        // Keep the surplus aboard if its original dump is gone or full.
        let carry = spare > 0. && spare + self.held(&h, Kind::Fuel) > self.yard(&h, Kind::Fuel);
        if carry && row.space(&t.cargo) + spare / row.fuel > t.count + 1e-8 {
            // The existing unloading step keeps both the cargo and the
            // transit budget intact until there is room, including on reload.
            let q = self.truck_mut(id)?.transit.get_mut().ok_or("Missing arrival record.")?;
            q.unloading.set(true);
            q.left.set(1.);
            self.emit(format!("{id} · awaiting room for returning fuel at {h}."));
            return Ok(());
        }
        let t = self.truck_mut(id)?;
        t.transit.clear();
        t.fuel += tank;
        t.moved.set(true);
        if carry {
            t.cargo.fuel += spare;
        }
        let cargo = t.cargo.clone();
        if spare > 0. && !carry {
            self.mine().stock(&h, &Stock::of(Kind::Fuel, spare));
        }
        if cargo.total() != 0. {
            // §54.13: recheck at arrival. A well may hold its own water
            // without providing storage for truck cargo. Never create a
            // dump by unloading or lose a shipment on an older road order.
            if KINDS.into_iter().all(|k| cargo.get(k) == 0. || cargo.get(k) + self.held(&h, k) <= self.yard(&h, k)) {
                self.mark_loose(&h);
                let s = self.mine();
                s.stock(&h, &cargo);
                s.remember(&h, &cargo);
                self.truck_mut(id)?.cargo = Stock::default();
            } else {
                self.truck_mut(id)?.staged.set(true);
            }
        }
        let t = self.truck(id)?;
        let note = format!("{} {} trucks arrived at {h}{}", num(t.count), t.class, if t.staged.yes() { " · cargo retained." } else { "." });
        self.emit(note);
        Ok(())
    }
    pub fn advance_road(&mut self, id: &str) -> Res<()> {
        let now = self.status();
        let t = self.truck(id)?;
        let Some(q) = t.transit.get() else { return Ok(()) };
        if q.loaded.is(&now) || q.hold.yes() {
            return Ok(());
        }
        if q.unloading.yes() {
            return self.complete_road(id);
        }
        let to = q.to.text().to_owned();
        if q.left.num() == 1. && on_map(&to) && !q.personnel.yes() && self.routing().blocks(&to) {
            self.emit(format!("{id} · entry at {to} blocked. Holding in transit."));
            return Ok(());
        }
        let info = road_info(t);
        let t = self.truck_mut(id)?;
        let q = t.transit.get_mut().unwrap();
        q.length.set(info.length);
        q.elapsed.set(info.elapsed + 1.);
        q.budget.set(info.budget - info.unit);
        ensure(q.budget.num() >= 0., "§8.83 Insufficient transit fuel.")?;
        q.left.set(q.left.num() - 1.);
        if q.left.num() > 0. {
            return Ok(());
        }
        t.hex.clone_from(&to);
        if !on_map(&to) && t.cargo.total() != 0. {
            q.unloading.set(true);
            q.left.set(1.);
            t.moved.set(true);
            self.emit(format!("{id} reached {to} · unloads next stage."));
            return Ok(());
        }
        self.complete_road(id)
    }
    pub fn road_quote(&self, t: &Truck, to: &str, mut count: f64, kind: Option<Kind>) -> Option<Job> {
        let from = &t.hex;
        let d = data();
        if count > t.count || t.transit.is_some() || t.moved.yes() || d.places.get("Nofilia").map(String::as_str) != Some(to) || self.routing().blocks(to) {
            return None;
        }
        let stages = d.road_stages[if from == "Tripoli" { "Tripoli" } else { "Tunis" }];
        let row = d.load(&t.class);
        let fuel = self.reserve(from, Kind::Fuel);
        let extra = |n: f64| (stages * n * row.fuel_capacity - (t.fuel * n / t.count).floor()).max(0.);
        // As on the map, fuel and water may travel on trucks without a
        // dump. Keep the existing destination limit on those road loads.
        let keep = matches!(kind, Some(Kind::Fuel | Kind::Water)) && !self.has_dump(to);
        let mut n = 0.;
        if let Some(k) = kind {
            let reserved = self.me().trucks.iter().filter(|x| x.transit.get().is_some_and(|q| q.to.is(to))).fold(0., |n, x| n + x.cargo.get(k));
            let capacity = if keep { self.capacity(to, k) } else { self.yard(to, k) };
            let room = (capacity - self.held(to, k) - reserved).max(0.);
            let lift = row.get(k);
            n = (count * lift).min(room).min(self.reserve(from, k));
            count = count.min((n / lift).ceil());
            if k == Kind::Fuel {
                count = count.min((fuel / (lift + extra(1.))).ceil());
            }
            count = count.min((fuel / extra(1.).max(1.)).floor());
            if count == 0. {
                return None;
            }
            n = (count * lift).min(n).min(if k == Kind::Fuel { fuel - extra(count) } else { f64::INFINITY });
            if n == 0. {
                return None;
            }
        } else if extra(count) > fuel {
            return None;
        }
        Some(Job {
            count, kind, keep, n, from: from.clone(), to: to.into(), cp: 0., cost: stages * count * row.fuel_capacity,
            extra: extra(count), water: 0., leg: Leg::default(), stages,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use cna_data::map::{HexId, Map};
    use cna_data::terrain::Terrain;
    use cna_rules::breakdown::step_points;
    use cna_rules::movement::{Mobility, Step, Weather, step_cost};
    use std::collections::BTreeSet;

    /// Trucks pay what the land engine charges a vehicle, over every kind of
    /// hexside on the map (§§8.37 with its erratum, 21.37, 29.4 and 29.5).
    #[test]
    fn trucks_and_the_land_engine_agree_on_every_hexside() {
        let m = map();
        let (land, chart) = (Map::load().unwrap(), Terrain::load().unwrap());
        let skies = [("", "", Weather::Normal), ("ABCDE", "", Weather::Rainstorm), ("", "ABCDE", Weather::Sandstorm)];
        let (mut seen, mut wrong) = (HashSet::new(), BTreeSet::new());
        for (i, id) in m.ids.iter().enumerate() {
            let Some(a) = m.at(i) else { continue };
            for e in &a.adj {
                let Some(b) = m.at(e.to) else { continue };
                if a.terrain == "sea" || b.terrain == "sea" {
                    continue;
                }
                let (from, to) = (HexId::parse(id).unwrap(), HexId::parse(&m.ids[e.to]).unwrap());
                let hexside = land.hexside(&from, &to);
                let climbs = hexside.is_some_and(|h| h.climbs(&from, &to));
                for (rain, sand, weather) in skies {
                    let net = Net {
                        key: 0, blocked: HashSet::new(), roads: HashSet::new(), damaged: HashSet::new(), closed: HashSet::new(),
                        mines: HashMap::new(), guided: HashSet::new(),
                        rain: rain.bytes().collect(), sand: sand.bytes().collect(), plans: RefCell::default(),
                    };
                    let step = Step { from: land.hex(&from).unwrap(), to: land.hex(&to).unwrap(), hexside, climbs, weather };
                    for (light, mobility) in [(false, Mobility::Vehicle), (true, Mobility::LightVehicle)] {
                        if !seen.insert((a.terrain.clone(), b.terrain.clone(), e.features, e.up, climbs, rain, sand, light)) {
                            continue;
                        }
                        let mine = net.cost(i, e, light).map(|c| c.cp);
                        let theirs = step_cost(&chart, mobility, &step).ok().map(f64::from);
                        if mine != theirs {
                            wrong.insert(format!("{from} {to} {weather:?} {light} {mine:?} {theirs:?}"));
                        }
                        if !light && mine.is_some() && net.cost(i, e, light).unwrap().bp != f64::from(step_points(&chart, &step)) {
                            wrong.insert(format!("{from} {to} {weather:?} breakdown"));
                        }
                    }
                }
            }
        }
        assert!(seen.len() > 1000);
        assert!(wrong.is_empty(), "{} {:#?}", wrong.len(), wrong.iter().take(12).collect::<Vec<_>>());
    }

    #[test]
    fn only_intact_roads_spare_light_trucks_the_chart_54_2_surcharge() {
        let m = map();
        let cost = |a: &str, b: &str, wet: bool, destroyed: bool| {
            let (from, to) = (m.id(a).unwrap(), m.id(b).unwrap());
            let edge = m.at(from).unwrap().adj.iter().find(|e| e.to == to).unwrap();
            let net = Net {
                key: 0, blocked: HashSet::new(), roads: HashSet::new(),
                damaged: destroyed.then_some(from).into_iter().collect(), closed: HashSet::new(),
                mines: HashMap::new(), guided: HashSet::new(),
                rain: wet.then_some(b.as_bytes()[0]).into_iter().collect(), sand: vec![], plans: RefCell::default(),
            };
            let light = net.cost(from, edge, true).unwrap();
            let other = net.cost(from, edge, false).unwrap();
            assert_eq!(light.cp, other.cp);
            (light.bp, other.bp)
        };
        assert_eq!(cost("A0127", "A0227", false, false), (3., 2.)); // track
        assert_eq!(cost("A1729", "A1629", false, false), (5., 3.)); // track down slope
        assert_eq!(cost("B5527", "B5627", false, false), (3., 2.)); // unfinished road
        assert_eq!(cost("C4020", "C4021", false, false), (0.5, 0.5));
        assert_eq!(cost("C4020", "C4021", true, false), (3., 3.));
        assert_eq!(cost("C4020", "C4021", false, true), (5., 3.));
    }

    #[test]
    fn trucks_pay_for_minefields_and_need_engineers_in_the_enemys() {
        let m = map();
        let (from, to) = (m.id("B1011").unwrap(), m.id("B1010").unwrap());
        let edge = m.at(from).unwrap().adj.iter().find(|e| e.to == to).unwrap();
        let cost = |mine: Option<bool>, guided: bool| {
            let net = Net {
                key: 0, blocked: HashSet::new(), roads: HashSet::new(), damaged: HashSet::new(), closed: HashSet::new(),
                mines: mine.map(|own| (to, own)).into_iter().collect(), guided: guided.then_some(to).into_iter().collect(),
                rain: vec![], sand: vec![], plans: RefCell::default(),
            };
            net.cost(from, edge, false).map(|c| (c.cp, c.bp))
        };
        let (cp, bp) = cost(None, false).unwrap();
        assert_eq!(cost(Some(true), false), Some((cp + 4., bp)));
        assert_eq!(cost(Some(true), true), Some((cp, bp)));
        assert_eq!(cost(Some(false), false), None);
        assert_eq!(cost(Some(false), true), Some((cp + 4., bp + 2.)));
    }
}
