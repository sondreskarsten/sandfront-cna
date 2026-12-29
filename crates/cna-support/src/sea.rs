//! Convoys, ports and coastal shipping (§§30, 41.6, 42.5, 55, 56).
//! Weights are in 24ths of a ton, so that eighths of a ton of fuel and
//! sixths of a ton of water stay exact.
use crate::air::{ConvoyPlane, battlefield, maltese};
use crate::charts::{MONTHS, charts, column};
use crate::choice::{Choice, distinct};
use crate::fleet::{Cargo, Cover, Lanes, Passage, Plan, Port, Sea, SeaMenu, Ship, TruckOrder};
use crate::ledger::{Effect, Kind, Stock, TYPES};
use crate::map::{distance, map};
use crate::pools::product;
use crate::record::{Dict, num};
use crate::run::{Res, Run, ensure, quantity};
use crate::view::Piece;
use cna_data::scenario::Side;
use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::{Mutex, OnceLock};

const SUPPLIES: [&str; 3] = ["ammo", "fuel", "stores"];
const LOADS: [&str; 4] = ["ammo", "fuel", "stores", "water"];
const TRUCKS: [&str; 3] = ["light", "medium", "heavy"];
const HOLDS: [(&str, f64); 4] = [("A", 1000.), ("B", 1000.), ("C", 1000.), ("D", 2000.)];

type Order = Choice<Sea>;

#[derive(Default)]
struct Orders(Dict<Order>);

impl Orders {
    fn add(&mut self, c: Order) {
        let section = match c.id.split('-').next().unwrap_or("") {
            "cap" => "Fighter cover",
            "strike" => "Convoy strikes",
            "reply" => "Convoy reports",
            "recon" => "Naval reconnaissance",
            "support" | "escort" => "Fighter support",
            "suppress" => "Flak suppression",
            "release" => "Assigned fighters",
            "sortie" => "Fighter sweep",
            "calendar" | "swap" => "Convoy calendar",
            "dispatch" => "Dispatch presets",
            "custom" | "clear" => "Cargo planning",
            "order" => "Truck production",
            "load" => "Manifest",
            "ship" => "Coastal fleet",
            "sail" => "Destinations",
            "embark" | "discharge" | "hold" => "Cargo",
            "block" | "unblock" => "Port engineering",
            "sweep" => "Mines",
            "cargo" => "Supplies by sea",
            "passage" | "divert" => "Troops by sea",
            _ => "",
        };
        let c = if section.is_empty() { c } else { c.section(section) };
        self.0.insert(c.id.clone(), c);
    }
    fn at(&mut self, c: Order, h: &str) {
        self.add(if battlefield(h) { c.hex(h) } else { c });
    }
}

/// A convoy lane open this game-turn.
#[derive(Debug, Clone, serde::Serialize)]
pub struct Route {
    pub lane: u32,
    pub origin: &'static str,
    pub port: &'static str,
    pub hex: String,
}

/// The way from an aircraft's base to a convoy lane (§56.18): the hexes flown to the
/// port the chart measures from, if it measures from one, and the printed figure.
#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize)]
pub struct Leg {
    pub rally: Option<&'static str>,
    pub hexes: f64,
    pub figure: f64,
}

/// A base with aircraft for the lanes, and how far they fly on each mission.
/// The Axis only covers its convoys: it neither searches for them nor strikes them.
#[derive(Debug, Clone, serde::Serialize)]
pub struct LaneBase {
    pub base: String,
    #[serde(flatten)]
    pub leg: Leg,
    pub distance: f64,
    pub search: f64,
    pub strike: f64,
    pub fighters: f64,
}

/// What a lane is to the side asking: its bases, and the guns of its own convoy.
#[derive(Debug, Clone, serde::Serialize)]
pub struct LaneReach {
    pub lane: u32,
    pub figures: Vec<(&'static str, Option<f64>)>,
    pub guns: Option<f64>,
    pub reach: Vec<LaneBase>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Forecast {
    pub minimum: f64,
    pub truck_tons: f64,
    pub truck_count: f64,
}

#[derive(serde::Serialize)]
pub struct Harbour {
    name: String,
    hex: String,
    owner: Option<Side>,
    level: f64,
    max: f64,
}

/// A squadron with its distance to the lane it may fly to.
#[derive(Clone)]
struct Flyer {
    p: ConvoyPlane,
    distance: f64,
}

/// One squadron in an attack on a convoy.
#[derive(Clone)]
struct Raider {
    id: String,
    count: f64,
    mission: String,
    torpedoes: bool,
    bomb: f64,
    torpedo: f64,
    lost: f64,
    aborted: f64,
}

impl Raider {
    fn surviving(&self) -> f64 {
        self.count - self.lost
    }
}

pub fn last_turn(scenario: &str) -> f64 {
    match scenario {
        "grazianis-offensive" => 6.,
        "italian-campaign" => 20.,
        "rommels-arrival" => 38.,
        "operation-crusader" => 65.,
        "the-last-chance" => 102.,
        "the-long-retreat" => 110.,
        _ => 111.,
    }
}

fn month(turn: f64) -> usize {
    ((turn + 1.) / 4.).floor() as usize
}

/// The chart starts in September 1940, with four game-turns to a month.
fn month_name(i: usize) -> String {
    format!("{} {}", MONTHS[(i + 8) % 12], 1940 + (i + 8) / 12)
}

fn separated(rates: &[String]) -> bool {
    rates.iter().enumerate().all(|(i, r)| r.as_str() <= "B" || i == 0 || *r != rates[i - 1])
}

fn swapped(rates: &[String], i: usize, j: usize) -> Vec<String> {
    let mut copy = rates.to_vec();
    copy.swap(i, j);
    copy
}

fn tonnage(rate: &str, die: f64) -> f64 {
    let [base, per] = charts().levels[rate];
    1000. * ((base + die * per) / 1000.).ceil()
}

fn is_draft(k: &str) -> bool {
    !SUPPLIES.contains(&k) && !TRUCKS.contains(&k) && product(k).is_some_and(|p| p.side == Side::Axis)
}

fn drafts(cargo: &Dict<f64>) -> Vec<String> {
    cargo.keys().filter(|k| is_draft(k)).cloned().collect()
}

pub fn weight(k: &str) -> f64 {
    match k {
        "ammo" => 96.,
        "fuel" => 3.,
        "stores" => 24.,
        "water" => 4.,
        _ => 24. * charts().axis_trucks.iter().find(|r| r.item.eq_ignore_ascii_case(k)).map(|r| r.tons)
            .or_else(|| product(k).map(|p| p.tons)).unwrap_or(f64::NAN),
    }
}

fn mass(cargo: &Dict<f64>) -> f64 {
    cargo.iter().fold(0., |n, (k, &v)| n + v * weight(k))
}

fn amount(cargo: &Dict<f64>, k: &str) -> f64 {
    cargo.get(k).copied().unwrap_or(0.)
}

fn freight(cargo: &Dict<f64>) -> f64 {
    SUPPLIES.iter().fold(0., |n, k| n + amount(cargo, k) * weight(k))
}

/// The strength points among the replacements in a cargo.
fn troops(cargo: &Dict<f64>) -> f64 {
    drafts(cargo).iter().fold(0., |n, k| n + cargo[k])
}

fn tons(m: f64) -> String {
    let text = format!("{:.3}", m / 24.);
    let text = text.trim_end_matches('0').trim_end_matches('.');
    format!("{} t", if text == "-0" { "0" } else { text })
}

fn describe(cargo: &Dict<f64>) -> String {
    let list: Vec<String> = SUPPLIES.iter().chain(&TRUCKS).map(|k| (*k).to_owned()).chain(drafts(cargo))
        .filter(|k| amount(cargo, k) != 0.).map(|k| {
            let name = product(&k).map_or(k.as_str(), |p| &p.name);
            format!("{} {name}{}", num(amount(cargo, &k)), if TRUCKS.contains(&k.as_str()) { " trucks" } else { "" })
        }).collect();
    list.join(", ")
}

fn mixed(total: f64) -> Dict<f64> {
    let ammo = (total / weight("ammo") / 2.).floor();
    let stores = (total / weight("stores") / 4.).floor();
    let fuel = ((total - ammo * weight("ammo") - stores * weight("stores")) / weight("fuel")).floor();
    [("ammo", ammo), ("stores", stores), ("fuel", fuel)].into_iter().map(|(k, n)| (k.to_owned(), n)).collect()
}

fn hold(id: &str) -> f64 {
    HOLDS.iter().find(|h| h.0 == id).map_or(0., |h| h.1)
}

/// The ports the chart measures the lanes from (§56.18).
const RALLIES: [&str; 3] = ["A4827", "B5925", "C4807"];

/// The distance an aircraft flies from its base to a convoy lane (§56.18).
pub fn air_distance(base: &str, lane: u32) -> f64 {
    air_leg(base, lane).map_or(f64::INFINITY, |l| l.hexes + l.figure)
}

/// The shortest way from a base to a convoy lane. A dash on the chart is no way.
pub fn air_leg(base: &str, lane: u32) -> Option<Leg> {
    let d = charts();
    let row = &d.lanes[lane as usize - 1].distances;
    let name = base.to_lowercase();
    if maltese(base) || name == "malta" {
        return row[5].map(|figure| Leg { rally: None, hexes: 0., figure });
    }
    if let Some(i) = ["sicily", "italy", "crete"].iter().position(|s| *s == name) {
        return row[i + 2].map(|figure| Leg { rally: None, hexes: 0., figure });
    }
    let short = |s: &str| s.split(" (").next().unwrap_or("").to_owned();
    let off = d.off_map.iter().find(|r| short(&r.name.to_lowercase()) == short(&name));
    let h = off.map_or(base, |r| r.entry.as_str());
    if !battlefield(h) {
        return None;
    }
    let start = off.map_or(0., |r| r.distance);
    RALLIES.iter().enumerate().filter_map(|(i, &to)| row[6 + i].map(|figure| Leg { rally: Some(to), hexes: start + distance(h, to), figure }))
        .min_by(|a, b| (a.hexes + a.figure).total_cmp(&(b.hexes + b.figure)))
}

const STEPS: [(i32, i32); 6] = [(1, 0), (0, 1), (-1, 1), (-1, 0), (0, -1), (1, -1)];

fn cell(h: &str) -> (i32, i32) {
    let n = |r: std::ops::Range<usize>| h.get(r).and_then(|s| s.parse::<i32>().ok()).unwrap_or(0);
    let y = n(1..3);
    (33 * (i32::from(h.as_bytes()[0]) - 65) + n(3..5) - (y + 1) / 2, y)
}

/// The map stops short of the open sea north of the coast. Those cells
/// count as sea.
fn water() -> &'static HashSet<(i32, i32)> {
    static WATER: OnceLock<HashSet<(i32, i32)>> = OnceLock::new();
    WATER.get_or_init(|| {
        let mut water = HashSet::new();
        let mut top: HashMap<i32, i32> = HashMap::new();
        for h in map().ids.iter().filter(|h| battlefield(h)) {
            let (x, y) = cell(h);
            if map().raw(h).is_some_and(|c| c.terrain == "sea" || c.coastal) {
                water.insert((x, y));
            } else {
                let best = top.entry(x + (y + 1) / 2).or_default();
                *best = (*best).max(y);
            }
        }
        for col in 1..=165 {
            for y in top.get(&col).copied().unwrap_or(0) + 1..=65 {
                water.insert((col - (y + 1) / 2, y));
            }
        }
        water
    })
}

type Reach = HashMap<(i32, i32), f64>;

fn sea_route(from: &str, to: &str) -> f64 {
    static REACH: Mutex<Option<HashMap<String, Reach>>> = Mutex::new(None);
    if from == to {
        return 0.;
    }
    let mut kept = REACH.lock().unwrap();
    let seen = kept.get_or_insert_default().entry(from.into()).or_insert_with(|| {
        let start = cell(from);
        let mut seen = Reach::from([(start, 0.)]);
        let mut queue = VecDeque::from([start]);
        while let Some((a, b)) = queue.pop_front() {
            let n = seen[&(a, b)] + 1.;
            for (u, v) in STEPS {
                let next = (a + u, b + v);
                if water().contains(&next) && !seen.contains_key(&next) {
                    seen.insert(next, n);
                    queue.push_back(next);
                }
            }
        }
        seen
    });
    let (x, y) = cell(to);
    1. + STEPS.iter().map(|(a, b)| seen.get(&(x + a, y + b)).copied().unwrap_or(f64::INFINITY)).fold(f64::INFINITY, f64::min)
}

fn sailing_cost(a: &str, b: &str) -> f64 {
    let boxed = |h: &str| -> f64 { match h {
        "Tunisia" => 4.,
        "Tripoli" => 2.,
        _ => 0.,
    } };
    let (from, to) = (boxed(a), boxed(b));
    if from != 0. && to != 0. {
        return (from - to).abs() * 12.5;
    }
    let coast = |h, off| if off != 0. { "A2703" } else { h };
    (if from != 0. { from } else { to }) * 12.5 + sea_route(coast(a, from), coast(b, to))
}

fn opening_blocks(group: usize, name: &str) -> f64 {
    if name == "Tobruk" && group <= 2 { 3. } else { 0. }
}

impl Port {
    pub fn level(&self) -> f64 {
        (self.max - self.damage - self.blocked - self.mines).max(0.)
    }
    fn capacity(&self) -> f64 {
        24. * (self.tons * self.level() / self.max).ceil()
    }
    fn space(&self) -> f64 {
        (self.capacity() - self.used).max(0.)
    }
    /// §30.57 as corrected in 1979. Each stacking point brought in, five
    /// strength points (20.45), takes a tenth of the tonnage for the stage.
    fn cut(&self, toe: f64) -> f64 {
        24. * (self.tons * toe / 50.).ceil()
    }
    /// §30.54 and §30.58. Stacking points of troops a port ships or takes in
    /// a stage, none below two thirds of its efficiency.
    fn troops(&self, landing: bool) -> Option<f64> {
        let row = charts().ports.get(&self.name)?;
        let share = self.level() / self.max;
        let points = if landing { row.lands } else { row.ships };
        points.filter(|_| (share * 100.).ceil() >= 67.).map(|n| (n * share).ceil()).map(|n| if landing { self.crowd(n) } else { n })
    }
    /// §30.57 as corrected in 1979. Supplies of half the full tonnage or more
    /// cost a port that takes over one stacking point a third of its room.
    fn crowd(&self, room: f64) -> f64 {
        let wide = charts().ports.get(&self.name).is_some_and(|r| r.inbound > 1.);
        if wide && self.supplied.num() >= 12. * self.tons { (room * 2. / 3.).floor() } else { room }
    }
    fn receive(&mut self, freight: f64) {
        self.used += freight;
        self.supplied.set(self.supplied.num() + freight);
    }
    /// Whether troops of so many stacking points leave room for the supplies
    /// already brought in this stage.
    fn takes(&self, points: f64) -> bool {
        self.supplied.num() + self.cut(self.landed.num() + 5. * points) <= self.capacity()
    }
    fn admit(&mut self, points: f64) {
        let landed = self.landed.num();
        self.used += self.cut(landed + 5. * points) - self.cut(landed);
        self.landed.set(landed + 5. * points);
    }
}

/// §42.53. One report covers all arrival stages of a lane. Compare the
/// printed limits to exact weights, never to rounded display tonnage.
fn size_bands(orders: &[Cargo], lane: u32) -> (&'static str, Option<&'static str>) {
    let weight = orders.iter().filter(|o| o.lane == lane).fold(0., |n, o| n + mass(&o.cargo));
    let mut fits = charts().convoy_sizes.iter()
        .filter(|(_, low, high)| weight > 0. && weight >= 24. * *low && weight <= 24. * *high)
        .map(|(name, _, _)| name.as_str());
    (fits.next().unwrap_or(""), fits.next())
}

/// Only a non-default answer needs a save field. Recheck after loading more
/// cargo or losing a destination.
fn keep_replies(replies: &mut crate::record::Opt<Lanes<String>>, orders: &[Cargo]) {
    if let Some(map) = replies.get_mut() {
        map.retain(|&lane, reply| size_bands(orders, lane).1 == Some(reply.as_str()));
        if map.is_empty() {
            replies.clear();
        }
    }
}

fn take_reply(replies: &mut crate::record::Opt<Lanes<String>>, lane: u32) -> Option<String> {
    let map = replies.get_mut()?;
    let reply = map.remove(&lane);
    if map.is_empty() {
        replies.clear();
    }
    reply
}

impl Plan {
    fn lifted(&self) -> f64 {
        self.orders.iter().fold(0., |n, o| n + mass(&o.cargo))
    }
    fn left(&self) -> f64 {
        self.tons * 24. - self.lifted()
    }
    fn add(&mut self, lane: u32, stage: f64, cargo: &Dict<f64>) {
        let i = self.orders.iter().position(|o| o.lane == lane && o.stage == stage).unwrap_or_else(|| {
            self.orders.push(Cargo { lane, stage, ..Cargo::default() });
            self.orders.len() - 1
        });
        for (k, &n) in cargo.iter().filter(|(_, n)| **n != 0.) {
            *self.orders[i].cargo.entry(k.clone()).or_default() += n;
        }
        keep_replies(&mut self.replies, &self.orders);
    }
}

impl Sea {
    pub fn port(&self, h: &str) -> Option<&Port> {
        self.ports.iter().find(|p| p.name == h || p.hexes.iter().any(|x| x == h))
    }
    fn port_mut(&mut self, h: &str) -> Option<&mut Port> {
        self.ports.iter_mut().find(|p| p.name == h || p.hexes.iter().any(|x| x == h))
    }
    fn rates(&self) -> &[String] {
        self.rates.get().map_or(&charts().rates, |r| r)
    }
    fn rate(&self, turn: f64) -> Option<&str> {
        self.rates().get(month(turn)).map(String::as_str)
    }
    pub fn dest(&self, lane: u32) -> &Port {
        self.port(&charts().lanes[lane as usize - 1].port).expect("a printed port")
    }
    fn lane_mass(&self, lane: u32) -> f64 {
        self.sailing.iter().filter(|o| o.lane == lane).fold(0., |n, o| n + mass(&o.cargo))
    }
    /// A convoy that reconnaissance has found.
    fn sighted(&self, lane: u32) -> Option<&str> {
        self.reports.get(&lane).map(String::as_str).filter(|s| matches!(*s, "small" | "medium" | "large"))
    }
    fn assign(&mut self, lane: u32, id: String, count: f64, mission: &str) {
        let mut cover = Cover { id, count, ..Cover::default() };
        cover.mission.set(mission.into());
        let list = self.escorts.entry(lane).or_default();
        match list.iter_mut().find(|f| f.id == cover.id && f.mission.text() == mission) {
            Some(f) => f.count += count,
            None => list.push(cover),
        }
    }
    fn room(&self, plan: &Plan, lane: u32, stage: f64) -> f64 {
        let p = self.dest(lane);
        if p.owner != Some(Side::Axis) || p.level() == 0. {
            return 0.;
        }
        let left = plan.left();
        if plan.rate == "G" && lane == 2 {
            return left;
        }
        let filled = plan.orders.iter().filter(|o| o.stage == stage && self.dest(o.lane).name == p.name)
            .fold(0., |n, o| n + freight(&o.cargo) + p.cut(troops(&o.cargo)));
        left.min(p.capacity() - filled).max(0.)
    }
    fn menu(&mut self, change: impl FnOnce(&mut SeaMenu)) {
        let mut menu = SeaMenu::default();
        change(&mut menu);
        self.menu = Some(menu);
    }
    fn hold_qty(&mut self) -> Res<&mut f64> {
        self.menu.as_mut().and_then(|m| m.qty.get_mut()).ok_or("Naval supply · No cargo selection.".into())
    }
}

fn check(ok: bool, text: &str) -> Res<()> {
    ensure(ok, format!("Naval supply · {text}"))
}

/// How many planes of a squadron go to one lane: all, half or one. Orders to
/// one lane add up, so any division can be made (§39.16).
fn shares(full: f64) -> Vec<f64> {
    distinct([full, (full / 2.).floor().max(1.), 1.])
}
/// What names an order for a part of a squadron.
fn share(count: f64, full: f64) -> String {
    if count == full { String::new() } else { format!("-part-{}", num(count)) }
}

impl<'a> Run<'a> {
    pub fn with_sea<T>(&mut self, f: impl FnOnce(&mut Self, &mut Sea) -> Res<T>) -> Res<T> {
        let mut sea = self.x.sea.take().ok_or("No convoy record.")?;
        let out = f(self, std::sync::Arc::make_mut(&mut sea));
        self.x.sea = Some(sea);
        out
    }
    fn sea_clock(&self) -> f64 {
        3. * self.w.turn + self.w.stage
    }

    pub fn create_sea(&mut self) -> Sea {
        let d = charts();
        let group = self.w.group;
        let ports = d.port_places.iter().map(|(name, hexes)| {
            let row = d.ports.get(name).unwrap_or(&d.ports["all others"]);
            let hex = hexes.first().map_or(if name == "Tripoli" { "Tripoli" } else { "Tunisia" }, String::as_str);
            let sheet = hex.as_bytes()[0];
            let axis = hex == "Tripoli" || hex == "Tunisia" || match group {
                1 => sheet <= b'B' || matches!(hex, "C4321" | "C4807"),
                2 => matches!(hex, "A2703" | "A2010"),
                3 => sheet <= b'C' && hex != "C4807",
                _ => sheet <= b'D',
            };
            Port {
                name: name.clone(),
                hex: hex.into(),
                hexes: if hexes.is_empty() { vec![hex.into()] } else { hexes.clone() },
                owner: Some(if axis { Side::Axis } else { Side::Cw }),
                max: row.level,
                tons: row.tons,
                blocked: opening_blocks(group, name),
                damage: match group {
                    2 if name == "Benghazi" => 3.,
                    4 if name == "Benghazi" => 2.,
                    _ => 0.,
                },
                ..Port::default()
            }
        }).collect();
        let homes = match group {
            3 => ["A4827", "B5925", "C4321", "A4827"],
            4 => ["A4827", "B5925", "C4807", "Tripoli"],
            _ => ["Tripoli"; 4],
        };
        let ships = HOLDS.iter().zip(homes).map(|(h, at)| Ship { id: h.0.into(), hex: at.into(), cp: 50., ..Ship::default() }).collect();
        let truck_total = TRUCKS.iter().map(|k| ((*k).to_owned(), 0.)).collect();
        let mut sea = Sea { ports, ships, truck_total, ..Sea::default() };
        self.port_owners(&mut sea);
        sea
    }

    fn port_owners(&self, s: &mut Sea) {
        for p in &mut s.ports {
            let mut here = self.v.pieces.values().filter(|x| {
                x.kind == "combat" && x.toe != 0. && x.hex().is_some_and(|h| p.hexes.iter().any(|y| y == h))
            }).map(|x| x.side);
            if let Some(first) = here.next() && here.all(|side| side == first) {
                p.owner = Some(first);
            }
        }
    }

    pub fn harbours(&self, s: &Sea) -> Vec<Harbour> {
        s.ports.iter().map(|p| Harbour { name: p.name.clone(), hex: p.hex.clone(), owner: p.owner, level: p.level(), max: p.max }).collect()
    }

    pub fn damage_port(&mut self, s: &mut Sea, h: &str, levels: f64, mine: bool) -> Res<f64> {
        let now = self.sea_clock();
        let p = s.port_mut(h).filter(|_| quantity(levels)).ok_or("Naval supply · Invalid damage target.")?;
        let lost = p.level().min(levels);
        if mine {
            p.mines += lost;
        } else if lost != 0. {
            p.damage += lost;
            p.hit = now;
        }
        if lost != 0. {
            let text = format!("{} lost {} port level{} to {}.", p.name, num(lost), if lost == 1. { "" } else { "s" }, if mine { "mines" } else { "bombing" });
            self.emit(text);
        }
        Ok(lost)
    }

    pub fn lanes(&self, s: &Sea, turn: f64) -> Vec<Route> {
        charts().lanes.iter().enumerate().filter(|(i, _)| match i {
            0 => s.bizerta && turn >= 35.,
            3 | 4 => turn >= 32.,
            _ => true,
        }).map(|(i, l)| Route { lane: i as u32 + 1, origin: &l.origin, port: &l.port, hex: s.dest(i as u32 + 1).hex.clone() }).collect()
    }

    /// The open lanes as the aircraft of this side reach them. Only the Axis
    /// is told the guns of its convoys, one to 1,000 tons (§56.16).
    pub fn lane_reach(&self, s: &Sea, turn: f64) -> Vec<LaneReach> {
        let wing = self.wing();
        let axis = self.side == Side::Axis;
        let mut bases: Vec<&str> = wing.iter().map(|p| p.base.as_str()).collect();
        bases.sort_unstable();
        bases.dedup();
        self.lanes(s, turn).into_iter().map(|Route { lane, .. }| {
            let row = &charts().lanes[lane as usize - 1].distances;
            let reach = bases.iter().filter_map(|&base| {
                let leg = air_leg(base, lane)?;
                let best = |f: fn(&ConvoyPlane) -> f64| wing.iter().filter(|p| p.base == base).map(f).fold(0., f64::max);
                Some(LaneBase {
                    base: base.to_owned(), leg, distance: leg.hexes + leg.figure,
                    search: if axis { 0. } else { best(|p| if !p.recon { 0. } else if p.recon_range != 0. { p.recon_range } else { p.range }) },
                    strike: if axis { 0. } else { best(|p| if p.bomb > 0. || p.torpedo > 0. { p.range } else { 0. }) },
                    fighters: best(|p| if p.fighter { p.cap_range } else { 0. }),
                })
            }).collect();
            LaneReach {
                lane, reach, figures: RALLIES.iter().enumerate().map(|(i, &h)| (h, row[6 + i])).collect(),
                guns: axis.then(|| (s.lane_mass(lane) / 24000.).floor()),
            }
        }).collect()
    }

    /// What replacement orders may count on. The convoy die is not rolled.
    pub fn forecast(&self, s: &Sea, turn: f64) -> Forecast {
        let trucks = || s.production.iter().filter(|x| x.due == turn);
        let rate = s.rate(turn).filter(|_| !s.scheduled.contains_key(&(turn as u32)));
        Forecast {
            minimum: rate.map_or(0., |r| tonnage(r, 1.)),
            truck_tons: trucks().fold(0., |n, x| n + x.count * weight(&x.kind) / 24.),
            truck_count: trucks().fold(0., |n, x| n + x.count),
        }
    }

    /// Optional §56.29. Months already rolled for stay as they are.
    fn calendar(&self, s: &Sea, out: &mut Orders) {
        let menu = s.menu.as_ref();
        if menu.is_some_and(|m| !m.calendar.yes()) {
            return;
        }
        let rates = s.rates();
        let rolled = s.scheduled.keys().last().map_or(0., |&t| f64::from(t));
        let first = month(self.w.turn.max(rolled)) + 1;
        let end = (rates.len() - 1).min(month(last_turn(&self.w.scenario)));
        let possible = |i: usize, j: usize| rates[i] != rates[j] && separated(&swapped(rates, i, j));
        let slots = first..end + 1;
        let Some(menu) = menu else {
            if slots.clone().any(|i| slots.clone().any(|j| possible(i, j))) {
                out.add(Order::new("calendar", "Arrange convoy rates", "Optional §56.29 · exchange two future months before rolling.", |_, s| {
                    s.menu(|m| m.calendar.set(true));
                    Ok(())
                }));
            }
            return;
        };
        for i in slots.clone() {
            let r = &rates[i];
            let load = format!("{}–{} t per turn", num(tonnage(r, 1.)), num(tonnage(r, 6.)));
            let Some(&j) = menu.month.get() else {
                if slots.clone().any(|j| possible(i, j)) {
                    out.add(Order::new(format!("calendar-{i}"), format!("{} · level {r}", month_name(i)), load, move |_, s| {
                        s.menu(|m| {
                            m.calendar.set(true);
                            m.month.set(i as f64);
                        });
                        Ok(())
                    }));
                }
                continue;
            };
            let j = j as usize;
            if !slots.contains(&j) || !possible(i, j) {
                continue;
            }
            let (now, then, next) = (r.clone(), rates[j].clone(), swapped(rates, i, j));
            out.add(Order::new(format!("swap-{j}-{i}"), format!("{} gets {r} · {} gets {then}", month_name(j), month_name(i)),
                format!("{} · {load}", month_name(j)), move |run, s| {
                    s.rates.set(next);
                    s.menu = None;
                    run.emit(format!("Convoy calendar · {} level {now} · {} level {then}.", month_name(j), month_name(i)));
                    Ok(())
                }));
        }
    }

    /// Operation Crusader ends after the first stage of game-turn 65.
    fn stages(&self, turn: f64) -> &'static [f64] {
        if self.w.scenario == "operation-crusader" && turn == 65. { &[1.] } else { &[1., 2., 3.] }
    }
    fn auto_load(&self, s: &Sea, plan: &Plan, mode: &str) -> Vec<Cargo> {
        let routes: Vec<u32> = self.lanes(s, plan.turn).iter().map(|r| r.lane).collect();
        let order: [u32; 6] = if mode == "rear" { [2, 1, 3, 4, 6, 5] } else { [6, 5, 3, 4, 2, 1] };
        let mut orders = vec![];
        let mut draft = plan.clone();
        for &stage in self.stages(plan.turn) {
            for lane in order.into_iter().filter(|l| routes.contains(l)) {
                let room = s.room(&draft, lane, stage);
                if room < weight("fuel") {
                    continue;
                }
                let cargo = if mode == "fuel" { [("fuel".to_owned(), (room / weight("fuel")).floor())].into_iter().collect() } else { mixed(room) };
                draft.add(lane, stage, &cargo);
                orders.push(Cargo { lane, stage, cargo, ..Cargo::default() });
            }
        }
        orders
    }

    fn plan_turn(&mut self, s: &mut Sea, turn: f64) -> Res<()> {
        let key = turn as u32;
        if turn > last_turn(&self.w.scenario) || s.scheduled.contains_key(&key) {
            return Ok(());
        }
        let Some(rate) = s.rate(turn).map(str::to_owned) else { return Ok(()) };
        let die = self.roll()?;
        let tons = tonnage(&rate, die);
        let mut plan = Plan { turn, rate: rate.clone(), die, tons, ..Plan::default() };
        if self.x.pools.is_some() {
            for o in self.with_pools(|r, p| Ok(r.reserve_lift(p, turn, tons)))? {
                plan.add(o.lane, o.stage, &o.cargo);
            }
        }
        let most = charts().ports["Tripoli"].inbound * 10.;
        for r in s.production.iter().filter(|x| x.due == turn) {
            let loaded = plan.orders.iter().filter(|x| x.lane == 2 && x.stage == 1.).fold(0., |n, x| {
                n + TRUCKS.iter().fold(0., |n, k| n + amount(&x.cargo, k)) + drafts(&x.cargo).iter().fold(0., |n, k| n + 2. * x.cargo[k])
            });
            let count = r.count.min(most - loaded).min((plan.left() / weight(&r.kind)).floor());
            if count > 0. {
                plan.add(2, 1., &[(r.kind.clone(), count)].into_iter().collect());
            }
            if count < r.count {
                self.emit(format!("{} {} trucks held for lack of lift.", num(r.count - count), r.kind));
            }
        }
        s.production.retain(|x| x.due != turn);
        s.scheduled.insert(key, plan);
        self.emit(format!("Turn {} shipping · level {rate} · die {} · {} t available.", num(turn), num(die), num(tons)));
        Ok(())
    }

    fn sail(&mut self, s: &mut Sea) {
        s.sailing.clear();
        s.replies.clear();
        let Some(plan) = s.scheduled.remove(&(self.w.turn as u32)) else { return };
        for order in plan.orders {
            let p = s.dest(order.lane);
            if p.owner != Some(Side::Axis) {
                self.emit(format!("{} captured. Lane {} cancelled.", p.name, order.lane));
                continue;
            }
            s.sailing.push(order);
        }
        s.replies = plan.replies;
        keep_replies(&mut s.replies, &s.sailing);
    }

    fn search(&mut self, s: &mut Sea, lane: u32, count: f64) -> Res<()> {
        check(quantity(count) && count > 0. && !s.reports.contains_key(&lane), "Invalid reconnaissance.")?;
        let d = charts();
        let roll = self.d66()?;
        let limit = d.search[count.min(8.) as usize - 1];
        let (default, larger) = size_bands(&s.sailing, lane);
        let selected = take_reply(&mut s.replies, lane);
        let result = if roll > limit { "missed" } else if default.is_empty() { "empty" } else {
            larger.filter(|&size| selected.as_deref() == Some(size)).unwrap_or(default)
        };
        s.reports.insert(lane, result.into());
        self.emit(format!("Lane {lane} · {} recon · {} vs {} · {result}.", num(count), num(roll), num(limit)));
        Ok(())
    }

    fn bomb_convoy(&mut self, s: &mut Sea, lane: u32, points: f64) -> Res<()> {
        check(s.sighted(lane).is_some() && !s.raids.contains_key(&lane) && points >= 0., "Only a located, unattacked convoy can be bombed.")?;
        s.raids.insert(lane, true);
        if points == 0. {
            self.emit(format!("Lane {lane} defended. No bombs fell."));
            return Ok(());
        }
        let d = charts();
        let roll = self.d66()?;
        let pct = d.convoy_loss.at(column(&d.bomb_columns, points), roll);
        let before = s.lane_mass(lane);
        let mut groups: Vec<Vec<String>> = SUPPLIES.iter().map(|k| vec![(*k).to_owned()]).collect();
        groups.push(TRUCKS.iter().map(|k| (*k).to_owned()).collect());
        let mut kinds: Vec<(&str, &str)> = vec![];
        let mut seen: Vec<String> = vec![];
        for k in s.sailing.iter().filter(|o| o.lane == lane).flat_map(|o| drafts(&o.cargo)) {
            if seen.contains(&k) {
                continue;
            }
            let Some(p) = product(&k) else { continue };
            let i = kinds.iter().position(|x| *x == (p.nation, p.kind)).unwrap_or_else(|| {
                kinds.push((p.nation, p.kind));
                groups.push(vec![]);
                kinds.len() - 1
            });
            groups[4 + i].push(k.clone());
            seen.push(k);
        }
        for keys in groups {
            let mut total = 0.;
            for o in s.sailing.iter_mut().filter(|o| o.lane == lane) {
                for k in &keys {
                    if let Some(n) = o.cargo.get_mut(k).filter(|n| **n != 0.) {
                        let prior = total;
                        total += *n;
                        *n -= (total * pct / 100.).ceil() - (prior * pct / 100.).ceil();
                    }
                }
            }
        }
        self.emit(format!("Lane {lane} · {} bomb points · roll {} · {}% loss ({}).", num(points), num(roll), num(pct), tons(before - s.lane_mass(lane))));
        Ok(())
    }

    fn wing(&self) -> Vec<ConvoyPlane> {
        self.x.air.as_deref().map_or(vec![], |air| self.convoy_planes(air)).into_iter().filter(|p| p.quantity > 0.).collect()
    }
    fn flyers(&self, s: &Sea, wing: &[ConvoyPlane], lane: u32) -> Vec<Flyer> {
        let taken = if self.side == Side::Axis { &s.patrols } else { &s.escorts };
        // §39.16. A squadron may divide its planes over the lanes.
        let left = |p: &ConvoyPlane| p.quantity - taken.values().flatten().filter(|f| f.id == p.id).fold(0., |n, f| n + f.count);
        wing.iter().filter(|p| left(p) > 0.).map(|p| Flyer { p: ConvoyPlane { quantity: left(p), ..p.clone() }, distance: air_distance(&p.base, lane) })
            .filter(|f| f.p.range.max(f.p.recon_range).max(f.p.cap_range) >= f.distance).collect()
    }

    fn launch_patrol(&mut self, s: &mut Sea, lane: u32, losses: &Dict<f64>, fought: &[String]) -> Res<()> {
        for f in s.patrols.remove(&lane).unwrap_or_default() {
            self.on(Side::Axis, |r| r.fly_convoy(&f.id, f.count, amount(losses, &f.id), false, "cap", fought.contains(&f.id)))?;
        }
        Ok(())
    }

    fn strike_convoy(&mut self, s: &mut Sea, lane: u32) -> Res<()> {
        let patrol = s.patrols.get(&lane).cloned().unwrap_or_default();
        let wing = self.wing();
        let mut wave: Vec<Raider> = s.escorts.remove(&lane).unwrap_or_default().into_iter().map(|f| {
            let torpedoes = f.mission.is("torpedo");
            let (bomb, torpedo) = wing.iter().find(|p| p.id == f.id).map_or((0., 0.), |p| (p.bomb, p.torpedo));
            Raider { id: f.id, count: f.count, mission: if torpedoes { "bomb" } else { f.mission.text() }.into(), torpedoes, bomb, torpedo, lost: 0., aborted: 0. }
        }).collect();
        let sweep = wave.iter().all(|w| w.mission != "bomb");
        let mut down = [Dict::new(), Dict::new()];
        let mut fought = vec![];
        if !patrol.is_empty() {
            let fighters: Vec<(String, f64)> = patrol.iter().map(|f| (f.id.clone(), f.count)).collect();
            let list: Vec<(String, f64, String)> = wave.iter().map(|w| (w.id.clone(), w.count, w.mission.clone())).collect();
            (down, fought) = self.convoy_battle(&*self.air()?, &fighters, &list)?;
        }
        self.launch_patrol(s, lane, &down[0], &fought)?;
        for w in &mut wave {
            w.lost = amount(&down[1], &w.id);
        }
        let guns = (s.lane_mass(lane) / 24000.).floor();
        // §46.24. Flak does not fire at the fighters that suppress it.
        let quiet = wave.iter().filter(|w| w.mission == "suppress").fold(0., |n, w| n + w.surviving());
        let suppressed = guns.min((quiet / 3.).floor());
        let aa = guns - suppressed;
        for kind in ["cap", "bomb"] {
            let count = wave.iter().filter(|w| w.mission == kind).fold(0., |n, w| n + w.surviving());
            if count == 0. || aa == 0. {
                continue;
            }
            let mut hit = self.flak(aa, count, kind != "bomb", false)?;
            for w in wave.iter_mut().filter(|w| w.mission == kind) {
                let kills = hit.destroyed.min(w.surviving());
                hit.destroyed -= kills;
                w.lost += kills;
                w.aborted = hit.aborted.min(w.surviving());
                hit.aborted -= w.aborted;
            }
        }
        let (mut total, mut torpedoes, mut points) = (0., 0., 0.);
        for w in &wave {
            self.fly_convoy(&w.id, w.count, w.lost, false, &w.mission, fought.contains(&w.id))?;
            if w.mission == "bomb" {
                let n = w.surviving() - w.aborted;
                total += n;
                torpedoes += if w.torpedoes { n } else { 0. };
                points += n * if w.torpedoes { w.torpedo } else { w.bomb };
            }
        }
        let sum = |f: fn(&Raider) -> f64| num(wave.iter().fold(0., |n, w| n + f(w)));
        self.emit(format!("Lane {lane} · {} Axis fighters down · {} AA ({} suppressed) · {} Commonwealth aircraft lost · {} aborted.",
            num(down[0].values().fold(0., |n, x| n + x)), num(aa), num(suppressed), sum(|w| w.lost), sum(|w| w.aborted)));
        if sweep {
            s.raids.insert(lane, true);
            self.emit(format!("Lane {lane} fighter sweep complete. No cargo attacked."));
            return Ok(());
        }
        let bonus = if total != 0. && 2. * torpedoes >= total { 1.25 } else { 1. };
        let points = f64::ceil(points * bonus);
        self.bomb_convoy(s, lane, points)
    }

    fn fighter_orders(&self, s: &Sea, out: &mut Orders, lane: u32, name: &str, ready: &[Flyer]) {
        let assigned = s.escorts.get(&lane).map_or(&[][..], Vec::as_slice);
        let fighters: Vec<&Flyer> = ready.iter().filter(|f| f.p.fighter && f.p.cap_range >= f.distance).collect();
        if s.menu.is_none() {
            if !fighters.is_empty() || !assigned.is_empty() {
                let n = assigned.iter().fold(0., |n, f| n + f.count);
                let lead = if assigned.is_empty() { String::new() } else { format!("{} assigned · ", num(n)) };
                out.add(Order::new(format!("support-{lane}"), format!("Aircraft · {name}"), format!("{lead}Escort, sweep, suppress flak or stand down"), move |_, s| {
                    s.menu(|m| m.support.set(lane));
                    Ok(())
                }));
            }
            return;
        }
        for f in fighters {
            let full = f.p.quantity.min(18.);
            for ((mission, id, text, note), count) in [("cap", "escort", "Escort", "Fights Axis patrols"), ("suppress", "suppress", "Suppress flak", "3 surviving fighters suppress 1 AA")]
                .into_iter().flat_map(|x| shares(full).into_iter().map(move |n| (x, n)))
            {
                let plane = f.p.id.clone();
                out.add(Order::new(format!("{id}-{lane}-{}{}", f.p.id, share(count, full)), format!("{text} · {} × {}", num(count), f.p.name),
                    format!("{} · {} hexes · {note}", f.p.base, num(f.distance)), move |_, s| {
                        s.assign(lane, plane, count, mission);
                        Ok(())
                    }));
            }
        }
        self.stand_down(out, lane, assigned, false);
    }

    fn stand_down(&self, out: &mut Orders, lane: u32, assigned: &[Cover], axis: bool) {
        let wing = self.air().map_or(vec![], |air| air.wing(self.side).squadrons.iter().map(|q| (q.id.clone(), q.label())).collect());
        for (i, f) in assigned.iter().enumerate() {
            let label = wing.iter().find(|(id, _)| *id == f.id).map_or(f.id.as_str(), |(_, name)| name);
            out.add(Order::new(format!("release-{lane}-{}", f.id), format!("Stand down {} × {label}", num(f.count)),
                format!("Lane {lane}"), move |_, s| {
                    let lanes = if axis { &mut s.patrols } else { &mut s.escorts };
                    if let Some(list) = lanes.get_mut(&lane) {
                        list.remove(i);
                        if list.is_empty() {
                            lanes.remove(&lane);
                        }
                    }
                    Ok(())
                }));
        }
    }

    /// §41.65B. The Commonwealth searches every lane before either side
    /// assigns aircraft to the located convoys.
    fn search_orders(&self, s: &Sea, out: &mut Orders) {
        let wing = self.wing();
        if wing.is_empty() {
            return;
        }
        let odds = |n: f64| num(charts().search[n as usize - 1]);
        for Route { lane, origin, port, .. } in self.lanes(s, self.w.turn) {
            let name = format!("Lane {lane} · {origin} → {port}");
            let ready = self.flyers(s, &wing, lane);
            if !s.reports.contains_key(&lane) {
                let scouts: Vec<&Flyer> = ready.iter().filter(|f| {
                    f.p.recon && if f.p.recon_range != 0. { f.p.recon_range } else { f.p.range } >= f.distance
                }).collect();
                if scouts.len() > 1 && scouts.iter().all(|f| f.p.quantity < 8.) {
                    let mut by_size = scouts.clone();
                    by_size.sort_by(|a, b| b.p.quantity.total_cmp(&a.p.quantity));
                    let mut group: Vec<(String, &str, f64)> = vec![];
                    let mut n = 0.;
                    for f in by_size {
                        let count = f.p.quantity.min(8. - n);
                        group.push((f.p.id.clone(), f.p.name, count));
                        n += count;
                        if n == 8. {
                            break;
                        }
                    }
                    let list: Vec<String> = group.iter().map(|g| format!("{} × {}", num(g.2), g.1)).collect();
                    let group: Vec<(String, f64)> = group.into_iter().map(|g| (g.0, g.2)).collect();
                    out.add(Order::new(format!("recon-{lane}-group"), format!("Combined search · {name}"),
                        format!("{} · succeeds on {} or less", list.join(", "), odds(n)), move |r, s| {
                            for (id, count) in group {
                                r.fly_convoy(&id, count, 0., true, "bomb", false)?;
                            }
                            r.search(s, lane, n)
                        }));
                }
                for f in scouts {
                    let attackers = ready.iter().any(|x| x.p.id != f.p.id && x.distance <= x.p.range && (x.p.bomb != 0. || x.p.torpedo != 0.));
                    let max = f.p.quantity.min(8.);
                    for n in distinct([max, 1.]) {
                        let id = f.p.id.clone();
                        let urgency = match lane {
                            6 => 0.3,
                            3 => 0.2,
                            2 => 0.1,
                            _ => 0.,
                        };
                        out.add(Order::new(format!("recon-{lane}-{id}-{}", num(n)), format!("Search {name}"),
                            format!("{} × {} · {} · {} hexes · succeeds on {} or less", num(n), f.p.name, f.p.base, num(f.distance), odds(n)), move |r, s| {
                                r.fly_convoy(&id, n, 0., true, "bomb", false)?;
                                r.search(s, lane, n)
                            }).priority(if n == max { urgency + if attackers { 4. } else { 1. } } else { 0. }));
                    }
                }
            }
        }
    }

    /// §41.65C. Aircraft go only to lanes with a located convoy.
    fn lane_orders(&self, s: &Sea, out: &mut Orders) {
        let axis = self.side == Side::Axis;
        let wing = self.wing();
        for Route { lane, origin, port, .. } in self.lanes(s, self.w.turn) {
            if s.menu.as_ref().and_then(|m| m.support.get()).is_some_and(|&l| l != lane) {
                continue;
            }
            let Some(size) = s.sighted(lane) else { continue };
            let name = format!("Lane {lane} · {origin} → {port}");
            let ready = self.flyers(s, &wing, lane);
            if axis {
                for f in ready.iter().filter(|f| f.p.fighter && f.p.cap_range >= f.distance) {
                    let full = f.p.quantity.min(12.);
                    for count in shares(full) {
                        let id = f.p.id.clone();
                        out.add(Order::new(format!("cap-{lane}-{id}{}", share(count, full)), format!("Cover {name}"), format!("{} × {} from {}", num(count), f.p.name, f.p.base), move |r, s| {
                            let list = s.patrols.entry(lane).or_default();
                            match list.iter_mut().find(|f| f.id == id) {
                                Some(f) => f.count += count,
                                None => list.push(Cover { id, count, ..Cover::default() }),
                            }
                            r.emit(format!("{} fighters assigned to convoy cover.", num(count)));
                            Ok(())
                        }).priority(if count < full || s.patrols.contains_key(&lane) { 0. } else { 1. }));
                    }
                }
                self.stand_down(out, lane, s.patrols.get(&lane).map_or(&[][..], Vec::as_slice), true);
                continue;
            }
            self.fighter_orders(s, out, lane, &name, &ready);
            let bombers: Vec<&Flyer> = ready.iter().filter(|f| f.p.range >= f.distance && (f.p.bomb > 0. || f.p.torpedo > 0.)).collect();
            let torpedoes = |f: &Flyer| f.p.torpedo > 0. && f.p.torpedo * 1.25 >= f.p.bomb;
            if bombers.len() > 1 {
                let all: Vec<(String, f64, &str)> = bombers.iter().map(|f| (f.p.id.clone(), f.p.quantity, if torpedoes(f) { "torpedo" } else { "bomb" })).collect();
                let n = all.iter().fold(0., |n, b| n + b.1);
                out.add(Order::new(format!("strike-all-{lane}"), format!("Massed strike · {name}"), format!("{} aircraft · {size} convoy", num(n)),
                    move |_, s| {
                        for (id, count, mission) in all {
                            s.assign(lane, id, count, mission);
                        }
                        s.menu = None;
                        Ok(())
                    }).priority(8.));
            }
            for f in &bombers {
                let full = f.p.quantity;
                for (torpedo, count) in [false, true].into_iter().flat_map(|x| shares(full).into_iter().map(move |n| (x, n))) {
                    let value = if torpedo { f.p.torpedo } else { f.p.bomb };
                    if value == 0. {
                        continue;
                    }
                    let id = f.p.id.clone();
                    let points = (count * value * if torpedo { 1.25 } else { 1. }).ceil();
                    out.add(Order::new(format!("strike-{lane}-{id}-{}{}", u8::from(torpedo), share(count, full)), format!("Attack {name}"),
                        format!("{} × {} · {size} convoy · {} points{}", num(count), f.p.name, num(points), if torpedo { " (torpedoes)" } else { "" }),
                        move |_, s| {
                            s.assign(lane, id, count, if torpedo { "torpedo" } else { "bomb" });
                            s.menu = None;
                            Ok(())
                        }).priority(if count == full && torpedo == torpedoes(f) { 6. } else { 0. }));
                }
            }
        }
    }

    fn unload(&mut self, s: &mut Sea, o: &mut Cargo) -> Res<()> {
        let x = &mut o.cargo;
        if mass(x) == 0. {
            return Ok(());
        }
        let open = s.current_rate.get().and_then(Option::as_deref) == Some("G");
        let name = s.dest(o.lane).name.clone();
        let p = s.port_mut(&name).ok_or("Unknown port.")?;
        if p.owner != Some(Side::Axis) {
            x.clear();
            self.emit(format!("{name} captured. The convoy of lane {} is lost (§56.15).", o.lane));
            return Ok(());
        }
        let inbound = charts().ports[&name].inbound;
        let mut stacking = (p.crowd((inbound * p.level() / p.max).ceil()) * 10. - p.stack.num()).max(0.);
        let mut landed: Dict<f64> = Dict::new();
        for k in drafts(x) {
            let q = (stacking / 2.).floor().min(x[&k]);
            if q != 0. {
                x[&k] -= q;
                stacking -= 2. * q;
                p.stack.set(p.stack.num() + 2. * q);
                landed.insert(k, q);
            }
        }
        // The cut of a stage is rounded once, over all its troops.
        let ashore = troops(&landed);
        let cut = p.cut(p.landed.num() + ashore) - p.cut(p.landed.num());
        p.landed.set(p.landed.num() + ashore);
        p.used += cut;
        let mut allowed = if o.lane == 2 && open && p.level() != 0. { freight(x) } else { p.space() };
        let before = p.used;
        let hex = p.hex.clone();
        if !landed.is_empty() {
            self.on(Side::Axis, |r| r.with_pools(|r, pools| r.land_drafts(pools, &hex, &landed)))?;
            s.last_unloaded.push(format!("{name} · {}", describe(&landed)));
        }
        let p = s.port_mut(&name).ok_or("Unknown port.")?;
        let (mut trucks, mut cargo): (Dict<f64>, Dict<f64>) = Default::default();
        for k in TRUCKS {
            if let Some(n) = x.get_mut(k).filter(|n| **n != 0.) {
                let q = stacking.min(*n);
                if q != 0. {
                    trucks.insert(k.into(), q);
                }
                stacking -= q;
                *n -= q;
                p.stack.set(p.stack.num() + q);
            }
        }
        for k in SUPPLIES {
            if let Some(n) = x.get_mut(k).filter(|n| **n != 0.) {
                let q = n.min((allowed / weight(k)).floor());
                if q != 0. {
                    cargo.insert(k.into(), q);
                }
                *n -= q;
                allowed -= q * weight(k);
                p.receive(q * weight(k));
            }
        }
        if !cargo.is_empty() || !trucks.is_empty() {
            let used = p.used - before;
            self.on(Side::Axis, |r| r.deposit(&hex, &cargo, &trucks))?;
            cargo.extend(trucks);
            let line = format!("{name} · lane {} · {} · {}", o.lane, tons(used), describe(&cargo));
            self.emit(line.clone());
            s.last_unloaded.push(line);
        }
        let left = mass(x);
        if left != 0. {
            self.emit(format!("{name} cannot handle {}{}", tons(left),
                if self.w.stage < 3. { " until the next stage." } else { " before the final unloading window closes." }));
        }
        Ok(())
    }

    // §60.37 uses a single-side window. In an ordinary convoy window the
    // Commonwealth always follows the Axis, even with no search available.
    fn september_booking(&self) -> bool {
        self.w.phase == "convoys" && self.side == Side::Axis && self.w.last_side
            && self.w.group == 1 && self.w.turn == 1. && self.w.stage == 1.
    }

    fn stamped(&self, s: &mut Sea, lead: &str) -> bool {
        let now = self.sea_clock();
        let phase = if self.september_booking() { "booking" } else { self.w.phase.as_str() };
        s.stamps.insert(format!("{lead}{phase}-{}", self.side), now) == Some(now)
    }

    pub fn begin_sea(&mut self, s: &mut Sea) -> Res<()> {
        self.port_owners(s);
        if self.stamped(s, "") {
            return Ok(());
        }
        s.menu = None;
        // Tactical shipping comes before the convoys unload: whichever is
        // first opens the ports' stage.
        if matches!(self.w.phase.as_str(), "harbour" | "arrivals") {
            let now = self.sea_clock();
            for p in s.ports.iter_mut().filter(|p| p.usage_stage != now) {
                p.used = 0.;
                p.stack.set(0.);
                p.landed.clear();
                p.supplied.clear();
                p.usage_stage = now;
            }
        }
        if self.side != Side::Axis {
            return Ok(());
        }
        let (turn, group) = (self.w.turn, self.w.group);
        if self.september_booking() {
            // Roll each manifest once. Do not sail or search until the
            // normal convoy stage, after both sides' air decisions.
            self.plan_turn(s, 1.)?;
            return self.plan_turn(s, 2.);
        }
        if self.w.phase == "convoys" {
            s.reports.clear();
            s.patrols.clear();
            s.escorts.clear();
            s.raids.clear();
            s.sailing.clear();
            s.replies.clear();
            if !s.bizerta && turn >= 35. {
                s.bizerta_roll = self.roll()? + self.roll()?;
                s.bizerta = s.bizerta_roll == 12.;
                self.emit(format!("Bizerta · {} · {}.", num(s.bizerta_roll), if s.bizerta { "port opened" } else { "port closed" }));
            }
            if group == 1 && turn == 1. {
                self.plan_turn(s, 1.)?;
            }
            self.plan_turn(s, turn + 1.)?;
            if group == 2 && turn == 26. {
                self.plan_turn(s, 28.)?;
            }
            let now = s.scheduled.get(&(turn as u32)).map(|p| (p.rate.clone(), p.sealed));
            let sealed = now.as_ref().is_some_and(|p| p.1);
            s.current_rate.set(now.map(|p| p.0));
            if sealed {
                self.sail(s);
            }
        }
        if self.w.phase == "arrivals" {
            s.last_unloaded.clear();
            for ship in &mut s.ships {
                ship.cp = 50.;
            }
            let mut sailing = std::mem::take(&mut s.sailing);
            for o in sailing.iter_mut().filter(|o| o.stage <= self.w.stage) {
                self.unload(s, o)?;
            }
            sailing.retain(|o| mass(&o.cargo) > 0.);
            s.sailing = sailing;
        }
        Ok(())
    }

    pub fn finish_sea(&mut self, s: &mut Sea) -> Res<()> {
        if self.stamped(s, "end-") {
            return Ok(());
        }
        s.menu = None;
        if self.september_booking() {
            // §56.21: the ordinary GT1 schedule can use remaining GT2
            // capacity, but no new GT1 orders may be added then.
            let first = s.scheduled.get_mut(&1).ok_or("Missing September manifest.")?;
            first.sealed = true;
            // If GT2 already used its entire lift, the player has made
            // any §42.53 replies. Otherwise leave it open for top-ups.
            let next = s.scheduled.get_mut(&2).ok_or("Missing September manifest.")?;
            next.sealed = next.left() == 0.;
            return Ok(());
        }
        if self.w.phase == "convoys" {
            if self.side == Side::Axis {
                for plan in s.scheduled.values_mut() {
                    plan.sealed = true;
                }
                if s.scheduled.contains_key(&(self.w.turn as u32)) {
                    self.sail(s);
                }
            } else {
                s.replies.clear();
            }
        }
        if self.w.phase == "lanes" && self.side == Side::Cw {
            for lane in s.escorts.keys().copied().collect::<Vec<_>>() {
                self.strike_convoy(s, lane)?;
            }
            for lane in s.patrols.keys().copied().collect::<Vec<_>>() {
                self.launch_patrol(s, lane, &Dict::new(), &[])?;
            }
        }
        if self.w.phase == "arrivals" && self.side == Side::Cw {
            if !self.w.shipping_windows {
                self.recover_ports(s);
            }
            if self.w.stage == 3. {
                s.sailing.clear();
            }
        }
        Ok(())
    }

    /// §55.18. After the air attacks and both halves of the land stage.
    pub fn recover_ports(&mut self, s: &mut Sea) {
        let now = self.sea_clock();
        if self.side != Side::Cw || s.recovered.get() == Some(&now) {
            return;
        }
        s.recovered.set(now);
        self.port_owners(s);
        for p in s.ports.iter_mut().filter(|p| p.hit != now && p.blocked == 0. && p.mines == 0. && p.damage > 0.) {
            p.damage -= 1.;
            self.emit(format!("{} recovered one efficiency level (§55.18).", p.name));
        }
    }

    fn convoy_planning(&self, s: &Sea, out: &mut Orders) {
        // A second opportunity to add to GT2 is not permission to erase
        // September bookings. If the final top-up opens a new choice of
        // lane-size report, keep it available even with zero lift left.
        let top_up = self.w.turn == 1. && s.stamps.contains_key("end-booking-axis");
        if !top_up {
            self.calendar(s, out);
        }
        let m = s.menu.as_ref();
        if m.is_some_and(|m| m.calendar.yes()) {
            return;
        }
        let chosen = m.and_then(|m| m.turn.get().copied());
        for (&key, plan) in s.scheduled.iter().filter(|(_, p)| !p.sealed) {
            let t = plan.turn;
            if m.is_some() && chosen != Some(t) {
                continue;
            }
            let (label, stages) = (num(t), self.stages(t));
            if let Some(&lane) = m.and_then(|m| m.lane.get()) {
                let p = s.dest(lane);
                let Some(&stage) = m.and_then(|m| m.stage.get()) else {
                    for &i in stages {
                        let space = s.room(plan, lane, i);
                        if space > 0. {
                            out.at(Order::new(format!("stage-{label}-{lane}-{}", num(i)), format!("{} · stage {}", p.name, num(i)),
                                format!("{} available", tons(space)), move |_, s| {
                                    if let Some(m) = &mut s.menu {
                                        m.stage.set(i);
                                    }
                                    Ok(())
                                }), &p.hex);
                        }
                    }
                    continue;
                };
                let free = s.room(plan, lane, stage);
                for k in SUPPLIES {
                    let max = (free / weight(k)).floor();
                    for count in distinct([max, 1000., 100., 10., 1.]).into_iter().filter(|&n| n > 0. && n <= max) {
                        out.at(Order::new(format!("load-{label}-{lane}-{}-{k}-{}", num(stage), num(count)), format!("Load {} {k}", num(count)),
                            format!("{} · stage {} · {}", p.name, num(stage), tons(weight(k) * count)), move |_, s| {
                                let plan = s.scheduled.get_mut(&key).ok_or("No shipping plan.")?;
                                plan.add(lane, stage, &[(k.to_owned(), count)].into_iter().collect());
                                if s.room(&s.scheduled[&key], lane, stage) == 0. {
                                    s.menu = None;
                                }
                                Ok(())
                            }), &p.hex);
                    }
                }
                continue;
            }
            let options: Vec<Route> = self.lanes(s, t).into_iter().filter(|r| {
                let p = s.dest(r.lane);
                p.owner == Some(Side::Axis) && p.level() > 0.
            }).collect();
            if m.is_some() {
                for r in options {
                    let rooms: Vec<f64> = stages.iter().map(|&i| s.room(plan, r.lane, i)).collect();
                    if rooms.iter().any(|&n| n > 0.) {
                        let text: Vec<String> = rooms.iter().map(|&n| tons(n)).collect();
                        let lane = r.lane;
                        out.at(Order::new(format!("lane-{label}-{lane}"), format!("Lane {lane} · {} → {}", r.origin, r.port),
                            format!("{} remaining per stage", text.join(" / ")), move |_, s| {
                                s.menu(|m| {
                                    m.turn.set(t);
                                    m.lane.set(lane);
                                });
                                Ok(())
                            }), &r.hex);
                    }
                }
                continue;
            }
            for (mode, name) in [("front", "Forward ports"), ("rear", "Tripoli first"), ("fuel", "Fuel only")] {
                let orders = self.auto_load(s, plan, mode);
                if orders.is_empty() {
                    continue;
                }
                let text: Vec<String> = orders.iter().map(|o| format!("{} {} ({})", s.dest(o.lane).name, tons(mass(&o.cargo)), num(o.stage))).collect();
                out.add(Order::new(format!("dispatch-{label}-{mode}"), format!("Turn {label} · {name}"), text.join(" · "), move |r, s| {
                    let plan = s.scheduled.get_mut(&key).ok_or("No shipping plan.")?;
                    for o in &orders {
                        plan.add(o.lane, o.stage, &o.cargo);
                    }
                    r.emit(format!("Manifest recorded for turn {}.", num(t)));
                    Ok(())
                }).priority(if mode == "front" { 8. } else { 0. }));
            }
            if plan.left() > 0. && !options.is_empty() {
                out.add(Order::new(format!("custom-{label}"), format!("Split turn {label} cargo"),
                    format!("{} left · select lane, stage and load", tons(plan.left())), move |_, s| {
                        s.menu(|m| m.turn.set(t));
                        Ok(())
                    }));
            }
            if !top_up && plan.orders.iter().any(|o| freight(&o.cargo) != 0.) {
                out.add(Order::new(format!("clear-{label}"), format!("Clear turn {label} supplies"), "Keep previously reserved trucks.", move |_, s| {
                    let plan = s.scheduled.get_mut(&key).ok_or("No shipping plan.")?;
                    for o in &mut plan.orders {
                        o.cargo.retain(|k, _| !SUPPLIES.contains(&k.as_str()));
                    }
                    plan.orders.retain(|o| mass(&o.cargo) != 0.);
                    keep_replies(&mut plan.replies, &plan.orders);
                    Ok(())
                }));
            }
            // The search resolves immediately on the Commonwealth player's
            // turn. Seal the Axis reply with the manifest. A special handoff
            // just for overlaps would reveal more than the reported size.
            for lane in 1..=6 {
                let (first, Some(other)) = size_bands(&plan.orders, lane) else { continue };
                let changed = plan.replies.get().is_some_and(|map| map.contains_key(&lane));
                let (current, next) = if changed { (other, first) } else { (first, other) };
                let id = format!("reply-{key}-{lane}-{next}");
                let title = format!("Turn {key} · Lane {lane} · Report {next}");
                let detail = format!("If found, this convoy will be reported as {current}. Select to change to {next} (§42.53).");
                out.add(Order::new(id, title, detail, move |_, s| {
                    let plan = s.scheduled.get_mut(&key).ok_or("No shipping plan.")?;
                    if changed {
                        take_reply(&mut plan.replies, lane);
                    } else {
                        plan.replies.or_set(Lanes::new).insert(lane, other.into());
                    }
                    Ok(())
                }));
            }
        }
    }

    fn truck_orders(&self, s: &Sea, out: &mut Orders) {
        let (turn, due) = (self.w.turn, self.w.turn + 2.);
        if due > last_turn(&self.w.scenario) || s.scheduled.contains_key(&(due as u32)) || s.rate(due).is_none() || self.w.scenario == "the-last-chance" || self.w.group == 4 && self.x.pools.is_none() {
            return;
        }
        for r in &charts().axis_trucks {
            let k = r.item.to_lowercase();
            let Some(period) = r.periods.iter().find(|p| p.first_turn <= turn && p.last_turn.is_none_or(|t| t >= turn)) else { continue };
            let booked = s.production.iter().filter(|x| x.kind == k && x.due == due).fold(0., |n, x| n + x.count);
            let listed = r.periods[0].number().unwrap_or(0.);
            let total = match self.w.scenario.as_str() {
                "short-campaign-game" | "desert-fox-campaign" => charts().short_trucks[&k],
                "the-long-retreat" => (listed * 0.05 + 1e-9).floor(), // 63.47
                _ => listed,
            };
            let max = (period.max.unwrap_or(0.) - booked).min(total - amount(&s.truck_total, &k));
            for n in distinct([max, 1.]).into_iter().filter(|&n| n > 0. && n <= max) {
                let kind = k.clone();
                out.add(Order::new(format!("order-{k}-{}", num(n)), format!("Order {} {k} trucks", num(n)),
                    format!("Tripoli · turn {} · reserves {} t", num(due), num(n * r.tons)), move |r, s| {
                        r.emit(format!("{} {kind} trucks ordered for turn {}.", num(n), num(due)));
                        *s.truck_total.entry(kind.clone()).or_default() += n;
                        s.production.push(TruckOrder { kind, due, count: n, ..TruckOrder::default() });
                        Ok(())
                    }));
            }
        }
    }

    pub fn sea_builders(&self, s: &Sea) -> Vec<String> {
        let now = self.sea_clock();
        s.ports.iter().filter(|p| p.worked == now).flat_map(|p| p.workers.list()).cloned().collect()
    }

    fn port_engineering(&self, s: &Sea, out: &mut Orders) {
        let now = self.sea_clock();
        let working = self.sea_builders(s);
        for p in &s.ports {
            if p.owner != Some(self.side) || p.worked == now
                || matches!(p.name.as_str(), "Bizerta" | "Tripoli" | "Alexandria" | "Rosetta" | "Aboukir")
            {
                continue;
            }
            let here: Vec<&Piece> = self.v.pieces.values().filter(|x| {
                x.side == self.side && x.hex().is_some_and(|h| p.hexes.iter().any(|y| y == h)) && x.cp_spent == 0.
                    && !self.w.busy.contains(&x.id) && !working.contains(&x.id)
            }).collect();
            let engineers: Vec<&Piece> = here.iter().copied().filter(|x| {
                let text = if x.unit_type.is_empty() { &x.name } else { &x.unit_type };
                x.kind == "combat" && x.toe != 0. && text.to_lowercase().contains("engineer")
            }).collect();
            let staffs: Vec<&Piece> = here.iter().copied().filter(|x| {
                let name = x.name.to_lowercase();
                x.kind == "hq" && x.side == Side::Cw
                    && (x.engineering || name.contains("engineer") || name.contains("^e"))
            }).collect();
            let hq = staffs.first();
            if engineers.is_empty() && hq.is_none() {
                continue;
            }
            let port = p.name.clone();
            // §55.26: battalions and the Commonwealth's engineer headquarters.
            let crews: Vec<&Piece> = engineers.iter().filter(|x| x.equivalent == "battalion").chain(&staffs).copied().collect();
            if p.mines != 0. && let Some(first) = crews.first() {
                let (id, port) = (first.id.clone(), port.clone());
                out.at(Order::new(format!("sweep-{}", p.hex), format!("Sweep {}", p.name), format!("{} mines · remove on 1–3", num(p.mines)), move |r, s| {
                    r.host.effect(Effect::piece("pin", &id, 1.));
                    let p = s.port_mut(&port).ok_or("Unknown port.")?;
                    let mut rolls = vec![];
                    for _ in 0..p.mines as usize {
                        rolls.push(r.roll()?);
                    }
                    p.mines -= rolls.iter().filter(|&&n| n <= 3.).count() as f64;
                    p.worked = now;
                    p.workers.set(vec![id]);
                    let list: Vec<String> = rolls.into_iter().map(num).collect();
                    r.emit(format!("{port} cleared mines on {}. {} remain.", list.join(", "), num(p.mines)));
                    Ok(())
                }).priority(2.), &p.hex);
            }
            let battalion = engineers.iter().find(|x| x.equivalent == "battalion");
            for clear in [true, false] {
                let (tobruk, benghazi) = (p.name == "Tobruk", p.name == "Benghazi");
                let crew = if benghazi { 2 } else { 1 };
                if if clear { p.blocked == 0. || crews.len() < crew } else { p.level() == 0. || hq.is_none() && battalion.is_none() } {
                    continue;
                }
                let (ammo, stores) = match (clear, tobruk, benghazi) {
                    (true, true, _) | (false, false, _) => (25., 10.),
                    (true, false, true) => (100., 50.),
                    _ => (50., 25.),
                };
                // Chart 24.17: blocking a port takes water in hot weather, and no work goes on in an enemy zone of control (24.14).
                let water = if !clear && self.v.hot() { 10. } else { 0. };
                if !clear && self.zones().contains(&p.hex) && !map().city(&p.hex) {
                    continue;
                }
                if self.available(&p.hex, Kind::Ammo, &[]) < ammo || self.available(&p.hex, Kind::Stores, &[]) < stores
                    || self.available(&p.hex, Kind::Water, &[]) < water
                {
                    continue;
                }
                let workers: Vec<String> = if clear { crews.iter().take(crew).map(|x| x.id.clone()).collect() } else {
                    hq.or(battalion).map(|x| x.id.clone()).into_iter().collect()
                };
                let (hex, port) = (p.hex.clone(), port.clone());
                out.at(Order::new(format!("{}-{}", if clear { "unblock" } else { "block" }, p.hex), format!("{}{}", if clear { "Reopen " } else { "Block " }, p.name),
                    format!("{} ammo · {} stores{} · one level", num(ammo), num(stores), if water > 0. { " · 10 water" } else { "" }), move |r, s| {
                        r.consume(&hex, Kind::Ammo, ammo, &[])?;
                        r.consume(&hex, Kind::Stores, stores, &[])?;
                        r.consume(&hex, Kind::Water, water, &[])?;
                        let p = s.port_mut(&port).ok_or("Unknown port.")?;
                        p.blocked += if clear { -1. } else { 1. };
                        let open = p.blocked == 0.;
                        p.worked = now;
                        p.workers.set(workers);
                        let wreck = if clear && open && r.side == Side::Cw {
                            r.v.pieces.values().find(|x| x.kind == "blockship" && x.hex() == Some(hex.as_str())).map(|x| x.id.clone())
                        } else { None };
                        if let Some(id) = wreck {
                            r.effect("wreck", &id, 1.);
                        }
                        let p = s.port_mut(&port).ok_or("Unknown port.")?;
                        r.emit(format!("{port} efficiency now {}/{}.", num(p.level()), num(p.max)));
                        Ok(())
                    }).priority(if clear { 2. } else { 0. }), &p.hex);
            }
        }
    }

    // §54.13. A tactical transfer or coastal discharge uses whatever
    // storage is already present. Putting loose supplies ashore does not
    // build a dump. Strategic convoy arrival (§56.28) is a separate path.
    fn shore_room(&self, hex: &str, kind: Kind) -> f64 {
        (self.yard(hex, kind) - self.held(hex, kind)).max(0.)
    }

    fn put_ashore(&mut self, hex: &str, kind: Kind, amount: f64) {
        self.mark_loose(hex);
        self.mine().stock(hex, &Stock::of(kind, amount));
    }

    fn ship_cargo(&self, s: &Sea, out: &mut Orders, i: usize, p: &Port, k: &'static str, unload: bool) {
        let ship = &s.ships[i];
        let Some(m) = &s.menu else { return };
        let (verb, mode) = if unload { ("Unload", "discharge") } else { ("Load", "embark") };
        if m.transfer.is_some() && !(m.transfer.is(mode) && m.kind.is(k)) {
            return;
        }
        let kind = Kind::parse(k).unwrap_or(Kind::Stores);
        let limit = (p.space() / weight(k)).floor();
        let n = if unload { ship.amount.min(limit).min(self.shore_room(&p.hex, kind)) } else {
            self.available(&p.hex, kind, &[]).floor().min(limit).min((hold(&ship.id) * 24. / weight(k)).floor() - ship.amount)
        };
        if n <= 0. {
            return;
        }
        let (hex, port) = (p.hex.clone(), p.name.clone());
        let apply = move |r: &mut Run, s: &mut Sea, amount: f64| -> Res<()> {
            if unload {
                r.put_ashore(&hex, kind, amount);
            } else {
                r.consume(&hex, kind, amount, &[])?;
            }
            let p = s.port_mut(&port).ok_or("Unknown port.")?;
            if unload { p.receive(amount * weight(k)) } else { p.used += amount * weight(k) }
            let ship = &mut s.ships[i];
            ship.cp -= 5.;
            ship.amount += if unload { -amount } else { amount };
            ship.kind = if ship.amount != 0. { Some(k.into()) } else { None };
            let (id, cp) = (ship.id.clone(), ship.cp);
            r.emit(format!("Ship {id} {} {} {k} at {port}.", if unload { "unloaded" } else { "loaded" }, num(amount)));
            s.menu = None;
            if cp != 0. {
                s.menu(|m| m.ship.set(id));
            }
            Ok(())
        };
        if m.transfer.is_some() {
            let qty = m.qty.num();
            let id = ship.id.clone();
            out.add(Order::new("hold-cancel", "Cancel cargo selection", format!("Return to ship {id} without spending CP."), move |_, s| {
                s.menu(|m| m.ship.set(id));
                Ok(())
            }));
            for more in distinct([n - qty, 1000., 100., 10., 1.]).into_iter().filter(|&x| x > 0. && x <= n - qty) {
                out.add(Order::new(format!("hold-add-{}", num(more)), format!("Add {} {k}", num(more)),
                    format!("Selected {} of {} · {}", num(qty), num(n), tons(weight(k) * more)), move |_, s| {
                        *s.hold_qty()? += more;
                        Ok(())
                    }));
            }
            if qty != 0. {
                out.add(Order::new("hold-reset", "Clear quantity", format!("Keep the ship at {}.", p.name), |_, s| {
                    *s.hold_qty()? = 0.;
                    Ok(())
                }));
                if qty <= n {
                    out.add(Order::new("hold-confirm", format!("{verb} {} {k}", num(qty)), format!("{} · {} · 5 CP", p.name, tons(weight(k) * qty)),
                        move |r, s| apply(r, s, qty)));
                }
            }
            return;
        }
        for amount in if unload { vec![n] } else { distinct([n, (n / 2.).ceil(), 1.]) } {
            let apply = apply.clone();
            let id = if unload { format!("discharge-{}", ship.id) } else { format!("embark-{}-{k}-{}", ship.id, num(amount)) };
            out.add(Order::new(id, format!("{verb} {} {k}", num(amount)), format!("{} · {} · 5 CP", p.name, tons(weight(k) * amount)),
                move |r, s| apply(r, s, amount)));
        }
        if n > 1. {
            let id = ship.id.clone();
            out.add(Order::new(format!("hold-{mode}-{id}-{k}"), format!("{verb} a chosen quantity of {k}"), format!("{} · up to {} points", p.name, num(n)), move |_, s| {
                s.menu(|m| {
                    m.ship.set(id);
                    m.transfer.set(mode.into());
                    m.kind.set(k.into());
                    m.qty.set(0.);
                });
                Ok(())
            }));
        }
    }

    fn coastal(&self, s: &Sea, out: &mut Orders) {
        for (i, ship) in s.ships.iter().enumerate().filter(|(_, x)| x.cp != 0.) {
            let Some(p) = s.port(&ship.hex) else { continue };
            let bound = ship.to.get().filter(|h| !h.is_empty());
            let Some(m) = &s.menu else {
                let place = match bound {
                    Some(to) => format!("to {}", s.port(to).map_or("", |p| &p.name)),
                    None => p.name.clone(),
                };
                let load = if ship.amount != 0. { format!("{} {}", num(ship.amount), ship.kind.as_deref().unwrap_or("")) } else { "empty".into() };
                let id = ship.id.clone();
                out.at(Order::new(format!("ship-{id}"), format!("Coastal ship {id} · {place}"),
                    format!("{load} · {} t · {} CP", num(hold(&id)), num(ship.cp)), move |_, s| {
                        s.menu(|m| m.ship.set(id));
                        Ok(())
                    }), bound.unwrap_or(&ship.hex));
                continue;
            };
            if !m.ship.is(&ship.id) {
                continue;
            }
            if bound.is_none() && p.owner == Some(Side::Axis) && p.level() != 0. && ship.cp >= 5. {
                let held = LOADS.into_iter().find(|k| ship.kind.as_deref() == Some(k));
                if let Some(k) = held {
                    self.ship_cargo(s, out, i, p, k, true);
                }
                if ship.cp == 50. {
                    for k in LOADS.into_iter().filter(|k| held.is_none_or(|h| h == *k)) {
                        self.ship_cargo(s, out, i, p, k, false);
                    }
                }
            }
            if m.transfer.is_some() {
                continue;
            }
            for q in &s.ports {
                if bound.is_some_and(|to| q.hex != *to && q.hex != ship.hex) || bound.is_none() && q.name == p.name
                    || q.owner != Some(Side::Axis) || q.level() == 0. || q.name == "Bizerta" && !s.bizerta
                {
                    continue;
                }
                let dist = match bound {
                    Some(to) if q.hex == *to => ship.remaining.num(),
                    Some(_) => ship.travelled.num(),
                    None => sailing_cost(&p.hex, &q.hex),
                };
                if !dist.is_finite() || dist <= 0. {
                    continue;
                }
                let (hex, name) = (q.hex.clone(), q.name.clone());
                out.at(Order::new(format!("sail-{}-{}", ship.id, q.hex), format!("Sail to {}", q.name),
                    format!("{} CP{}", num(dist), if dist > ship.cp { " · continue next stage" } else { "" }), move |r, s| {
                        let ship = &mut s.ships[i];
                        let cp = dist.min(ship.cp);
                        ship.cp -= cp;
                        if cp == dist {
                            ship.hex = hex;
                            ship.to.clear();
                            ship.remaining.clear();
                            ship.travelled.clear();
                            r.emit(format!("Ship {} reached {name}.", ship.id));
                        } else {
                            if hex == ship.hex && let Some(to) = ship.to.get().cloned() {
                                ship.hex = to;
                                ship.travelled.set(ship.remaining.num());
                            }
                            ship.to.set(hex);
                            ship.travelled.set(ship.travelled.num() + cp);
                            ship.remaining.set(dist - cp);
                            r.emit(format!("Ship {} at sea for {name} · {} CP to go.", ship.id, num(dist - cp)));
                        }
                        if ship.cp == 0. {
                            s.menu = None;
                        }
                        Ok(())
                    }), &q.hex);
            }
        }
    }

    /// §30.5. Commonwealth troops carried from port to port. All that sail
    /// between the same two ports in a stage make up one transfer.
    fn passages(&self, s: &Sea, out: &mut Orders) -> Res<()> {
        let now = self.sea_clock();
        let sailed: Vec<&Passage> = s.passages.list().iter().filter(|t| t.stage == now).collect();
        for p in self.own() {
            // A recorded link can survive separation. Only a colocated
            // branch boards with its parent. The host prices the local party.
            if p.attached_to.as_deref().and_then(|id| self.v.pieces.get(id))
                .is_some_and(|parent| parent.hex() == p.hex()) {
                continue;
            }
            let Some(from) = p.hex().and_then(|h| s.port(h)).filter(|x| x.owner == Some(self.side)) else { continue };
            let Some(out_of) = from.troops(false) else { continue };
            for to in s.ports.iter().filter(|q| q.name != from.name && q.owner == Some(self.side)) {
                let Some(into) = to.troops(true) else { continue };
                let taken = |name: &String| sailed.iter().any(|t| t.from == *name || t.to == *name);
                let gone = sailed.iter().find(|t| t.from == from.name && t.to == to.name).map(|t| t.size);
                if gone.is_none() && (taken(&from.name) || taken(&to.name)) {
                    continue;
                }
                let limit = out_of.min(into);
                for h in &to.hexes {
                    let size = self.host.sea_landable(&p.id, h)?;
                    if size < 0. || gone.unwrap_or(0.) + size > limit || limit == 0. && gone.is_some() || !to.takes(size) {
                        continue;
                    }
                    let (id, hex, start, end) = (p.id.clone(), h.clone(), from.name.clone(), to.name.clone());
                    let name = if p.name.is_empty() { &p.id } else { &p.name };
                    let said = format!("{name} went by sea from {start} to {end}.");
                    out.at(Order::new(format!("passage-{id}-{h}"), format!("{name} by sea to {end}"),
                        format!("{} of {} stacking points · whole CPA", num(gone.unwrap_or(0.) + size), num(limit)), move |r, s| {
                            let list = s.passages.or_set(Vec::new);
                            list.retain(|t| t.stage == now);
                            match list.iter_mut().find(|t| t.from == start && t.to == end) {
                                Some(t) => t.size += size,
                                None => list.push(Passage { from: start, to: end.clone(), stage: now, size, ..Passage::default() }),
                            }
                            s.port_mut(&end).ok_or("Unknown port.")?.admit(size);
                            r.host.effect(Effect { hex: Some(hex), ..Effect::piece("sealift", &id, 1.) });
                            r.emit(said);
                            Ok(())
                        }).piece(&p.id), h);
                    break;
                }
            }
        }
        Ok(())
    }

    /// Tactical shipping (§48.0, segment 7 of the organisation phase): the
    /// Commonwealth carries supplies between its ports. No ship is named;
    /// the tonnage of both ports is the limit (§55.13).
    fn tactical(&self, s: &Sea, out: &mut Orders) {
        let own = |p: &&Port| p.owner == Some(self.side) && p.space() > 0.;
        let stock = |p: &Port, k: &str| self.available(&p.hex, Kind::parse(k).unwrap_or(Kind::Stores), &[]).floor();
        let Some(from) = s.menu.as_ref().and_then(|m| m.port.get()) else {
            if s.menu.is_some() || s.ports.iter().filter(own).count() < 2 {
                return;
            }
            for p in s.ports.iter().filter(own).filter(|p| LOADS.iter().any(|k| stock(p, k) > 0.)) {
                let hex = p.hex.clone();
                out.at(Order::new(format!("cargo-{hex}"), format!("Ship supplies from {}", p.name), format!("{} of port capacity left", tons(p.space())),
                    move |_, s| {
                        s.menu(|m| m.port.set(hex));
                        Ok(())
                    }), &p.hex);
            }
            return;
        };
        let Some(p) = s.port(from).filter(own) else { return };
        for q in s.ports.iter().filter(own).filter(|q| q.name != p.name) {
            for k in LOADS {
                let kind = Kind::parse(k).unwrap_or(Kind::Stores);
                let room = self.shore_room(&q.hex, kind);
                let n = stock(p, k).min((p.space().min(q.space()) / weight(k)).floor()).min(room);
                for amount in distinct([n, (n / 2.).ceil(), 1.]).into_iter().filter(|&x| x > 0. && x <= n) {
                    let (start, end, hex, to) = (p.name.clone(), q.name.clone(), p.hex.clone(), q.hex.clone());
                    out.at(Order::new(format!("cargo-{hex}-{to}-{k}-{}", num(amount)), format!("{} {k} to {end}", num(amount)),
                        format!("{} · from {start}", tons(weight(k) * amount)), move |r, s| {
                            r.consume(&hex, kind, amount, &[])?;
                            r.put_ashore(&to, kind, amount);
                            s.port_mut(&start).ok_or("Unknown port.")?.used += amount * weight(k);
                            s.port_mut(&end).ok_or("Unknown port.")?.receive(amount * weight(k));
                            r.emit(format!("{} {k} went by sea from {start} to {end}.", num(amount)));
                            s.menu = None;
                            Ok(())
                        }), &q.hex);
                }
            }
        }
    }

    /// §20.15. One battalion or two companies of the stage's Axis
    /// reinforcements may land at Benghazi in place of Tripoli, with up to
    /// ten of the truck points that came with them.
    fn diversions(&self, s: &Sea, out: &mut Orders) -> Res<()> {
        const TO: &str = "Benghazi";
        let now = self.sea_clock();
        let Some(port) = s.ports.iter().find(|p| p.name == TO && p.owner == Some(Side::Axis) && p.level() >= 3.) else { return Ok(()) };
        let gone = s.passages.list().iter().find(|t| t.stage == now && t.to == TO && t.from == "Tripoli");
        let (sent, lorries) = gone.map_or((0., 0.), |t| (t.size, t.trucks.num()));
        for p in self.v.pieces.values().filter(|p| p.side == self.side && p.kind == "combat" && p.hex().is_none()) {
            let share = match p.equivalent.as_str() {
                "battalion" => 1.,
                "company" => 0.5,
                _ => continue,
            };
            let points = if sent + share > 1. { -1. } else { self.host.sea_landable(&p.id, &port.hex)? };
            if points < 0. {
                continue;
            }
            let (id, hex, name) = (p.id.clone(), port.hex.clone(), if p.name.is_empty() { p.id.clone() } else { p.name.clone() });
            out.at(Order::new(format!("divert-{id}"), format!("{name} lands at {TO}"), "In place of Tripoli · §20.15", move |r, s| {
                let list = s.passages.or_set(Vec::new);
                list.retain(|t| t.stage == now);
                match list.iter_mut().find(|t| t.to == TO) {
                    Some(t) => t.size += share,
                    None => list.push(Passage { from: "Tripoli".into(), to: TO.into(), stage: now, size: share, ..Passage::default() }),
                }
                let port = s.port_mut(TO).ok_or("Unknown port.")?;
                port.admit(points);
                r.host.effect(Effect { hex: Some(hex), ..Effect::piece("divert", &id, 1.) });
                r.emit(format!("{name} landed at {TO}."));
                Ok(())
            }).piece(&p.id), &port.hex);
        }
        if sent == 0. {
            return Ok(());
        }
        let came = charts().reinforcements.axis.iter().filter(|t| t.turn == self.w.turn && t.stage == self.w.stage && t.action != "withdraw")
            .filter_map(|t| t.trucks.as_ref());
        for k in TYPES {
            let due = came.clone().fold(0., |n, t| n + t.get(k).copied().unwrap_or(0.));
            let here = self.me().trucks.iter().filter(|t| t.hex == "Tripoli" && t.class == k && t.attached.is_none() && t.parked());
            let Some(lot) = here.max_by(|a, b| a.count.total_cmp(&b.count)) else { continue };
            let most = due.min(10. - lorries).min(lot.count);
            for n in distinct([most, (most / 2.).ceil(), 1.]).into_iter().filter(|&n| n > 0. && n <= most) {
                let (id, hex) = (lot.id.clone(), port.hex.clone());
                out.at(Order::new(format!("divert-{k}-{}", num(n)), format!("{} {k} trucks land at {TO}", num(n)), "With the diverted unit · §20.15", move |r, s| {
                    let part = r.split(&id, n)?;
                    let t = r.mine().trucks.iter_mut().find(|t| t.id == part).ok_or("Unknown trucks.")?;
                    t.hex = hex;
                    if let Some(t) = s.passages.or_set(Vec::new).iter_mut().find(|t| t.stage == now && t.to == TO) {
                        t.trucks.set(t.trucks.num() + n);
                    }
                    r.emit(format!("{} {k} trucks landed at {TO}.", num(n)));
                    Ok(())
                }), &port.hex);
            }
        }
        Ok(())
    }

    /// §20.14. A withdrawn unit that comes back lands at Cairo or, if the
    /// Commonwealth prefers, at Alexandria.
    fn returns(&self, out: &mut Orders) -> Res<()> {
        for p in self.own().filter(|p| self.v.returned.contains(&p.id) && p.attached_to.is_none()) {
            for h in charts().place("Alexandria") {
                if self.host.sea_landable(&p.id, h)? < 0. {
                    continue;
                }
                let (id, hex, name) = (p.id.clone(), h.clone(), if p.name.is_empty() { p.id.clone() } else { p.name.clone() });
                out.at(Order::new(format!("divert-{id}-{h}"), format!("{name} lands at Alexandria"), format!("{h} in place of Cairo · §20.14"), move |r, _| {
                    r.host.effect(Effect { hex: Some(hex), ..Effect::piece("divert", &id, 1.) });
                    r.emit(format!("{name} landed at Alexandria."));
                    Ok(())
                }).piece(&p.id), h);
            }
        }
        Ok(())
    }

    pub fn sea_orders(&self, s: &Sea) -> Res<Dict<Order>> {
        let mut out = Orders::default();
        let (axis, phase, idle) = (self.side == Side::Axis, self.w.phase.as_str(), s.menu.is_none());
        if !idle {
            out.add(Order::new("back", "Back to shipping", "Retain orders already issued.", |_, s| {
                s.menu = None;
                Ok(())
            }));
        }
        if phase == "convoys" {
            if axis {
                self.convoy_planning(s, &mut out);
            } else {
                self.search_orders(s, &mut out);
            }
        }
        if phase == "lanes" {
            self.lane_orders(s, &mut out);
        }
        let shared = phase == "arrivals" && !self.w.shipping_windows;
        if idle && (phase == "harbour" || shared) {
            self.port_engineering(s, &mut out);
        }
        if !axis && (phase == "harbour" || shared) {
            self.tactical(s, &mut out);
        }
        if axis && idle && phase == "arrivals" {
            self.truck_orders(s, &mut out);
            self.diversions(s, &mut out)?;
        }
        if idle && phase == "arrivals" && let Some(air) = &self.x.air {
            for c in self.crew_arrivals(air) {
                let Some(run) = c.run else { continue };
                let run = move |r: &mut Run, _: &mut Sea| r.with_air(|r, air| run(r, air));
                out.0.insert(c.id.clone(), Choice { id: c.id, title: c.title, detail: c.detail, hex: c.hex, priority: c.priority, section: c.section, piece: c.piece, run: Some(Box::new(run)) });
            }
        }
        if !axis && phase == "arrivals" {
            self.returns(&mut out)?;
        }
        if axis && (phase == "coastal" || shared) {
            self.coastal(s, &mut out);
        }
        if !axis && phase == "coastal" {
            self.passages(s, &mut out)?;
        }
        Ok(out.0)
    }
    pub fn act_sea(&mut self, id: &str) -> Res<()> {
        self.with_sea(|r, s| {
            let run = r.sea_orders(s)?.swap_remove(id).and_then(|c| c.run).ok_or("Naval supply · Choose a currently available shipping order.")?;
            run(r, s)
        })
    }

    pub fn sea_summary(&self, s: &Sea) -> Vec<String> {
        let mut lines: Vec<String> = vec![];
        let axis = self.side == Side::Axis;
        let menu = s.menu.as_ref();
        match self.w.phase.as_str() {
            "convoys" if axis => {
                if menu.is_some_and(|m| m.calendar.yes()) {
                    lines.push("Swap unplanned months only. Levels C–G cannot repeat in consecutive months.".into());
                }
                for plan in s.scheduled.values() {
                    lines.push(format!("Turn {} · {} · die {} · {} left of {} t", num(plan.turn), plan.rate, num(plan.die), tons(plan.left()), num(plan.tons)));
                    for o in &plan.orders {
                        lines.push(format!("L{} · {} · stage {} · {}", o.lane, s.dest(o.lane).name, num(o.stage), describe(&o.cargo)));
                    }
                }
                for r in self.lanes(s, self.w.turn) {
                    let m = s.lane_mass(r.lane);
                    if m != 0. {
                        lines.push(format!("Sailing · {} · {}", r.port, tons(m)));
                    }
                }
                if lines.is_empty() {
                    lines.push("No further convoy capacity in this scenario.".into());
                }
            }
            "convoys" | "lanes" => {
                lines.push(match menu.and_then(|m| m.support.get()) {
                    Some(lane) => format!("Lane {lane} · The missions resolve after both sides finish."),
                    None if self.w.phase == "convoys" => "Search every lane you want before aircraft are assigned.".into(),
                    None => "Aircraft go only to lanes with a located convoy. The missions resolve after both sides finish.".into(),
                });
                for (k, v) in &s.reports {
                    lines.push(format!("Lane {k} · {v}{}", if s.raids.contains_key(k) { " · attacked" } else { "" }));
                }
                for (k, list) in if axis { &s.patrols } else { &s.escorts } {
                    let text: Vec<String> = list.iter().map(|f| format!("{} {}", num(f.count), match f.mission.text() {
                        "suppress" => "suppression",
                        "bomb" => "bombers",
                        "torpedo" => "torpedo bombers",
                        _ => "escort",
                    })).collect();
                    lines.push(format!("Lane {k} · {}", text.join(" · ")));
                }
            }
            "coastal" if !axis => {
                lines.push("Troops go from port to port at the cost of their CPA. A port takes part in one transfer a stage.".into());
                for t in s.passages.list().iter().filter(|t| t.stage == self.sea_clock()) {
                    lines.push(format!("{} to {} · {} stacking points", t.from, t.to, num(t.size)));
                }
            }
            "harbour" => {
                lines.push("Engineers can change one level at a port this stage or sweep mines.".into());
                if !axis {
                    lines.push("Supplies go from port to port within the tonnage of both.".into());
                }
            }
            phase if axis => {
                if phase == "coastal" {
                    lines.push("Spend 5 CP to load or unload and 1 CP per sea hex. Each ship carries one type.".into());
                } else {
                    lines.extend(s.last_unloaded.iter().cloned());
                }
                if let Some(m) = menu.filter(|m| m.ship.is_some()) {
                    if let Some(ship) = s.ships.iter().find(|x| m.ship.is(&x.id)) {
                        let load = if ship.amount != 0. { format!("{} {}", num(ship.amount), ship.kind.as_deref().unwrap_or("")) } else { "empty".into() };
                        lines.push(format!("Ship {} · {} CP · {load}", ship.id, num(ship.cp)));
                    }
                    if m.transfer.is_some() {
                        lines.push(format!("Selected {} {} · {}", num(m.qty.num()), m.kind.text(), tons(weight(m.kind.text()) * m.qty.num())));
                    }
                }
            }
            _ => lines.push("Cairo supplies are unlimited. Dispatch trucks in logistics.".into()),
        }
        let held: Vec<String> = s.ports.iter().filter(|p| {
            p.owner == Some(self.side) && matches!(p.name.as_str(), "Tobruk" | "Benghazi" | "Tripoli" | "Alexandria" | "Mersa Matruh")
        }).map(|p| format!("{} {}/{}", p.name, num(p.level()), num(p.max))).collect();
        lines.push(if held.is_empty() { "No major supply ports held.".into() } else { held.join(" · ") });
        lines
    }
}

fn lane_key(k: u32) -> bool {
    (1..=6).contains(&k)
}

fn manifest(o: &Cargo) -> Res<()> {
    let known = |k: &str| SUPPLIES.contains(&k) || TRUCKS.contains(&k) || product(k).is_some_and(|p| p.side == Side::Axis && !p.local);
    check(!o.missing && lane_key(o.lane) && [1., 2., 3.].contains(&o.stage) && o.cargo.iter().all(|(k, &n)| known(k) && quantity(n))
        && mass(&o.cargo) <= 50000. * 24., "Invalid manifest.")
}

fn validate_replies(replies: Option<&Lanes<String>>, orders: &[Cargo]) -> Res<()> {
    check(replies.is_none_or(|map| !map.is_empty() && map.iter().all(|(&lane, reply)| {
        lane_key(lane) && size_bands(orders, lane).1 == Some(reply.as_str())
    })), "Invalid convoy size reply.")
}

// Before production the two September manifests carry supplies only.
// Use the printed stage limit at booking, shared by all entries for the
// same port and stage. Subsequent damage, occupation or repair affects
// unloading, not whether the original reservation could have been made.
fn september_cargo(orders: &[Cargo]) -> Res<()> {
    let d = charts();
    let mut used = HashMap::new();
    for o in orders {
        manifest(o)?;
        check(matches!(o.lane, 2 | 3 | 6) && o.cargo.keys().all(|k| SUPPLIES.contains(&k.as_str())),
            "Invalid September lane or cargo.")?;
        let name = &d.lanes[o.lane as usize - 1].port;
        let row = &d.ports[name];
        let port = Port {
            max: row.level, tons: row.tons, blocked: opening_blocks(1, name),
            ..Port::default()
        };
        let total = used.entry((name, o.stage as u8)).or_insert(0.);
        *total += mass(&o.cargo);
        check(*total <= port.capacity(), "September port stage capacity exceeded.")?;
    }
    Ok(())
}

/// Native restores also validate the full naval record. Once a plan
/// sails its die is gone, but the first two support draws belong to
/// these plans. Search, attacks and unloading can only reduce their mass.
pub fn validate_september_lift(s: &Sea, dice: [f64; 2]) -> Res<()> {
    validate_sea(s)?;
    let rate = charts().rates[0].as_str();
    check(s.rate(1.) == Some(rate), "Altered September shipping rate.")?;
    for (i, die) in dice.into_iter().enumerate() {
        if let Some(p) = s.scheduled.get(&(i as u32 + 1)) {
            check(p.die == die, "Altered September convoy roll.")?;
        }
        if s.stamps.get("convoys-axis") == Some(&(4. + 3. * i as f64)) {
            let aboard = s.sailing.iter().map(|o| mass(&o.cargo)).sum::<f64>();
            check(s.current_rate.get().and_then(Option::as_deref) == Some(rate)
                && aboard <= tonnage(rate, die) * 24., "September sailing exceeds rolled capacity.")?;
        }
    }
    Ok(())
}

/// Land and naval restores both check the September cargo. Before the
/// first ordinary schedule the two plans are pending. Sailing consumes a
/// plan, even if empty, and it must never reappear as a second allowance.
pub fn validate_september(s: &Sea) -> Res<()> {
    check(s.stamps.get("booking-axis") == Some(&4.)
        && s.stamps.get("end-booking-axis").is_none_or(|&t| t == 4.), "Invalid September booking time.")?;
    let closed = s.stamps.contains_key("end-booking-axis");
    let sailed = s.stamps.get("convoys-axis").copied();
    let finished = s.stamps.get("end-convoys-axis").copied();
    let valid = match sailed {
        None => finished.is_none() && s.sailing.is_empty() && s.scheduled.len() == 2
            && s.scheduled.get(&1).is_some_and(|p| p.sealed == closed)
            && s.scheduled.get(&2).is_some_and(|p| p.sealed == (closed && p.left() == 0.)),
        Some(t) if t == 4. => closed && s.scheduled.len() == 1
            && s.scheduled.get(&2).is_some_and(|p| {
                // The last top-up may leave a §42.53 size choice open.
                if finished.is_none() { !p.sealed || p.left() == 0. }
                else { finished == Some(4.) && p.sealed }
            }),
        Some(_) => closed && !s.scheduled.contains_key(&1) && !s.scheduled.contains_key(&2),
    };
    check(valid, "Invalid September bookings.")?;
    if sailed.is_none() || sailed == Some(4.) {
        for plan in s.scheduled.values() {
            september_cargo(&plan.orders)?;
            check(plan.left() >= 0., "Invalid September capacity.")?;
        }
        check(s.menu.as_ref().and_then(|m| m.lane.get()).is_none_or(|&n| matches!(n, 2 | 3 | 6)),
            "Invalid September lane.")?;
    }
    if sailed == Some(4.) || sailed == Some(7.) {
        september_cargo(&s.sailing)?;
    }
    Ok(())
}

pub fn validate_sea(s: &Sea) -> Res<()> {
    let d = charts();
    check(!s.missing, "Malformed naval state.")?;
    check(s.ports.len() == d.port_places.len() && s.ships.len() == HOLDS.len(), "Missing port or ship.")?;
    check(quantity(s.bizerta_roll) && s.bizerta_roll <= 12., "Invalid activation.")?;
    check(s.recovered.get().is_none_or(|&n| quantity(n) && n <= 336.), "Invalid port recovery date.")?;
    for (p, (name, hexes)) in s.ports.iter().zip(&d.port_places) {
        let row = d.ports.get(name).unwrap_or(&d.ports["all others"]);
        let same = if hexes.is_empty() { p.hexes.len() == 1 && p.hexes[0] == p.hex } else { p.hexes == *hexes && p.hex == hexes[0] };
        check(!p.missing && p.owner.is_some() && p.name == *name && p.max == row.level && p.tons == row.tons && same, "Invalid port.")?;
        check([p.blocked, p.mines, p.damage, p.hit, p.worked, p.usage_stage, p.used].into_iter().all(quantity)
            && p.blocked + p.damage + p.mines <= p.max, "Invalid port efficiency.")?;
        check(p.workers.list().len() <= 2 && p.workers.list().iter().all(|id| !id.is_empty()), "Invalid port workers.")?;
    }
    for (ship, (id, most)) in s.ships.iter().zip(HOLDS) {
        check(!ship.missing && ship.id == id && (0. ..=50.).contains(&ship.cp) && quantity(ship.cp * 2.) && s.port(&ship.hex).is_some()
            && quantity(ship.amount), "Invalid coastal ship.")?;
        check(match ship.kind.as_deref() {
            Some(k) => ship.amount != 0. && LOADS.contains(&k) && weight(k) * ship.amount <= most * 24.,
            None => ship.amount == 0.,
        }, "Invalid hold.")?;
        if !ship.to.text().is_empty() {
            let (left, gone) = (ship.remaining.num(), ship.travelled.num());
            check(s.port(ship.to.text()).is_some() && left > 0. && gone > 0. && quantity(left * 2.) && quantity(gone * 2.), "Invalid voyage.")?;
        }
    }
    let mut routes = HashSet::new();
    check(s.passages.list().iter().all(|t| {
        !t.missing && t.from != t.to && quantity(t.stage) && quantity(2. * t.size) && s.port(&t.to).is_some() && (s.port(&t.from).is_some() || t.from == "Tripoli")
            && routes.insert((&t.from, t.stage as u32)) && routes.insert((&t.to, t.stage as u32))
    }), "Invalid troop transfer.")?;
    if let Some(rates) = s.rates.get() {
        let sorted = |list: &[String]| {
            let mut list = list.to_vec();
            list.sort();
            list
        };
        check(sorted(rates) == sorted(&d.rates) && separated(rates), "Invalid shipping calendar.")?;
    }
    for (&key, p) in &s.scheduled {
        check(!p.missing && key > 0 && p.turn == f64::from(key) && s.rate(p.turn) == Some(&p.rate) && quantity(p.die) && (1. ..=6.).contains(&p.die)
            && tonnage(&p.rate, p.die) == p.tons, "Invalid shipping allocation.")?;
        p.orders.iter().try_for_each(manifest)?;
        validate_replies(p.replies.get(), &p.orders)?;
        check(p.lifted() <= p.tons * 24., "Shipping limit exceeded.")?;
    }
    s.sailing.iter().try_for_each(manifest)?;
    validate_replies(s.replies.get(), &s.sailing)?;
    check(s.replies.get().is_none_or(|map| map.keys().all(|lane| !s.reports.contains_key(lane))), "Lane already searched.")?;
    check(s.reports.iter().all(|(&k, v)| lane_key(k) && matches!(v.as_str(), "missed" | "empty" | "small" | "medium" | "large")), "Invalid search report.")?;
    check(s.raids.iter().all(|(&k, &v)| lane_key(k) && v && s.sighted(k).is_some()), "Invalid bombing report.")?;
    check(s.patrols.keys().all(|&k| lane_key(k)), "Invalid cover order.")?;
    check(s.patrols.values().all(|list| {
        let mut reserved = HashSet::new();
        list.iter().all(|f| !f.id.is_empty() && quantity(f.count) && f.count > 0. && f.count <= 24. && reserved.insert(&f.id))
    }), "Invalid cover allocation.")?;
    for (&k, flights) in &s.escorts {
        check(lane_key(k) && !s.raids.contains_key(&k) && s.sighted(k).is_some() && !flights.is_empty(), "Invalid lane mission.")?;
        let mut pilots = HashSet::new();
        check(flights.iter().all(|f| {
            !f.id.is_empty() && quantity(f.count) && f.count > 0. && pilots.insert((&f.id, f.mission.text())) && match f.mission.text() {
                "cap" | "suppress" => f.count <= 24.,
                "bomb" | "torpedo" => true,
                _ => false,
            }
        }), "Invalid fighter assignment.")?;
    }
    if s.stamps.contains_key("booking-axis") {
        validate_september(s)?;
    }
    check(s.stamps.iter().all(|(k, &v)| {
        let (phase, side) = k.strip_prefix("end-").unwrap_or(k).split_once('-').unwrap_or(("", ""));
        (matches!(phase, "convoys" | "lanes" | "arrivals" | "harbour" | "coastal")
            || (phase == "booking" && side == "axis" && v == 4.))
            && matches!(side, "axis" | "cw") && quantity(v) && v <= 336.
    }), "Invalid shipping phase.")?;
    if let Some(m) = &s.menu {
        if let Some(h) = m.port.get() {
            check(s.port(h).is_some(), "Invalid port selection.")?;
        } else if !m.ship.text().is_empty() {
            check(s.ships.iter().any(|x| m.ship.is(&x.id)), "Invalid ship selection.")?;
            if m.transfer.is_some() {
                check(matches!(m.transfer.text(), "embark" | "discharge") && LOADS.contains(&m.kind.text()) && m.qty.get().is_some_and(|&n| quantity(n))
                    && m.qty.num() * weight(m.kind.text()) <= hold(m.ship.text()) * 24., "Invalid cargo selection.")?;
            }
        } else if let Some(&lane) = m.support.get() {
            check(lane_key(lane) && !s.raids.contains_key(&lane) && s.sighted(lane).is_some(), "Invalid fighter target.")?;
        } else if m.calendar.is_some() {
            check(m.calendar.yes() && m.month.get().is_none_or(|&n| quantity(n) && n < d.rates.len() as f64), "Invalid month selection.")?;
        } else {
            let turn = m.turn.get().copied().unwrap_or(-1.);
            check(quantity(turn) && s.scheduled.get(&(turn as u32)).is_some_and(|p| !p.sealed), "Invalid plan selection.")?;
            check(m.lane.get().is_none_or(|&k| lane_key(k)), "Invalid lane selection.")?;
            check(m.stage.get().is_none_or(|n| m.lane.is_some() && [1., 2., 3.].contains(n)), "Invalid stage selection.")?;
        }
    }
    check(TRUCKS.iter().all(|k| s.truck_total.get(*k).copied().is_some_and(quantity)), "Invalid production.")?;
    check(s.production.iter().all(|p| TRUCKS.contains(&p.kind.as_str()) && quantity(p.due) && quantity(p.count)), "Invalid truck orders.")
}
