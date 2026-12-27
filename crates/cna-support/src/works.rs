//! Workshops, towing, broken trucks and vehicle repair bills.
use crate::data::{data, unique};
use crate::ledger::{Army, KINDS, Kind, Lot, Stock, TowRoad};
use crate::map::{distance, map, nearest, on_map};
use crate::orders::Offer;
use crate::record::{Dict, num};
use crate::run::{Res, Run, ensure, parts};
use crate::view::{Piece, word};
use cna_data::scenario::Side;
use serde_json::Value;
use std::collections::HashSet;

struct Bill {
    hex: String,
    stores: f64,
    fuel: f64,
}

impl Army {
    pub fn close_site(&mut self, h: &str) {
        let list = unique(self.closed_sites.list().iter().cloned().chain([h.to_owned()]));
        self.closed_sites.set(list);
    }
    pub fn reopen_site(&mut self, h: &str) {
        self.closed_sites.or_set(Vec::new).retain(|x| x != h);
    }
}

impl<'a> Run<'a> {
    pub fn facility_map(&self, include_closed: bool) -> Dict<String> {
        let s = self.me();
        let sites = self.v.repair_sites.get(self.side);
        let mut out = sites.cloned().unwrap_or_default();
        if self.side == Side::Axis {
            out.insert("Tripoli".into(), "major".into());
        }
        if sites.is_none() {
            let group = self.w.group.checked_sub(1).and_then(|g| data().groups.get(g));
            let shops = group.and_then(|g| if self.side == Side::Cw { &g.commonwealth } else { &g.axis }.repair_facilities.as_ref());
            if let Some(q) = shops {
                for (kind, names) in [("major", &q.major), ("temporary", &q.temporary)] {
                    for h in names.iter().filter_map(|n| crate::setup::place(n)) {
                        out.insert(h, kind.into());
                    }
                }
            }
            if self.side == Side::Cw {
                for h in &data().bases {
                    out.insert(h.clone(), "major".into());
                }
            }
        }
        for h in s.temporary_sites.list() {
            out.insert(h.clone(), "temporary".into());
        }
        for h in s.removed_sites.list() {
            out.shift_remove(h);
        }
        for h in s.closed_sites.list() {
            if !include_closed {
                out.shift_remove(h);
            } else if !out.contains_key(h) {
                out.insert(h.clone(), s.site_kinds.at(h).cloned().unwrap_or("major".into()));
            }
        }
        out
    }
    /// §24.11: the end of a stage counts it (`finish` false), and the start
    /// of the next construction segment finishes what is done.
    pub fn complete_works(&mut self, side: Option<Side>, pins: &[String], finish: bool) -> Res<()> {
        let v = self.v;
        for side in side.map_or(vec![Side::Axis, Side::Cw], |s| vec![s]) {
            for p in self.ledger.army(side).site_projects.list().to_vec() {
                let h = p.hex.as_str();
                if finish && p.left != 0. {
                    continue;
                }
                let lost = !finish && (v.piece(&p.builder).and_then(Piece::hex) != Some(h)
                    || p.kind == "build" && self.host.works_allowed(h, side)? == Some(false));
                if !finish && !lost && (!v.workers_rested.contains(&p.builder) || pins.contains(&p.builder)) {
                    self.emit(format!("{h} · workshop crew could not progress this stage."));
                    continue;
                }
                let s = self.ledger.army_mut(side);
                let projects = s.site_projects.get_mut().unwrap();
                if !finish && !lost {
                    let q = projects.iter_mut().find(|q| q.hex == h).unwrap();
                    q.left -= 1.;
                    let left = q.left;
                    if left != 0. {
                        self.emit(format!("{h} · workshop project · {} stage{} left.", num(left), crate::run::plural(left)));
                    }
                    continue;
                }
                projects.retain(|q| q.hex != h);
                if !lost || p.kind == "dismantle" {
                    s.reopen_site(h);
                }
                if lost {
                    self.emit(format!("{h} · workshop project abandoned."));
                    continue;
                }
                let add = |list: &[String]| unique(list.iter().cloned().chain([h.to_owned()]));
                if p.kind == "build" {
                    let list = add(s.temporary_sites.list());
                    s.temporary_sites.set(list);
                    s.removed_sites.or_set(Vec::new).retain(|x| x != h);
                } else if p.kind == "dismantle" {
                    s.temporary_sites.or_set(Vec::new).retain(|x| x != h);
                    let list = add(s.removed_sites.list());
                    s.removed_sites.set(list);
                    s.stock(h, &Stock { stores: 120., fuel: 25., ..Stock::default() });
                }
                self.emit(format!("{h}{}", if p.kind == "dismantle" { " · workshop dismantled, 120 stores and 25 fuel recovered." } else { " · repair facility ready." }));
            }
        }
        Ok(())
    }
    pub fn facility_hit(&mut self, side: Side, h: &str) -> bool {
        let Some(site) = self.on(side, |r| r.facility_map(true)).shift_remove(h).filter(|_| !map().city(h)) else { return false };
        let now = self.status();
        let s = self.ledger.army_mut(side);
        s.site_kinds.or_set(Dict::new).insert(h.into(), site);
        s.close_site(h);
        s.site_hits.or_set(Dict::new).insert(h.into(), now);
        self.emit(format!("{h} · workshop unavailable through the end of this stage."));
        true
    }

    fn repair_bill(&self, order: &Value, events: Option<&[Value]>) -> Option<Bill> {
        let (kind, o) = ["repair", "facility-repair", "repair-destroyed-tanks"].into_iter()
            .find_map(|k| order.get(k).filter(|v| !v.is_null()).map(|v| (k, v)))?;
        let (field, destroyed) = (kind == "repair", kind == "repair-destroyed-tanks");
        let hex = o["hex"].as_str().unwrap_or("");
        let weapon = o["weapon"].as_str().unwrap_or("");
        let event = if field { "field-repaired" } else if destroyed { "destroyed-tanks-repaired" } else { "facility-repaired" };
        let n = match events {
            Some(list) => list.iter().fold(0., |n, e| n + e[event]["attempted"].as_f64().unwrap_or(0.)),
            None if destroyed => o["points"].as_f64().unwrap_or(0.),
            None => self.v.broken_down.get(hex).into_iter().flatten().filter(|w| w.side == self.side && w.weapon == weapon)
                .fold(0., |n, w| n + (w.points - w.towed).max(0.)),
        };
        if n == 0. {
            return None;
        }
        let name = weapon.to_lowercase();
        let small = ["armored car", "armoured car", "rece", "recce", "recon", "motorcycle", "truck"].iter().any(|w| name.contains(w)) || word(&name, "ac");
        if field && small {
            return None;
        }
        let factor = if destroyed { 2. } else { 1. };
        Some(Bill { hex: hex.into(), stores: if field { 0. } else { n * factor }, fuel: n * factor })
    }
    fn afford(&self, b: &Bill) -> bool {
        self.stocked(&b.hex, Kind::Fuel) >= b.fuel && self.stocked(&b.hex, Kind::Stores) >= b.stores
    }
    pub fn repair_allowed(&self, order: &Value) -> bool {
        self.repair_bill(order, None).is_none_or(|b| self.afford(&b))
    }
    pub fn charge_repair(&mut self, order: &Value, events: Option<&[Value]>) -> Res<()> {
        let Some(b) = self.repair_bill(order, events) else { return Ok(()) };
        let h = &b.hex;
        ensure(self.afford(&b), format!("§22.15 Insufficient repair supplies at {h}."))?;
        self.draw_from(h, Kind::Fuel, b.fuel)?;
        self.draw_from(h, Kind::Stores, b.stores)?;
        self.emit(format!("{h} · vehicle maintenance used {} fuel and {} stores.", num(b.fuel), num(b.stores)));
        Ok(())
    }

    fn return_truck(&mut self, i: usize, n: f64) -> Res<()> {
        if n == 0. {
            return Ok(());
        }
        let w = self.me().wrecks[i].clone();
        let id = self.park(&w.hex, &w.class, n, None)?.ok_or("Invalid truck count.")?;
        let row = data().load(&w.class);
        let share = |x: f64| (x * n / w.count).floor();
        let fuel = share(w.fuel.num()).min(w.fuel.num());
        let mut left = w.cargo.get().cloned().unwrap_or_default();
        let mut cargo = Stock::default();
        let mut free = n;
        for k in KINDS {
            let load = share(left.get(k)).min((free * row.get(k) + 1e-8).floor());
            *cargo.slot(k) = left.paid(k, load);
            free -= cargo.get(k) / row.get(k);
        }
        let t = self.truck_mut(&id)?;
        t.fuel = fuel;
        t.cargo = cargo;
        t.moved.set(true);
        let s = self.mine();
        let x = &mut s.wrecks[i];
        if x.fuel.is_some() {
            x.fuel.set(w.fuel.num() - fuel);
        }
        x.count -= n;
        let spare = x.count == 0. && left.total() != 0.;
        if x.cargo.is_some() {
            x.cargo.set(if spare { Stock::default() } else { left.clone() });
        }
        if spare {
            s.stock(&w.hex, &left);
        }
        Ok(())
    }
    fn major_penalty(&self, h: &str) -> f64 {
        if !on_map(h) || !map().city(h) {
            return 0.;
        }
        let original = if h == "E3613" || h == "E3714" { 3. } else { 2. };
        (original - self.v.fortifications.get(h).copied().unwrap_or(original)).clamp(0., 2.)
    }
    fn wreck_origin(&self, i: usize) -> Side {
        *self.me().wrecks[i].origin.get().unwrap_or(&self.side)
    }
    fn shop_jobs(&self, list: &mut Vec<Offer>, facilities: &Dict<String>) {
        let s = self.me();
        let now = self.status();
        let mut done = HashSet::new();
        for (i, w) in s.wrecks.iter().enumerate() {
            let h = &w.hex;
            let Some(facility) = facilities.get(h) else { continue };
            if w.count == 0. || w.tried.is(&now) || w.towed.is(&now) || w.tow_road.is_some() {
                continue;
            }
            let major = facility == "major";
            if !major && (self.v.rain(h) || self.v.sand(h) || self.zones().contains(h) && !map().city(h)) {
                continue;
            }
            let origin = self.wreck_origin(i);
            let key = format!("{h}-{}-{origin}", w.class);
            if !done.insert(key.clone()) {
                continue;
            }
            let group: Vec<usize> = (0..s.wrecks.len()).filter(|&j| {
                let x = &s.wrecks[j];
                x.hex == *h && x.class == w.class && self.wreck_origin(j) == origin && x.count != 0.
                    && !x.tried.is(&now) && !x.towed.is(&now) && x.tow_road.is_none()
            }).collect();
            let n = group.iter().fold(0., |n, &j| n + s.wrecks[j].count).min(self.stocked(h, Kind::Stores)).min(self.stocked(h, Kind::Fuel));
            if n == 0. {
                continue;
            }
            let shift = self.major_penalty(h);
            let plus = if shift != 0. { format!(" + {}", num(shift)) } else { String::new() };
            let (at, class) = (h.clone(), w.class.clone());
            list.push(Offer::new(format!("workshop-{key}"), format!("{h} · repair {} {} trucks", num(n), w.class),
                format!("{facility} workshop · {0} fuel and {0} stores · d6{plus}", num(n)), h, -1., "Workshops", move |r| {
                    r.draw_from(&at, Kind::Fuel, n)?;
                    r.draw_from(&at, Kind::Stores, n)?;
                    let die = r.roll()?;
                    let row = &data().shops[(die + shift).min(8.) as usize - 1];
                    let pct = if major { &row.1 } else { &row.0 };
                    let points: f64 = pct.trim_end_matches(|c: char| !c.is_ascii_digit()).parse().unwrap_or(0.);
                    let fixed = if pct == "10*" && n == 1. { 0. } else { (n * points / 100.).ceil() };
                    let mut left = fixed;
                    let now = r.status();
                    for i in group {
                        let x = &mut r.mine().wrecks[i];
                        x.tried.set(now.clone());
                        let m = left.min(x.count);
                        r.return_truck(i, m)?;
                        left -= m;
                    }
                    r.emit(format!("{at} · workshop roll {}{plus} · {} of {} {class} points repaired.", num(die), num(fixed), num(n)));
                    Ok(())
                }));
        }
    }
    fn tow_jobs(&self, list: &mut Vec<Offer>, facilities: &Dict<String>) {
        let s = self.me();
        let m = map();
        let mut shops: Vec<&str> = facilities.keys().map(String::as_str).filter(|h| on_map(h)).collect();
        let tripoli = facilities.contains_key("Tripoli");
        if tripoli {
            // 8.85: the road exits one hex west of Nofilia (as in Land off_map).
            shops.push("A2802");
        }
        if shops.is_empty() || s.wrecks.is_empty() {
            return;
        }
        let raw = self.routing();
        let ids = |list: Vec<&str>| list.into_iter().filter_map(|h| m.id(h)).collect::<HashSet<_>>();
        let guarded = ids(self.v.hexes(self.side));
        let hostile = ids(self.enemy_hexes());
        let net = raw.reopened(raw.blocked.iter().copied().filter(|h| !guarded.contains(h) || hostile.contains(h)).collect());
        let now = self.status();
        for (i, w) in s.wrecks.iter().enumerate() {
            let from = &w.hex;
            if w.count == 0. || !on_map(from) || w.tried.is(&now) || w.towed.is(&now) || w.tow_road.is_some() || net.blocks(from) || facilities.contains_key(from) {
                continue;
            }
            let target = nearest(from, shops.iter().copied()).unwrap();
            let (at, stamp, count) = (from.clone(), now.clone(), w.count);
            if target == "A2802" && from == target && tripoli {
                list.push(Offer::new(format!("tow-{i}-Tripoli"), format!("{from} · tow to Tripoli"),
                    format!("{} {} trucks · six stages · no fuel", num(w.count), w.class), from, -1., "Towing", move |r| {
                        let w = &mut r.mine().wrecks[i];
                        w.towed.set(stamp);
                        w.tow_road.set(TowRoad { left: 5., ..TowRoad::default() });
                        r.emit(format!("{at} · {} broken trucks sent toward Tripoli.", num(count)));
                        Ok(())
                    }));
                continue;
            }
            let start = distance(from, target);
            let mut stops: Vec<_> = net.reach(from, false).legs()
                .filter(|x| x.cp != 0. && x.cp <= 10. && m.terrain(&x.hex) != Some("sea"))
                .map(|x| (distance(&x.hex, target), x)).filter(|(d, _)| *d < start).collect();
            stops.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cp.total_cmp(&b.1.cp)));
            // §21.63: part of the vehicles in the hex may go and the rest stay.
            if let Some((_, stop)) = stops.first().filter(|_| count > 1.) {
                let (at, stamp, stop) = (from.clone(), now.clone(), stop.clone());
                let (to, half) = (stop.hex.clone(), (count / 2.).ceil());
                list.push(Offer::new(format!("tow-{i}-{to}-part"), format!("{from} → {to} · tow {} of {} {}", num(half), num(count), w.class),
                    format!("{} CP toward {target} · the rest stay · no repairs this stage", num(stop.cp)), &to, -0.5, "Towing", move |r| {
                        let mut gone = r.mine().wrecks[i].clone();
                        // Move only the towed share, as when trucks return from repair.
                        // Remainders stay with the stationary wreck (21.63).
                        let share = |n: f64| (n * half / count).floor();
                        let stay = &mut r.mine().wrecks[i];
                        stay.count -= half;
                        if let Some(fuel) = stay.fuel.get_mut() {
                            let moved = share(*fuel);
                            *fuel -= moved;
                            gone.fuel.set(moved);
                        }
                        if let Some(stock) = stay.cargo.get_mut() {
                            let mut cargo = Stock::default();
                            for k in KINDS {
                                let moved = share(stock.get(k));
                                *cargo.slot(k) = stock.paid(k, moved);
                            }
                            gone.cargo.set(cargo);
                        }
                        gone.count = half;
                        gone.hex.clone_from(&stop.hex);
                        gone.towed.set(stamp);
                        r.mine().wrecks.push(gone);
                        r.emit(format!("{at} · towed {} of {} broken trucks to {} for {} CP.", num(half), num(count), stop.hex, num(stop.cp)));
                        Ok(())
                    }));
            }
            for (_, stop) in stops.into_iter().take(5) {
                let (at, stamp) = (from.clone(), now.clone());
                let to = stop.hex.clone();
                list.push(Offer::new(format!("tow-{i}-{to}"), format!("{from} → {to} · tow {} {}", num(count), w.class),
                    format!("{} CP toward {target} · no fuel or water · no repairs this stage", num(stop.cp)), &to, -1., "Towing", move |r| {
                        let w = &mut r.mine().wrecks[i];
                        w.hex.clone_from(&stop.hex);
                        w.towed.set(stamp);
                        r.emit(format!("{at} · towed {} broken trucks to {} for {} CP.", num(count), stop.hex, num(stop.cp)));
                        Ok(())
                    }));
            }
        }
    }
    pub fn repair_jobs(&self, list: &mut Vec<Offer>) {
        let facilities = self.facility_map(false);
        self.shop_jobs(list, &facilities);
        self.tow_jobs(list, &facilities);
        let s = self.me();
        let now = self.status();
        let staffed: HashSet<&str> = self.v.hexes(self.side).into_iter().collect();
        for (i, w) in s.wrecks.iter().enumerate() {
            let h = &w.hex;
            if w.count == 0. || w.towed.is(&now) || w.tow_road.is_some() || w.tried.is(&now) || !staffed.contains(h.as_str())
                || self.routing().blocks(h) || self.v.rain(h) || self.v.sand(h)
            {
                continue;
            }
            let origin = self.wreck_origin(i);
            let at = h.clone();
            list.push(Offer::new(format!("repair-{i}"), format!("{h} · repair {} trucks", w.class),
                format!("{} points waiting · choose the first group for this hex’s one die roll", num(w.count)), h, 1., "Repairs", move |r| {
                    let die = r.roll()?;
                    let now = r.status();
                    let mut remaining = if die == 1. { 2. } else if die == 2. { 1. } else { 0. };
                    let mut recovered = 0.;
                    let others = (0..r.me().wrecks.len()).filter(|&j| {
                        let x = &r.me().wrecks[j];
                        j != i && x.hex == at && !x.towed.is(&now) && x.tow_road.is_none() && !x.tried.is(&now) && r.wreck_origin(j) == origin
                    });
                    let group: Vec<usize> = std::iter::once(i).chain(others).collect();
                    for j in group {
                        let x = &mut r.mine().wrecks[j];
                        x.tried.set(now.clone());
                        let cost = if x.class == "heavy" { 2. } else { 1. };
                        let n = x.count.min((remaining / cost as f64).floor());
                        r.return_truck(j, n)?;
                        remaining -= n * cost;
                        recovered += n;
                    }
                    r.emit(format!("{at} · field repair roll {} · {} truck points returned.", num(die), num(recovered)));
                    Ok(())
                }));
        }
    }
    /// A newly captured marker may be brought to a reachable friendly
    /// position up to three hexes from the capture site. This is not towing.
    pub fn relocation_jobs(&self, list: &mut Vec<Offer>) {
        let now = self.status();
        let m = map();
        for (i, w) in self.me().wrecks.iter().enumerate() {
            if w.count == 0. || !w.captured.is(&now) || w.relocated.yes() || w.towed.is(&now) || w.tried.is(&now) {
                continue;
            }
            let net = self.routing();
            let start = w.captured_from.get().unwrap_or(&w.hex);
            let Some(first) = m.id(start) else { continue };
            let mut queue = vec![(first, 0u8)];
            let mut next = 0;
            while next < queue.len() {
                let (h, n) = queue[next];
                next += 1;
                let Some(a) = m.at(h).filter(|_| n < 3) else { continue };
                for e in &a.adj {
                    if !net.blocked.contains(&e.to) && !queue.iter().any(|q| q.0 == e.to) && net.cost(h, e, false).is_some() {
                        queue.push((e.to, n + 1));
                    }
                }
            }
            for (h, n) in queue {
                let to = &m.ids[h];
                if *to == w.hex || net.blocked.contains(&h) || m.terrain(to) == Some("sea") {
                    continue;
                }
                let stop = to.clone();
                list.push(Offer::new(format!("relocate-{i}-{to}"), format!("{start} → {to} · move captured trucks"),
                    format!("{} {} · {n} hexes · no CP · §21.55", num(w.count), w.class), to, -2., "Recovery", move |r| {
                        let w = &mut r.mine().wrecks[i];
                        w.hex.clone_from(&stop);
                        w.relocated.set(true);
                        r.emit(format!("{stop} · captured trucks repositioned."));
                        Ok(())
                    }));
            }
        }
    }
    pub fn salvage_jobs(&self, list: &mut Vec<Offer>) {
        let s = self.me();
        for (i, w) in s.wrecks.iter().enumerate() {
            let Some(lot) = w.cargo.get().filter(|c| w.count != 0. && w.tow_road.is_none() && c.total() != 0.) else { continue };
            for t in &s.trucks {
                if !t.parked() || t.attached.is_some() || t.hex != w.hex || t.moved.yes() && t.drive.num() == 0. {
                    continue;
                }
                let row = data().load(&t.class);
                if t.cp + 2. > row.cpa_convoy {
                    continue;
                }
                let mut room = t.count - row.space(&t.cargo);
                let mut cargo = Stock::default();
                for k in KINDS {
                    let n = lot.get(k).min((room * row.get(k) + 1e-8).floor().max(0.));
                    *cargo.slot(k) = n;
                    room -= n / row.get(k);
                }
                if cargo.total() == 0. {
                    continue;
                }
                let manifest = parts(&cargo);
                let (id, at) = (t.id.clone(), w.hex.clone());
                list.push(Offer::new(format!("salvage-{i}-{}", t.id), format!("{} · transfer cargo to {}", w.hex, t.id),
                    format!("{manifest} · 2 CP from broken vehicles"), &w.hex, -1., "Recovery", move |r| {
                        let s = r.mine();
                        let lot = s.wrecks[i].cargo.get_mut().unwrap();
                        for k in KINDS {
                            lot.paid(k, cargo.get(k));
                        }
                        let t = r.truck_mut(&id)?;
                        t.cargo.add(&cargo);
                        t.cp += 2.;
                        r.emit(format!("{at} · {id} recovered {manifest}."));
                        Ok(())
                    }));
            }
        }
    }
}
