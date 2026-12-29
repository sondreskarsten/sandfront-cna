//! Interception, anti-aircraft fire, bombing and landing (§§37, 39–46).
use super::*;
use crate::charts::{column, nation};
use crate::fleet::{Fight, FlakPlan, Freight, Repair, WorksHit};
use crate::ledger::Effect;
use crate::record::{Dict, num};
use crate::view::Piece;
use std::collections::HashSet;

/// One flight while its missions resolve.
#[derive(Clone)]
pub struct Sortie {
    pub id: String,
    pub side: Side,
    pub q: usize,
    pub model: usize,
    pub base: String,
    pub fit: &'static Fit,
    pub mission: String,
    pub h: String,
    pub count: f64,
    pub real: f64,
    pub extra: f64,
    /// Planes without ammunition: TacAir 0, and they do not fire (§38.43).
    pub bare: f64,
    pub night: bool,
    pub cargo: f64,
    pub via: Option<String>,
    pub strafe: Option<String>,
    pub personnel: Option<String>,
    pub abort: Option<(String, f64)>,
    pub lost: Vec<f64>,
    pub crew: Vec<f64>,
    pub pilots: Vec<f64>,
    pub recalled: f64,
    pub checked: bool,
    /// Any of its planes fired in air combat.
    pub fought: bool,
    pub survivors: f64,
    /// The targets its bombs or guns go to first.
    pub aim: Option<String>,
    /// Drops its tanks or bombs when enemy fighters attack (§45.7).
    pub jettison: bool,
    /// The load and mission it left with, once it has dropped them.
    pub left_with: Option<(&'static Fit, String)>,
    /// Transports that remain in the hex where they land (§42.32).
    pub stay: bool,
    /// Whether it got to the battle: 1, 0, or -1 for one still on the ground.
    pub up: Option<f64>,
}

impl Sortie {
    pub fn plane(&self) -> &'static Plane {
        &charts().planes[self.model]
    }
    pub fn patrol(&self) -> bool {
        matches!(self.mission.as_str(), "escort" | "cap" | "scramble")
    }
    pub fn remaining(&self) -> f64 {
        (self.count - self.lost.len() as f64 - self.recalled).max(0.)
    }
    /// Whether it used its TacAir: in air combat, strafing or flak
    /// suppression (§38.43, §40.75, §50.2).
    fn fired(&self) -> bool {
        self.fought || self.recalled < self.count && (self.strafe.is_some() || self.mission.starts_with("strafe") || self.mission == "suppress")
    }
    fn whole(&self) -> bool {
        self.extra != 0. || self.personnel.is_some() || self.mission == "transfer" || self.stay
    }
    fn maneuver(&self) -> f64 {
        if !self.night && matches!(self.model, 2 | 68 | 69) {
            return self.plane().day_maneuver.unwrap_or(self.fit.maneuver - 4.);
        }
        self.fit.maneuver
    }
    fn path(&self) -> Vec<String> {
        route(&self.base, &self.h, self.via.as_deref())
    }
}

pub fn may_recall(mission: &str) -> bool {
    mission != "cap" && mission != "scramble"
}

fn route(base: &str, h: &str, via: Option<&str>) -> Vec<String> {
    let mut out = vec![];
    let points: Vec<&str> = waypoints(via).collect();
    let finish = points.first().copied().unwrap_or(h);
    if !battlefield(finish) {
        return out;
    }
    let mut start = base;
    if !battlefield(start) {
        let entry = charts().off_map.iter().find(|r| r.name.starts_with(start)).map(|r| r.entry.as_str()).or_else(|| {
            WAYPOINTS.iter().map(|w| w.1).find(|h| distance(start, h) + direct(h, finish) == distance(start, finish))
        });
        let Some(entry) = entry else { return out };
        start = entry;
        if start != finish {
            out.push(start.to_owned());
        }
    }
    out.extend(line(start, finish));
    let mut at = finish;
    for next in points.iter().copied().skip(1).chain((!points.is_empty() && battlefield(h)).then_some(h)) {
        out.push(at.to_owned());
        out.extend(line(at, next));
        at = next;
    }
    out
}

struct Ace {
    flight: usize,
    maneuver: f64,
    tacair: f64,
    pilot: f64,
    dead: bool,
    dive: bool,
    armed: bool,
}

/// Anti-air points of the San Giorgio, until enemy engineers remove it (§30.17).
const SAN_GIORGIO: f64 = 6.;

#[derive(PartialEq, Clone, Copy)]
enum Duel {
    Single,
    Several,
    Bombers,
}

/// §25.23. Bombs on units, trucks, flak and dumps in a fortification take
/// the columns of the barrage chart; the 1979 erratum to §41.31 gives units
/// in a level 2 fortification outside a city one column.
fn bombing_shift(kind: &str, fort: f64, city: bool) -> f64 {
    match kind {
        "pin" if !city && fort == 2. => -1.,
        "pin" | "trucks" | "flak" | "dump" if fort >= 1. => -fort.min(2.),
        _ => 0.,
    }
}

fn kill_limit(diff: f64) -> f64 {
    let i = if diff <= -13. { 0. } else if diff <= -5. { 1. } else if diff <= -2. { 2. } else { (diff + 4.).min(16.) };
    charts().kill.get(i as usize).copied().unwrap_or(0.)
}

/// What a side told its fighters before the flights were sealed, and which
/// raid each of its patrols meets.
#[derive(Default, Clone)]
pub struct Tactics {
    concentrate: bool,
    hold: bool,
    double: String,
    reply: String,
    prey: Dict<String>,
}

impl Tactics {
    fn of(a: &Wing) -> Self {
        Self {
            concentrate: a.concentrate.yes(),
            hold: false,
            double: a.double.get().cloned().unwrap_or_default(),
            reply: a.reply.get().cloned().unwrap_or_default(),
            prey: a.prey.get().cloned().unwrap_or_default(),
        }
    }
    /// The same with what its owner ordered over one hex.
    fn over(&self, a: &Wing, h: &str, night: bool) -> Self {
        let mut out = self.clone();
        if let Some(x) = a.fights.list().iter().find(|x| x.h == h && x.night == night) {
            if let Some(double) = x.double.get() {
                out.double.clone_from(double);
            }
            if let Some(reply) = x.reply.get() {
                out.reply.clone_from(reply);
            }
            if let Some(spare) = x.spare.get() {
                out.concentrate = spare == "one";
                out.hold = spare == "none";
            }
        }
        out
    }
}

/// How a type does against another; the pilots are not named (§45.22).
fn edge(a: &Ace, b: &Ace) -> f64 {
    matchup(a, b) - a.pilot + b.pilot
}

/// §§45.23, 45.24. Every defending fighter is attacked before any is attacked
/// twice. The attacker chooses where the spare ones go, and each defender
/// which of its attackers it fires at: that one comes first. Returns both
/// lists and the defender each attacker meets.
fn match_fighters(aces: &[Ace], a: &[usize], b: &[usize], double: &str, reply: &str) -> (Vec<usize>, Vec<usize>, Vec<usize>) {
    let (mut a, mut b) = (a.to_vec(), b.to_vec());
    let rank = |list: &mut Vec<usize>, foe: usize, weak: bool| list.sort_by(|&x, &y| {
        let order = edge(&aces[y], &aces[foe]).total_cmp(&edge(&aces[x], &aces[foe]));
        if weak { order.reverse() } else { order }
    });
    if !double.is_empty() {
        rank(&mut b, a[0], double.starts_with("weak"));
        rank(&mut a, b[0], false);
    }
    let to: Vec<usize> = (0..a.len()).map(|i| if i >= b.len() && double.ends_with("-one") { 0 } else { i % b.len() }).collect();
    if !reply.is_empty() {
        for (j, &foe) in b.iter().enumerate() {
            let mut own: Vec<usize> = (0..a.len()).filter(|&i| to[i] == j).map(|i| a[i]).collect();
            rank(&mut own, foe, reply.starts_with("weak"));
            let lead = a.iter().position(|&x| x == own[0]).unwrap_or(j);
            a.swap(j, lead);
        }
    }
    (a, b, to)
}

fn matchup(a: &Ace, b: &Ace) -> f64 {
    let diff = a.maneuver - b.maneuver;
    let (columns, adjust) = &charts().maneuver;
    let shift = if diff == 0. { 0. } else { diff.signum() * adjust[column(columns, diff.abs()) as usize] };
    a.tacair - b.tacair + a.pilot - b.pilot + shift
}

pub fn anti_air(p: &Piece, low: bool) -> f64 {
    let text = p.unit_type.to_lowercase();
    if !low && (["infantry", "recce", "reconnaissance"].iter().any(|w| text.contains(w)) || text.starts_with("tank")) {
        return 0.;
    }
    let own = counter_of(p).map_or(0., |c| c.anti_air) * (p.toe - p.weapon_points()).max(0.);
    p.weapons.iter().fold(own, |n, w| n + arm(&p.nation, &w.weapon).map_or(0., |a| a.anti_air) * w.points)
}

// §46.0, §50.2. A divided order commits whole strength points.
// A gun worth two AA cannot use its spare half on another group.
struct Battery<'a> {
    id: &'a str,
    low_only: bool,
    rating: f64,
    remaining: f64,
    heavy: bool,
}

fn batteries<'a>(units: &[&'a Piece]) -> Vec<Battery<'a>> {
    let mut list = vec![];
    for &p in units {
        let low_only = anti_air(p, false) == 0.;
        let mut add = |rating: f64, remaining: f64, name: &str| {
            if rating > 0. && remaining > 0. {
                let text = format!("{} {name}", p.name).to_lowercase();
                let heavy = ["heavy", "88mm", "90mm"].iter().any(|key| text.contains(key));
                list.push(Battery { id: &p.id, low_only, rating, remaining, heavy });
            }
        };
        if let Some(c) = counter_of(p) {
            add(c.anti_air, p.toe - p.weapon_points(), "");
        }
        for w in &p.weapons {
            if let Some(a) = arm(&p.nation, &w.weapon) {
                add(a.anti_air, w.points, &a.name);
            }
        }
    }
    list.sort_by(|a, b| b.low_only.cmp(&a.low_only)
        .then_with(|| b.rating.total_cmp(&a.rating)).then_with(|| a.id.cmp(b.id)));
    list
}

fn counter_of(p: &Piece) -> Option<&'static crate::charts::Counter> {
    charts().counters.get(&format!("{}/{}", nation(&p.nation), p.id_code))
}

/// The chart row of a weapon the native roster names.
pub fn arm(country: &str, weapon: &str) -> Option<&'static crate::charts::Arm> {
    use std::cell::RefCell;
    use std::collections::HashMap;
    thread_local!(static FOUND: RefCell<HashMap<String, Option<usize>>> = RefCell::default());
    let key = format!("{country}/{weapon}");
    let arms = &charts().arms;
    FOUND.with(|found| *found.borrow_mut().entry(key).or_insert_with(|| {
        let plain = |s: &str| s.to_lowercase().chars().filter(|c| c.is_ascii_lowercase() || c.is_ascii_digit()).collect::<String>();
        let name = plain(weapon);
        let token = match (country, name.as_str()) {
            ("it" | "de", "lightaa") => "light20mm",
            ("it", "heavyaa" | "7546aagun") => "heavy7546",
            ("it", "9053aagun") => "heavy9053",
            ("de", "heavyaa" | "88mm") => "heavy88mm",
            (_, "pzjg1") => "pzjgi",
            (_, "pzjg1sp") => "pzjgisp",
            (_, "7518gun" | "semovente7518spgun") => "7518spgun",
            (_, "grant") => "grantm3",
            (_, "stuart") => "stuartm3",
            (_, "bishop") => "sp25pounder",
            (_, "priest") => "105mmsphowitzer",
            (_, "deacon") => "sp6pounder",
            (_, name) => name,
        };
        let own = |a: &crate::charts::Arm| a.nation == nation(country);
        arms.iter().position(|a| own(a) && plain(&a.name) == token)
            .or_else(|| arms.iter().position(|a| own(a) && plain(&a.name).starts_with(token)))
    })).map(|i| &arms[i])
}

#[derive(Clone)]
struct Plate {
    piece: String,
    weapon: Option<String>,
    points: f64,
    protection: f64,
    loss: f64,
}

fn armor(p: &Piece) -> Vec<Plate> {
    let mut pool = vec![];
    let mut add = |weapon: Option<&str>, points: f64, protection: f64| {
        if protection > 0. && points > 0. {
            pool.push(Plate { piece: p.id.clone(), weapon: weapon.map(str::to_owned), points, protection, loss: 0. });
        }
    };
    for w in &p.weapons {
        add(Some(&w.weapon), w.points, arm(&p.nation, &w.weapon).map_or(0., |a| a.armor));
    }
    add(None, p.toe - p.weapon_points(), counter_of(p).map_or(0., |c| c.armor));
    pool
}

pub fn armored(p: &Piece) -> bool {
    !armor(p).is_empty()
}

/// The class of a target (§3.22), which a player names as for a barrage (§12.23, §41.31).
pub fn target_class(p: &Piece) -> &'static str {
    if p.fights() && p.kind == "combat" && cna_data::oa::ramcke_battalion(&p.id) {
        return "infantry";
    }
    let text = p.unit_type.to_lowercase();
    let armored = armor(p).iter().fold(0., |n, x| n + x.points);
    let barrages = || p.weapons.iter().any(|w| arm(&p.nation, &w.weapon).is_some_and(|a| a.armor == 0. && a.class.contains("artillery")));
    if ["anti", "artillery"].iter().any(|w| text.contains(w)) {
        if armored > 0. && armored >= p.toe { "armor" } else { "gun" }
    } else if text.starts_with("tank") || armored > 0. {
        "armor"
    } else if barrages() {
        "gun"
    } else {
        "infantry"
    }
}

pub fn shoots_low(p: &Piece) -> bool {
    anti_air(p, true) != 0.
}

pub fn ship_hex(p: &Piece) -> Option<&str> {
    if p.kind != "ship" || p.side != Side::Cw {
        return None;
    }
    p.hex().or_else(|| match p.port()? {
        "alexandria" => Some("E3613"),
        "valletta" | "valetta" | "malta" => Some("M0805"),
        _ => None,
    })
}

pub struct Warship {
    pub piece: String,
    guns: f64,
    aa: f64,
}

fn target_row(kind: &str) -> &'static str {
    match kind {
        "dump" => "supply dump",
        "base" | "port" | "secondary" => "airfield, air landing strip, port",
        "fort" | "workshop" => "fortification",
        "road" => "road",
        "railroad" => "railroad",
        _ => "trucks, flak suppression, combat units, Commonwealth Fleet",
    }
}

fn barrage_site(b: &Base) -> bool {
    b.capacity != 0. && (!b.water || b.maximum > 1.)
}

/// Where flights were lost or turned back by fire from the ground.
#[derive(serde::Serialize)]
pub struct Flak {
    pub destroyed: f64,
    pub aborted: f64,
}

#[derive(serde::Serialize)]
pub struct GroundType {
    pub model: f64,
    pub name: &'static str,
    pub count: f64,
}

#[derive(serde::Serialize)]
pub struct RaidTargets {
    pub field: bool,
    pub models: Vec<GroundType>,
}

impl<'a> Run<'a> {
    /// §§40.26, 40.27. The hexes a patrol by day may fight in: those of its
    /// zone that enemy planes fly to, or else those they pass its zone for.
    pub fn patrol_choices(&self, air: &Air, side: Side) -> Vec<(String, Vec<String>)> {
        let (own, foe) = (air.wing(side), air.wing(side.other()));
        let mut patrols: Vec<(String, f64)> = vec![];
        for o in own.orders.iter().filter(|o| o.mission == "cap" && !o.night && battlefield(&o.h)) {
            match patrols.iter_mut().find(|p| p.0 == o.h) {
                Some(p) => p.1 += o.count + o.extra,
                None => patrols.push((o.h.clone(), o.count + o.extra)),
            }
        }
        let raids: Vec<&crate::fleet::Flight> = foe.orders.iter().filter(|o| !o.night && battlefield(&o.h) && o.mission != "scramble").collect();
        patrols.into_iter().filter(|(h, n)| *n >= 3. && !raids.iter().any(|o| o.h == *h)).map(|(h, _)| {
            let mut to: Vec<String> = raids.iter().filter(|o| direct(&o.h, &h) == 1.).map(|o| o.h.clone()).collect();
            if to.is_empty() {
                to = raids.iter().filter(|o| o.mission != "cap" && foe.squad(&o.id).is_ok_and(|q| {
                    route(&q.base, &o.h, o.via.get().map(String::as_str)).iter().any(|x| direct(&h, x) <= 1.)
                })).map(|o| o.h.clone()).collect();
            }
            (h, crate::data::unique(to))
        }).collect()
    }

    /// §§40.31–40.33. A scramble has no fixed hex: without enemy planes over
    /// the hex its owner named first, it goes to the nearest within reach.
    fn choose_scrambles(&mut self, flights: &mut [Sortie], list: &[usize]) {
        let waiting: Vec<usize> = list.iter().copied().filter(|&i| flights[i].mission == "scramble").collect();
        for i in waiting {
            let raids: Vec<&str> = list.iter().map(|&j| &flights[j])
                .filter(|e| e.side != flights[i].side && e.mission != "scramble" && e.remaining() > 0.).map(|e| e.h.as_str()).collect();
            let f = &flights[i];
            if raids.contains(&f.h.as_str()) || !battlefield(&f.base) {
                continue;
            }
            let near = raids.into_iter().filter(|h| battlefield(h) && !self.storm(h)).map(|h| (distance(&f.base, h), h))
                .filter(|x| x.0 <= f.fit.range.min(15.)).min_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(b.1)));
            if let Some((_, h)) = near {
                let h = h.to_owned();
                self.emit(format!("{h} · {} scrambles there: no enemy planes over {} (§40.32)", f.id, f.h));
                flights[i].h = h;
            }
        }
    }

    /// The patrols in the air by day, three fighters or more, with no enemy
    /// in their own hex, and the enemy flights.
    fn free_patrols(&self, flights: &[Sortie], list: &[usize]) -> Vec<(Side, String, Vec<usize>, Vec<usize>)> {
        let mut groups: Vec<(Side, String, Vec<usize>)> = vec![];
        for &i in list {
            let f = &flights[i];
            if !battlefield(&f.h) || f.mission != "cap" {
                continue;
            }
            match groups.iter_mut().find(|g| g.0 == f.side && g.1 == f.h) {
                Some(g) => g.2.push(i),
                None => groups.push((f.side, f.h.clone(), vec![i])),
            }
        }
        groups.into_iter().filter_map(|(side, h, g)| {
            let hostile: Vec<usize> = list.iter().copied()
                .filter(|&i| flights[i].side != side && battlefield(&flights[i].h) && flights[i].remaining() > 0.).collect();
            let strong = g.iter().fold(0., |n, &i| n + flights[i].remaining()) >= 3.;
            (strong && !hostile.iter().any(|&i| flights[i].h == h)).then_some((side, h, g, hostile))
        }).collect()
    }

    /// §§40.23, 40.26. A patrol meets the planes over a hex next to its own;
    /// its owner names which.
    fn meet_near(&self, flights: &mut [Sortie], list: &[usize], tactics: &[Tactics; 2]) {
        for (side, h, g, hostile) in self.free_patrols(flights, list) {
            let prey = tactics[usize::from(side == Side::Cw)].prey.get(&h);
            let near = |i: &&usize| direct(&flights[**i].h, &h) == 1.;
            if let Some(&near) = hostile.iter().filter(near).find(|&&i| Some(&flights[i].h) == prey).or_else(|| hostile.iter().find(near)) {
                let to = flights[near].h.clone();
                for &i in &g {
                    flights[i].h.clone_from(&to);
                }
            }
        }
    }

    fn intercept_routes(&mut self, flights: &mut [Sortie], list: &[usize], tactics: &[Tactics; 2]) -> Res<()> {
        for (side, h, g, hostile) in self.free_patrols(flights, list) {
            let prey = tactics[usize::from(side == Side::Cw)].prey.get(&h).cloned();
            let mut inbound: Vec<usize> = hostile.into_iter().filter(|&i| {
                let f = &flights[i];
                f.mission != "cap" && f.mission != "scramble" && f.path().iter().any(|x| direct(&h, x) <= 1.)
            }).collect();
            inbound.sort_by_key(|&i| (Some(&flights[i].h) != prey.as_ref(), flights[i].mission != "transfer"));
            let Some(&first) = inbound.first() else { continue };
            let target = flights[first].h.clone();
            let passing = inbound.into_iter().filter(|&i| flights[i].h == target);
            let all: Vec<usize> = g.iter().copied().chain(passing).collect();
            let lost = |flights: &[Sortie]| all.iter().map(|&i| flights[i].lost.len()).sum::<usize>();
            let before = lost(flights);
            self.fighter_wave(flights, &all, tactics)?;
            self.emit(format!("{h} · {} CAP intercepted flights to {target} · {} down en route (§40.27)",
                side_name(side), lost(flights) - before));
        }
        Ok(())
    }

    fn withdraw(&mut self, flights: &mut [Sortie], list: &[usize]) {
        if !list.iter().any(|&i| flights[i].abort.is_some() && !flights[i].checked) {
            return;
        }
        let mut leaving: Vec<(usize, f64)> = vec![];
        for side in SIDES {
            let own: Vec<usize> = list.iter().copied().filter(|&i| flights[i].side == side && flights[i].remaining() != 0.).collect();
            let foes: Vec<usize> = list.iter().copied()
                .filter(|&i| flights[i].side != side && flights[i].patrol() && flights[i].remaining() != 0.).collect();
            let hostile = foes.iter().fold(0., |n, &i| n + flights[i].remaining());
            let best = foes.iter().fold(f64::NEG_INFINITY, |n, &i| n.max(flights[i].maneuver()));
            // §45.16. Aborts are attempted once the fighters over the hex are known.
            let ours = own.iter().filter(|&&i| flights[i].patrol()).fold(0., |n, &i| n + flights[i].remaining());
            let candidate = |i: usize| {
                let f = &flights[i];
                f.abort.as_ref().is_some_and(|a| !f.checked && may_recall(&f.mission) && match a.0.as_str() {
                    "now" => true,
                    "outnumbered" => hostile > ours,
                    _ => hostile != 0.,
                })
            };
            let mut fighters: Vec<usize> = own.iter().copied().filter(|&i| flights[i].plane().fighter).collect();
            fighters.sort_by_key(|&i| candidate(i));
            let needed = (hostile / 4.).ceil();
            let available = fighters.iter().fold(0., |n, &i| n + flights[i].remaining());
            let mut locked: Vec<(usize, f64)> = vec![];
            for &i in own.iter().filter(|&&i| candidate(i) && !flights[i].plane().fighter) {
                let mut n = flights[i].remaining();
                if flights[i].maneuver() <= best {
                    if available < needed {
                        n = 0.;
                    } else if locked.is_empty() {
                        let mut left = needed;
                        for &escort in &fighters {
                            let n = left.min(flights[escort].remaining());
                            locked.push((escort, n));
                            left -= n;
                            if left == 0. {
                                break;
                            }
                        }
                    }
                }
                leaving.push((i, n));
            }
            for &i in own.iter().filter(|&&i| candidate(i) && flights[i].plane().fighter) {
                let held = locked.iter().find(|l| l.0 == i).map_or(0., |l| l.1);
                leaving.push((i, if flights[i].maneuver() >= best - 10. { flights[i].remaining() - held } else { 0. }));
            }
        }
        for &i in list {
            flights[i].checked = true;
        }
        for (i, n) in leaving {
            let f = &mut flights[i];
            let requested = f.abort.as_ref().map_or(0., |a| a.1) + f.extra;
            f.recalled = if f.whole() && n < requested { 0. } else { n.min(requested) };
            let text = format!("{} · {} · {} of {} recalled before combat (§39.3)", f.id, f.h, num(f.recalled), num(requested));
            self.emit(text);
        }
    }

    /// §45.7. Fighters that meet enemy fighters drop their extra tanks, or
    /// their bombs, and fight at their best maneuver rating.
    fn jettison(&mut self, flights: &mut [Sortie], list: &[usize]) {
        for &i in list {
            let f = &flights[i];
            if !f.jettison || f.left_with.is_some() || f.remaining() == 0.
                || !list.iter().any(|&j| flights[j].side != f.side && flights[j].patrol() && flights[j].remaining() > 0.)
            {
                continue;
            }
            let q = Squadron { model: f.model as f64, ..Squadron::default() };
            let Some(fit) = loadout(&q, "cap", 0., f.night).filter(|x| bombs(&f.mission) || x.maneuver > f.fit.maneuver) else { continue };
            let text = format!("{} · {} · {} dropped (§45.7)", f.id, f.h, if bombs(&f.mission) { "bombs" } else { "extra tanks" });
            self.emit(text);
            let f = &mut flights[i];
            f.left_with = Some((f.fit, f.mission.clone()));
            f.fit = fit;
            if bombs(&f.mission) {
                f.mission = "escort".into();
                f.strafe = None;
            }
        }
    }

    /// §45.14. Without offensive patrols, and with every fighter of both
    /// sides told to avoid combat, all go home and the missions are off.
    fn part(&mut self, flights: &mut [Sortie], list: &[usize], h: &str) -> bool {
        let there: Vec<usize> = list.iter().copied().filter(|&i| flights[i].remaining() > 0.).collect();
        let patrols: Vec<usize> = there.iter().copied().filter(|&i| flights[i].patrol()).collect();
        let shy = |f: &Sortie| f.mission == "escort" && f.abort.as_ref().is_some_and(|a| a.0 != "outnumbered" && a.1 + f.extra >= f.count);
        if !SIDES.iter().all(|&s| patrols.iter().any(|&i| flights[i].side == s)) || !patrols.iter().all(|&i| shy(&flights[i])) {
            return false;
        }
        for &i in &there {
            flights[i].recalled += flights[i].remaining();
            flights[i].survivors = 0.;
        }
        self.emit(format!("{h} · neither side starts air combat · all planes go home, their missions are cancelled (§45.14)"));
        true
    }

    fn shoot(&mut self, aces: &mut [Ace], attacker: usize, defender: usize, mode: Duel, first: bool) -> Res<()> {
        if aces[defender].dead {
            return Ok(());
        }
        let diff = matchup(&aces[attacker], &aces[defender]);
        let counter = first || mode == Duel::Bombers && !aces[defender].dive;
        let defender_first = mode != Duel::Single || diff > 0. || diff == 0. && aces[attacker].pilot < aces[defender].pilot;
        let mut fires = |a: usize, b: usize, d: f64| -> Res<()> {
            if !aces[a].dead && !aces[b].dead && aces[a].armed && self.d66()? <= kill_limit(d) {
                aces[b].dead = true;
            }
            Ok(())
        };
        if counter && defender_first {
            fires(defender, attacker, -diff)?;
        }
        fires(attacker, defender, diff)?;
        if counter && !defender_first {
            fires(defender, attacker, -diff)?;
        }
        Ok(())
    }

    /// Air combat among the listed flights (§§45.1–45.5).
    pub fn wave(&mut self, flights: &mut [Sortie], list: &[usize]) -> Res<()> {
        self.fighter_wave(flights, list, &Default::default())
    }

    fn fighter_wave(&mut self, flights: &mut [Sortie], list: &[usize], tactics: &[Tactics; 2]) -> Res<()> {
        self.withdraw(flights, list);
        self.jettison(flights, list);
        let mut aces: Vec<Ace> = vec![];
        let mut caps: [Vec<usize>; 2] = [vec![], vec![]];
        let mut missions: [Vec<usize>; 2] = [vec![], vec![]];
        for (s, side) in SIDES.into_iter().enumerate() {
            let plain = |f: &Sortie| f.plane().fighter || f.night || f.plane().dive || f.fit.bombload == 0.;
            let own: Vec<usize> = list.iter().copied().filter(|&i| flights[i].side == side).collect();
            // §45.36. The bombers of one mission fly in one formation.
            let task = |f: &Sortie| if f.mission == "torpedo" { "fleet".to_owned() } else { f.mission.clone() };
            let group = |f: &Sortie| {
                let bombers = own.iter().map(|&i| &flights[i]).filter(|x| !plain(x) && task(x) == task(f)).fold(0., |n, x| n + x.remaining());
                if bombers >= 18. { 2. } else if bombers >= 6. { 1. } else { 0. }
            };
            for &i in &own {
                let f = &flights[i];
                let bonus = if plain(f) || f.mission == "transfer" { 0. } else { group(f) };
                for n in 0..f.remaining() as usize {
                    let to = if f.patrol() { &mut caps[s] } else { &mut missions[s] };
                    let armed = (n as f64) < f.count - f.bare;
                    to.push(aces.len());
                    aces.push(Ace {
                        flight: i, maneuver: f.maneuver(), armed, tacair: if armed { f.fit.tacair + bonus } else { 0. },
                        pilot: f.pilots.get(n).copied().unwrap_or(0.), dead: false, dive: f.plane().dive,
                    });
                }
            }
        }
        let first = if caps[0].len() == caps[1].len() {
            usize::from(self.v.initiative == Some(Side::Cw))
        } else {
            usize::from(caps[0].len() < caps[1].len())
        };
        let before: Vec<usize> = list.iter().map(|&i| flights[i].lost.len()).collect();
        let mut fallen: Vec<usize> = vec![];
        let mut down = |aces: &[Ace], pair: [usize; 2], flights: &mut [Sortie]| {
            for i in pair {
                flights[aces[i].flight].fought = true;
                if aces[i].dead && !fallen.contains(&i) {
                    fallen.push(i);
                    flights[aces[i].flight].lost.push(aces[i].pilot);
                }
            }
        };
        let (a, b) = (&caps[first], &caps[1 - first]);
        if !b.is_empty() {
            let (a, b, to_all) = match_fighters(&aces, a, b, &tactics[first].double, &tactics[1 - first].reply);
            for (i, &ace) in a.iter().enumerate() {
                let to = to_all[i];
                let mode = if to_all.iter().filter(|&&x| x == to).count() > 1 { Duel::Several } else { Duel::Single };
                self.shoot(&mut aces, ace, b[to], mode, i < b.len())?;
                down(&aces, [ace, b[to]], flights);
            }
        }
        for s in 0..2 {
            let own: Vec<usize> = caps[s].iter().copied().filter(|&i| !aces[i].dead).collect();
            let targets = &missions[1 - s];
            let foes = caps[1 - s].iter().filter(|&&i| !aces[i].dead).count();
            if targets.is_empty() {
                continue;
            }
            let mut surplus = own.len().saturating_sub(foes);
            // §45.31. They need not, unless a patrol found no fighters here.
            if tactics[s].hold && !(caps[1 - s].is_empty() && own.iter().any(|&i| flights[aces[i].flight].mission != "escort")) {
                surplus = 0;
            }
            // §45.33–34. Match before rolling. Later attackers cannot switch
            // to another target if a previous fighter brings that plane down.
            let lead = if tactics[s].concentrate && surplus > 1 {
                targets.iter().copied().find(|&i| {
                    let f = &flights[aces[i].flight];
                    f.fit.bombload > 0. && !f.plane().fighter
                })
            } else { None };
            if let Some(i) = lead {
                let f = &flights[aces[i].flight];
                self.emit(format!("{} · {} sends {surplus} spare fighters against one {} (§45.33)", f.h, side_name(SIDES[s]), f.plane().name));
            }
            for (i, &attacker) in own.iter().take(surplus).enumerate() {
                let to = lead.unwrap_or(targets[i % targets.len()]);
                let first = if lead.is_some() { i == 0 } else { i < targets.len() };
                self.shoot(&mut aces, attacker, to, Duel::Bombers, first)?;
                down(&aces, [attacker, to], flights);
            }
        }
        for (&i, before) in list.iter().zip(before) {
            let f = &mut flights[i];
            f.survivors = f.remaining();
            for p in f.lost[before..].to_vec() {
                if let Some(at) = f.pilots.iter().position(|&x| x == p) {
                    f.pilots.remove(at);
                }
            }
        }
        Ok(())
    }

    /// §46.3, with the 1979 correction of 46.4.
    pub fn flak(&mut self, aa: f64, n: f64, fighters: bool, night: bool) -> Res<Flak> {
        let d = charts();
        let shift = if fighters { 0. } else { ((n / 12.).floor() - 1.).max(0.) };
        let ix = (d.flak_columns.len() as f64 - 1.).min(column(&d.flak_columns, aa) + shift - f64::from(u8::from(night)));
        if n == 0. || aa <= 0. || ix < 0. {
            return Ok(Flak { destroyed: 0., aborted: 0. });
        }
        let table = if fighters { &d.flak_fighters } else { &d.flak_bombers.0 };
        let destroyed = n.min(table.at(ix, self.d66()?));
        let aborted = if fighters { 0. } else { (n - destroyed).min(d.flak_bombers.1.at(ix, self.d66()?)) };
        Ok(Flak { destroyed, aborted })
    }

    /// One convoy battle: patrols against the attacking wave. The losses of
    /// each side, and the flights that fired.
    pub fn convoy_battle(&mut self, air: &Air, fighters: &[(String, f64)], wave: &[(String, f64, String)]) -> Res<([Dict2; 2], Vec<String>)> {
        let mut flights = vec![];
        let roles = fighters.iter().map(|(id, n)| (Side::Axis, id, *n, "cap"))
            .chain(wave.iter().map(|(id, n, m)| (Side::Cw, id, *n, m.as_str())));
        for (side, id, count, mission) in roles {
            let a = air.wing(side);
            let i = a.at(id)?;
            let q = &a.squadrons[i];
            let fit = naval_loadout(q, mission).ok_or("Unsupported convoy mission")?;
            flights.push(Sortie {
                id: id.clone(), side, q: i, model: q.model as usize, base: q.base.clone(), fit, mission: mission.into(),
                h: String::new(), count, real: count, extra: 0., bare: 0., night: false, cargo: 0., via: None, strafe: None,
                personnel: None, abort: None, lost: vec![], crew: vec![],
                pilots: q.pilots.iter().copied().take(count as usize).collect(), recalled: 0., checked: false, fought: false, survivors: 0.,
                aim: None, jettison: false, left_with: None, up: None, stay: false,
            });
        }
        let all: Vec<usize> = (0..flights.len()).collect();
        self.wave(&mut flights, &all)?;
        let tally = |side: Side| flights.iter().filter(|f| f.side == side).map(|f| (f.id.clone(), f.lost.len() as f64)).collect();
        let fought = flights.iter().filter(|f| f.fought).map(|f| f.id.clone()).collect();
        Ok(([tally(Side::Axis), tally(Side::Cw)], fought))
    }

    /// What `count` planes used up in a flight. The bombload goes on every
    /// one (§38.45), the TacAir only when they `fired` (§50.2).
    pub fn expend(q: &mut Squadron, fit: &Fit, count: f64, losses: f64, bombs: bool, fired: bool) {
        Self::expend_armed(q, fit, count, count, losses, bombs, fired);
    }
    fn expend_armed(q: &mut Squadron, fit: &Fit, count: f64, armed: f64, losses: f64, bombs: bool, fired: bool) {
        q.fuelled -= count;
        q.ready = (q.ready - count).max(0.);
        if fired || bombs || fit.bombload != 0. {
            q.armed = (q.armed - armed).max(0.);
        }
        if fired {
            q.guns.set(true);
        }
        for _ in 0..(count - losses) as usize {
            q.fuel_debt.push(fit.fuel);
        }
        if bombs || fit.bombload != 0. {
            q.arm_debt += count - losses;
        }
    }

    fn recover(&mut self, a: &mut Wing, i: usize, pilot: f64, ground: bool) -> Res<()> {
        let roll = self.roll()?;
        let q = &a.squadrons[i];
        let survives = if ground { roll <= 2. } else { q.fighter() && roll == 1. };
        let alive = if !ground && q.fighter() && pilot != 0. && roll <= 2. { pilot } else { 0. };
        if survives || alive != 0. {
            let id = q.id.clone();
            a.queue.push(Repair { id, plane: survives, pilot: alive, due: self.clock() + 3., ..Repair::default() });
        }
        if !survives {
            a.losses += 1.;
        }
        Ok(())
    }

    pub fn casualty(&mut self, a: &mut Wing, i: usize, pilot: f64, bombed: bool, ground: bool) -> Res<()> {
        let q = &mut a.squadrons[i];
        if q.qty == 0. {
            return Ok(());
        }
        q.qty -= 1.;
        // The planes on strategic missions are not the ready ones (§38.31).
        let here = (q.qty - q.away.num()).max(0.);
        q.ready = q.ready.min(here);
        q.fuelled = q.fuelled.min(here);
        q.armed = q.armed.min(here);
        q.drop_pilot(pilot);
        if bombed {
            a.losses += 1.;
            return Ok(());
        }
        self.recover(a, i, pilot, ground)
    }

    pub fn fly_convoy(&mut self, id: &str, count: f64, losses: f64, recon: bool, mission: &str, fired: bool) -> Res<()> {
        self.with_air(|r, air| {
            let offer = r.convoy_planes(air).into_iter().find(|x| x.id == id);
            let whole = |n: f64| n.fract() == 0.;
            let offer = offer.filter(|o| whole(count) && count >= 1. && count <= o.quantity && whole(losses) && losses >= 0. && losses <= count)
                .ok_or("Convoy flight exceeds available aircraft")?;
            let mission = if r.side == Side::Axis { "cap" } else if recon { "recon" } else { mission };
            let turn = r.w.turn;
            let a = air.wing_mut(r.side);
            let i = a.at(id)?;
            let fit = naval_loadout(&a.squadrons[i], mission).filter(|fit| match mission {
                "cap" | "suppress" => offer.cap_range != 0.,
                "bomb" => fit.bombload != 0. || fit.torpedo != 0.,
                "recon" => true,
                _ => false,
            }).ok_or("No matching aircraft configuration")?;
            let q = &mut a.squadrons[i];
            q.flown.set(count + if q.strategic == turn { q.flown.num() } else { 0. });
            q.strategic = turn;
            Self::expend(q, fit, count, losses, mission == "bomb", fired || mission == "suppress");
            q.stay_out(count - losses);
            a.sorties += count;
            for _ in 0..losses as usize {
                let pilot = a.squadrons[i].pilots.first().copied().unwrap_or(0.);
                r.casualty(a, i, pilot, false, false)?;
            }
            Ok(())
        })
    }

    pub fn warships(&self, h: &str) -> Vec<Warship> {
        self.v.pieces.values().filter(|p| ship_hex(p) == Some(h)).filter_map(|p| {
            let row = self.v.fleet.get(&p.id).filter(|f| f.guns > 0.)?;
            Some(Warship { piece: p.id.clone(), guns: row.guns, aa: row.aa })
        }).collect()
    }

    fn reaction_flak(&mut self, air: &Air, flights: &mut [Sortie], list: &[usize], h: &str, side: Side, night: bool) -> Res<()> {
        let own: Vec<usize> = list.iter().copied().filter(|&i| flights[i].side == side && flights[i].survivors != 0.).collect();
        let enemy = side.other();
        let def = air.wing(enemy);
        // §46.27. The owner may hold the fire of its guns.
        if def.hold_fire.yes() {
            return Ok(());
        }
        let units = self.troops(enemy, h);
        let suppress = (own.iter().filter(|&&i| flights[i].mission == "suppress")
            .fold(0., |n, &i| n + flights[i].survivors) / 3.).floor();
        let plan = def.flak_missions.at(h);
        let mut groups: Vec<(String, Vec<usize>)> = vec![];
        for &i in own.iter().filter(|&&i| flights[i].mission != "suppress") {
            let f = &flights[i];
            // In a mission plan use the §46.25 grouping: diving on a
            // bombing run is low flight, mining is not. Transfers are
            // exempt. Keep old engagements unchanged without a plan.
            if plan.is_some() && f.mission == "transfer" {
                continue;
            }
            let diving = f.plane().dive && (plan.is_none() || FlakPlan::mission(&f.mission) == "bomb");
            let key = if f.patrol() { "fighter" }
                else if f.strafe.is_some() || f.mission.starts_with("strafe") || diving { "low" }
                else if plan.is_some() { FlakPlan::mission(&f.mission) }
                else if f.mission == "torpedo" { "fleet" } else { &f.mission };
            match groups.iter_mut().find(|g| g.0 == key) {
                Some(g) => g.1.push(i),
                None => groups.push((key.to_owned(), vec![i])),
            }
        }
        // F114 A remains the ordinary fire order. Under B the owner has
        // reserved points at this position. Never give a point used
        // against one group to the other.
        let priority = def.flak_order.at(h);
        if let Some(order) = priority {
            let class = |key: &str| if key == "fighter" || key == "low" { key.to_owned() } else { "bomber".to_owned() };
            match order.strip_prefix("only-") {
                Some(only) => groups.retain(|(key, _)| class(key) == only),
                None => groups.sort_by_key(|(key, _)| class(key) != *order),
            }
        }
        if let Some(plan) = plan {
            plan.rank(&mut groups);
        }
        let split = def.fighter_reserve.at(h).copied().filter(|_| groups.len() > 1);
        let fighters = groups.iter().any(|(key, _)| key == "fighter");
        // Raid first is the divided-fire default. An explicit fighter
        // priority has already put the fighters first, if any remain.
        let fighter_first = priority.is_some_and(|order| order == "fighter");
        if split.is_some() && !fighter_first {
            groups.sort_by_key(|(key, _)| key == "fighter");
        }
        let first_raid = groups.iter().position(|(key, _)| key != "fighter");
        let mut guns = split.map(|_| batteries(&units)).unwrap_or_default();
        let mut fixed_used = 0.;
        for (index, (key, group)) in groups.into_iter().enumerate() {
            // Keep the split and the raid slot even when the owner declines
            // this mission. No bill, dice, or extra guns for another class.
            if plan.is_some_and(|p| p.skips(&key)) {
                continue;
            }
            if let Some(reserve) = split {
                if (key == "fighter" && reserve == 0.) || (key != "fighter" && Some(index) != first_raid) {
                    continue;
                }
            }
            let low = key == "low";
            let base = def.bases.get(h);
            let mut points = if maltese(h) {
                base.and_then(|b| b.aa.get()).or(def.aa.get()).copied().unwrap_or(0.)
            } else if enemy == Side::Axis && setup::BOX_AA.iter().any(|(port, _)| *port == h) {
                base.map_or(0., |b| b.aa.num())
            } else if low {
                base.map_or(0., |b| b.sites().filter(|s| s.open()).count() as f64)
            } else { 0. };
            if enemy == Side::Cw {
                points += self.warships(h).iter().fold(0., |n, s| n + s.aa);
            } else if self.v.pieces.values().any(|p| p.kind == "blockship" && p.hex() == Some(h)) {
                points += SAN_GIORGIO;
            }
            let aa = if let Some(reserve) = split {
                let fixed = (points - fixed_used).max(0.);
                let total = fixed + guns.iter().filter(|g| low || !g.low_only)
                    .map(|g| g.remaining * g.rating).sum::<f64>();
                let wanted = if key == "fighter" { total.min(reserve) }
                    else if fighters && !fighter_first { (total - reserve).max(0.) } else { total };
                let mut firing = fixed.min(wanted);
                fixed_used += firing;
                let mut heavy = 0.;
                for gun in &mut guns {
                    if firing >= wanted { break; }
                    if gun.remaining <= 0. || (gun.low_only && !low) { continue; }
                    let mut count = gun.remaining.min(((wanted - firing) / gun.rating).ceil());
                    if self.has_logistics() {
                        let ids = [gun.id.to_owned()];
                        let rate = charts().flak_ammo;
                        count = count.min((self.on(enemy, |r| r.available(h, Kind::Ammo, &ids)) / rate).floor());
                        if count <= 0. { continue; }
                        self.on(enemy, |r| r.consume(h, Kind::Ammo, count * rate, &ids))?;
                    }
                    gun.remaining -= count;
                    let used = (count * gun.rating).min(wanted - firing);
                    firing += used;
                    if gun.heavy { heavy += used; }
                }
                heavy + (firing - heavy - suppress).max(0.)
            } else {
                let mut heavy = 0.;
                for p in &units {
                    let mut n = anti_air(p, low);
                    let mut fires = p.toe;
                    if n != 0. && self.has_logistics() {
                        // §50.2. A unit short of ammunition fires the points it can pay for.
                        let rate = charts().flak_ammo;
                        let ids = [p.id.clone()];
                        fires = fires.min((self.on(enemy, |r| r.available(h, Kind::Ammo, &ids)) / rate).floor());
                        if fires <= 0. {
                            continue;
                        }
                        self.on(enemy, |r| r.consume(h, Kind::Ammo, fires * rate, &ids))?;
                        if fires < p.toe {
                            n = (n * fires / p.toe).floor();
                        }
                    }
                    let big = |name: &str| {
                        let name = name.to_lowercase();
                        ["heavy", "88mm", "90mm"].iter().any(|w| name.contains(w))
                    };
                    let guns = p.weapons.iter().fold(0., |n, w| {
                        n + arm(&p.nation, &w.weapon).filter(|a| big(&a.name)).map_or(0., |a| a.anti_air * w.points)
                    });
                    let top = if big(&p.name) { n } else { n.min(guns) };
                    heavy += top;
                    points += n - top;
                }
                heavy + (points - suppress).max(0.)
            };
            if aa == 0. {
                continue;
            }
            let mut targets: Vec<(usize, f64)> = vec![];
            for &i in &group {
                for n in 0..flights[i].survivors as usize {
                    targets.push((i, flights[i].pilots.get(n).copied().unwrap_or(0.)));
                }
            }
            let hit = self.flak(aa, targets.len() as f64, key == "fighter" || low, night)?;
            for n in 0..(hit.destroyed + hit.aborted) as usize {
                let at = self.pick(targets.len() as f64)? as usize - 1;
                let (i, pilot) = targets.remove(at);
                flights[i].survivors -= 1.;
                if (n as f64) < hit.destroyed {
                    flights[i].lost.push(pilot);
                }
            }
            self.emit(format!("{h} · {} AA vs {} {key} · {} down, {} aborted (§46.3)",
                num(aa), side_name(side), num(hit.destroyed), num(hit.aborted)));
        }
        Ok(())
    }

    fn bombard(&mut self, points: f64, target: &str, shift: f64, torpedoes: bool) -> Res<f64> {
        if points <= 0. {
            return Ok(0.);
        }
        let d = charts();
        let columns = if torpedoes { &d.torpedo_columns } else { &d.bomb_columns };
        let roll = self.d66()?;
        Ok(d.targets[target_row(target)].at(column(columns, points) + shift, roll))
    }

    pub fn facility_targets(&self, air: &Air, side: Side, kind: &str) -> Vec<String> {
        if kind == "base" {
            return air.wing(side).bases.values().filter(|b| battlefield(&b.hex) && b.sites().any(barrage_site))
                .map(|b| b.hex.clone()).collect();
        }
        if kind != "workshop" {
            return vec![];
        }
        let s = self.ledger.army(side);
        let known = self.v.repair_sites.get(side).into_iter().flat_map(|d| d.keys().cloned());
        crate::data::unique(known.chain(s.temporary_sites.list().iter().cloned())).into_iter().filter(|h| {
            !s.closed_sites.list().contains(h) && !s.removed_sites.list().contains(h)
                && battlefield(h) && (!self.major(h) || self.level(h) > 0.)
        }).collect()
    }

    fn strike_works(&mut self, air: &mut Air, side: Side, h: &str, task: &str) -> Res<bool> {
        let now = self.clock();
        if air.works_hit.get().is_none_or(|w| w.stage != now) {
            air.works_hit.set(WorksHit { stage: now, ..WorksHit::default() });
        }
        if air.works_hit.get().is_some_and(|w| w.hexes.iter().any(|x| x == h)) {
            self.emit(format!("{task}one level already lost this stage"));
            return Ok(false);
        }
        let fort = self.level(h);
        let damaged = !self.major(h) && self.has_logistics() && self.facility_hit(side, h);
        if fort != 0. {
            self.host.effect(Effect::hex("fortification", h));
            self.emit(format!("{task}level {} → {} (§41.37)", num(fort), num(fort - 1.)));
        } else if damaged {
            self.emit(format!("{task}workshop neutralized for this stage (§22.34)"));
        }
        let hit = fort != 0. || damaged;
        if hit && let Some(w) = air.works_hit.get_mut() {
            w.hexes.push(h.into());
        }
        Ok(hit)
    }

    fn hit_field(&mut self, a: &mut Wing, h: &str, slot: bool, mut hits: f64, strafe: bool, task: &str) -> Res<f64> {
        let ground: Vec<usize> = a.squadrons.iter().enumerate().filter(|(_, q)| {
            q.base == h && q.grounded() && (strafe || a.station_slot(q) == Some(slot))
        }).map(|(i, _)| i).collect();
        let mut losses = 0.;
        if strafe {
            for _ in 0..hits as usize {
                losses += self.roll()?;
            }
        } else {
            let site = a.bases.get_mut(h).and_then(|b| b.site_mut(slot)).ok_or("No airfield to hit.")?;
            hits = hits.min(site.capacity);
            site.capacity -= hits;
            losses = (ground.iter().fold(0., |n, &i| n + a.squadrons[i].qty - a.squadrons[i].aloft()) * hits / 10.).floor();
        }
        let mut n = 0.;
        for i in ground {
            while losses > 0. && a.squadrons[i].grounded() {
                self.casualty(a, i, 0., !strafe, true)?;
                losses -= 1.;
                n += 1.;
            }
        }
        let site = a.bases.get(h).and_then(|b| b.site(slot)).ok_or("No airfield to hit.")?;
        self.emit(format!("{task}{} aircraft hit, capacity {}/{}", num(n), num(site.capacity), num(site.maximum)));
        Ok(hits)
    }

    pub fn raid_targets(&self, air: &Air, side: Side, h: &str, sas: bool) -> RaidTargets {
        let a = air.wing(side);
        let field = a.facility(h, false);
        let mut models: Vec<GroundType> = vec![];
        for q in &a.squadrons {
            if q.base != h || !q.grounded() || a.station(q).is_none() || !sas && (q.boat() || field.is_none()) {
                continue;
            }
            let n = q.qty - q.aloft();
            match models.iter_mut().find(|m| m.model == q.model) {
                Some(m) => m.count += n,
                None => models.push(GroundType { model: q.model, name: q.label(), count: n }),
            }
        }
        RaidTargets { field: field.is_some_and(|b| b.maximum > 1. && b.capacity > 1.), models }
    }

    pub fn raid_damage(&mut self, air: &mut Air, side: Side, h: &str, kind: &str, model: Option<f64>, pct: f64) -> Res<f64> {
        let sas = kind == "sas";
        let RaidTargets { field, mut models } = self.raid_targets(air, side, h, sas);
        let a = air.wing_mut(side);
        if kind == "field" {
            let b = a.facility_mut(h, false).filter(|_| field).ok_or("No airfield to raid (§27.53)")?;
            b.capacity -= 1.;
            return Ok(b.capacity);
        }
        if !sas && (kind != "planes" || !models.iter().any(|t| Some(t.model) == model)) {
            return Err("No planes to raid (§27.54)".into());
        }
        models.sort_by_key(|t| Some(t.model) != model);
        let mut left = (models.iter().fold(0., |n, t| n + t.count) * pct / 100.).ceil();
        let mut destroyed = 0.;
        for t in models {
            if sas {
                left = (t.count * pct / 100.).ceil();
            }
            for i in 0..a.squadrons.len() {
                if a.squadrons[i].base != h || a.squadrons[i].model != t.model {
                    continue;
                }
                while left != 0. && a.squadrons[i].grounded() {
                    self.casualty(a, i, 0., true, false)?;
                    left -= 1.;
                    destroyed += 1.;
                }
            }
        }
        Ok(destroyed)
    }

    pub fn artillery(&mut self, air: &mut Air, side: Side, h: &str, kind: &str, points: f64, shift: f64) -> Res<f64> {
        if !battlefield(h) || !matches!(kind, "fort" | "road" | "railroad" | "workshop" | "dump" | "base")
            || !points.is_finite() || points < 0. || shift.fract() != 0. || shift.is_nan()
        {
            return Err("Invalid barrage (§12.5)".into());
        }
        let mut field = None;
        if kind == "base" {
            let b = air.wing(side).bases.get(h).ok_or("Unavailable facility (§12.51)")?;
            for (i, site) in b.sites().enumerate().filter(|(_, s)| barrage_site(s)) {
                if field.is_none_or(|(_, n)| site.capacity > n) {
                    field = Some((i == 1, site.capacity));
                }
            }
        }
        if kind == "base" && field.is_none() || kind == "workshop" && !self.facility_targets(air, side, kind).iter().any(|x| x == h) {
            return Err("Unavailable facility (§12.51)".into());
        }
        let d = charts();
        let columns = if matches!(kind, "base" | "dump") { &d.bomb_columns } else { &d.barrage_columns };
        let index = column(columns, points.floor()) - shift.abs();
        let task = format!("{h} · barrage on {kind} · {} pts · ", num(points));
        if index < 0. {
            self.emit(format!("{task}no effect after terrain (§12.34)"));
            return Ok(0.);
        }
        let roll = self.d66()?;
        let hits = d.targets[target_row(kind)].at(index, roll);
        let task = format!("{task}roll {} · ", num(roll));
        if hits == 0. {
            self.emit(format!("{task}no effect"));
            return Ok(0.);
        }
        if kind == "fort" || kind == "workshop" {
            return self.strike_works(air, side, h, &task).map(|hit| f64::from(u8::from(hit)));
        }
        if let Some((slot, _)) = field {
            return self.hit_field(air.wing_mut(side), h, slot, hits, false, &task);
        }
        if kind == "dump" {
            let lost = self.damage(side, h, hits, f64::ceil)?;
            self.truck_loss(side, h, (hits / 10.).ceil(), true)?;
            self.emit(format!("{task}{}% lost, {} supply points", num(hits), num(lost)));
        } else {
            let (key, note) = if kind == "road" { ("road", "reduced to track") } else { ("railroad", "railway closed") };
            self.host.effect(Effect::hex(key, h));
            self.emit(format!("{task}{note}"));
        }
        Ok(hits)
    }

    fn armor_damage(&mut self, units: &[&Piece], minimum: f64) -> (f64, f64) {
        let mut pool: Vec<Plate> = units.iter().flat_map(|p| armor(p)).collect();
        let (mut removed, mut guns) = (0., 0.);
        let hit = |r: &mut Self, plate: Plate| {
            let kind = if plate.weapon.is_some() { "weapon" } else { "loss" };
            r.host.effect(Effect { weapon: plate.weapon, ..Effect::piece(kind, &plate.piece, plate.loss) });
        };
        while removed < minimum && !pool.is_empty() {
            let need = minimum - removed;
            pool.sort_by(|a, b| b.protection.min(need).total_cmp(&a.protection.min(need)).then(a.protection.total_cmp(&b.protection)));
            pool[0].loss += 1.;
            removed += pool[0].protection;
            guns += 1.;
            if pool[0].loss == pool[0].points {
                let plate = pool.remove(0);
                hit(self, plate);
            }
        }
        for plate in pool.into_iter().filter(|p| p.loss != 0.) {
            hit(self, plate);
        }
        (removed, guns)
    }

    fn disembark(&mut self, air: &mut Air, f: &Sortie) {
        let Some(id) = f.personnel.as_deref() else { return };
        let Some(p) = self.v.piece(id).filter(|p| p.toe != 0.) else { return };
        let rate = f.fit.transport.as_ref().map_or(0., |t| t.toe_points);
        let lost = p.toe.min((rate * f.lost.len() as f64).ceil());
        let remaining = p.toe - lost;
        if lost != 0. {
            self.effect("loss", id, lost);
        }
        let landed = remaining > 0. && remaining <= (f.survivors * rate).floor();
        if landed {
            let kind = if f.mission == "airdrop" { "airdrop" } else { "airlift" };
            self.host.effect(Effect { hex: Some(f.h.clone()), ..Effect::piece(kind, id, 1.) });
            if f.mission == "airdrop" {
                let now = self.clock();
                air.wing_mut(f.side).last_drop.or_set(Default::default).insert(id.into(), now);
            }
        }
        let note = if landed { format!("{} TOE landed at {}", num(remaining), f.h) }
            else if remaining != 0. { "surviving lift returned to base".into() } else { "no survivors".into() };
        let name = if p.name.is_empty() { id } else { &p.name };
        let tail = if lost != 0. { format!(" · {} TOE lost", num(lost)) } else { String::new() };
        self.emit(format!("{} · {name} · {note}{tail} (§42)", title(&f.mission).unwrap_or("")));
    }

    fn strike(&mut self, air: &mut Air, flights: &[Sortie], side: Side, h: &str, night: bool, works: &mut HashSet<String>) -> Res<()> {
        let enemy = side.other();
        let mut units = self.troops(enemy, h);
        let mut own: Vec<&Sortie> = flights.iter().filter(|f| f.side == side).collect();
        // §§39.2, 41.12. Bind both legs to the strafers' first infantry
        // target before other missions reorder the stack. A recalled or
        // lost flight cannot redirect ordinary bombing. With no eligible
        // infantry, its combined attack cannot switch to a different class.
        let dual = |f: &Sortie| f.strafe.as_deref() == Some("strafe-infantry");
        let mut primary = None;
        if own.iter().any(|f| dual(f) && f.survivors > 0.) {
            primary = units.iter().copied().filter(|p| target_class(p) == "infantry")
                .min_by(|a, b| b.toe.total_cmp(&a.toe)).map(|p| p.id.as_str());
            if primary.is_none() {
                own.retain(|f| !dual(f));
            }
        }
        let targets = crate::data::unique(own.iter().filter(|f| f.survivors != 0. && !f.patrol()).map(|f| f.mission.clone()));
        let fort = self.level(h);
        let d = charts();
        for mission in &targets {
            if carries_troops(mission) || matches!(mission.as_str(), "suppress" | "transfer" | "strafe-port")
                || mission == "torpedo" && targets.iter().any(|m| m == "fleet")
            {
                continue;
            }
            let group: Vec<&Sortie> = own.iter().copied().filter(|f| f.mission == *mission && f.survivors != 0.).collect();
            let size = group.iter().fold(0., |n, f| n + f.survivors);
            let load = |f: &Sortie| if f.fit.bombload != 0. { f.fit.bombload } else { f.fit.torpedo };
            let mut pts = group.iter().fold(0., |n, f| n + f.survivors * load(f));
            if mission == "port" {
                pts += (own.iter().filter(|f| f.mission == "strafe-port").fold(0., |n, f| n + f.survivors * f.fit.tacair) / 2.).floor();
            }
            if night {
                pts = (pts / 2.).floor();
            }
            let strafe = mission.starts_with("strafe");
            let kind = mission.strip_prefix("strafe-").unwrap_or(mission);
            let task = format!("{h} · {} {} · ", side_name(side), title(mission).unwrap_or(""));
            if kind == "fleet" || kind == "torpedo" {
                let bombs = if kind == "fleet" { pts } else { 0. };
                let torps = own.iter().filter(|f| f.mission == "torpedo").fold(0., |n, f| n + f.survivors * f.fit.torpedo);
                let mut damage = self.bombard(bombs, "fleet", 0., false)?;
                damage += self.bombard(torps, "fleet", 0., true)?;
                let mut ships = self.warships(h);
                let aim = group.iter().find_map(|f| f.aim.as_deref());
                ships.sort_by(|a, b| (aim != Some(a.piece.as_str())).cmp(&(aim != Some(b.piece.as_str()))).then(a.guns.total_cmp(&b.guns)));
                let mut applied = 0.;
                for ship in ships {
                    let amount = damage.min(ship.guns);
                    if amount == 0. {
                        break;
                    }
                    self.effect("ship", &ship.piece, amount);
                    damage -= amount;
                    applied += amount;
                }
                self.emit(format!("{task}{} bomb pts, {} torpedo pts · {} gun points lost (§41.72)", num(bombs), num(torps), num(applied)));
                continue;
            }
            if cargo_mission(kind) {
                let k = good(kind);
                let amount = group.iter().fold(0., |n, f| n + (f.cargo * f.survivors / f.count).floor());
                if kind.starts_with("drop-") {
                    self.give(side, h, k, amount)?;
                    self.emit(format!("{task}{} {k} landed (§42.46)", num(amount)));
                } else {
                    air.wing_mut(side).deliveries.push(Freight { good: k.name().into(), h: h.into(), amount, ..Freight::default() });
                    self.emit(format!("{task}{} {k} awaiting distribution (§42.35)", num(amount)));
                }
                continue;
            }
            if kind == "recon" {
                let roll = self.roll()? + (size / 4.).floor();
                let n = d.scouting.1.get(column(&d.scouting.0, roll) as usize).copied().unwrap_or(0.);
                units.sort_by_key(|p| {
                    let text = p.unit_type.to_lowercase();
                    if text.starts_with("tank") { 0 } else if text.contains("infantry") { 1 } else { 2 }
                });
                let stated = &air.wing(enemy).stated;
                // §42.24. A dummy tank unit counts three strength points.
                let dummies = self.v.dummy_tanks.get(enemy).into_iter().flatten().filter(|x| *x == h).map(|_| "Tank Bn-Eq 3".to_owned());
                let seen: Vec<String> = dummies.chain(units.iter().map(|p| {
                    format!("{} {}", p.unit_type, num((p.toe + stated.at(&p.id).copied().unwrap_or(0.)).max(0.)))
                }))
                    .take(if n.is_finite() { n as usize } else { usize::MAX }).collect();
                let seen = if seen.is_empty() { "No identification".to_owned() } else { seen.join(", ") };
                self.emit(format!("{task}{seen} (§42.27)"));
                continue;
            }
            if kind == "infantry" {
                // §40.8, §25.16. A fortification lowered to level 0 still shelters them, open ground does not.
                let shelter = if fort >= 2. { 2. } else if fort == 1. || self.v.fortifications.contains_key(h) { 1. } else { 0. };
                self.strafe_infantry(&group, &units, primary, enemy, shelter, &task)?;
                continue;
            }
            let mut hits;
            if strafe {
                let power = group.iter().fold(0., |n, f| n + f.survivors * f.fit.tacair);
                let shift = match kind {
                    "armor" if fort >= 2. => -1.,
                    "dump" | "trucks" => 1.,
                    _ => 0.,
                };
                let ix = (d.strafe.0.len() as f64 - 1.).min(column(&d.strafe.0, power) + shift);
                hits = d.strafe.1.at(ix, self.d66()?);
                if kind == "dump" {
                    hits = (10. * hits).min(100.);
                }
            } else if kind == "mine" {
                let threshold = d.mining.1.get(column(&d.mining.0, (pts / size).floor()) as usize).copied().unwrap_or(0.);
                hits = 0.;
                for _ in 0..(size / 6.).floor() as usize {
                    if self.roll()? <= threshold {
                        hits += 1.;
                    }
                }
            } else {
                hits = self.bombard(pts, kind, bombing_shift(kind, fort, self.major(h)), false)?;
                self.host.effect(Effect::hex("bombed", h));
                if kind == "pin" {
                    let aim = group.iter().find_map(|f| f.aim.as_deref());
                    // §12.22. A headquarters without strength points is no target.
                    units.retain(|p| p.toe > 0.);
                    let order: Vec<&str> = aim.into_iter().flat_map(|x| x.split(',')).collect();
                    units.sort_by_key(|p| (primary.is_some_and(|id| id != p.id.as_str()), order.iter().position(|x| *x == target_class(p)).unwrap_or(order.len()), p.equivalent == "company"));
                }
            }
            match kind {
                "armor" => {
                    let mut minimum = 0.;
                    for _ in 0..hits as usize {
                        minimum += self.roll()?;
                    }
                    let (removed, guns) = self.armor_damage(&units, minimum);
                    self.host.effect(Effect { side: Some(enemy), ..Effect::hex("dummy", h) });
                    self.emit(format!("{task}{} TOE · {} armor protection removed against {} (§40.65)", num(guns), num(removed), num(minimum)));
                }
                "pipe" => {
                    let broken = hits >= 2. && self.break_pipe(enemy, h, false);
                    self.emit(format!("{task}{} (§40.67)", if broken { "pipeline destroyed" } else { "no effect" }));
                }
                "road" | "railroad" => {
                    if hits != 0. && works.insert(format!("{kind}{h}")) {
                        let (key, note) = if kind == "road" { ("road", "reduced to track") } else { ("railroad", "railway closed") };
                        self.host.effect(Effect::hex(key, h));
                        self.emit(format!("{task}{note} (§41.38)"));
                    } else {
                        self.emit(format!("{task}no additional damage"));
                    }
                }
                "fort" | "workshop" => {
                    if hits != 0. {
                        self.strike_works(air, enemy, h, &task)?;
                    } else {
                        self.emit(format!("{task}no effect"));
                    }
                }
                "pin" => {
                    let (mut pinned, mut less) = (0, 1.);
                    for p in &units {
                        let text = p.unit_type.to_lowercase();
                        let cost = if ["tank", "artillery", "gun"].iter().any(|w| text.contains(w)) { 2. } else { 1. };
                        // Chart 41.5, note: one less against armor.
                        if target_class(p) == "armor" {
                            hits -= std::mem::take(&mut less);
                        }
                        if hits < cost {
                            continue;
                        }
                        self.effect("pin", &p.id, 1.);
                        hits -= cost;
                        pinned += 1;
                    }
                    self.emit(format!("{task}{} bomb points, {pinned} pinned (§41.91)", num(pts)));
                }
                "flak" => {
                    let mut losses = 0.;
                    for p in &units {
                        let n = hits.min(p.toe);
                        if !shoots_low(p) || n == 0. {
                            continue;
                        }
                        self.effect("loss", &p.id, n);
                        losses += n;
                        hits -= n;
                    }
                    self.emit(format!("{task}{} TOE lost", num(losses)));
                }
                "dump" if self.has_logistics() && self.ledger.army(enemy).dummies.iter().any(|x| x == h) => {
                    self.ledger.army_mut(enemy).dummies.retain(|x| x != h);
                    self.emit(format!("{task}dummy dump revealed (§54.12)"));
                }
                "dump" if self.has_logistics() => {
                    let lost = self.damage(enemy, h, hits, f64::ceil)?;
                    if !strafe {
                        self.truck_loss(enemy, h, (hits / 10.).ceil(), true)?;
                    }
                    self.emit(format!("{task}{}% lost, {} supply points", num(hits), num(lost)));
                }
                "trucks" if self.has_logistics() => {
                    // §41.32. Only planes with D capability bomb attached first line trucks.
                    let loose = !strafe && group.iter().any(|f| f.fit.missions.strafe_or_bomb.is_none());
                    let lost = self.truck_loss(enemy, h, hits, loose)?;
                    self.emit(format!("{task}{} truck points lost", num(lost)));
                }
                "port" | "mine" => {
                    if hits != 0. {
                        self.with_sea(|r, sea| r.damage_port(sea, h, hits, kind == "mine"))?;
                    }
                    self.emit(format!("{task}{}{}", num(hits), if kind == "mine" { " mines" } else { " levels lost" }));
                }
                "base" | "secondary" => {
                    let slot = kind == "secondary";
                    let a = air.wing_mut(enemy);
                    if a.bases.get(h).and_then(|b| b.site(slot)).is_some() {
                        self.hit_field(a, h, slot, hits, strafe, &task)?;
                    }
                }
                _ => {}
            }
        }
        Ok(())
    }

    /// §40.61. Each roll is for one battalion: all flights take one target,
    /// or each its own.
    fn strafe_infantry(&mut self, group: &[&Sortie], units: &[&Piece], primary: Option<&str>, enemy: Side, shelter: f64, task: &str) -> Res<()> {
        let mut foot: Vec<&Piece> = units.iter().copied().filter(|p| target_class(p) == "infantry" && p.toe > 0.).collect();
        foot.sort_by(|a, b| b.toe.total_cmp(&a.toe));
        if let Some(id) = primary {
            foot.sort_by_key(|p| p.id.as_str() != id);
        }
        if foot.is_empty() {
            return Ok(());
        }
        let spread = group.iter().any(|f| f.aim.as_deref() == Some("spread"));
        let mut power = vec![0.; foot.len()];
        for (i, f) in group.iter().enumerate() {
            power[if spread && f.strafe.is_none() { i % foot.len() } else { 0 }] += f.survivors * f.fit.tacair;
        }
        let d = charts();
        let mut losses = 0.;
        for (p, power) in foot.into_iter().zip(power).filter(|x| x.1 > 0.) {
            let ix = column(&d.strafe.0, power) - shelter;
            let n = d.strafe.1.at(ix, self.d66()?).min(p.toe);
            if n > 0. {
                self.rider_loss(enemy, &p.id, n)?;
                self.effect("loss", &p.id, n);
                losses += n;
            }
        }
        self.emit(format!("{task}{} TOE lost (§40.61)", num(losses)));
        Ok(())
    }

    /// Fly every sealed order of both sides (§39).
    fn sorties(&self, air: &Air) -> Res<Vec<Sortie>> {
        let mut flights: Vec<Sortie> = vec![];
        for side in SIDES {
            let a = air.wing(side);
            let mut used = vec![0.; a.squadrons.len()];
            for o in &a.orders {
                let i = a.at(&o.id)?;
                let q = &a.squadrons[i];
                let via = o.via.get().map(String::as_str);
                let fit = loadout(q, &o.mission, stretched(routed(&q.base, &o.h, via), o.stay.yes()), o.night).ok_or("Unavailable aircraft configuration.")?;
                let crew: Vec<f64> = q.pilots.iter().copied().skip(used[i] as usize).take(o.count as usize).collect();
                used[i] += o.count;
                flights.push(Sortie {
                    id: o.id.clone(), side, q: i, model: q.model as usize, base: q.base.clone(), fit, mission: o.mission.clone(),
                    h: o.h.clone(), count: o.count + o.extra, real: o.count, extra: o.extra, bare: o.bare.num(), night: o.night, cargo: o.cargo,
                    via: o.via.get().cloned(), strafe: o.strafe.get().cloned(), personnel: o.personnel.get().cloned(),
                    abort: o.abort.get().map(|a| (a.condition.clone(), a.count)), lost: vec![], pilots: crew.clone(), crew,
                    recalled: 0., checked: false, fought: false, survivors: 0.,
                    up: o.up.get().copied(), aim: o.aim.get().cloned(), jettison: o.jettison.yes(), left_with: None, stay: o.stay.yes(),
                });
            }
        }
        Ok(flights)
    }

    /// §§40.26, 40.32, 40.33. With the counters down the scrambles are rolled
    /// for and the patrols go to the planes they meet.
    pub fn join_battles(&mut self, air: &mut Air) -> Res<()> {
        let mut flights = self.sorties(air)?;
        let tactics = SIDES.map(|side| Tactics::of(air.wing(side)));
        for night in [false, true] {
            let list: Vec<usize> = (0..flights.len()).filter(|&i| flights[i].night == night).collect();
            self.choose_scrambles(&mut flights, &list);
            if !night {
                self.meet_near(&mut flights, &list, &tactics);
            }
            for h in crate::data::unique(list.iter().map(|&i| flights[i].h.clone())) {
                for &i in list.iter().filter(|&&i| flights[i].h == h).collect::<Vec<_>>() {
                    let f = &flights[i].clone();
                    // §40.3. Without an enemy in reach they stay on the ground.
                    if f.mission == "scramble" && !list.iter().any(|&j| {
                        let e = &flights[j];
                        e.h == h && e.side != f.side && e.mission != "scramble" && e.remaining() > 0.
                    }) {
                        self.emit(format!("{h} · {} does not scramble: no enemy planes (§40.3)", f.id));
                        flights[i].up = Some(-1.);
                        continue;
                    }
                    if f.mission == "scramble" {
                        let guarded: Vec<&str> = list.iter().map(|&j| &flights[j])
                            .filter(|e| e.side != f.side && e.patrol() && e.h != h && battlefield(&e.h) && e.remaining() > 0.)
                            .map(|e| e.h.as_str()).collect();
                        let way = detour(&f.base, &h, &guarded);
                        if way > 15. {
                            self.emit(format!("{h} · {} does not scramble: enemy fighters bar the way (§40.33)", f.id));
                            flights[i].up = Some(-1.);
                            continue;
                        }
                        let (columns, limit) = &charts().scramble;
                        let need = limit.get(column(columns, way) as usize).copied().unwrap_or(0.);
                        let ok = self.roll()? + if night { 2. } else { 0. } <= need;
                        self.emit(format!("{h} · {} scramble {} (§40.4)", f.id, if ok { "succeeds" } else { "fails" }));
                        flights[i].up = Some(f64::from(u8::from(ok)));
                    }
                    if night && f.mission == "cap" {
                        let trained = f.fit.missions.cap_or_strafe.as_deref().is_some_and(|m| m.contains("night"));
                        if self.roll()? > if trained { 3. } else { 1. } {
                            flights[i].up = Some(0.);
                        }
                    }
                }
            }
        }
        let Air { axis, cw, .. } = air;
        for (o, f) in axis.orders.iter_mut().chain(&mut cw.orders).zip(flights) {
            if o.h != f.h {
                o.met.set(f.h);
            }
            if let Some(up) = f.up {
                o.up.set(up);
            }
        }
        Ok(())
    }

    /// §§45.1 to 45.22. The hexes where a side can still decide something:
    /// planes of both are there, with fighters on patrol or escort.
    pub fn name_fights(&self, air: &mut Air) {
        let there = |air: &Air, side: Side| -> Vec<(String, bool, bool)> {
            air.wing(side).orders.iter().filter(|o| o.aloft() && battlefield(o.over()))
                .map(|o| (o.over().to_owned(), o.night, !may_recall(&o.mission) || o.mission == "escort")).collect()
        };
        let [axis, cw] = SIDES.map(|side| there(air, side));
        let mut fights: Vec<Fight> = vec![];
        for (h, night, _) in &axis {
            let own = |list: &[(String, bool, bool)], fighters: bool| list.iter().any(|x| x.0 == *h && x.1 == *night && (x.2 || !fighters));
            if own(&cw, false) && (own(&axis, true) || own(&cw, true)) && !fights.iter().any(|x| x.h == *h && x.night == *night) {
                fights.push(Fight { h: h.clone(), night: *night, ..Fight::default() });
            }
        }
        if !fights.is_empty() {
            for side in SIDES {
                air.wing_mut(side).fights.set(fights.clone());
            }
        }
    }

    /// The planes of a side over a hex, by type (§45.22).
    pub fn types_over(&self, air: &Air, side: Side, x: &Fight) -> String {
        let a = air.wing(side);
        let own = a.orders.iter().filter(|o| o.aloft() && o.night == x.night && o.over() == x.h);
        own.filter_map(|o| Some(format!("{}× {}", num(o.count + o.extra), a.squad(&o.id).ok()?.plane().name))).collect::<Vec<_>>().join(", ")
    }
    pub fn meeting(&self, air: &Air, x: &Fight) -> String {
        format!("{} against {}", self.types_over(air, self.side, x), self.types_over(air, self.side.other(), x))
    }

    pub fn resolve_air(&mut self, air: &mut Air) -> Res<()> {
        if !air.joined.yes() {
            self.join_battles(air)?;
        }
        let mut flights = self.sorties(air)?;
        for (f, o) in flights.iter_mut().zip(air.axis.orders.iter().chain(&air.cw.orders)) {
            f.h = o.over().to_owned();
        }
        let mut works = HashSet::new();
        let mut grounded = HashSet::new();
        let tactics = SIDES.map(|side| Tactics::of(air.wing(side)));
        for night in [false, true] {
            let list: Vec<usize> = (0..flights.len()).filter(|&i| flights[i].night == night).collect();
            if !night {
                self.intercept_routes(&mut flights, &list, &tactics)?;
            }
            for h in crate::data::unique(list.iter().map(|&i| flights[i].h.clone())) {
                let mut active = vec![];
                for &i in list.iter().filter(|&&i| flights[i].h == h) {
                    if flights[i].up == Some(-1.) {
                        grounded.insert(i);
                        continue;
                    }
                    if flights[i].up == Some(0.) {
                        continue;
                    }
                    active.push(i);
                }
                if self.part(&mut flights, &active, &h) {
                    continue;
                }
                // §45.22. Both sides name the types they have over the hex.
                let types = |side: Side| {
                    let own = active.iter().map(|&i| &flights[i]).filter(|f| f.side == side && f.remaining() > 0.);
                    own.map(|f| format!("{}× {}", num(f.remaining()), f.plane().name)).collect::<Vec<_>>().join(", ")
                };
                let (axis, cw) = (types(Side::Axis), types(Side::Cw));
                if !axis.is_empty() && !cw.is_empty() && active.iter().any(|&i| flights[i].patrol()) {
                    self.emit(format!("{h} · {axis} meet {cw} (§45.22)"));
                }
                let ordered = [0, 1].map(|s| tactics[s].over(air.wing(SIDES[s]), &h, night));
                self.fighter_wave(&mut flights, &active, &ordered)?;
                for side in SIDES {
                    self.reaction_flak(air, &mut flights, &active, &h, side, night)?;
                }
                let mut missions: Vec<Sortie> = active.iter().map(|&i| flights[i].clone()).collect();
                let second: Vec<Sortie> = missions.iter().filter_map(|f| Some(Sortie { mission: f.strafe.clone()?, ..f.clone() })).collect();
                missions.extend(second);
                for side in SIDES {
                    self.strike(air, &missions, side, &h, night, &mut works)?;
                }
                for &i in &active {
                    self.disembark(air, &flights[i]);
                }
            }
        }
        for &i in &grounded {
            air.wing_mut(flights[i].side).squadrons[flights[i].q].flying -= flights[i].real;
        }
        let mut place = 0..;
        flights.retain(|_| !grounded.contains(&place.next().unwrap()));
        self.land_flights(air, flights)?;
        for side in SIDES {
            let a = air.wing_mut(side);
            a.orders.clear();
            a.hold_fire.clear();
            a.fighter_reserve.clear();
            a.flak_menu.clear();
            a.concentrate.clear();
            a.flak_order.clear();
            a.flak_missions.clear();
            a.mission_menu.clear();
            a.double.clear();
            a.reply.clear();
            a.target = None;
            a.visited.set(vec![]);
        }
        Ok(())
    }

    fn land_flights(&mut self, air: &mut Air, flights: Vec<Sortie>) -> Res<()> {
        let mut landed: Vec<((Side, String, bool), Vec<String>)> = vec![];
        fn seen<'l>(landed: &'l mut Vec<((Side, String, bool), Vec<String>)>, key: &(Side, String, bool)) -> &'l mut Vec<String> {
            let i = landed.iter().position(|l| l.0 == *key).unwrap_or_else(|| {
                landed.push((key.clone(), vec![]));
                landed.len() - 1
            });
            &mut landed[i].1
        }
        for mut f in flights {
            let (side, real) = (f.side, f.real);
            let hits = (real * f.lost.len() as f64 / f.count).ceil();
            let a = air.wing_mut(side);
            a.squadrons[f.q].flying -= real;
            if f.recalled != 0. && f.cargo != 0. {
                let returned = (f.cargo * f.recalled / f.count).floor();
                if returned != 0. {
                    self.give(side, &a.squadrons[f.q].base, good(&f.mission), returned)?;
                }
            }
            // Part of a squadron goes as a detachment (§42.11).
            let part = f.mission == "transfer" && real < a.squadrons[f.q].qty;
            if f.mission == "transfer" && f.recalled == 0. && !part {
                a.squadrons[f.q].base.clone_from(&f.h);
            }
            let q = &a.squadrons[f.q];
            // §45.7. Without the extra tanks the old base may be out of range.
            let short = f.left_with.is_some() && distance(&q.base, &f.h) > f.fit.range;
            let slot = a.station_slot(q).ok_or("No airfield to land on.")?;
            let capacity = a.station(q).map_or(0., |b| b.capacity);
            let key = (side, q.base.clone(), slot);
            let survived = real - hits;
            let stays = (f.stay || part) && f.recalled == 0. && survived > 0.;
            let room = stays && !self.threat(side, &f.h) && a.facility(&f.h, q.boat()).is_some_and(|b| {
                let slot = a.slot(&f.h, q.boat());
                let parked = a.squadrons.iter().filter(|x| x.base == f.h && x.qty != 0. && a.station_slot(x) == slot).count();
                (parked as f64) < b.capacity
            });
            let q = &a.squadrons[f.q];
            let here = seen(&mut landed, &key);
            let divert = stays || survived > 0. && short || survived > 0. && !here.contains(&q.id) && if maltese(&q.base) {
                a.squadrons.iter().filter(|x| here.contains(&x.id)).fold(0., |n, x| n + x.qty) + survived > capacity * 18.
            } else {
                here.len() as f64 >= capacity
            };
            if !divert && survived != 0. && !here.contains(&q.id) {
                here.push(q.id.clone());
            }
            let id = q.id.clone();
            let fired = f.fired();
            if let Some((fit, mission)) = f.left_with.take() {
                if !short {
                    f.fit = fit;
                }
                f.mission = mission;
            }
            let flown = if divert { hits } else { real };
            Self::expend_armed(&mut a.squadrons[f.q], f.fit, flown, flown.min(real - f.bare), hits, bombs(&f.mission), fired);
            for i in 0..hits as usize {
                let pilot = f.lost[i];
                if let Some(at) = f.crew.iter().position(|&p| p == pilot) {
                    f.crew.remove(at);
                }
                self.casualty(a, f.q, pilot, false, false)?;
            }
            if !divert && self.w.phase == "strategic-air" && f.mission != "transfer" {
                a.squadrons[f.q].stay_out(survived);
            }
            if divert {
                let goal = if room { Some((f.h.clone(), f.fit)) } else {
                    let left = if stays { 2. * f.fit.range - distance(&a.squadrons[f.q].base, &f.h) } else { f.fit.range };
                    self.alternate(a, f.q, &f.h, left)
                };
                match goal {
                    Some((dest, _)) => {
                        let unit = Self::relocate(a, f.q, &dest, survived, &f.crew, f.fit);
                        let slot = a.station_slot(&a.squadrons[unit]).unwrap_or(false);
                        let unit = a.squadrons[unit].id.clone();
                        let used = seen(&mut landed, &(side, dest.clone(), slot));
                        if !used.contains(&unit) {
                            used.push(unit);
                        }
                        self.emit(if room { format!("{id} · {} stay at {dest} ({})", num(survived), if part { "§42.11" } else { "§42.32" }) } else {
                            format!("{id} · {} diverted to {dest} (§37.23)", num(survived))
                        });
                    }
                    None => self.crash(a, &f, survived)?,
                }
            }
            a.sorties += real;
            let text = format!("{} · {id} {} {} · {} flown, {} down", side_name(side), title(&f.mission).unwrap_or(""), f.h, num(real), num(hits));
            self.emit(text);
        }
        Ok(())
    }

    /// A detachment keeps its own aircraft, pilots and servicing bill.
    pub fn relocate(a: &mut Wing, i: usize, h: &str, n: f64, crew: &[f64], fit: &Fit) -> usize {
        if n == 0. {
            return i;
        }
        let mut to = i;
        if n != a.squadrons[i].qty {
            let q = &mut a.squadrons[i];
            q.qty -= n;
            q.ready = (q.ready - n).max(0.);
            q.fuelled = (q.fuelled - n).max(0.);
            let armed = q.armed.min(n);
            q.armed -= armed;
            for &pilot in crew {
                q.drop_pilot(pilot);
            }
            let mut group = Squadron {
                qty: n, ready: n, fuelled: n, armed, pilots: crew.to_vec(), flying: 0., fuel_debt: vec![], arm_debt: 0.,
                ..q.clone()
            };
            group.away.clear();
            group.crew.clear();
            group.crew_lost.clear();
            group.mate.clear();
            let id = a.next_id();
            to = a.squadrons.len();
            a.squadrons.push(Squadron { id, ..group });
        }
        a.squadrons[to].base = h.into();
        Self::expend(&mut a.squadrons[to], fit, n, 0., false, false);
        to
    }

    pub fn alternate(&self, a: &Wing, i: usize, from: &str, max_range: f64) -> Option<(String, &'static Fit)> {
        let q = &a.squadrons[i];
        let side = a.side?;
        let mut best: Option<(f64, String, &'static Fit)> = None;
        for b in a.bases.values() {
            let h = b.hex.as_str();
            if !battlefield(h) && !(maltese(h) && maltese(&q.base)) || h == q.base || self.storm(h) {
                continue;
            }
            let range = distance(from, h);
            if range > max_range || !a.transfer_room(q, h) || self.threat(side, h) {
                continue;
            }
            if let Some(fit) = loadout(q, "transfer", range, false).filter(|_| range.is_finite())
                && best.as_ref().is_none_or(|b| range < b.0)
            {
                best = Some((range, h.into(), fit));
            }
        }
        best.map(|(_, h, fit)| (h, fit))
    }

    fn crash(&mut self, a: &mut Wing, f: &Sortie, count: f64) -> Res<()> {
        Self::expend(&mut a.squadrons[f.q], f.fit, count, count, false, f.fired());
        self.crash_land(a, f.q, &f.crew, count)
    }

    fn crash_land(&mut self, a: &mut Wing, i: usize, crew: &[f64], count: f64) -> Res<()> {
        let q = &mut a.squadrons[i];
        q.qty -= count;
        let id = q.id.clone();
        let mut returned = 0;
        for n in 0..count as usize {
            let pilot = crew.get(n).copied().unwrap_or(0.);
            a.squadrons[i].drop_pilot(pilot);
            if self.roll()? <= 3. {
                returned += 1;
                let mut row = Repair { id: id.clone(), plane: true, pilot, due: self.clock() + 1., ..Repair::default() };
                row.crash.set(true);
                a.queue.push(row);
            } else {
                a.losses += 1.;
                if pilot != 0. && self.roll()? <= 2. {
                    a.queue.push(Repair { id: id.clone(), plane: false, pilot, due: self.clock() + 3., ..Repair::default() });
                }
            }
        }
        self.emit(format!("{id} · {} crash-landed, {returned} recoverable (§37.23)", num(count)));
        Ok(())
    }

    /// §§33.0 and 38.32. The planes on strategic missions come home before
    /// their maintenance, or to another field where theirs is gone (§37.23).
    pub fn return_strategic(&mut self, a: &mut Wing) -> Res<()> {
        let side = a.side.ok_or("Invalid air force")?;
        for i in 0..a.squadrons.len() {
            let n = a.squadrons[i].away.num();
            a.squadrons[i].away.clear();
            if n == 0. {
                continue;
            }
            let (id, h) = (a.squadrons[i].id.clone(), a.squadrons[i].base.clone());
            if a.station(&a.squadrons[i]).is_some_and(Base::open) && self.troops(side.other(), &h).is_empty() {
                self.emit(format!("{} · {id} · {} back at {h} (§38.32)", side_name(side), num(n)));
                continue;
            }
            let Some((dest, _)) = self.alternate(a, i, &h, f64::INFINITY) else {
                let crew = a.squadrons[i].pilots.clone();
                let q = &mut a.squadrons[i];
                q.fuel_debt.truncate((q.qty - n - q.fuelled).max(0.) as usize);
                q.arm_debt = q.arm_debt.min(q.qty - n);
                self.crash_land(a, i, &crew, n)?;
                continue;
            };
            self.emit(format!("{} · {id} · {} diverted to {dest} (§37.23)", side_name(side), num(n)));
            if a.squadrons[i].qty == n {
                a.squadrons[i].base = dest;
                continue;
            }
            let new = a.next_id();
            let q = &mut a.squadrons[i];
            q.qty -= n;
            let fuel_debt = q.fuel_debt.split_off(q.fuel_debt.len().saturating_sub(n as usize));
            let arm_debt = q.arm_debt.min(n);
            q.arm_debt -= arm_debt;
            let pilots = q.pilots.split_off(q.pilots.len().saturating_sub(n as usize));
            let mut group = Squadron { id: new, base: dest, qty: n, ready: 0., fuelled: 0., armed: 0., pilots, fuel_debt, arm_debt, ..q.clone() };
            group.crew.clear();
            group.crew_lost.clear();
            group.mate.clear();
            a.squadrons.push(group);
        }
        Ok(())
    }
}

pub type Dict2 = crate::record::Dict<f64>;

#[cfg(test)]
#[path = "probes.rs"]
mod probes;
