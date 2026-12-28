//! Losses, captures and what the land board's events do to the ledger.
use crate::data::{data, result, unique};
use crate::ledger::{KINDS, Kind, Lot, Stock, Truck, VehicleFuel, Wreck};
use crate::map::{distance, norm, on_map, map};
use crate::record::{Dict, json, num};
use crate::run::{Res, Run, ensure, plural, quantity, unit_for};
use crate::view::{Piece, View};
use cna_data::scenario::Side;
use indexmap::IndexMap;
use serde_json::Value;
use std::collections::HashMap;

// Staging names belong to the vehicle fuel ledger only. They are
// neither map hexes nor depots from which a player may draw supplies.
pub(crate) const TRIPOLI_TOW: [&str; 7] = [
    "A2802", "Tripoli:1", "Tripoli:2", "Tripoli:3", "Tripoli:4", "Tripoli:5", "Tripoli",
];

type Plan = IndexMap<String, f64>;

struct Attack {
    side: Side,
    rows: Vec<String>,
    roll: f64,
    hits: f64,
    carried: f64,
}

pub fn contents(t: &Truck) -> Vec<&'static str> {
    if t.rider.is_some() {
        return vec!["riders"];
    }
    KINDS.into_iter().filter(|&k| t.cargo.get(k) != 0.).map(Kind::name).collect()
}

fn text<'v>(v: &'v Value, key: &str) -> &'v str {
    v[key].as_str().unwrap_or("")
}

fn number(v: &Value, key: &str) -> f64 {
    v[key].as_f64().unwrap_or(0.)
}

fn ids(v: &Value) -> Vec<String> {
    v.as_array().into_iter().flatten().filter_map(|x| x.as_str().map(str::to_owned)).collect()
}

fn side_of(name: &str) -> Option<Side> {
    match name {
        "axis" => Some(Side::Axis),
        "cw" => Some(Side::Cw),
        _ => None,
    }
}

impl<'a> Run<'a> {
    /// Losses spread across truck classes and loads. The owner's standing
    /// preference only breaks ties.
    fn allocate(&self, side: Side, rows: &[String], count: f64, plan: &mut Plan) -> f64 {
        let s = self.ledger.army(side);
        let priority = s.priority();
        let rows: Vec<&Truck> = rows.iter().filter_map(|id| s.trucks.iter().find(|t| t.id == *id)).collect();
        let mut classes: HashMap<&str, f64> = HashMap::new();
        let mut loads: HashMap<&str, f64> = HashMap::new();
        let mut taken = 0.;
        while taken < count {
            let mut best: Option<(&Truck, [f64; 5])> = None;
            for &t in &rows {
                let n = plan.get(&t.id).copied().unwrap_or(0.);
                if n >= t.count {
                    continue;
                }
                let items = contents(t);
                let load = |k: &str| loads.get(k).copied().unwrap_or(0.);
                let spread = if items.is_empty() { load("empty") } else { items.iter().map(|k| load(k)).fold(0., f64::max) };
                let kept = priority == t.class || items.contains(&priority);
                let rank = [classes.get(t.class.as_str()).copied().unwrap_or(0.), spread,
                    f64::from(u8::from(kept)), n, items.len() as f64];
                if best.is_none_or(|b| rank < b.1) {
                    best = Some((t, rank));
                }
            }
            let Some((t, _)) = best else { break };
            *plan.entry(t.id.clone()).or_default() += 1.;
            *classes.entry(&t.class).or_default() += 1.;
            let items = contents(t);
            for k in if items.is_empty() { vec!["empty"] } else { items } {
                *loads.entry(k).or_default() += 1.;
            }
            taken += 1.;
        }
        taken
    }
    fn settle(&mut self, side: Side, plan: &Plan, after: &View, gone: &HashMap<String, f64>) {
        for (id, &n) in plan {
            let Some(i) = self.ledger.army(side).truck(id) else { continue };
            let s = self.ledger.army_mut(side);
            s.trucks[i].lose(n);
            let Some(rider) = s.trucks[i].rider.get().cloned() else { continue };
            let (count, class) = (s.trucks[i].count, s.trucks[i].class.clone());
            let p = self.v.piece(&rider);
            let survivor = after.piece(&rider);
            let toe = survivor.map_or(0., |p| p.toe);
            let left = toe.min((p.map_or(0., |p| p.toe) - gone.get(&rider).copied().unwrap_or(0.)).max(0.));
            let fights = survivor.is_some_and(Piece::fights);
            if left != 0. && fights && p.is_some_and(|p| count * lift(p, &class) >= left) {
                if survivor.unwrap().motorised > left {
                    self.effect("motorise", &rider, left);
                }
                continue;
            }
            if let Some(u) = s.units.get_mut(&rider) {
                u.carrier.clear();
            }
            s.trucks[i].rider.clear();
            if fights && toe != 0. {
                self.effect("motorise", &rider, 0.);
            }
        }
        self.ledger.army_mut(side).trucks.retain(|t| t.count > 0.);
    }
    pub fn truck_loss(&mut self, side: Side, hex: &str, count: f64, loose: bool) -> Res<f64> {
        ensure(quantity(count), "Invalid truck loss.")?;
        let h = norm(hex);
        let rows: Vec<String> = self.ledger.army(side).trucks.iter()
            .filter(|t| t.hex == h && t.transit.is_none() && (!loose || t.attached.is_none()))
            .map(|t| t.id.clone()).collect();
        let mut plan = Plan::new();
        let n = self.allocate(side, &rows, count, &mut plan);
        if n != 0. {
            self.settle(side, &plan, self.v, &HashMap::new());
        }
        Ok(n)
    }
    /// §27.58. One truck point goes with one truck point's worth of the
    /// cargo the raider picks, else of the cargo that fills most trucks.
    pub fn raid_truck(&mut self, side: Side, id: &str, pick: Option<Kind>) -> f64 {
        let s = self.ledger.army_mut(side);
        let Some(t) = s.trucks.iter_mut().find(|t| t.id == id) else { return 0. };
        if t.count == 0. || !on_map(&t.hex) || t.attached.is_some() || !t.parked() || t.rider.is_some() {
            return 0.;
        }
        let load = data().load(&t.class);
        let filled = |k: Kind| t.cargo.get(k) / load.get(k);
        let k = pick.filter(|&k| filled(k) > 0.).unwrap_or_else(|| KINDS.into_iter().rev().max_by(|a, b| filled(*a).total_cmp(&filled(*b))).unwrap());
        *t.cargo.slot(k) -= t.cargo.get(k).min(load.get(k));
        t.fuel -= (t.fuel / t.count).ceil();
        t.count -= 1.;
        let over = load.space(&t.cargo) / t.count;
        if t.count == 0. || over > 1. {
            for k in KINDS {
                let slot = t.cargo.slot(k);
                *slot = if t.count == 0. { 0. } else { (*slot / over).floor() };
            }
        }
        if t.count == 0. {
            s.trucks.retain(|t| t.id != id);
        }
        if s.plot.get().is_some_and(|p| p.id == id) {
            s.plot.clear();
        }
        1.
    }
    pub fn rider_loss(&mut self, side: Side, id: &str, n: f64) -> Res<f64> {
        ensure(quantity(n), "Invalid infantry loss.")?;
        let Some(p) = self.v.piece(id).filter(|p| n != 0. && p.side == side && p.carriable == "infantry") else { return Ok(0.) };
        let Some(t) = self.ledger.army(side).carrier(id).filter(|t| p.hex() == Some(&t.hex)) else { return Ok(0.) };
        let per = lift(p, &t.class);
        let riding = p.toe.min((t.count * per).floor());
        let lost = n.min(riding);
        let count = t.count.min((lost / per).ceil());
        if count != 0. {
            let plan = Plan::from([(t.id.clone(), count)]);
            self.settle(side, &plan, self.v, &HashMap::from([(id.to_owned(), p.toe - riding + lost)]));
        }
        Ok(count)
    }

    /// 12.46. Every roll is made before any of the simultaneous losses.
    fn truck_barrages(&mut self, events: &[Value], after: &View) -> Res<()> {
        let mut attacks = vec![];
        let mut plans = [Plan::new(), Plan::new()];
        let mut gone: HashMap<String, f64> = HashMap::new();
        for b in events.iter().map(|e| &e["barrage"]) {
            let points = number(b, "points");
            if points == 0. {
                continue;
            }
            let victim = if text(b, "victim").is_empty() { text(b, "target") } else { text(b, "victim") };
            let Some(p) = self.v.piece(victim) else { continue };
            let Some(h) = p.hex() else { continue };
            if side_of(text(b, "side")) == Some(p.side) {
                continue;
            }
            let parent = p.attached_to.as_ref().or(p.parent.as_ref()).and_then(|id| self.v.piece(id))
                .filter(|q| q.side == p.side && q.hex() == Some(h));
            let rows: Vec<&Truck> = self.ledger.army(p.side).trucks.iter()
                .filter(|t| t.count != 0. && t.hex == h && t.parked() && (t.with(&p.id) || parent.is_some_and(|q| t.with(&q.id))))
                .collect();
            if rows.is_empty() {
                continue;
            }
            let ids: Vec<String> = rows.iter().map(|t| t.id.clone()).collect();
            let riding = rows.iter().find(|t| t.rider.is(&p.id)).map(|t| (t.id.clone(), t.count));
            let col = (((points - 1.) / 2.).floor() + number(b, "shift").max(0.)).min(8.) as usize;
            let roll = 10. * self.roll()? + self.roll()?;
            let hits = result(&data().barrage[col], roll);
            let plan = &mut plans[p.side as usize];
            let mut carried = 0.;
            if let Some((id, count)) = riding.filter(|_| p.carriable == "infantry") {
                let before = gone.get(&p.id).copied().unwrap_or(0.);
                let losses = b["losses"].as_f64().or_else(|| b["result"]["lose"].as_f64()).unwrap_or(0.);
                let lost = (p.toe - before).min(losses);
                gone.insert(p.id.clone(), before + lost);
                if lost != 0. {
                    let slot = plan.get(&id).copied().unwrap_or(0.);
                    carried = lost.min(count - slot);
                    if carried != 0. {
                        plan.insert(id, slot + carried);
                    }
                }
            }
            attacks.push(Attack { side: p.side, rows: ids, roll, hits, carried });
        }
        for a in attacks {
            let n = self.allocate(a.side, &a.rows, a.hits, &mut plans[a.side as usize]);
            let riders = if a.carried != 0. { format!(" plus {} carrying infantry.", num(a.carried)) } else { ".".into() };
            self.emit(format!("§12.46 · {} trucks · d66 {} · {} truck point{} lost{riders}",
                a.side.to_string().to_uppercase(), num(a.roll), num(n), plural(n)));
        }
        for side in [Side::Axis, Side::Cw] {
            if !plans[side as usize].is_empty() {
                self.settle(side, &plans[side as usize], after, &gone);
            }
        }
        Ok(())
    }

    pub fn capture(&mut self, h: &str) {
        let other = self.side.other();
        let now = self.status();
        if self.ledger.army(other).dumps.contains_key(h) && !self.enemy_hexes().contains(&h) {
            let enemy = self.ledger.army_mut(other);
            let d = enemy.dumps.shift_remove(h).unwrap();
            let loose = enemy.loose.get_mut().and_then(|l| l.shift_remove(h)).is_some();
            let cargo = Stock { ammo: (d.ammo / 3.).ceil(), stores: (d.stores / 2.).floor(), ..d };
            if loose {
                self.mark_loose(h);
            } else if let Some(l) = self.mine().loose.get_mut() {
                l.shift_remove(h);
            }
            let s = self.mine();
            s.stock(h, &cargo);
            s.captured.insert(h.into(), now);
            self.emit(format!("Captured {h} · {} ammunition, {} stores, {} fuel and {} water.",
                num(cargo.ammo), num(cargo.stores), num(cargo.fuel), num(cargo.water)));
        }
        self.ledger.army_mut(other).dummies.retain(|x| x != h);
    }
    fn capture_wrecks(&mut self, h: &str, pieces: &[String]) {
        let other = self.side.other();
        let Some(body) = pieces.iter().filter_map(|id| self.v.piece(id)).find(|p| {
            p.kind == "combat" && p.toe != 0. && ["battalion", "regiment", "brigade", "division"].contains(&p.equivalent.as_str())
        }) else { return };
        let m = map();
        let Some(a) = m.cell(h) else { return };
        let guards = self.enemy_hexes();
        let zones = self.zones();
        let net = self.routing();
        for i in 0..self.ledger.army(other).wrecks.len() {
            let w = &self.ledger.army(other).wrecks[i];
            if w.count == 0. || w.tow_road.is_some() || distance(h, &w.hex) > 1. || guards.contains(&w.hex.as_str()) || zones.contains(&w.hex) {
                continue;
            }
            if h != w.hex {
                let edge = a.adj.iter().find(|e| m.ids[e.to] == w.hex);
                if !edge.is_some_and(|e| !body.vehicle() || net.cost(m.id(h).unwrap(), e, false).is_some()) {
                    continue;
                }
            }
            let mut taken: Wreck = w.clone();
            taken.captured_from.clear();
            let from = std::mem::replace(&mut taken.hex, h.into());
            if taken.origin.is_none() {
                taken.origin.set(other);
            }
            taken.captured.set(self.status());
            taken.captured_from.set(from);
            taken.relocated.set(false);
            if let Some(cargo) = taken.cargo.get_mut() {
                cargo.ammo = (cargo.ammo / 3.).ceil();
                cargo.stores = (cargo.stores / 2.).floor();
            }
            let note = format!("{h} · captured {} broken {} truck points.", num(taken.count), taken.class);
            self.mine().wrecks.push(taken);
            self.emit(note);
            let w = &mut self.ledger.army_mut(other).wrecks[i];
            w.count = 0.;
            w.fuel.set(0.);
            w.cargo.set(Stock::default());
        }
    }

    /// §§17.55, 17.56, 28.3, 50.16, 51.16. The trucks and loads of units
    /// that surrender go to the captor, the trucks to be repaired first. A
    /// die may destroy a share of the trucks, with what is on them.
    fn surrendered(&mut self, units: &[String], die: Option<f64>) {
        let Some(p) = units.iter().find_map(|id| self.v.piece(id)) else { return };
        let (old, captor, now) = (p.side, p.side.other(), self.status());
        let share = |x: Stock| Stock { ammo: (x.ammo / 3.).ceil(), stores: (x.stores / 2.).floor(), ..x };
        let s = self.ledger.army_mut(old);
        let ours = |t: &Truck| t.parked() && units.iter().any(|id| t.with(id) || t.rider.is(id));
        let (mut taken, kept): (Vec<Truck>, Vec<Truck>) = std::mem::take(&mut s.trucks).into_iter().partition(ours);
        s.trucks = kept;
        let total = taken.iter().fold(0., |n, t| n + t.count);
        let mut lost = die.map_or(0., |d| (total * (d - 1.) / 5. + 1e-9).floor());
        let destroyed = lost;
        for t in &mut taken {
            let n = lost.min(t.count);
            if n != 0. {
                t.lose(n);
                lost -= n;
            }
        }
        let loads: Vec<(String, Stock)> = units.iter().filter_map(|id| {
            let h = self.v.piece(id)?.hex()?.to_owned();
            let u = self.ledger.army_mut(old).units.get_mut(id)?;
            u.carrier.clear();
            let mut load = Stock::default();
            for k in KINDS {
                *load.slot(k) = std::mem::take(u.slot(k));
            }
            (load.total() != 0.).then(|| (h, share(load)))
        }).collect();
        self.on(captor, |r| {
            for (h, load) in &loads {
                r.mark_loose(h);
                r.mine().stock(h, load);
                r.mine().captured.insert(h.clone(), now.clone());
            }
            if destroyed != 0. {
                r.emit(format!("§17.56 · {} of {} truck points destroyed before the surrender.", num(destroyed), num(total)));
            }
            for t in taken.into_iter().filter(|t| t.count > 0.) {
                r.emit(format!("{} · captured {} {} truck points with their unit.", t.hex, num(t.count), t.class));
                let mut w = Wreck { hex: t.hex, class: t.class, count: t.count, ..Wreck::default() };
                w.cargo.set(share(t.cargo));
                w.fuel.set(t.fuel);
                w.origin.set(old);
                w.captured.set(now.clone());
                r.mine().wrecks.push(w);
            }
        });
    }

    /// Fuel stays with the surviving breakdown points of a formation.
    fn broken_fuel(&mut self, event: &Value, after: &View) {
        let b = &event["broke-down"];
        if number(b, "points") > 0. {
            let id = text(b, "piece");
            let Some(p) = self.v.piece(id).or_else(|| after.piece(id)).filter(|p| p.toe != 0.) else { return };
            let weapon = text(b, "weapon");
            let count = |v: &View, h: &str| v.broken_down.get(h).into_iter().flatten()
                .filter(|w| w.weapon == weapon && w.side == p.side).fold(0., |n, w| n + w.points);
            let choices: Vec<&String> = after.broken_down.keys().filter(|h| count(after, h) > count(self.v, h)).collect();
            let last = after.piece(id).and_then(Piece::hex).unwrap_or(p.at());
            let h = if choices.iter().any(|h| *h == last) { last } else { choices.first().map_or(last, |h| h.as_str()) };
            if !on_map(h) {
                return;
            }
            let n = p.toe.min(number(b, "points"));
            let s = self.ledger.army_mut(p.side);
            let Some(u) = s.units.get_mut(id) else { return };
            let fuel = u.paid(Kind::Fuel, (u.fuel * n / p.toe).floor());
            if fuel != 0. {
                s.vehicle_fuel.or_set(Vec::new).push(VehicleFuel {
                    hex: h.into(), weapon: weapon.into(), points: n, fuel, origin: Some(p.side), ..VehicleFuel::default()
                });
            }
            return;
        }
        let found = |key: &str| event.get(key).filter(|v| v.is_object());
        let capture = found("wrecks-captured");
        // Preserve the same proportional withdrawal and rounding for
        // partial tows whether a marker travels on or off the map.
        let leg = found("towed-tripoli");
        let workshop = found("repaired-tripoli");
        let tow = leg.or_else(|| found("towed").filter(|t| t["destroyed"] != true));
        let repair = workshop.or_else(|| found("field-repaired")).or_else(|| found("facility-repaired"));
        if capture.is_none() && tow.is_none() && repair.is_none() {
            return;
        }
        let by = capture.and_then(|c| self.v.piece(text(c, "by"))).map(|p| p.side);
        let owner = match (by, tow.and_then(|t| side_of(text(t, "side")))) {
            (Some(by), _) => by.other(),
            (None, Some(side)) => side,
            _ => self.side,
        };
        let (from, destination) = if let Some(t) = leg {
            let step = number(t, "stage") as usize;
            if !(1..TRIPOLI_TOW.len()).contains(&step) { return; }
            (TRIPOLI_TOW[step - 1], TRIPOLI_TOW[step])
        } else if workshop.is_some() {
            ("Tripoli", "Tripoli")
        } else {
            let from = capture.map(|c| text(c, "hex")).or(tow.map(|t| text(t, "from"))).or(repair.map(|r| text(r, "hex"))).unwrap_or("");
            (from, tow.map(|t| text(t, "to")).filter(|h| !h.is_empty()).unwrap_or(from))
        };
        let name = tow.map(|t| text(t, "weapon")).filter(|n| !n.is_empty()).or(repair.map(|r| text(r, "weapon"))).unwrap_or("");
        let mut left = capture.map(|c| number(c, "points")).or(tow.map(|t| number(t, "points")))
            .or(repair.map(|r| number(r, "repaired"))).unwrap_or(0.);
        for i in 0..self.ledger.army(owner).vehicle_fuel.list().len() {
            let s = self.ledger.army_mut(owner);
            let x = &mut s.vehicle_fuel.get_mut().unwrap()[i];
            if left == 0. || x.hex != from || !name.is_empty() && name != x.weapon {
                continue;
            }
            let n = left.min(x.points);
            let mut lot = Stock::of(Kind::Fuel, x.fuel);
            let fuel = lot.paid(Kind::Fuel, (n * x.fuel / x.points).floor());
            x.fuel -= fuel;
            x.points -= n;
            left -= n;
            let moved = VehicleFuel {
                hex: destination.into(),
                weapon: x.weapon.clone(), points: n, fuel, origin: x.origin, ..VehicleFuel::default()
            };
            if fuel != 0. && (by.is_some() || tow.is_some()) {
                self.ledger.army_mut(by.unwrap_or(owner)).vehicle_fuel.or_set(Vec::new).push(moved);
            } else if fuel != 0. && repair.is_some() && s.dumps.contains_key(from) {
                s.stock(from, &Stock::of(Kind::Fuel, fuel));
            }
        }
        if let Some(list) = self.ledger.army_mut(owner).vehicle_fuel.get_mut() {
            list.retain(|x| x.points > 0. && x.fuel > 0.);
        }
    }

    /// A counter that takes the place of another keeps its supplies,
    /// trucks and records.
    fn rename(&mut self, old: &str, new: &str) {
        let (from, to) = (format!("\"{old}\""), format!("\"{new}\""));
        *self.ledger = serde_json::from_str(&json(self.ledger).replace(&from, &to)).expect("a saved ledger loads");
        for part in &crate::PARTS[1..] {
            if let Some(text) = self.x.json(part).filter(|t| t.contains(&from)) {
                self.x.load(part, &text.replace(&from, &to)).expect("a saved record loads");
            }
        }
    }

    pub fn land_events(&mut self, events: &[Value], after: &'a View) -> Res<()> {
        for e in events.iter().map(|e| &e["replaced"]).filter(|e| e.is_object()) {
            self.rename(text(e, "was"), text(e, "piece"));
        }
        let before = self.v;
        let mut changed = false;
        if events.iter().any(|e| e["barrage"].is_object()) {
            self.truck_barrages(events, after)?;
        }
        let rail = self.rail_network();
        let mut die = None;
        for e in events {
            self.broken_fuel(e, after);
            if e["surrender-accepted"].is_object() {
                die = e["surrender-accepted"]["trucks"].as_f64();
            } else if e["surrendered"].is_object() {
                self.surrendered(&ids(&e["surrendered"]["pieces"]), die.take());
            }
            let railed = e["railed"].is_object();
            let step = if railed { &e["railed"] } else { &e["moved"] };
            if !step.is_object() {
                continue;
            }
            let pieces = ids(&step["pieces"]);
            let (from, to) = (text(step, "from"), text(step, "to"));
            let raider = |id: &String| before.piece(id).or_else(|| after.piece(id)).is_some_and(|p| p.kind == "raider" || p.kind == "workshop");
            if !pieces.is_empty() && pieces.iter().all(raider) {
                continue;
            }
            let side = pieces.first().and_then(|id| before.piece(id)).map_or(self.side, |p| p.side);
            let now = self.status();
            self.on(side, |r| {
                if e["moved"].is_object() {
                    for id in &pieces {
                        if let Some(u) = r.mine().units.get_mut(id) {
                            u.used.set(now.clone());
                        }
                    }
                }
                if railed {
                    ensure(r.rail_allowed(from, to), "§54.31 Railway closed or already used in this direction.")?;
                    r.send_troops(from, to);
                    for t in r.mine().trucks.iter_mut().filter(|t| t.attached.as_ref().is_some_and(|a| pieces.contains(a))) {
                        t.hex = to.into();
                    }
                }
                if rail.contains(to) {
                    if side == Side::Axis {
                        r.ledger.axis.rail.insert(to.into(), true);
                    } else {
                        r.ledger.axis.rail.shift_remove(to);
                    }
                    changed = true;
                }
                changed |= rail.contains(from);
                changed |= r.ledger.army_mut(side.other()).pipeline.shift_remove(to).is_some();
                r.seen(after, |r| {
                    r.capture(to);
                    if !r.ledger.army(side.other()).wrecks.is_empty() {
                        r.capture_wrecks(to, &pieces);
                    }
                });
                Ok::<(), String>(())
            })?;
        }
        if changed || after.built_hexsides.railroads != before.built_hexsides.railroads
            || after.destroyed_railroads != before.destroyed_railroads
        {
            self.seen(after, Self::refresh);
        }
        Ok(())
    }

    pub fn restrictions(&self, list: &[String]) -> Limits {
        let mut out = Limits { defence_multiplier: 1., ..Limits::default() };
        for id in list {
            let Some(p) = self.v.piece(id).filter(|p| p.fights()) else { continue };
            let Some(u) = self.me().units.get(id) else { continue };
            let h = p.at();
            let only = std::slice::from_ref(id);
            let dry = u.thirsty();
            let no_ammo = p.toe != 0. && u.ammo == 0. && self.available(h, Kind::Ammo, only) == 0.;
            let no_fuel = u.fuel == 0. && p.face.fuel_rate > 0. && self.available(h, Kind::Fuel, only) == 0.;
            let kind = p.unit_type.to_lowercase();
            let tank = !kind.contains("anti")
                && ["tank", "armored car", "armoured car", "recc", "recon"].iter().any(|w| kind.contains(w));
            // §53.31. Guns left in a salt marsh wait for engineers.
            let stuck = self.me().trucks.iter().any(|t| t.guns.is(id) && t.hex == h);
            out.no_move |= stuck || dry && (p.vehicle() || u.carrier.is_some());
            out.no_assault |= dry || no_ammo || no_fuel && (tank || p.face.infantry);
            out.no_enemy_zoc |= u.half || no_ammo;
            out.no_excess |= u.half || u.pasta || dry;
            out.no_ammo |= no_ammo || stuck;
            out.half_rations |= u.half;
            out.pasta |= u.pasta;
            if no_fuel && tank {
                out.fuel_shift = 2.;
            }
            if dry {
                out.defence_multiplier = 0.5;
            }
            out.pasta_disorganised |= u.pasta && p.cohesion.level <= -10.;
            out.cp_spent = u.cp.max(out.cp_spent);
        }
        out
    }
    pub fn fire_cost(&self, list: &[String], order: &Value) -> f64 {
        let ammo = &data().ammo;
        let (kind, detail) = match order {
            Value::String(kind) => (kind.as_str(), &Value::Null),
            Value::Object(o) => o.iter().next().map_or(("", order), |(k, v)| (k.as_str(), v)),
            _ => ("", order),
        };
        let shot = |p: &Piece, kind: &str| match kind {
            "barrage" => ammo["barrage"],
            "anti_armour" | "anti-armor" | "anti-armour" => ammo["anti-armor"],
            "flak" => ammo["anti-aircraft fire at one target group"],
            _ => p.face.shot,
        };
        let points = |rows: &Value| rows.as_array().into_iter().flatten().fold(0., |n, r| n + number(r, "points"));
        let mut n = 0.;
        for id in unique(list.iter().cloned()) {
            let Some(p) = self.v.piece(&id).filter(|p| p.toe != 0.) else { continue };
            let mine = |rows: &'_ Value| -> Vec<Value> {
                rows.as_array().into_iter().flatten().filter(|r| r["piece"] == id.as_str()).cloned().collect()
            };
            if detail["fires"].is_array() {
                n += p.toe.min(points(&Value::Array(mine(&detail["fires"])))) * shot(p, "barrage");
            } else if detail["assignments"].is_array() {
                for a in mine(&detail["assignments"]) {
                    let anti = if a["anti_armour"].is_array() { &a["anti_armour"] } else { &a["anti_armor"] };
                    n += points(anti) * shot(p, "anti_armour") + points(&a["close_assault"]) * shot(p, "");
                }
            } else {
                n += detail["points"].as_f64().unwrap_or(p.toe).min(p.toe) * shot(p, kind);
            }
        }
        n.ceil()
    }
    pub fn score_ready(&self, id: &str) -> bool {
        let Some(p) = self.v.piece(id).filter(|p| p.kind == "combat" && p.fights() && p.toe != 0.) else { return false };
        let name = self.w.scenario.as_str();
        let campaign = name.contains("campaign");
        let crusader = name == "operation-crusader";
        if !crusader && !campaign && name != "the-long-retreat" || name == "italian-campaign" {
            return true;
        }
        let h = p.at();
        let s = self.ledger.army(p.side);
        let targets: Vec<&Piece> = if campaign || crusader { vec![p] } else {
            self.v.side(p.side).filter(|x| x.kind == "combat" && x.toe != 0. && x.at() == h).collect()
        };
        let mut demand = Stock::default();
        for x in targets {
            let blank = crate::ledger::Unit::default();
            let u = s.units.get(&x.id).unwrap_or(&blank);
            demand.stores += (x.stores_need() * if crusader { 4. } else { 1. } - u.stores).max(0.);
            demand.ammo += (x.face.full_shot * if crusader || campaign { 3. } else { 2. } - u.ammo).max(0.);
            demand.fuel += (if crusader { 0. } else { 4. } * x.face.fuel_rate - u.fuel).max(0.);
            let mounted = s.carrier(&x.id);
            if let Some(t) = mounted.filter(|_| !crusader) {
                demand.fuel += (t.count * data().load(&t.class).fuel_rate * 4. - t.fuel).max(0.);
            }
            let infantry = f64::from(u8::from(x.face.infantry));
            let water = mounted.map_or(if x.face.infantry { 1. + x.motorised } else { x.toe }, |t| t.count + infantry);
            demand.water += (if crusader { 12. } else if campaign { 3. } else { 0. } * water - u.water).max(0.);
        }
        KINDS.into_iter().all(|k| {
            if k == Kind::Stores && map().settlement(h) == Some("oasis") {
                return true;
            }
            let loaded = s.trucks.iter().filter(|t| t.hex == h && t.parked()).fold(0., |n, t| n + t.cargo.get(k));
            demand.get(k) <= self.stock_of(p.side, h, k) + loaded
        })
    }
    fn stock_of(&self, side: Side, h: &str, k: Kind) -> f64 {
        let s = self.ledger.army(side);
        let source = !on_map(h) || matches!(map().settlement(h), Some("major-city" | "oasis")) || s.pipe.contains_key(h);
        if side == Side::Cw && data().base(h) || k == Kind::Water && source {
            return f64::INFINITY;
        }
        s.dumps.get(h).map_or(0., |d| d.get(k))
    }

    pub fn set_carried(&mut self, id: &str, carrier: &str) -> Res<()> {
        if let Some(p) = self.v.piece(id) {
            self.mine().units.entry(id.into()).or_insert_with(|| unit_for(p)).carrier.set(carrier.into());
        }
        Ok(())
    }
}

pub fn lift(p: &Piece, class: &str) -> f64 {
    match p.carriable.as_str() {
        "infantry" => data().load(class).toe_infantry,
        "gun" if class != "light" => 1.,
        _ => 0.,
    }
}

#[derive(Debug, Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Limits {
    pub no_move: bool,
    pub no_assault: bool,
    pub no_excess: bool,
    pub no_enemy_zoc: bool,
    pub defence_multiplier: f64,
    pub no_ammo: bool,
    pub fuel_shift: f64,
    pub cp_spent: f64,
    pub half_rations: bool,
    pub pasta: bool,
    pub pasta_disorganised: bool,
}

pub fn cargo_of(v: &Dict<Value>) -> Res<(Dict<f64>, Dict<f64>)> {
    let mut trucks = Dict::new();
    let mut cargo = Dict::new();
    for (k, n) in v {
        if k == "trucks" {
            for (class, n) in n.as_object().into_iter().flatten() {
                trucks.insert(class.clone(), n.as_f64().ok_or("Invalid truck delivery.")?);
            }
        } else {
            cargo.insert(k.clone(), n.as_f64().ok_or("Invalid supply quantity or type.")?);
        }
    }
    Ok((cargo, trucks))
}
