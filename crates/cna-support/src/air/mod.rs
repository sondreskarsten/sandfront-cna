//! Air operations (§§33–46): distances, squadrons and airfields.
pub mod combat;
pub mod crews;
pub mod fields;
mod flak;
pub mod orders;
pub mod setup;
pub mod turn;
pub mod validate;

use crate::charts::{Fit, Plane, charts};
use crate::fleet::{Air, Base, Squadron, Wing};
use crate::ledger::Kind;
use crate::map::map;
use crate::run::{Res, Run};
use crate::view::{Piece, View};
use cna_data::scenario::Side;
use std::sync::Arc;

pub const SIDES: [Side; 2] = [Side::Axis, Side::Cw];
pub const MALTA: &str = "Malta";

pub fn side_name(side: Side) -> &'static str {
    match side {
        Side::Axis => "Axis",
        Side::Cw => "Commonwealth",
    }
}

pub fn nation_name(code: &str) -> &'static str {
    crate::charts::nation(code)
}

pub fn battlefield(h: &str) -> bool {
    let b = h.as_bytes();
    b.len() == 5 && matches!(b[0], b'A'..=b'E') && b[1..].iter().all(u8::is_ascii_digit)
}

pub fn maltese(h: &str) -> bool {
    h == MALTA || h.len() == 5 && h.starts_with('M') && h.as_bytes()[1..].iter().all(u8::is_ascii_digit)
}

pub fn south(h: &str) -> bool {
    matches!(h, "Crete" | "Sicily" | "Italy")
}

pub fn italy(h: &str) -> bool {
    matches!(h, "Sicily" | "Italy")
}

pub fn axial(h: &str) -> (f64, f64) {
    let n = |r: std::ops::Range<usize>| h.get(r).and_then(|s| s.parse::<f64>().ok()).unwrap_or(0.);
    let y = n(1..3);
    (33. * (f64::from(h.as_bytes()[0]) - 65.) + n(3..5) - (y / 2.).ceil(), y)
}

pub fn at_axial(x: f64, y: f64) -> String {
    let col = x + (y / 2.).ceil() - 1.;
    if col < 0. || y < 0. {
        return String::new();
    }
    format!("{}{y:02}{:02}", char::from(65 + (col / 33.).floor() as u8), col % 33. + 1.)
}

pub fn direct(a: &str, b: &str) -> f64 {
    let ((x, y), (u, v)) = (axial(a), axial(b));
    let (p, r) = (x - u, y - v);
    p.abs().max(r.abs()).max((p + r).abs())
}

pub const WAYPOINTS: [(&str, &str); 7] = [
    ("Nofilia", "A2703"), ("Benghazi", "A4827"), ("Derna", "B5925"), ("Tobruk", "C4807"),
    ("Bardia", "C4321"), ("Mersa Matruh", "D3714"), ("Alexandria", "E3613"),
];

fn waypoint(name: &str) -> Option<&'static str> {
    WAYPOINTS.iter().find(|(n, _)| *n == name).map(|w| w.1)
}

/// §§36.53 and 37.4. Infinite when no route is printed.
pub fn distance(a: &str, b: &str) -> f64 {
    fn plain(h: &str) -> &str {
        if maltese(h) { MALTA } else if h == "Sicily basin" { "Sicily" } else { h }
    }
    let (a, b) = (plain(a), plain(b));
    if a == b {
        return 0.;
    }
    let (near, far) = (battlefield(a), battlefield(b));
    if near && far {
        return direct(a, b);
    }
    if near {
        return distance(b, a);
    }
    let d = charts();
    if far && let Some(row) = d.off_map.iter().find(|r| r.name.starts_with(a)) {
        return row.distance + direct(&row.entry, b);
    }
    let mut best = f64::INFINITY;
    for (from, to, n) in &d.africa {
        if from == a && to == b || from == b && to == a {
            return *n;
        }
        if from == a && far && let Some(h) = waypoint(to) {
            best = best.min(n + direct(h, b));
        }
    }
    for (base, goal) in [(a, b), (b, a)] {
        let Some(col) = d.sea_columns.iter().position(|c| c == base).filter(|&c| c > 0) else { continue };
        for (dest, row) in &d.sea_rows {
            let Some(n) = row[col] else { continue };
            if dest == goal {
                return n;
            }
            if battlefield(goal) && let Some(h) = waypoint(dest) {
                best = best.min(n + direct(h, goal));
            }
        }
    }
    best
}

/// The points a flight passes on its way, written with spaces between.
pub fn waypoints(via: Option<&str>) -> impl Iterator<Item = &str> {
    via.unwrap_or("").split_whitespace()
}
/// 37.12. The hexes of a flight along its path.
pub fn routed(from: &str, to: &str, via: Option<&str>) -> f64 {
    let mut at = from;
    let mut sum = 0.;
    for next in waypoints(via).chain([to]) {
        sum += distance(at, next);
        at = next;
    }
    sum
}

/// §40.33. The hexes of the shortest scramble that enters none of `guarded`,
/// the hexes other than its target that hold enemy fighters.
pub fn detour(from: &str, to: &str, guarded: &[&str]) -> f64 {
    if guarded.is_empty() || !battlefield(from) || !battlefield(to) {
        return distance(from, to);
    }
    let whole = |h: &str| {
        let (x, y) = axial(h);
        (x.round() as i32, y.round() as i32)
    };
    let (start, end) = (whole(from), whole(to));
    let mut seen: std::collections::HashSet<(i32, i32)> = guarded.iter().map(|h| whole(h)).collect();
    seen.insert(start);
    let mut edge = vec![start];
    for n in 0..=15 {
        if edge.contains(&end) {
            return f64::from(n);
        }
        let mut next = vec![];
        for (x, y) in edge {
            for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1), (1, -1), (-1, 1)] {
                if seen.insert((x + dx, y + dy)) {
                    next.push((x + dx, y + dy));
                }
            }
        }
        edge = next;
    }
    f64::INFINITY
}

pub fn line(from: &str, to: &str) -> Vec<String> {
    let ((x, y), (u, v)) = (axial(from), axial(to));
    let n = direct(from, to);
    let round = |x: f64| (x + 0.5).floor();
    (1..n as usize).map(|i| {
        let i = i as f64;
        let (ax, ay) = (x + (u - x) * i / n + 1e-7, y + (v - y) * i / n + 1e-7);
        let az = -ax - ay;
        let (mut a, mut b, z) = (round(ax), round(ay), round(az));
        let (dx, dy, dz) = ((a - ax).abs(), (b - ay).abs(), (z - az).abs());
        if dx > dy && dx > dz {
            a = -b - z;
        } else if dy > dz {
            b = -a - z;
        }
        at_axial(a, b)
    }).collect()
}

impl Squadron {
    pub fn plane(&self) -> &'static Plane {
        &charts().planes[self.model as usize]
    }
    pub fn label(&self) -> &'static str {
        &self.plane().name
    }
    pub fn fighter(&self) -> bool {
        self.plane().fighter
    }
    pub fn boat(&self) -> bool {
        self.plane().boat
    }
    pub fn strategic(&self) -> bool {
        self.nation == "de" && self.plane().level_bomber && !self.captured()
    }
    /// §35.27. Planes of the enemy, without ground support of their own.
    pub fn captured(&self) -> bool {
        self.make.is_some()
    }
    /// Planes in the air: ordered out, or on strategic missions until the
    /// Strategic Air Recovery Stage (§33.0).
    pub fn aloft(&self) -> f64 {
        self.flying + self.away.num()
    }
    pub fn grounded(&self) -> bool {
        self.qty > self.aloft()
    }
    pub fn stay_out(&mut self, count: f64) {
        self.away.set(self.away.num() + count);
    }
    pub fn drop_pilot(&mut self, pilot: f64) {
        if pilot != 0. && let Some(i) = self.pilots.iter().position(|&p| p == pilot) {
            self.pilots.remove(i);
        }
    }
    pub fn disband(&mut self) {
        (self.qty, self.armed, self.fuelled, self.ready, self.arm_debt) = (0., 0., 0., 0., 0.);
        self.pilots.clear();
        self.fuel_debt.clear();
        self.away.clear();
    }
    pub fn fuel(&self) -> &'static [Fit] {
        &self.plane().fits
    }
}

/// Chart 35.23, which its erratum puts above the case: ready and total.
/// Commonwealth squadrons grow in January 1942.
pub fn limits(nation: &str, turn: f64) -> [f64; 2] {
    charts().squadrons[match nation {
        "it" => 0,
        "de" => 1,
        _ if turn < 63. => 2,
        _ => 3,
    }]
}

impl Wing {
    /// Which of a hex's two facilities serves planes or flying boats.
    pub fn slot(&self, h: &str, water: bool) -> Option<bool> {
        let b = self.bases.get(h)?;
        if b.water == water {
            return Some(false);
        }
        b.second.get().filter(|s| s.water == water).map(|_| true)
    }
    pub fn facility(&self, h: &str, water: bool) -> Option<&Base> {
        self.bases.get(h)?.site(self.slot(h, water)?)
    }
    pub fn facility_mut(&mut self, h: &str, water: bool) -> Option<&mut Base> {
        let slot = self.slot(h, water)?;
        self.bases.get_mut(h)?.site_mut(slot)
    }
    pub fn station_slot(&self, q: &Squadron) -> Option<bool> {
        self.slot(&q.base, q.boat()).or_else(|| self.bases.get(&q.base).map(|_| false))
    }
    pub fn station(&self, q: &Squadron) -> Option<&Base> {
        self.bases.get(&q.base)?.site(self.station_slot(q)?)
    }
    pub fn add_base(&mut self, h: &str, maximum: f64, water: bool, capacity: f64) {
        if self.slot(h, water).is_some() {
            return;
        }
        let b = Base { hex: h.into(), capacity, maximum, offmap: !battlefield(h), water, ..Base::default() };
        match self.bases.get_mut(h) {
            Some(first) => first.second.set(Box::new(b)),
            None => {
                self.bases.insert(h.into(), b);
            }
        }
    }
    pub fn at(&self, id: &str) -> Res<usize> {
        self.squadrons.iter().position(|q| q.id == id).ok_or_else(|| format!("Unknown squadron {id}"))
    }
    pub fn squad(&self, id: &str) -> Res<&Squadron> {
        Ok(&self.squadrons[self.at(id)?])
    }
    pub fn squad_mut(&mut self, id: &str) -> Res<&mut Squadron> {
        let i = self.at(id)?;
        Ok(&mut self.squadrons[i])
    }
    pub fn slots(&self, h: &str) -> f64 {
        let here = |q: &Squadron| q.base == h && q.qty > 0.;
        self.squadrons.iter().enumerate().filter(|(i, q)| here(q) && !self.mate(*i).is_some_and(|j| j < *i && here(&self.squadrons[j]))).count() as f64
    }
    /// §60.42. The planes of the other type in the same squadron.
    pub fn mate(&self, i: usize) -> Option<usize> {
        let q = &self.squadrons[i];
        self.at(q.mate.get()?).ok().filter(|&j| self.squadrons[j].base == q.base)
    }
    pub fn on_field(&self, h: &str) -> f64 {
        self.squadrons.iter().filter(|q| q.base == h).fold(0., |n, q| n + q.qty)
    }
    pub fn flying_from(&self, h: &str) -> f64 {
        self.squadrons.iter().filter(|q| q.base == h).fold(0., |n, q| n + q.flying)
    }
    pub fn island(&self) -> impl Iterator<Item = &Base> {
        self.bases.values().filter(|b| maltese(&b.hex))
    }
    pub fn name(&self) -> &'static str {
        side_name(self.side.unwrap_or(Side::Axis))
    }
    pub fn axis(&self) -> bool {
        self.side == Some(Side::Axis)
    }
    pub fn next_id(&mut self) -> String {
        self.serial += 1.;
        format!("{}{}", if self.axis() { "A" } else { "C" }, crate::record::num(self.serial))
    }
    pub fn building(&self) -> &[crate::fleet::AirProject] {
        self.construction.get().and_then(Option::as_deref).unwrap_or(&[])
    }
    pub fn crew_works(&self, q: &Squadron) -> bool {
        self.building().iter().any(|j| j.crew && j.builder == q.id)
    }
    pub fn queued(&self, id: &str) -> f64 {
        self.queue.iter().filter(|x| x.id == id && x.plane).count() as f64
    }
    pub fn via(&self) -> Option<&str> {
        self.via.get().and_then(Option::as_deref).filter(|v| !v.is_empty())
    }
    pub fn grid(&self) -> Option<&str> {
        self.grid.get().and_then(Option::as_deref).filter(|v| !v.is_empty())
    }
    pub fn flight_size(&self) -> f64 {
        self.flight_size.get().copied().flatten().unwrap_or(0.)
    }
}

pub fn month_of(turn: f64) -> f64 {
    ((turn + 1.) / 4.).floor()
}

pub fn cargo_mission(k: &str) -> bool {
    k.starts_with("drop-") || k.starts_with("carry-")
}

/// Missions that need ammunition or bombs (§§38.41, 40.5, 41.14).
pub fn fights_ground(k: &str) -> bool {
    bombs(k) || k.starts_with("strafe") || matches!(k, "suppress" | "torpedo" | "mine" | "fleet")
}

pub fn carries_troops(k: &str) -> bool {
    matches!(k, "airdrop" | "airlift")
}

pub fn bombs(m: &str) -> bool {
    matches!(m, "pin" | "flak" | "base" | "secondary" | "dump" | "trucks" | "port" | "mine" | "fleet" | "torpedo"
        | "fort" | "workshop" | "road" | "railroad")
}

pub fn good(mission: &str) -> Kind {
    mission.split_once('-').and_then(|m| Kind::parse(m.1)).unwrap_or(Kind::Stores)
}

pub fn combined_target(k: &str) -> Option<&'static str> {
    Some(match k {
        "pin" => "strafe-infantry",
        "base" => "strafe-base",
        "trucks" => "strafe-trucks",
        "dump" => "strafe-dump",
        "port" => "strafe-port",
        _ => return None,
    })
}

pub fn title(mission: &str) -> Option<&'static str> {
    Some(match mission {
        "airlift" => "Airlift troops",
        "airdrop" => "Drop airborne troops",
        "pin" => "Bomb troops",
        "flak" => "Bomb AA",
        "base" => "Bomb airfield",
        "trucks" => "Bomb trucks",
        "dump" => "Bomb dump",
        "workshop" => "Bomb workshop",
        "secondary" => "Bomb second air facility",
        "road" => "Bomb road",
        "railroad" => "Bomb railway",
        "fort" => "Bomb fortifications",
        "fleet" => "Bomb fleet",
        "torpedo" => "Torpedo fleet",
        "strafe-armor" => "Strafe armor",
        "strafe-pipe" => "Strafe water pipeline",
        "strafe-infantry" => "Strafe infantry",
        "strafe-base" => "Strafe airfield",
        "strafe-trucks" => "Strafe trucks",
        "strafe-dump" => "Strafe dump",
        "strafe-port" => "Strafe port",
        "port" => "Bomb port",
        "mine" => "Mine harbour",
        "scramble" => "Scramble",
        "escort" => "Defensive CAP",
        "cap" => "Offensive CAP",
        "suppress" => "Suppress flak",
        "recon" => "Reconnaissance",
        "transfer" => "Transfer",
        "drop-stores" => "Airdrop stores",
        "drop-ammo" => "Airdrop ammunition",
        "carry-water" => "Airlift water",
        "carry-fuel" => "Airlift fuel",
        "carry-ammo" => "Airlift ammunition",
        "carry-stores" => "Airlift stores",
        _ => return None,
    })
}

/// §42.32. Transports that stay where they land may fly twice as far.
pub fn stretched(range: f64, stay: bool) -> f64 {
    if stay { range / 2. } else { range }
}

/// The aircraft configuration a mission uses at this range.
pub fn loadout(q: &Squadron, mission: &str, range: f64, night: bool) -> Option<&'static Fit> {
    let capable = |v: &Option<String>| v.as_deref().is_some_and(|v| if night { v.contains("night") } else { v != "night_only" });
    let fits = q.fuel().iter().filter(|fit| {
        if mission == "transfer" {
            return range <= fit.range * 2.;
        }
        if range > fit.range || fit.transfer_only {
            return false;
        }
        let m = &fit.missions;
        match mission {
            "scramble" => return q.fighter() && capable(&m.scramble) && range <= 15.,
            "recon" => return m.reconnaissance.is_some(),
            "torpedo" => return !night && fit.torpedo != 0. && capable(&m.bomb),
            "strafe-armor" => return m.cap_or_strafe.as_deref().is_some_and(|v| v.contains("strafe armor")),
            _ => {}
        }
        if carries_troops(mission) {
            return fit.transport.as_ref().is_some_and(|t| t.toe_points != 0. && (mission == "airdrop" || t.troops.is_none()));
        }
        if cargo_mission(mission) {
            return fit.transport.as_ref().is_some_and(|t| t.supply_tons != 0.);
        }
        if bombs(mission) {
            return (fit.bombload != 0. || !night && mission == "port" && fit.torpedo != 0.)
                && (capable(&m.bomb) || capable(&m.strafe_or_bomb));
        }
        if mission.starts_with("strafe") {
            return m.cap_or_strafe.is_some() || m.strafe_or_bomb.is_some();
        }
        q.fighter() && fit.fights && (capable(&m.cap_or_strafe) || mission == "cap" && night && m.cap_or_strafe.is_some())
    });
    let worth = |fit: &Fit| if bombs(mission) { fit.bombload } else { fit.maneuver };
    first_best(fits, worth)
}

fn first_best<'f>(fits: impl Iterator<Item = &'f Fit>, worth: impl Fn(&Fit) -> f64) -> Option<&'f Fit> {
    fits.fold(None, |best: Option<&Fit>, fit| if best.is_none_or(|b| worth(fit) > worth(b)) { Some(fit) } else { best })
}

pub fn naval_loadout(q: &Squadron, mission: &str) -> Option<&'static Fit> {
    let cap = matches!(mission, "cap" | "suppress");
    let search = mission == "recon";
    let fits = q.fuel().iter().filter(|x| {
        !x.transfer_only && x.range > 0. && if cap {
            q.fighter() && x.fights && x.missions.cap_or_strafe.as_deref().is_some_and(|m| m != "night_only")
        } else {
            !search || x.missions.reconnaissance.is_some()
        }
    });
    first_best(fits, |x| if cap || search { x.range } else { x.bombload.max(x.torpedo) })
}

/// An aircraft group as the convoy rules see it.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvoyPlane {
    pub id: String,
    pub base: String,
    pub name: &'static str,
    pub quantity: f64,
    pub recon: bool,
    pub recon_range: f64,
    pub cap_range: f64,
    pub bomb: f64,
    pub torpedo: f64,
    pub range: f64,
    pub fighter: bool,
    pub maneuver: f64,
    pub tacair: f64,
}

impl<'a> Run<'a> {
    pub fn clock(&self) -> f64 {
        (self.w.turn - 1.) * 3. + self.w.stage
    }
    pub fn d66(&mut self) -> Res<f64> {
        let tens = self.roll()?;
        Ok(10. * tens + self.roll()?)
    }
    pub fn with_air<T>(&mut self, f: impl FnOnce(&mut Self, &mut Air) -> Res<T>) -> Res<T> {
        let mut air = self.x.air.take().ok_or("No air record.")?;
        let out = f(self, Arc::make_mut(&mut air));
        self.x.air = Some(air);
        out
    }
    pub fn air(&self) -> Res<Arc<Air>> {
        self.x.air.clone().ok_or_else(|| "No air record.".into())
    }

    pub fn troops(&self, side: Side, h: &str) -> Vec<&'a Piece> {
        self.v.pieces.values().filter(|p| p.side == side && p.land() == Some(h)).collect()
    }
    /// §22 and §29. A sandstorm or a rainstorm over the hex or its sheet.
    pub fn storm(&self, h: &str) -> bool {
        let Some(sheets) = self.v.storm() else { return false };
        if battlefield(h) {
            return self.v.rain(h) || self.v.sand(h);
        }
        sheets.iter().any(|s| s == "E") && charts().off_map.iter().any(|r| r.name.starts_with(h))
    }
    /// §39.11. The erratum to §37.31 frees fields in major cities.
    pub fn threat(&self, side: Side, h: &str) -> bool {
        battlefield(h) && !self.major(h)
            && self.v.pieces.values().any(|p| p.side != side && p.land().is_some_and(|at| direct(at, h) <= 1.))
    }
    pub fn major(&self, h: &str) -> bool {
        battlefield(h) && map().raw(h).is_some_and(|c| c.terrain == "major-city")
    }
    /// The fortification level of a hex.
    pub fn level(&self, h: &str) -> f64 {
        self.v.fortifications.get(h).copied().unwrap_or_else(|| {
            if matches!(h, "E3613" | "E3714" | "E1730" | "E1829" | "E1830" | "E1930" | "E1931") { 3. }
            else if self.major(h) { 2. } else { 0. }
        })
    }

    /// A squadron flies strategic missions or land support in a game-turn, as
    /// assigned before the roll for Malta (§§33.0, 39.16, 41.0).
    pub fn can_use(&self, air: &Air, side: Side, q: &Squadron, strategic: bool) -> bool {
        strategic == (q.assigned.get() == Some(&self.w.turn)) && self.can_fly(air, side, q, strategic)
    }
    pub fn can_fly(&self, air: &Air, side: Side, q: &Squadron, strategic: bool) -> bool {
        let a = air.wing(side);
        let turn = self.w.turn;
        let Some(b) = a.station(q).filter(|b| b.open()) else { return false };
        if a.crew_works(q) && self.crew_at(air, q).as_deref() == Some(&q.base) || q.qty == 0. || q.rebased.get() == Some(&self.clock()) || !strategic && q.strategic == turn
            || q.prize.get().is_some_and(|&from| from > turn)
            || strategic && q.tactical == turn
        {
            return false;
        }
        if q.flying != 0. && (strategic || self.flyable(air, q) == 0.) {
            return false;
        }
        // Weather belongs to an operations stage (29.0); strategic missions come before the first.
        if !strategic && self.storm(&q.base) || self.threat(side, &q.base) {
            return false;
        }
        if maltese(&q.base) {
            return a.flying_from(&q.base) < b.capacity * 18.;
        }
        let slot = a.station_slot(q);
        !(q.flying == 0. && !a.orders.is_empty() && b.capacity < b.maximum
            && a.squadrons.iter().filter(|x| x.base == q.base && x.flying != 0. && a.station_slot(x) == slot).count() as f64 >= b.capacity)
    }
    pub fn aircraft_ready(&self, air: &Air, q: &Squadron) -> f64 {
        let loaded = SIDES.iter().flat_map(|&s| &air.wing(s).orders).filter(|o| o.id == q.id && o.mission != "transfer")
            .fold(0., |n, o| n + o.count - o.bare.num());
        self.flyable(air, q).min((q.armed - loaded).max(0.))
    }
    /// The planes that may fly, armed or not (§37.17, §38.0).
    pub fn flyable(&self, air: &Air, q: &Squadron) -> f64 {
        // A squadron may split over targets (39.16), its limit of ready planes
        // holds for all its strategic flights of the game-turn.
        let flown = if q.strategic == self.w.turn { q.flown.num() } else { 0. };
        // §60.42. Two types in one squadron share that limit.
        let mate = q.mate.get().and_then(|m| SIDES.iter().find_map(|&s| air.wing(s).squadrons.iter().find(|x| x.id == *m && x.base == q.base)))
            .map_or(0., |m| if m.strategic == self.w.turn { m.flown.num().max(m.flying) } else { m.flying });
        let n = (q.ready.min(q.fuelled).min(limits(&q.nation, self.w.turn)[0] - flown - mate) - q.flying).max(0.);
        if maltese(&q.base) && let Some(b) = air.cw.bases.get(&q.base) {
            return n.min((b.capacity * 18. - air.cw.flying_from(&q.base)).max(0.));
        }
        n
    }
    pub fn planes_ready(&self, air: &Air, q: &Squadron) -> f64 {
        if self.can_use(air, self.side, q, self.w.phase == "strategic-air") { self.aircraft_ready(air, q) } else { 0. }
    }

    /// The aircraft a squadron has for missions in this window.
    pub fn squad_ready(&self, air: &Air, q: &Squadron) -> f64 {
        if self.can_use(air, self.side, q, self.w.phase == "strategic-air") { self.aircraft_ready(air, q) } else { 0. }
    }
    pub fn convoy_planes(&self, air: &Air) -> Vec<ConvoyPlane> {
        let mut out = vec![];
        for q in &air.wing(self.side).squadrons {
            if self.can_use(air, self.side, q, true) {
                out.extend(self.convoy_plane(air, q));
            }
        }
        out
    }
    /// What a squadron can do over the convoy lanes.
    pub fn convoy_plane(&self, air: &Air, q: &Squadron) -> Option<ConvoyPlane> {
        let axis = self.side == Side::Axis;
        if self.aircraft_ready(air, q) == 0. || axis && (!q.fighter() || !south(&q.base)) {
            return None;
        }
        let cap = naval_loadout(q, "cap");
        let cap_range = cap.map_or(0., |c| c.range);
        let recon_range = naval_loadout(q, "recon").map_or(0., |c| c.range);
        let fit = if axis { cap } else { naval_loadout(q, "bomb") }?;
        if cap_range == 0. && recon_range == 0. && fit.bombload == 0. && fit.torpedo == 0. {
            return None;
        }
        Some(ConvoyPlane {
            id: q.id.clone(), base: q.base.clone(), name: q.label(), quantity: self.aircraft_ready(air, q),
            recon: recon_range != 0., recon_range, cap_range, bomb: fit.bombload, torpedo: fit.torpedo,
            range: fit.range, fighter: q.fighter(), maneuver: fit.maneuver, tacair: fit.tacair,
        })
    }

    pub fn has_logistics(&self) -> bool {
        !self.w.bare
    }
    pub fn field_stock(&mut self, side: Side, h: &str, k: Kind) -> f64 {
        if !battlefield(h) {
            return f64::INFINITY;
        }
        if !self.has_logistics() {
            return 0.;
        }
        let crews = self.crews_at(side, h);
        self.on(side, |r| r.available(h, k, &crews))
    }
    /// §35.15. The ground support units in a hex, whose trucks carry what
    /// their planes need.
    fn crews_at(&self, side: Side, h: &str) -> Vec<String> {
        self.v.pieces.values().filter(|p| p.kind == "ground-support" && p.side == side && p.hex() == Some(h)).map(|p| p.id.clone()).collect()
    }
    /// Pay a field's bill, or nothing when any part of it is short.
    pub fn bill(&mut self, side: Side, h: &str, cost: &[(Kind, f64)]) -> Res<bool> {
        if !battlefield(h) {
            return Ok(true);
        }
        for &(k, n) in cost {
            if n > self.field_stock(side, h, k) {
                return Ok(false);
            }
        }
        let crews = self.crews_at(side, h);
        for &(k, n) in cost {
            if n != 0. {
                self.on(side, |r| r.consume(h, k, n, &crews))?;
            }
        }
        Ok(true)
    }
    pub fn give(&mut self, side: Side, h: &str, k: Kind, n: f64) -> Res<()> {
        let cargo = [(k.name().to_owned(), n)].into_iter().collect();
        self.on(side, |r| r.deposit(h, &cargo, &Default::default())).map(|_| ())
    }
}
