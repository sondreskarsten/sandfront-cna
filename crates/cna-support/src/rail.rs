//! Railways and pipelines.
use crate::ledger::Kind;
use crate::map::{column, feature::RAILROAD, longitude, map, on_map};
use crate::record::{Dict, num};
use crate::run::{Res, Run, quantity};
use crate::view::Piece;
use cna_data::scenario::Side;
use indexmap::IndexSet;
use serde::Serialize;
use std::collections::HashSet;

pub type Line = IndexSet<String>;

fn direction(from: &str, to: &str) -> &'static str {
    if longitude(to) > longitude(from) { "east" } else { "west" }
}

#[derive(Debug, Clone, Serialize)]
pub struct Fare {
    from: String,
    to: String,
    count: f64,
    arrived: f64,
    stages: f64,
    pub stacking: f64,
}

impl<'a> Run<'a> {
    pub fn rail_network(&self) -> Line {
        let m = map();
        let built = self.v.built_hexsides.railroads.iter().flatten().cloned();
        m.rail.iter().map(|&i| m.ids[i].clone()).chain(built)
            .filter(|h| matches!(h.as_bytes()[0], b'C'..=b'E') && (!h.starts_with('E') || column(h) <= 13 || h == "E3714"))
            .collect()
    }
    pub fn rail_components(&self, rail: &Line) -> Vec<Line> {
        let m = map();
        let mut links = HashSet::new();
        for [a, b] in &self.v.built_hexsides.railroads {
            links.insert((a.as_str(), b.as_str()));
            links.insert((b.as_str(), a.as_str()));
        }
        let mut seen: HashSet<String> = HashSet::new();
        let mut lines = vec![];
        for h in rail {
            if seen.contains(h) {
                continue;
            }
            let mut line = Line::from([h.clone()]);
            let mut i = 0;
            while i < line.len() {
                let a = line[i].clone();
                for e in m.cell(&a).map_or(&[][..], |c| &c.adj) {
                    let to = &m.ids[e.to];
                    if rail.contains(to) && (e.features & RAILROAD != 0 || links.contains(&(a.as_str(), to.as_str()))) {
                        line.insert(to.clone());
                    }
                }
                seen.insert(a);
                i += 1;
            }
            lines.push(line);
        }
        lines
    }
    pub fn rail_hexes(&self) -> Line {
        let mut set = self.rail_network();
        let enemy = self.enemy_hexes();
        let farthest = self.easternmost(enemy.iter().copied().filter(|h| set.contains(*h)));
        for h in &self.v.destroyed_railroads {
            set.shift_remove(h);
        }
        if self.side == Side::Cw {
            set.retain(|h| longitude(h) > farthest);
        } else {
            let enemy: HashSet<&str> = enemy.into_iter().collect();
            let held: HashSet<&str> = self.own().map(Piece::at).collect();
            let rail = &self.me().rail;
            set.retain(|h| !enemy.contains(h.as_str()) && (rail.contains_key(h) || held.contains(h.as_str())));
        }
        set
    }
    fn water_rail(&self) -> Line {
        if self.side == Side::Cw {
            return self.rail_hexes();
        }
        if self.w.group != 4 {
            return Line::new();
        }
        let mut line = self.rail_network();
        for h in self.v.destroyed_railroads.iter().map(String::as_str).chain(self.v.hexes(Side::Cw)) {
            line.shift_remove(h);
        }
        line
    }
    fn plumbing(&mut self) -> Line {
        let rail = self.rail_hexes();
        let mut water = if self.side == Side::Cw { rail.clone() } else { self.water_rail() };
        for h in self.me().rail_pipe_cuts.get().into_iter().flat_map(Dict::keys) {
            water.shift_remove(h);
        }
        let mut pipe: Dict<bool> = Dict::new();
        for line in self.rail_components(&water) {
            let fed = if self.side == Side::Axis { line.contains("C4807") } else { line.contains("E3613") || line.contains("E3714") };
            if fed {
                pipe.extend(line.into_iter().map(|h| (h, true)));
            }
        }
        let laid: Vec<String> = self.me().pipeline.keys().cloned().collect();
        loop {
            let mut added = false;
            for h in &laid {
                if !pipe.contains_key(h) && Self::fed(&pipe, h) {
                    pipe.insert(h.clone(), true);
                    added = true;
                }
            }
            if !added {
                break;
            }
        }
        self.mine().pipe = pipe;
        rail
    }
    fn fed(pipe: &Dict<bool>, h: &str) -> bool {
        let m = map();
        m.cell(h).is_some_and(|c| c.adj.iter().any(|e| pipe.contains_key(&m.ids[e.to]) || m.city(&m.ids[e.to])))
    }
    pub fn update_rail(&mut self) {
        let working = self.plumbing();
        if self.side == Side::Axis && self.me().rolling.is_some() {
            let viable: HashSet<String> = self.rail_components(&working).into_iter().filter(|l| l.len() >= 5).flatten().collect();
            self.mine().rolling.get_mut().unwrap().retain(|h, _| viable.contains(h));
        }
    }
    pub fn refresh(&mut self) {
        for side in [Side::Cw, Side::Axis] {
            self.on(side, Self::update_rail);
        }
    }
    pub fn break_pipe(&mut self, side: Side, h: &str, raid: bool) -> bool {
        self.on(side, |r| {
            if !r.me().pipeline.contains_key(h) && !r.me().pipe.contains_key(h) {
                return false;
            }
            if r.water_rail().contains(h) {
                if !raid || r.me().rail_pipe_cuts.at(h).is_some() {
                    return false;
                }
                r.mine().rail_pipe_cuts.or_set(Dict::new).insert(h.into(), true);
            } else if !r.me().pipeline.contains_key(h) {
                return false;
            }
            r.mine().pipeline.shift_remove(h);
            r.plumbing();
            true
        })
    }
    pub fn rail_allowed(&self, from: &str, to: &str) -> bool {
        if self.side == Side::Axis && self.w.naval_rail && self.w.phase != "axis-rail" {
            return false;
        }
        if !on_map(from) || !on_map(to) || from == to {
            return false;
        }
        let s = self.me();
        let dir = direction(from, to);
        if s.stage == self.status() {
            let hauled = s.hauled.num();
            if hauled == -1. || s.freight.is(dir) || s.rail_loads.at(dir).is_some() || s.troops.list().iter().any(|d| d == dir) {
                return false;
            }
            if hauled > 0. && s.freight.text().is_empty() {
                return false;
            }
        }
        let (month, last) = self.period();
        if self.side == Side::Cw && last && s.closed.get() != Some(&month) {
            return false;
        }
        let mut rail = self.rail_hexes();
        for h in self.zones() {
            rail.shift_remove(&h);
        }
        let lines = self.rail_components(&rail);
        let Some(line) = lines.iter().find(|l| l.contains(from) && l.contains(to)) else { return false };
        self.side == Side::Cw || line.len() >= 5 && self.rolling(line) >= 900.
    }
    /// §54.41 to §54.44. Each stretch the Axis runs troop trains over and
    /// the stacking points that go in a stage.
    pub fn axis_trains(&self) -> Vec<(Vec<String>, u32)> {
        if self.me().rolling.is_none() {
            return vec![];
        }
        let mut rail = self.rail_hexes();
        for h in self.zones() {
            rail.shift_remove(&h);
        }
        self.rail_components(&rail).into_iter().filter(|l| l.len() >= 5)
            .map(|l| ((self.rolling(&l) / 900.).floor() as u32, l)).filter(|(n, _)| *n > 0)
            .map(|(n, l)| (l.into_iter().collect(), n)).collect()
    }
    fn rolling(&self, line: &Line) -> f64 {
        line.iter().fold(0., |n, h| n + self.me().rolling.at(h).copied().unwrap_or(0.))
    }
    pub fn rail_hop(&mut self, from: &str, to: &str, count: f64, commit: bool) -> Option<Fare> {
        if self.side != Side::Cw || !quantity(count) || count == 0. || count > 10. || !self.rail_allowed(from, to) {
            return None;
        }
        if commit {
            self.send_troops(from, to);
            self.emit(format!("Railway · {} replacements from {from} to {to}.", num(count)));
        }
        Some(Fare { from: from.into(), to: to.into(), count, arrived: count, stages: 0., stacking: count / 5. })
    }
    pub fn send_troops(&mut self, from: &str, to: &str) {
        self.mine().troops.or_set(Vec::new).push(direction(from, to).into());
    }

    pub fn rail_jobs(&self, list: &mut Vec<crate::orders::Offer>) {
        use crate::orders::Offer;
        let cw = self.side == Side::Cw;
        let s = self.me();
        let mut rail = self.rail_hexes();
        for h in self.zones() {
            rail.shift_remove(&h);
        }
        if rail.is_empty() {
            return;
        }
        let (month, last) = self.period();
        if cw && s.closed.get() != Some(&month) && s.hauled.num() == 0. && s.troops.list().is_empty() {
            list.push(Offer::new("rail-close", "Close the railway for service", "One idle stage each month · §54.34",
                "", if last { 12. } else { -1. }, "Railway", move |r| {
                    let s = r.mine();
                    s.closed.set(month);
                    s.hauled.set(-1.);
                    r.emit("Railway closed for monthly service.".into());
                    Ok(())
                }));
            if last {
                return;
            }
        }
        if s.hauled.num() < 0. || s.hauled.num() > 0. && s.freight.text().is_empty() {
            return;
        }
        for line in self.rail_components(&rail) {
            if !cw && line.len() < 5 {
                continue;
            }
            self.rail_trucks(&line, list);
            let hubs: Vec<&String> = line.iter().filter(|h| s.dumps.contains_key(*h) && self.has_dump(h)).collect();
            if !cw {
                for x in &hubs {
                    if self.stocked(x, Kind::Stores) >= 250. && self.stocked(x, Kind::Fuel) >= 100. {
                        let h = (*x).clone();
                        list.push(Offer::new(format!("rolling-stock-{x}"), format!("{x} · add rolling stock"),
                            "250 stores and 100 fuel · 300 more tons per stage", x, -1., "Railway", move |r| {
                                r.draw_from(&h, Kind::Stores, 250.)?;
                                r.draw_from(&h, Kind::Fuel, 100.)?;
                                *r.mine().rolling.or_set(Dict::new).entry(h.clone()).or_default() += 300.;
                                r.emit(format!("{h} · Axis rail capacity increased by 300 tons."));
                                Ok(())
                            }));
                    }
                }
            }
            let tons = if cw { 1500. } else { self.rolling(&line) };
            if tons == 0. {
                continue;
            }
            for dest in &hubs {
                for (i, k) in [Kind::Fuel, Kind::Ammo, Kind::Stores].into_iter().enumerate() {
                    let room = self.capacity(dest, k) - self.stocked(dest, k);
                    if !(room > 0.) {
                        continue;
                    }
                    let weight = crate::data::data().tons[i];
                    let mut start: Option<(&String, f64)> = None;
                    for x in hubs.iter().filter(|x| *x != dest) {
                        let way = direction(x, dest);
                        if s.troops.list().iter().any(|d| d == way) {
                            continue;
                        }
                        // §54.31–33: each direction has its own commodity
                        // and tonnage. Earlier saves lack the kind and
                        // weight, so keep their first direction closed.
                        let used = match s.rail_loads.at(way) {
                            Some((kind, used)) if kind == k.name() => *used,
                            Some(_) => continue,
                            None if s.freight.is(way) => continue,
                            None => 0.,
                        };
                        let n = self.reserve(x, k).min((tons - used) / weight);
                        if n >= 1. && start.is_none_or(|b| n > b.1) {
                            start = Some((x, n));
                        }
                    }
                    let Some((start, have)) = start else { continue };
                    let n = room.min(have).floor();
                    if n == 0. {
                        continue;
                    }
                    let (from, to) = (start.clone(), (*dest).clone());
                    list.push(Offer::new(format!("rail-{start}-{dest}-{k}"), format!("{start} → {dest} · {} {k}", num(n)),
                        format!("Rail freight · {} of {} tons", num(n * weight), num(tons)), dest,
                        if !cw && self.w.naval_rail && self.stocked(dest, k) == 0.
                            && self.own().any(|p| p.at() == dest.as_str()) && longitude(dest) > longitude(start) { 2. } else { -1. }, "Railway",
                        move |r| r.rail_freight(&from, &to, k, n, n * weight)));
                }
            }
        }
    }
    /// 8.72, 54.5: unattached truck points ride as units do, ten to a
    /// stacking point and with no CP spent.
    fn rail_trucks(&self, line: &Line, list: &mut Vec<crate::orders::Offer>) {
        use crate::orders::Offer;
        let s = self.me();
        let sp = if self.side == Side::Cw { 2. } else { (self.rolling(line) / 900.).floor().min(2.) };
        for t in s.trucks.iter().filter(|t| line.contains(&t.hex) && t.attached.is_none() && t.parked() && t.rider.is_none()) {
            let n = t.count.min(10. * sp).floor();
            if n < 1. || t.cp != 0. || t.moved.yes() {
                continue;
            }
            for dest in line.iter().filter(|h| s.dumps.contains_key(*h) && self.has_dump(h) && self.rail_allowed(&t.hex, h)) {
                let (id, from, to) = (t.id.clone(), t.hex.clone(), dest.clone());
                list.push(Offer::new(format!("rail-trucks-{id}-{dest}"), format!("{} → {dest} · {} {} trucks", t.hex, num(n), t.class),
                    "Rail movement of truck points · §54.5", dest, -1., "Railway", move |r| {
                        let part = r.split(&id, n)?;
                        let t = r.truck_mut(&part)?;
                        t.hex.clone_from(&to);
                        t.moved.set(true);
                        r.send_troops(&from, &to);
                        r.emit(format!("Railway · {} truck points from {from} to {to}.", num(n)));
                        Ok(())
                    }));
            }
        }
    }
    fn rail_freight(&mut self, from: &str, to: &str, k: Kind, n: f64, tons: f64) -> Res<()> {
        self.draw_from(from, k, n)?;
        let lot = crate::ledger::Stock::of(k, n);
        let s = self.mine();
        s.stock(to, &lot);
        s.remember(to, &lot);
        let way = direction(from, to);
        if s.hauled.num() == 0. {
            s.hauled.set(n);
            s.freight.set(way.into());
        }
        let load = s.rail_loads.or_set(Dict::new).entry(way.into()).or_insert_with(|| (k.name().into(), 0.));
        load.1 += tons;
        self.emit(format!("Railway · {} {k} from {from} to {to}.", num(n)));
        Ok(())
    }
    pub fn can_pipe(&self, h: &str, repair: bool) -> bool {
        if repair { self.water_rail().contains(h) } else { Self::fed(&self.me().pipe, h) }
    }
    pub fn lay_pipe(&mut self, h: &str, repair: bool) {
        let s = self.mine();
        if repair {
            if let Some(cuts) = s.rail_pipe_cuts.get_mut() {
                cuts.shift_remove(h);
            }
        } else {
            s.pipeline.insert(h.into(), true);
        }
        self.plumbing();
    }
}
