//! What each support phase offers the side, and what each order does.
use crate::data::{data, unique};
use crate::events::{contents, lift};
use crate::ledger::{Army, KINDS, Kind, Lot, Plot, SiteProject, Stock, TYPES, Transfer, Transit, Truck};
use crate::map::{distance, map, on_map};
use crate::record::{Dict, num};
use crate::routes::road_info;
use crate::run::{Res, Run, parts, plural, unit_for};
use crate::view::{Piece, anti};
use cna_data::scenario::Side;
use serde::{Serialize, Serializer, ser::SerializeMap};
use std::collections::{HashMap, HashSet};

type Deed = Box<dyn FnOnce(&mut Run<'_>) -> Res<()>>;

/// The same quote the dispatch closure consumes. Never reconstructed from a label.
#[derive(Serialize)]
struct Haul {
    from: String,
    to: String,
    park: String,
    class: String,
    kind: String,
    count: f64,
    amount: f64,
    stages: f64,
    fuel: f64,
    extra: f64,
    keep: bool,
    dump: bool,
}

pub struct Offer {
    pub id: String,
    pub title: String,
    pub detail: String,
    pub hex: String,
    pub priority: f64,
    section: &'static str,
    works: bool,
    haul: Option<Box<Haul>>,
    pub run: Deed,
}

impl Offer {
    pub fn new(
        id: impl Into<String>, title: impl Into<String>, detail: impl Into<String>, hex: &str, priority: f64,
        section: &'static str, run: impl FnOnce(&mut Run<'_>) -> Res<()> + 'static,
    ) -> Offer {
        Offer {
            id: id.into(), title: title.into(), detail: detail.into(), hex: hex.into(), priority, section,
            works: false, haul: None, run: Box::new(run),
        }
    }
}

impl Serialize for Offer {
    fn serialize<S: Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
        let mut map = out.serialize_map(None)?;
        map.serialize_entry("id", &self.id)?;
        map.serialize_entry("title", &self.title)?;
        if let Some(haul) = &self.haul {
            map.serialize_entry("haul", haul)?;
        }
        if self.works {
            map.serialize_entry("hex", &self.hex)?;
            map.serialize_entry("section", self.section)?;
            map.serialize_entry("detail", &self.detail)?;
            map.serialize_entry("priority", &self.priority)?;
        } else {
            map.serialize_entry("detail", &self.detail)?;
            if on_map(&self.hex) {
                map.serialize_entry("hex", &self.hex)?;
            }
            map.serialize_entry("priority", &self.priority)?;
            map.serialize_entry("section", self.section)?;
        }
        map.end()
    }
}

type List = Vec<Offer>;

#[derive(Clone, Copy)]
pub(crate) enum Tank {
    Truck(usize),
    Wreck(usize),
    Vehicle(usize),
}

pub(crate) struct Salvage {
    pub id: String,
    pub owner: Side,
    pub tank: Tank,
    pub fuel: f64,
    pub label: String,
}

pub(crate) fn numbers(list: impl IntoIterator<Item = f64>) -> Vec<f64> {
    let mut out: Vec<f64> = vec![];
    for n in list {
        if !out.contains(&n) {
            out.push(n);
        }
    }
    out
}

fn plot_change(change: impl FnOnce(&mut Plot) + 'static) -> impl FnOnce(&mut Run<'_>) -> Res<()> {
    move |r| {
        change(r.mine().plot.get_mut().ok_or("Invalid truck route.")?);
        Ok(())
    }
}

impl Army {
    fn did(&self, id: &str) -> bool {
        self.actions.iter().any(|a| a == id)
    }
}

impl<'a> Run<'a> {
    pub fn spend(&mut self, id: &str, amount: f64) -> Res<()> {
        // A reinforcement can act after phase D and before its first supply
        // window. Register its first CP spend just as record_movement does.
        // Keep planning read-only and preserve existing loads and CP.
        if !self.me().units.contains_key(id)
            && let Some(p) = self.v.piece(id).filter(|p| p.side == self.side && p.fights())
        {
            self.mine().units.insert(id.into(), unit_for(p));
        }
        self.unit_mut(id)?.cp += amount;
        self.effect("cp", id, amount);
        Ok(())
    }
    pub fn assign_builder(&mut self, id: &str) {
        let list = self.mine().builders.or_set(Vec::new);
        if !list.iter().any(|x| x == id) {
            list.push(id.into());
        }
    }
    fn builder_free(&self, p: &Piece) -> bool {
        !self.me().builders.list().contains(&p.id) && !self.w.busy.contains(&p.id)
            && !self.projects().iter().any(|job| job.builders.contains(&p.id))
    }
    pub(crate) fn left(&self, p: &Piece) -> f64 {
        p.face.cpa - self.cp_used(p)
    }

    fn protect_jobs(&self, list: &mut List) {
        let s = self.me();
        let groups: Vec<&Truck> = s.trucks.iter().filter(|t| t.parked() && on_map(&t.hex)).collect();
        if groups.len() < 2 {
            return;
        }
        let priority = s.priority();
        let choices = std::iter::once("riders".to_owned()).chain(groups.iter().map(|t| t.class.clone()))
            .chain(groups.iter().flat_map(|t| contents(t)).map(str::to_owned));
        for kind in unique(choices).into_iter().filter(|k| k != priority) {
            let trucks = if TYPES.contains(&kind.as_str()) { " trucks" } else { "" };
            list.push(Offer::new(format!("protect-{kind}"), format!("Protect {kind}{trucks}"),
                format!("Break ties when spreading truck losses · current priority is {priority}"), "", -3., "Truck losses", move |r| {
                    r.mine().protect_trucks.set(kind.clone());
                    r.emit(format!("Truck loss priority · protect {kind} when losses are otherwise equal."));
                    Ok(())
                }));
        }
    }

    pub(crate) fn salvage_fuel(&self, h: &str) -> Vec<Salvage> {
        let mut out = vec![];
        let me = self.side;
        for owner in [Side::Axis, Side::Cw] {
            let s = self.ledger.army(owner);
            for (i, t) in s.trucks.iter().enumerate() {
                if t.fuel != 0. && t.hex == h && owner != me && t.abandoned.is_some() {
                    out.push(Salvage { id: format!("truck-{owner}-{i}"), owner, tank: Tank::Truck(i), fuel: t.fuel, label: format!("abandoned {} trucks", t.class) });
                }
            }
            for (i, w) in s.wrecks.iter().enumerate() {
                if w.fuel.num() != 0. && w.hex == h && w.tow_road.is_none() && w.count != 0. && *w.origin.get().unwrap_or(&owner) != me {
                    out.push(Salvage { id: format!("wreck-{owner}-{i}"), owner, tank: Tank::Wreck(i), fuel: w.fuel.num(), label: format!("broken {} trucks", w.class) });
                }
            }
            for (i, v) in s.vehicle_fuel.list().iter().enumerate() {
                if v.fuel != 0. && v.hex == h && v.points != 0. && v.origin != Some(me) {
                    out.push(Salvage { id: format!("vehicle-{owner}-{i}"), owner, tank: Tank::Vehicle(i), fuel: v.fuel, label: format!("broken {}", v.weapon) });
                }
            }
        }
        out
    }
    pub(crate) fn siphon(&mut self, owner: Side, tank: Tank, n: f64, charge: f64) {
        let now = self.status();
        let s = self.ledger.army_mut(owner);
        let (cp, when) = match tank {
            Tank::Truck(i) => {
                let t = &mut s.trucks[i];
                t.fuel -= n;
                (&mut t.siphon_cp, &mut t.siphoned)
            }
            Tank::Wreck(i) => {
                let w = &mut s.wrecks[i];
                w.fuel.set(w.fuel.num() - n);
                (&mut w.siphon_cp, &mut w.siphoned)
            }
            Tank::Vehicle(i) => {
                let v = &mut s.vehicle_fuel.get_mut().unwrap()[i];
                v.fuel -= n;
                (&mut v.siphon_cp, &mut v.siphoned)
            }
        };
        let prior = if when.is(&now) { cp.num() } else { 0. };
        cp.set(prior + charge);
        when.set(now);
    }

    fn rescue_jobs(&self, list: &mut List) {
        for t in self.me().trucks.iter().filter(|t| t.abandoned.is_some()) {
            if t.cp + 10. > data().load(&t.class).cpa_convoy {
                continue;
            }
            let hostile = self.enemy_hexes();
            let h = &t.hex;
            if hostile.iter().any(|a| distance(a, h) <= 1.) {
                continue;
            }
            for p in self.own() {
                let at = p.at();
                if !p.face.engineer || distance(h, at) != 1. || map().terrain(at) == Some("salt-marsh")
                    || hostile.iter().any(|a| distance(a, at) <= 1.) || self.left(p) < 10.
                {
                    continue;
                }
                let (id, unit, name, from, to) = (t.id.clone(), p.id.clone(), p.name.clone(), h.clone(), at.to_owned());
                list.push(Offer::new(format!("rescue-{}-{}", t.id, p.id), format!("{h} · recover {} trucks", t.class),
                    format!("{} at {at} · 10 CP each · {} trucks", p.name, num(t.count)), h, 3., "Recovery", move |r| {
                        r.spend(&unit, 10.)?;
                        let t = r.truck_mut(&id)?;
                        t.abandoned.clear();
                        t.guns.clear();
                        t.cp += 10.;
                        t.hex.clone_from(&to);
                        t.attached = Some(unit);
                        t.moved.set(true);
                        let count = t.count;
                        r.emit(format!("{from} · {name} recovered {} trucks to {to}.", num(count)));
                        Ok(())
                    }));
            }
        }
    }

    fn road_controls(&self, list: &mut List) {
        if self.side != Side::Axis {
            return;
        }
        for t in &self.me().trucks {
            let Some(q) = t.transit.get() else { continue };
            if q.personnel.yes() || q.unloading.yes() || q.personnel.is_none() && t.cargo.total() == 0. {
                continue;
            }
            let info = road_info(t);
            let hold = q.hold.yes();
            let id = t.id.clone();
            list.push(Offer::new(format!("{}{}", if hold { "resume-" } else { "pause-" }, t.id),
                format!("{} · {} {} toward {}", t.id, num(t.count), t.class, q.to.text()),
                format!("{} · {} stages left", if hold { "Resume travel" } else { "Hold in transit" }, num(q.left.num())), "", -2.,
                "In transit", move |r| {
                    r.truck_mut(&id)?.transit.get_mut().unwrap().hold.set(!hold);
                    r.emit(format!("{id}{}", if hold { " · route resumed." } else { " · halted in transit." }));
                    Ok(())
                }));
            if q.returning.yes() || info.elapsed == 0. {
                continue;
            }
            let (elapsed, budget) = (info.elapsed, info.budget);
            let extra = (elapsed * info.unit - budget).max(0.);
            if extra > t.cargo.fuel + t.fuel {
                continue;
            }
            let id = t.id.clone();
            list.push(Offer::new(format!("return-{}", t.id), format!("{} · turn back to {}", t.id, t.hex),
                format!("{} stages back · {} extra fuel · spare fuel recovered at arrival", num(elapsed), num(extra)), "", -2.,
                "In transit", move |r| {
                    let t = r.truck_mut(&id)?;
                    let tank = extra.min(t.fuel);
                    t.fuel -= tank;
                    t.cargo.paid(Kind::Fuel, extra - tank);
                    let to = t.hex.clone();
                    let q = t.transit.get_mut().unwrap();
                    q.returning.set(true);
                    q.hold.set(false);
                    q.budget.set(budget + extra);
                    q.left.set(elapsed);
                    q.to.set(to.clone());
                    r.emit(format!("{id} · reversing course toward {to}."));
                    Ok(())
                }));
        }
    }

    /// §28.18. Trucks carry prisoners with one guard for each five points,
    /// to a depot or to where they leave the game.
    fn prisoner_jobs(&self, list: &mut List) {
        let ends: Vec<String> = match self.side {
            Side::Axis => vec!["A2802".into()],
            Side::Cw => ["Cairo", "Alexandria"].iter().flat_map(|p| crate::charts::charts().place(p).to_vec()).collect(),
        };
        let near = |h: &str| ends.iter().map(|e| crate::map::distance(h, e)).fold(f64::INFINITY, f64::min);
        for (h, &held) in self.v.prisoners.get(self.side).into_iter().flatten() {
            let watch: Vec<&Piece> = self.v.pieces.values().filter(|p| p.side == self.side && p.is_guard() && p.hex() == Some(h)).collect();
            let Some(guard) = watch.first().filter(|_| !self.v.marched.contains(h)) else { continue };
            let guard = guard.id.clone();
            let points = held.min(5. * watch.len() as f64);
            for t in self.me().trucks.iter().filter(|t| t.hex == *h && t.count != 0. && t.attached.is_none() && t.parked()
                && t.cargo.total() == 0. && !(t.moved.yes() && t.drive.num() == 0.))
            {
                let seats = crate::data::data().load(&t.class).toe_infantry;
                let fits = move |n: f64| (0..=n as u32).rev().map(f64::from).find(|&k| k + (k / 5.).ceil() <= (n * seats).floor()).unwrap_or(0.);
                let Some(way) = self.reach_draft(h, &t.class) else { continue };
                let mut stops: Vec<&String> = ends.iter().chain(self.me().dumps.keys().filter(|d| !ends.contains(d))).filter(|d| near(d) < near(h)).collect();
                stops.sort_by(|a, b| near(a).total_cmp(&near(b)));
                for to in stops {
                    let there = self.v.prisoners.get(self.side).and_then(|m| m.get(to)).copied().unwrap_or(0.);
                    let space = if ends.contains(to) { f64::INFINITY } else { 40. - there };
                    let n = points.min(fits(t.count)).min(space);
                    if n <= 0. {
                        continue;
                    }
                    let count = ((n + (n / 5.).ceil()) / seats).ceil();
                    let Some(leg) = crate::map::map().id(to).and_then(|i| way.leg(i)) else { continue };
                    let plan = Plot { count, kind: "empty".into(), ..Plot::default() };
                    let Some(q) = self.manual_quote(t, &plan, &leg) else { continue };
                    if t.cp + q.cp + 4. > crate::data::data().load(&t.class).cpa_convoy {
                        continue;
                    }
                    let (id, guard, from, to) = (t.id.clone(), guard.clone(), h.clone(), to.clone());
                    list.push(Offer::new(format!("prisoners-{}-{to}", t.id), format!("{h} → {to} · prisoners by truck"),
                        format!("{} prisoner points and {} guards · {} {} trucks · {} CP · {} fuel", num(n), num((n / 5.).ceil()), num(count), t.class, num(q.cp + 4.), num(q.cost)),
                        h, -1., "Prisoners", move |r| {
                            let hop = r.truck_hop(&id, &to, count, true)?.ok_or("The trucks cannot go there.")?;
                            let n = n.min(fits(hop.arrived));
                            if n > 0. {
                                r.host.effect(crate::ledger::Effect {
                                    hex: Some(to.clone()), cpa: Some(hop.cp.ceil()), ..crate::ledger::Effect::piece("haul-prisoners", &guard, n)
                                });
                            }
                            r.emit(format!("§28.18 · {} prisoner points go by truck from {from} to {to}.", num(n)));
                            Ok(())
                        }));
                    break;
                }
            }
        }
    }

    fn return_road(&self, list: &mut List) {
        if self.side != Side::Axis {
            return;
        }
        // Truck convoys load and unload in Nofilia, next to the hex where the
        // road leaves the map (8.85).
        for t in self.me().trucks.iter().filter(|t| t.hex == "A2703") {
            if !t.parked() || t.attached.is_some() || t.moved.yes() || t.cp != 0. || self.routing().blocks(&t.hex) {
                continue;
            }
            for (to, length) in [("Tripoli", 2.), ("Tunisia", 4.)] {
                let cost = length * t.count * data().load(&t.class).fuel_capacity;
                let draw = (cost - t.fuel - t.cargo.fuel).max(0.);
                if draw > self.stocked(&t.hex, Kind::Fuel) {
                    continue;
                }
                let id = t.id.clone();
                list.push(Offer::new(format!("west-{}-{to}", t.id), format!("{} · Nofilia → {to}", t.id),
                    format!("{} {} trucks · {} stages · {} fuel", num(t.count), t.class, num(length), num(cost)), &t.hex, -2.,
                    "Off-map road", move |r| {
                        r.draw_from("A2703", Kind::Fuel, draw)?;
                        let t = r.truck_mut(&id)?;
                        let burned = (cost - draw).min(t.fuel);
                        t.fuel -= burned;
                        t.cargo.paid(Kind::Fuel, cost - draw - burned);
                        let mut q = Transit::default();
                        q.to.set(to.into());
                        q.length.set(length);
                        q.left.set(length);
                        q.budget.set(cost);
                        q.elapsed.set(0.);
                        q.personnel.set(false);
                        t.transit.set(q);
                        t.moved.set(true);
                        r.advance_road(&id)?;
                        r.emit(format!("{id} · entered the off-map road to {to}."));
                        Ok(())
                    }));
            }
        }
    }

    fn park_size(&self, t: &Truck) -> f64 {
        if t.drive.num() != 0. {
            return t.count;
        }
        t.count.min(((self.stocked(&t.hex, Kind::Water) + t.cargo.water) / self.v.daily()).floor())
    }
    fn manual_group(&self, list: &mut List) {
        let net = self.routing();
        for t in &self.me().trucks {
            if t.attached.is_some() || !t.parked() || !on_map(&t.hex) || t.count == 0. || net.blocks(&t.hex) || map().cell(&t.hex).is_none() {
                continue;
            }
            let limit = data().load(&t.class).cpa_convoy - t.cp;
            if limit < 0.5 || t.moved.yes() && t.drive.num() == 0. {
                continue;
            }
            let h = &t.hex;
            let label = format!("{h} · {} · {} {}", t.id, num(t.count), t.class);
            if limit >= 1. && self.can_draw(h) {
                let (id, h) = (t.id.clone(), h.clone());
                list.push(Offer::new(format!("truck-well-{}", t.id), format!("{label} · draw water"),
                    "1 CP · draw at a local well for this park", &t.hex, -1., "Water", move |r| {
                        r.truck_mut(&id)?.cp += 1.;
                        r.draw(&h)
                    }));
            }
            let possible = self.park_size(t);
            let loaded = t.cargo.total() != 0.;
            if possible == 0. || loaded && possible < t.count {
                continue;
            }
            let plot = Plot { id: t.id.clone(), count: possible, kind: if loaded { "aboard" } else { "" }.into(), ..Plot::default() };
            list.push(Offer::new(format!("plot-{}", t.id), format!("{label} · plan route"),
                format!("{} CP left · select trucks, load, waypoints and destination", num(limit)), h, -1., "Manual routes", move |r| {
                    r.mine().plot.set(plot);
                    Ok(())
                }));
        }
    }
    fn planning(&self, p: &Plot, list: &mut List) {
        list.push(Offer::new("cancel-route", "Back to truck transport", "Discard this route without spending CP or supplies.", "", -1.,
            "Manual routes", |r| {
                r.mine().plot.clear();
                Ok(())
            }));
        let Ok(t) = self.truck(&p.id) else { return };
        if t.attached.is_some() || t.transit.is_some() {
            return;
        }
        let light = t.class == "light";
        let h = t.hex.as_str();
        let Some(leg) = self.plotted_leg(h, light, &p.path, false) else { return };
        if self.routing().blocks(h) {
            return;
        }
        let m = map();
        let row = data().load(&t.class);
        let badge = format!("{} · {} {} from {h}", t.id, num(p.count), t.class);
        let trucks = self.park_size(t);
        let adjust = |list: &mut List, count: bool, current: f64, max: f64, what: &str| {
            let steps = numbers([1., max, current - 1., current + 1., current - 10., current + 10., current - 100., current + 100., (current / 2.).floor()]);
            for n in steps.into_iter().filter(|&n| n > 0. && n <= max && n != current) {
                let key = if count { "count" } else { "amount" };
                list.push(Offer::new(format!("set-{key}-{}", num(n)), format!("Use {} {what}", num(n)),
                    format!("{badge} · {} selected", num(current)), h, -1., "Quantity", plot_change(move |p| {
                        if count {
                            p.count = n;
                            p.amount = 0.;
                        } else {
                            p.amount = n;
                        }
                    })));
            }
        };
        if p.kind.is_empty() {
            for k in std::iter::once(None).chain(KINDS.map(Some)) {
                let n = k.map_or(0., |k| self.reserve(h, k).min(p.count * row.get(k)));
                if n == 0. && k.is_some() {
                    continue;
                }
                let name = k.map_or("empty", Kind::name);
                list.push(Offer::new(format!("cargo-{name}"), k.map_or("Move empty".into(), |k| format!("Carry {k}")),
                    format!("{badge}{}", if n != 0. { format!(" · up to {} points", num(n)) } else { String::new() }), h, -1., "Cargo",
                    plot_change(move |p| p.kind = name.into())));
            }
            adjust(list, true, p.count, trucks, "trucks");
            return;
        }
        let (loaded, empty) = (p.kind == "aboard", p.kind == "empty");
        let word = if loaded { parts(&t.cargo) } else if empty { "empty".into() } else {
            format!("{} {}", if p.amount != 0. { num(p.amount) } else { "up to capacity".into() }, p.kind)
        };
        let post = |list: &mut List, q: crate::routes::Quote, direct: bool| {
            let what = q.kind.map_or(word.clone(), |k| format!("{} {k}", num(q.n)));
            let to = q.to.clone();
            let id = t.id.clone();
            let load = if empty { "" } else if p.keep { " · retain load" } else { " · unload" };
            list.push(Offer::new(if direct { format!("send-{to}") } else { "dispatch-route".into() },
                format!("{}{to} · {what}", if direct { "To " } else { "Dispatch to " }),
                format!("{badge} · {} CP · {} fuel · {} water{load}", num(q.cp), num(q.cost), num(q.water)), &to, -1., "Dispatch",
                move |r| r.send_manual(&id, &q).map(drop)));
        };
        if p.listing {
            list.push(Offer::new("back-route", "Back to route settings", format!("{badge} · {word}"), "", -1., "Manual routes",
                plot_change(|p| p.listing = false)));
            for a in self.routing().reach(h, light).legs() {
                if m.terrain(&a.hex) != Some("sea") && let Some(q) = self.manual_quote(t, p, &a) {
                    post(list, q, true);
                }
            }
            return;
        }
        let at = leg.hex.clone();
        if p.path.is_empty() {
            list.push(Offer::new("direct-route", "Choose any reachable hex", format!("{badge} · {word} · use a least-CP route"), "", -1.,
                "Manual routes", plot_change(|p| p.listing = true)));
        } else {
            if let Some(q) = self.manual_quote(t, p, &leg).filter(|_| m.terrain(&at) != Some("sea")) {
                post(list, q, false);
            }
            list.push(Offer::new("undo-step", "Remove last waypoint", format!("{at} · {} movement CP · {word}", num(leg.cp)), &at, -1.,
                "Waypoints", plot_change(|p| {
                    p.path.pop();
                })));
        }
        if !empty {
            list.push(Offer::new("retain-load", if p.keep { "Unload at arrival" } else { "Keep cargo on board" },
                format!("{word} · {}", if p.keep { "unloading costs 2 CP" } else { "no unloading cost" }), "", -1., "Cargo",
                plot_change(|p| p.keep = !p.keep)));
        }
        let kept = Plot { keep: true, ..p.clone() };
        for e in m.cell(&at).map_or(&[][..], |c| &c.adj) {
            let to = &m.ids[e.to];
            if to == h || p.path.contains(to) {
                continue;
            }
            let mut path = p.path.clone();
            path.push(to.clone());
            let Some(next) = self.plotted_leg(h, light, &path, false) else { continue };
            if self.manual_quote(t, &kept, &next).is_none() {
                continue;
            }
            let step = to.clone();
            list.push(Offer::new(format!("step-{to}"), format!("{at} → {to} · add waypoint"),
                format!("{} movement CP · {} breakdown points · {word}", num(next.cp), num(next.bp)), to, -1., "Waypoints",
                plot_change(move |p| p.path.push(step))));
        }
        if !loaded {
            list.push(Offer::new("change-cargo", "Change load", format!("{badge} · {word}"), "", -1., "Cargo", plot_change(|p| {
                p.kind = String::new();
                p.keep = false;
                p.amount = 0.;
            })));
            adjust(list, true, p.count, trucks, "trucks");
            if let Some(k) = Kind::parse(&p.kind) {
                let max = (p.count * row.get(k)).min(self.reserve(h, k));
                adjust(list, false, if p.amount != 0. { p.amount } else { max }, max, k.name());
                if p.amount != 0. {
                    list.push(Offer::new("auto-load", "Fill available capacity", "Allow for destination room and running costs.", "", -1.,
                        "Quantity", plot_change(|p| p.amount = 0.)));
                }
            }
        }
    }

    // Rank proposed water loads, never change what can be sent. Estimate the
    // next issue with today's weather, stack order and accessible stock. No
    // speculative draws, enemy information, future losses or dice rolls.
    fn water_relief(&self, h: &str, pieces: &[&Piece], delivery: f64) -> (f64, f64) {
        let s = self.me();
        if !pieces.iter().any(|p| p.kind == "combat" && s.units.get(&p.id).is_some_and(|u| u.thirsty())) {
            return (0., 0.);
        }
        let held = self.balance(&self.office(h), Kind::Water);
        if !held.is_finite() {
            return (0., 0.);
        }
        let stack: Vec<_> = pieces.iter().copied().filter(|p| !p.is_guard() && !self.carried(p)).collect();
        let daily = self.v.daily();
        let infantry = stack.iter().filter(|p| p.face.infantry).count() as f64;
        let trucks = self.first_line_cargo(h);
        let stock = self.stocked(h, Kind::Ammo) + trucks.iter().map(|&i| s.trucks[i].cargo.ammo).sum::<f64>();
        let petrol_stock = self.stocked(h, Kind::Fuel) + trucks.iter().map(|&i| s.trucks[i].cargo.fuel).sum::<f64>();
        let estimate = |mut water: f64| {
            // As in hydrate(), pay the foot component first, then entire
            // engine bills in order. HQs and wet units also consume water.
            let mut paid = infantry.min((water / daily).floor());
            water -= paid * daily;
            let (mut ammo, mut fuel) = (stock, petrol_stock);
            let (mut units, mut points) = (0., 0.);
            for &p in &stack {
                let mut need = self.water_need(p);
                if p.face.infantry {
                    if paid == 0. {
                        continue;
                    }
                    paid -= 1.;
                    need -= 1.;
                }
                if water < need * daily {
                    continue;
                }
                water -= need * daily;
                let Some(u) = s.units.get(&p.id) else { continue };
                if !u.thirsty() || p.kind != "combat" || p.toe < 1. || p.face.shot <= 0.
                    || s.trucks.iter().any(|t| t.guns.is(&p.id) && t.hex == h) {
                    continue;
                }
                // Cover a fresh movement block and one close-assault point.
                // Count shared first-line fuel only once. Each unit's
                // internal tank is available to that unit alone.
                let petrol = (p.face.fuel_rate - u.fuel).max(0.);
                let rounds = (p.face.shot - u.ammo).max(0.);
                if fuel < petrol || ammo < rounds {
                    continue;
                }
                fuel -= petrol;
                ammo -= rounds;
                units += 1.;
                points += p.toe.min((u.ammo / p.face.shot).floor().max(1.));
            }
            (units, points)
        };
        let before = estimate(held);
        let after = estimate(held + delivery);
        (after.0 - before.0, (after.1 - before.1).max(0.))
    }

    // At contact an empty defence can surrender before the next issue.
    // Require enough water for the next issue first, including any staged
    // delivery. Only the opposing combat positions come from the other side.
    fn front_ammo(&self, h: &str, pieces: &[&Piece], delivery: f64) -> bool {
        let army = self.me();
        let mut armed_by_delivery = false;
        let mut need = 0.;
        for &p in pieces {
            if p.is_guard() || self.carried(p) { continue; }
            need += self.water_need(p);
            if p.kind != "combat" || p.toe <= 0. { continue; }
            if !army.units.get(&p.id).is_some_and(|u| u.ammo == 0.) { return false; }
            armed_by_delivery |= p.face.shot > 0. && delivery >= p.face.shot;
        }
        if !armed_by_delivery { return false; }
        let office = self.office(h);
        self.balance(&office, Kind::Ammo) == 0.
            && self.balance(&office, Kind::Water) >= need * self.v.daily()
            && self.v.side(self.side.other()).any(|p| p.kind == "combat" && distance(h, p.at()) == 1.)
    }

    fn convoy_jobs(&self, list: &mut List) {
        let s = self.me();
        let groups = self.stacks();
        let net = self.routing();
        let m = map();
        let stops: Vec<String> = unique(groups.keys().chain(s.dumps.keys()).cloned()).into_iter()
            .filter(|h| on_map(h) && !net.blocks(h)).collect();
        let none = vec![];
        let at = |h: &str| groups.get(h).unwrap_or(&none).as_slice();
        let mut plans: HashMap<String, (Stock, Stock)> = stops.iter().map(|h| (h.clone(), self.demand(at(h), h))).collect();
        let mut jobs = vec![];
        for t in &s.trucks {
            if t.attached.is_some() || !t.parked() || t.moved.yes() || !self.can_load_convoy(t) || t.count == 0. {
                continue;
            }
            let from = &t.hex;
            if !on_map(from) {
                for k in KINDS {
                    let Some(job) = self.road_quote(t, &data().places["Nofilia"], t.count, Some(k)) else { continue };
                    let id = t.id.clone();
                    let hold = if job.keep { " · stays aboard unless a dump is ready" } else { "" };
                    let haul = Haul {
                        from: job.from.clone(), to: job.to.clone(), park: id.clone(), class: t.class.clone(),
                        kind: k.to_string(), count: job.count, amount: job.n, stages: job.stages,
                        fuel: job.cost, extra: job.extra, keep: job.keep, dump: self.has_dump(&job.to),
                    };
                    let mut offer = Offer::new(format!("road-{}-{k}", t.id), format!("{from} → Nofilia · {} {k}", num(job.n)),
                        format!("{} {} trucks · load now, travel {} stages · {} fuel{hold}", num(job.count), t.class, num(job.stages), num(job.cost)),
                        from, if job.keep { -2. } else { -1. }, "Off-map road", move |r| r.dispatch(&id, &job).map(drop));
                    offer.haul = Some(Box::new(haul));
                    list.push(offer);
                }
                continue;
            }
            if net.blocks(from) {
                continue;
            }
            if !plans.contains_key(from) {
                let plan = self.demand(at(from), from);
                plans.insert(from.clone(), plan);
            }
            let outgoing = &plans[from].1;
            if outgoing.water + t.cargo.water < self.v.daily() {
                continue;
            }
            let reach = net.reach(from, t.class == "light");
            let mut empty = vec![];
            for to in &stops {
                if to == from {
                    continue;
                }
                let Some(leg) = m.id(to).and_then(|i| reach.leg(i)) else { continue };
                if s.dumps.contains_key(to) && let Some(job) = self.shipment(t, to, &leg, None, 0., outgoing) {
                    empty.push(job);
                }
                let wants = &plans[to].0;
                for (k, weight) in [(Kind::Ammo, 4.), (Kind::Fuel, 3.), (Kind::Stores, 6.), (Kind::Water, 8.)] {
                    let want = wants.get(k);
                    if want == 0. {
                        continue;
                    }
                    let Some(job) = self.shipment(t, to, &leg, Some(k), want, outgoing) else { continue };
                    let priority = weight + (job.n / want).min(1.) - job.cp / 100.;
                    jobs.push((t, k, job, priority));
                }
            }
            empty.sort_by(|a, b| a.cp.total_cmp(&b.cp));
            empty.truncate(3);
            for job in empty {
                let id = t.id.clone();
                list.push(Offer::new(format!("empty-{}-{}", t.id, job.to), format!("{from} → {} · reposition", job.to),
                    format!("{} {} trucks · {} CP · {} fuel", num(job.count), t.class, num(job.cp), num(job.cost)), from, -2., "Truck parks",
                    move |r| r.dispatch(&id, &job).map(drop)));
            }
        }
        jobs.sort_by(|a, b| b.3.total_cmp(&a.3));
        let mut covered: HashMap<(String, Kind), u32> = HashMap::new();
        for (t, k, job, priority) in jobs {
            let n = covered.entry((job.to.clone(), k)).or_default();
            if *n >= 2 {
                continue;
            }
            *n += 1;
            let id = t.id.clone();
            let to = job.to.clone();
            let own = t.cargo.water.min(job.water);
            let aboard = if own > 0. { format!(" ({} on board)", num(own)) } else { String::new() };
            // Apply the relief tier only after retaining the original manual
            // offers. It sits above routine work (<9) and below auto-convoy (20).
            let (units, points) = if k == Kind::Water { self.water_relief(&to, at(&to), job.n) } else { (0., 0.) };
            let (priority, relief) = if units > 0. {
                let ease = 1. / (1. + job.cp + job.leg.bp / 1000.);
                let score = 10. + units.min(99.) / 10. + points.min(999.) / 10000. + ease / 11000.;
                (score, format!(" · estimated relief for {} dry combat unit{} · {} breakdown points",
                    num(units), plural(units), num(job.leg.bp)))
            } else {
                (priority, String::new())
            };
            // Keep the original two offers per destination and commodity.
            // Ordinary stores top out at 7, water starts above 7.5. A first
            // delivery removes this priority when the bulk order recomputes.
            let priority = if k == Kind::Ammo && self.front_ammo(&to, at(&to), job.n) {
                7. + priority / 10.
            } else { priority };
            list.push(Offer::new(format!("run-{}-{to}-{k}", t.id), format!("{} → {to} · {} {k}", job.from, num(job.n)),
                format!("{} {} truck{} · {} CP · {} fuel · {} water{aboard}{relief}", num(job.count), t.class, plural(job.count), num(job.cp), num(job.cost), num(job.water)),
                &to, priority, "Truck deliveries", move |r| r.dispatch(&id, &job).map(drop)));
        }
    }

    fn site_open(&self, h: &str) -> bool {
        !self.v.projects.contains_key(h) && self.host.works_allowed(h, self.side) != Ok(Some(false))
    }
    fn construction_jobs(&self, h: &str, pieces: &[&Piece], list: &mut List) {
        // The chart: not in an enemy zone of control, nor where a
        // fortification is under way (24.46).
        if self.has_dump(h) || self.v.rain(h) || self.v.sand(h) || !self.site_open(h) {
            return;
        }
        // §24.17. A builder able to place a dummy need not be the first
        // one able to pay for the real dump in the same stack.
        let builder = |cost: f64| {
            pieces.iter().copied().find(|p| p.toe >= 1. && self.builder_free(p) && self.left(p) >= cost)
        };
        let Some(p) = builder(2.) else { return };
        let s = self.me();
        let here = |t: &Truck| t.hex == h && t.parked();
        let stores = self.held(h, Kind::Stores) + s.trucks.iter().filter(|t| here(t)).fold(0., |n, t| n + t.cargo.stores);
        if let Some(p) = builder(3.).filter(|_| stores >= 10.) {
            let (id, at) = (p.id.clone(), h.to_owned());
            list.push(Offer::new(format!("depot-{h}"), format!("{h} · construct supply dump"),
                format!("{} · 3 CP and 10 stores · §24.17", p.name), h, -1., "Construction", move |r| {
                    let mut need = 10.;
                    let s = r.mine();
                    if let Some(d) = s.dumps.get_mut(&at) {
                        need -= d.paid(Kind::Stores, need);
                    }
                    for t in s.trucks.iter_mut().filter(|t| t.hex == at && t.parked()) {
                        need -= t.cargo.paid(Kind::Stores, need);
                    }
                    r.assign_builder(&id);
                    r.spend(&id, 3.)?;
                    let s = r.mine();
                    s.stock(&at, &Stock::default());
                    if let Some(l) = s.loose.get_mut() {
                        l.shift_remove(&at);
                    }
                    s.dummies.retain(|x| *x != at);
                    r.emit(format!("{at} · supply dump ready for convoy loading."));
                    Ok(())
                }));
        }
        // The chart: dummies at most half the real dumps in play.
        let real = s.dumps.keys().filter(|x| self.has_dump(x)).count();
        if 2 * (s.dummies.len() + 1) <= real && !s.dummies.iter().any(|x| x == h) && s.dumps.get(h).is_none_or(|d| d.total() == 0.) {
            let (id, at) = (p.id.clone(), h.to_owned());
            list.push(Offer::new(format!("dummy-{h}"), format!("{h} · build dummy dump"), format!("{} · 2 CP · no stores", p.name), h, -4.,
                "Construction", move |r| {
                    r.assign_builder(&id);
                    r.spend(&id, 2.)?;
                    r.mine().dummies.push(at.clone());
                    r.emit(format!("{at} · construction completed."));
                    Ok(())
                }));
        }
    }

    /// Blowing a dump (§54.14): in any segment, or by a unit about to
    /// retreat, which spends one third of its CPA only and then leaves.
    pub fn demolition(&self, h: &str, pieces: &[&Piece], retreating: bool, list: &mut List) -> Res<()> {
        let s = self.me();
        let Some(d) = s.dumps.get(h) else { return Ok(()) };
        let sum = d.total();
        if !self.has_dump(h) || s.blown.contains_key(h) || sum == 0. {
            return Ok(());
        }
        // Each declared third is rounded up, with the final charge capped
        // at the basic allowance. Keep the usual highest-CPA payer for each
        // order it can afford, then fall back to another eligible unit.
        let mut payers: [Option<(&Piece, f64)>; 3] = [None; 3];
        for &p in pieces.iter().filter(|p| p.toe != 0. && p.face.cpa > 0.) {
            let kind = p.unit_type.to_lowercase();
            if kind.contains("artillery") || anti(&kind, "tank") || anti(&kind, "air") {
                continue;
            }
            let third = (p.face.cpa / 3.).ceil();
            let left = self.left(p);
            for (i, payer) in payers.iter_mut().enumerate().take(if retreating { 1 } else { 3 }) {
                let cp = (third * (i + 1) as f64).min(p.face.cpa);
                if cp > left {
                    break;
                }
                if payer.is_none_or(|(b, _)| p.face.cpa > b.face.cpa) && (!retreating || self.host.raid_allowed(&p.id, cp)?) {
                    *payer = Some((p, cp));
                }
            }
        }
        if payers[0].is_none() {
            return Ok(());
        }
        let stacking = pieces.iter().fold(0., |n, p| n + match p.equivalent.as_str() {
            "division" => 5.,
            "brigade" => 2.,
            "battalion" => 1.,
            _ => 0.,
        });
        let flag = |b: bool| f64::from(u8::from(b));
        let just = s.captured.get(h).is_some_and(|x| *x == self.status());
        let far = !just && self.routing().remote_dump(h, self.enemy_hexes());
        let size = if map().city(h) { -2. } else if sum <= 500. { 1. } else if sum >= 4000. { -1. } else { 0. };
        let base = flag(pieces.iter().any(|p| p.equivalent == "division" && !p.shell)) - flag(stacking <= 1.) + size + flag(just) - flag(far);
        for (i, payer) in payers.into_iter().enumerate() {
            let Some((p, cp)) = payer else { continue };
            let thirds = (i + 1) as f64;
            let shift = base + i as f64;
            let (id, at) = (p.id.clone(), h.to_owned());
            list.push(Offer::new(format!("blow-{h}-{}", num(thirds)), format!("{h} · demolish dump"),
                format!("{} · {} CP · d6 {}{}", p.name, num(cp), if shift >= 0. { "+" } else { "" }, num(shift)), h, -5., "Demolition",
                move |r| {
                    r.spend(&id, cp)?;
                    if retreating {
                        r.effect("must-leave", &id, 1.);
                    }
                    r.mine().blown.insert(at.clone(), true);
                    let d = r.roll()? + shift;
                    let pct = if d < -1. { 0. } else if d > 7. { 100. } else { data().demolition[&(d as i64)] };
                    let side = r.side;
                    let lost = r.damage(side, &at, pct, f64::ceil)?;
                    r.emit(format!("{at} · demolition destroyed {}% ({} points).", num(pct), num(lost)));
                    Ok(())
                }));
        }
        Ok(())
    }

    fn water_jobs(&self, h: &str, pieces: &[&Piece], list: &mut List) {
        let s = self.me();
        let wet = map().settlement(h).unwrap_or("undefined");
        let need = pieces.iter().fold(0., |n, p| n + self.water_need(p) * self.v.daily());
        let have = self.balance(&self.office(h), Kind::Water);
        if self.can_draw(h) && have < self.capacity(h, Kind::Water) {
            let at = h.to_owned();
            list.push(Offer::new(format!("draw-{h}"), format!("{h} · draw water"),
                format!("Free during organisation · {wet} well · {} needed", num(need)), h, if need > have { 9. } else { -1. }, "Water",
                move |r| r.draw(&at)));
        }
        let worker = pieces.iter().find(|p| self.cp_used(p) < p.face.cpa);
        if let Some(worker) = worker.filter(|_| !self.water_source(h) && matches!(wet, "bir" | "village")) {
            let at = h.to_owned();
            if self.known_poison(h) {
                if let Some(p) = pieces.iter().find(|p| self.left(p) >= 5.) {
                    let id = p.id.clone();
                    list.push(Offer::new(format!("sweeten-{h}"), format!("{h} · sweeten well"),
                        format!("{} · 5 CP · succeeds on 1–3", p.name), h, 2., "Water", move |r| {
                            r.spend(&id, 5.)?;
                            let die = r.roll()?;
                            if die <= 3. {
                                let w = &mut r.ledger.wells[&at];
                                w.poisoned.set(false);
                                w.secret_poison.clear();
                                w.last.clear();
                            }
                            r.emit(format!("{at} · sweetening roll {}{}", num(die), if die <= 3. { " cleared the well." } else { " failed." }));
                            Ok(())
                        }));
                }
            } else if !self.ledger.wells.get(h).is_some_and(|w| w.tried.is(&self.status())) {
                let id = worker.id.clone();
                list.push(Offer::new(format!("poison-{h}"), format!("{h} · poison well"), format!("{} · 1 CP · succeeds on 1", worker.name),
                    h, -5., "Water", move |r| {
                        r.ledger.wells.entry(at.clone()).or_default();
                        r.spend(&id, 1.)?;
                        let now = r.status();
                        r.ledger.wells[&at].tried.set(now);
                        let success = r.roll()? == 1.;
                        let side = r.side;
                        let w = &mut r.ledger.wells[&at];
                        if success && !w.poisoned.yes() {
                            w.poisoned.set(true);
                            w.secret_poison.set(side);
                        }
                        r.emit(format!("{at} · well operation completed."));
                        Ok(())
                    }));
            }
        }
        if s.pipe.contains_key(h) || s.pipeline.contains_key(h) || s.pipe_built.is(&self.status())
            || self.v.rain(h) || self.v.sand(h) || !self.site_open(h) || !self.pipe_site_free(h) {
            return;
        }
        let Some(builder) = pieces.iter().find(|p| p.face.engineer && self.builder_free(p) && self.cp_used(p) == 0.
            && if p.kind == "hq" { p.side == Side::Cw } else { p.equivalent == "battalion" && p.toe > 0. }
        ) else { return };
        let repair = s.rail_pipe_cuts.at(h).is_some();
        let water = if self.v.hot() { 10. } else { 0. };
        if self.stocked(h, Kind::Stores) >= 10. && self.stocked(h, Kind::Water) >= water && self.can_pipe(h, repair) {
            let (id, at) = (builder.id.clone(), h.to_owned());
            list.push(Offer::new(format!("pipe-{h}"), format!("{h}{}", if repair { " · repair rail pipeline" } else { " · extend pipeline" }),
                format!("10 stores{} · keep the engineer here for one full stage", if water != 0. { ", 10 water" } else { "" }), h, 4., "Water", move |r| {
                    r.draw_from(&at, Kind::Stores, 10.)?;
                    r.draw_from(&at, Kind::Water, water)?;
                    r.start_pipe(&at, &id, repair)
                }));
        }
    }

    /// Which source the units of a hex spend first (§49.16, §50.15).
    fn source_jobs(&self, h: &str, pieces: &[&Piece], list: &mut List) {
        let s = self.me();
        if ![Kind::Ammo, Kind::Fuel].into_iter().any(|k| self.stocked(h, k) > 0.) {
            return;
        }
        let ids: Vec<String> = pieces.iter().map(|p| p.id.clone()).filter(|id| s.units.contains_key(id)).collect();
        let own = ids.iter().any(|id| s.units[id].own_first.yes());
        let at = h.to_owned();
        let title = if own { "use the local stocks first" } else { "use carried supplies first" };
        let detail = if own { "Fuel and ammunition · before what units and their trucks carry" } else { "Fuel and ammunition · before the local stocks" };
        list.push(Offer::new(format!("source-{h}"), format!("{h} · {title}"), detail, h, -4., "Distribution", move |r| {
            for id in &ids {
                r.unit_mut(id)?.own_first.set(!own);
            }
            r.emit(format!("{at} · units {title}."));
            Ok(())
        }));
    }

    fn refill_jobs(&self, h: &str, pieces: &[&Piece], list: &mut List) {
        let s = self.me();
        for k in [Kind::Ammo, Kind::Fuel] {
            let mut trucks = if k == Kind::Ammo { self.first_line_cargo(h) } else { vec![] };
            for (i, t) in s.trucks.iter().enumerate() {
                if t.staged.yes() && t.parked() && t.hex == h && (k != Kind::Ammo || t.attached.is_none()) {
                    trucks.push(i);
                }
            }
            let mut n = self.stocked(h, k) + trucks.iter().fold(0., |n, &i| n + s.trucks[i].cargo.get(k));
            let mut fills = vec![];
            let mut qty = 0.;
            if n == 0. {
                continue;
            }
            for p in pieces {
                let Some(u) = s.units.get(&p.id) else { continue };
                let full = if k == Kind::Fuel { p.fuel_issue() } else { p.face.full_shot };
                let amount = n.min((full - u.get(k)).max(0.));
                if amount != 0. {
                    fills.push((p.id.clone(), amount));
                    qty += amount;
                    n -= amount;
                }
            }
            if qty == 0. {
                continue;
            }
            let at = h.to_owned();
            list.push(Offer::new(format!("fill-{k}-{h}"), format!("{h} · issue {} {k}", num(qty)),
                format!("{} units · from local stocks", fills.len()), h, 1., "Distribution", move |r| {
                    let mut left = qty;
                    for &i in &trucks {
                        left -= r.mine().trucks[i].cargo.paid(k, left);
                    }
                    r.draw_from(&at, k, left)?;
                    for (id, n) in &fills {
                        *r.unit_mut(id)?.slot(k) += n;
                    }
                    r.emit(format!("{at} · issued {} {k}.", num(qty)));
                    Ok(())
                }));
        }
    }

    /// The formations over a unit that stand in its hex.
    fn above(&self, p: &Piece) -> Vec<String> {
        let over = |p: &Piece| p.attached_to.as_ref().or(p.parent.as_ref()).and_then(|id| self.v.piece(id));
        let mut out: Vec<String> = Vec::new();
        let mut next = over(p);
        while let Some(q) = next.filter(|q| q.hex().is_some() && q.hex() == p.hex() && q.side == p.side && !out.contains(&q.id)) {
            out.push(q.id.clone());
            next = over(q);
        }
        out
    }

    /// Truck points of this class that the other units of the formation in the
    /// hex leave empty: points are assigned one by one, not by whole battalions
    /// (§8.95, §54.2).
    fn spare_seats(&self, above: &[String], h: &str, class: &str) -> f64 {
        self.me().trucks.iter().filter(|t| t.hex == h && t.class == class).filter_map(|t| {
            let q = t.rider.get().and_then(|id| self.v.piece(id))?;
            self.above(q).iter().any(|id| above.contains(id)).then(|| t.count - q.toe / lift(q, class))
        }).sum::<f64>().max(0.)
    }

    fn mount_jobs(&self, h: &str, pieces: &[&Piece], list: &mut List) {
        let s = self.me();
        let trucks: Vec<&Truck> = s.trucks.iter()
            .filter(|t| t.hex == h && t.parked() && !t.moved.yes() && t.rider.is_none() && t.cargo.total() == 0.).collect();
        for p in pieces {
            let name = p.name.to_lowercase();
            if p.carriable.is_empty() || p.toe == 0. || name.contains("meharisti") || name.contains("camel") {
                continue;
            }
            if let Some(t) = s.carrier(&p.id) {
                // §§8.92, 8.97, 53.23. A rider may give up its lift in this
                // window whether split() kept the original truck ID or not.
                // The rider's dismount order below still prevents remount loops.
                if p.cohesion.level > -5. {
                    let id = t.id.clone();
                    list.push(Offer::new(format!("dismount-{}", p.id), format!("{h} · dismount {}", p.name),
                        format!("{} {} trucks return to the first line", num(t.count), t.class), h, -2., "Motorisation",
                        move |r| r.dismount(&id, "ordered")));
                }
                continue;
            }
            if p.motorised != 0. || s.did(&format!("dismount-{}", p.id)) {
                continue;
            }
            // The trucks of a formation belong to its highest headquarters (8.96).
            let above = self.above(p);
            for t in &trucks {
                if t.attached.as_ref().is_some_and(|a| *a != p.id && !above.contains(a)) {
                    continue;
                }
                let row = data().load(&t.class);
                let n = (p.toe / lift(p, &t.class) - self.spare_seats(&above, h, &t.class) - 1e-9).ceil().max(1.);
                let allowance = if p.carriable == "gun" { row.cpa_guns } else { row.cpa_infantry };
                if allowance == 0. || n > t.count {
                    continue;
                }
                let (id, unit, name, toe) = (t.id.clone(), p.id.clone(), p.name.clone(), p.toe);
                list.push(Offer::new(format!("mount-{}-{}", p.id, t.id), format!("{h} · motorise {}", p.name),
                    format!("{} {} trucks from {} · {} TOE · {} CPA", num(n), t.class, t.id, num(toe), num(allowance)), h, -1., "Motorisation",
                    move |r| {
                        let m = r.split(&id, n)?;
                        let t = r.truck_mut(&m)?;
                        t.attached = Some(unit.clone());
                        t.rider.set(unit.clone());
                        let note = format!("{name} · {} {} trucks assigned · {} motorisation points.", num(t.count), t.class, num(toe));
                        r.unit_mut(&unit)?.carrier.set(m);
                        r.host.effect(crate::ledger::Effect { cpa: Some(allowance), ..crate::ledger::Effect::piece("motorise", &unit, toe) });
                        r.emit(note);
                        Ok(())
                    }));
            }
        }
    }

    fn transfer_jobs(&self, h: &str, pieces: &[&Piece], list: &mut List) {
        let s = self.me();
        let charge = data().siphon_cp;
        let salvage = self.salvage_fuel(h);
        let tank = |p: &Piece| s.units.get(&p.id).map_or(0., |u| u.fuel);
        let ready: Vec<&&Piece> = pieces.iter().filter(|p| self.left(p) >= charge).collect();
        for receiver in &ready {
            let room = receiver.fuel_issue() - tank(receiver);
            if room <= 0. {
                continue;
            }
            let donors: Vec<&&&Piece> = ready.iter().filter(|p| p.id != receiver.id && tank(p) > 0.).collect();
            if donors.is_empty() && salvage.is_empty() {
                continue;
            }
            let Some(open) = s.transfer.get() else {
                let ask = Transfer { hex: h.into(), unit: receiver.id.clone(), ..Transfer::default() };
                list.push(Offer::new(format!("request-{}", receiver.id), format!("{h} · fuel for {}", receiver.name),
                    format!("Emergency transfer · space for {} · {} CP for both units", num(room), num(charge)), h, -2., "Fuel transfer",
                    move |r| {
                        r.mine().transfer.set(ask);
                        Ok(())
                    }));
                continue;
            };
            if open.unit != receiver.id {
                continue;
            }
            for x in &salvage {
                let n = room.min(x.fuel);
                let (owner, source, label) = (x.owner, x.tank, x.label.clone());
                let (at, to, name) = (h.to_owned(), receiver.id.clone(), receiver.name.clone());
                list.push(Offer::new(format!("recover-fuel-{}", x.id), format!("{h} · siphon {} fuel", num(n)),
                    format!("{} → {} · {} CP · §49.17", x.label, receiver.name, num(charge)), h, -1., "Fuel transfer", move |r| {
                        r.unit_mut(&to)?.fuel += n;
                        r.spend(&to, charge)?;
                        r.siphon(owner, source, n, charge);
                        r.mine().transfer.clear();
                        r.emit(format!("{at} · {name} recovered {} fuel from {label}.", num(n)));
                        Ok(())
                    }));
            }
            for donor in donors {
                let have = tank(donor);
                let max = room.min(have);
                for n in numbers([max, (max / 2.).floor(), receiver.face.fuel_rate.min(max), 1.]).into_iter().filter(|&n| n > 0.) {
                    let (at, from, to) = (h.to_owned(), donor.id.clone(), receiver.id.clone());
                    let (giver, taker) = (donor.name.clone(), receiver.name.clone());
                    list.push(Offer::new(format!("siphon-{}-{}", donor.id, num(n)), format!("{} → {}", donor.name, receiver.name),
                        format!("{} fuel of {} available · {} CP each · {h}", num(n), num(have), num(charge)), h, -1., "Fuel transfer",
                        move |r| {
                            r.unit_mut(&from)?.fuel -= n;
                            r.unit_mut(&to)?.fuel += n;
                            r.spend(&from, charge)?;
                            r.spend(&to, charge)?;
                            r.mine().transfer.clear();
                            r.emit(format!("{at} · {giver} transferred {} fuel to {taker} · {} CP each.", num(n), num(charge)));
                            Ok(())
                        }));
                }
            }
        }
    }

    fn truck_jobs(&self, bulk: bool, groups: &Dict<Vec<&Piece>>, list: &mut List) {
        let s = self.me();
        for t in &s.trucks {
            if !t.parked() || t.moved.yes() {
                continue;
            }
            let h = &t.hex;
            let label = format!("{h} · {} {}", num(t.count), t.class);
            let row = data().load(&t.class);
            let fuel = (t.count * row.fuel_capacity - t.fuel).min(self.stocked(h, Kind::Fuel));
            let me = || (t.id.clone(), t.hex.clone());
            if fuel > 0. {
                let (id, h) = me();
                list.push(Offer::new(format!("fuel-{id}"), format!("{label} trucks"), format!("Refuel with {} points · {id}", num(fuel)),
                    &t.hex, -1., "Truck parks", move |r| {
                        r.draw_from(&h, Kind::Fuel, fuel)?;
                        r.truck_mut(&id)?.fuel += fuel;
                        r.emit(format!("{h} · refuelled {id}."));
                        Ok(())
                    }));
            }
            if t.rider.is_some() {
                continue;
            }
            let parent = t.attached.as_ref().and_then(|a| self.v.piece(a));
            if let Some(p) = parent.filter(|p| p.cohesion.level > -5.
                && !s.did(&format!("attach-{}", t.id)) && !s.did(&format!("attach-{}-{}", t.id, p.id))) {
                let (id, h) = me();
                list.push(Offer::new(format!("detach-{id}"), format!("{label} trucks"), format!("Detach from {} · {id}", p.name), &t.hex, -2.,
                    "First line", move |r| {
                        r.truck_mut(&id)?.attached = None;
                        r.emit(format!("{h} · {id} released for convoy service."));
                        Ok(())
                    }));
            }
            // §35.15. Trucks of a ground support unit carry its supplies.
            for p in self.v.pieces.values().filter(|p| bulk && p.kind == "ground-support" && p.side == self.side && p.hex() == Some(h)) {
                if t.attached.is_some() || s.did(&format!("detach-{}", t.id)) {
                    break;
                }
                let (id, h) = me();
                let (unit, name) = (p.id.clone(), p.name.clone());
                list.push(Offer::new(format!("attach-{id}-{unit}"), format!("{label} trucks"), format!("Assign to {} · {id} · §35.15", p.name), &t.hex, -12.,
                    "First line", move |r| {
                        r.truck_mut(&id)?.attached = Some(unit);
                        r.emit(format!("{h} · {id} assigned to {name} (§35.15)."));
                        Ok(())
                    }));
            }
            if t.attached.is_none() && !s.did(&format!("detach-{}", t.id)) && let Some(stack) = groups.get(h) {
                // §§8.97, 53.11. The stack follows own() order. Preserve
                // the original command for its first unit and name the rest.
                for (i, p) in stack.iter().enumerate() {
                    let (id, h) = me();
                    let (unit, name) = (p.id.clone(), p.name.clone());
                    let key = if i == 0 { format!("attach-{id}") } else { format!("attach-{id}-{unit}") };
                    list.push(Offer::new(key, format!("{label} trucks"), format!("Assign to {name} · {id}"), &t.hex, -2.,
                        "First line", move |r| {
                            r.truck_mut(&id)?.attached = Some(unit);
                            r.emit(format!("{h} · {id} assigned to {name}."));
                            Ok(())
                        }));
                }
            }
            if let Some(p) = parent.filter(|_| !s.did(&format!("unload-{}", t.id))) {
                let room = t.count - row.space(&t.cargo);
                for k in KINDS {
                    let n = self.stocked(h, k).min((room * row.get(k) + 1e-8).floor());
                    if n <= 0. {
                        continue;
                    }
                    let (id, h) = me();
                    list.push(Offer::new(format!("load-{id}-{k}"), format!("{label} · load {} {k}", num(n)), format!("{} · {id}", p.name),
                        &t.hex, -1., "First line", move |r| {
                            r.draw_from(&h, k, n)?;
                            *r.truck_mut(&id)?.cargo.slot(k) += n;
                            r.emit(format!("{h} · loaded {} {k} on {id}.", num(n)));
                            Ok(())
                        }));
                }
            }
            if t.cargo.total() != 0. {
                let mut qty = Stock::default();
                for k in KINDS {
                    *qty.slot(k) = t.cargo.get(k).min((self.yard(h, k) - self.held(h, k)).max(0.));
                }
                if qty.total() != 0. {
                    let (id, h) = me();
                    list.push(Offer::new(format!("unload-{id}"), format!("{label} trucks"),
                        format!("Unload {} supply points · {id}", num(qty.total())), &t.hex, -1., "Distribution", move |r| {
                            let t = r.truck_mut(&id)?;
                            for k in KINDS {
                                *t.cargo.slot(k) -= qty.get(k);
                            }
                            r.mark_loose(&h);
                            r.mine().stock(&h, &qty);
                            r.emit(format!("{h} · {id} unloaded."));
                            Ok(())
                        }));
                }
            }
        }
    }

    pub fn commands(&self, bulk: bool) -> List {
        let mut list = vec![];
        let s = self.me();
        if s.applied.get(&self.mark()).is_some_and(|x| x == "done") {
            return list;
        }
        let groups = self.stacks();
        match self.w.phase.as_str() {
            "stores" => {
                for (h, pieces) in &self.v.messes(self.side) {
                    let need = pieces.iter().fold(0., |n, p| n + p.stores_need());
                    let stock = self.balance(&self.office(h), Kind::Stores);
                    if stock < need && stock >= 2. && pieces.iter().any(|p| p.stores_need() >= 4.) && !s.half.contains_key(h) {
                        let at = h.clone();
                        list.push(Offer::new(format!("half-{h}"), format!("{h} · order half rations"),
                            format!("{} of {} stores · for as few units as it takes · movement restrictions apply", num(stock), num(need)), h, 4., "Rations", move |r| {
                                r.mine().half.insert(at.clone(), true);
                                r.emit(format!("{at} · half rations ordered for this turn."));
                                Ok(())
                            }));
                    }
                    // §51.23. The player says which units go short; the rest are picked.
                    let saved = pieces.iter().filter(|p| s.half.contains_key(&p.id)).fold(0., |n, p| n + p.stores_need() / 2.);
                    let all = pieces.iter().filter(|p| p.stores_need() >= 4.).fold(0., |n, p| n + p.stores_need() / 2.);
                    if s.half.contains_key(h) && stock + saved < need && stock + all > need {
                        for p in pieces.iter().filter(|p| p.stores_need() >= 4. && !s.half.contains_key(&p.id)) {
                            let (id, title) = (p.id.clone(), format!("{} · half rations before the others", crate::raids::name_of(p)));
                            let said = title.clone();
                            list.push(Offer::new(format!("half-{h}-{id}"), title,
                                format!("{h} · 2 stores instead of 4 for each battalion · §51.23"), h, -1., "Rations", move |r| {
                                    r.mine().half.insert(id, true);
                                    r.emit(format!("{said}."));
                                    Ok(())
                                }));
                        }
                    }
                }
            }
            "logistics" => {
                if let Some(t) = s.transfer.get() {
                    list.push(Offer::new("cancel-transfer", "Back to supply orders", "Leave the transfer unissued.", &t.hex, -1.,
                        "Fuel transfer", |r| {
                            r.mine().transfer.clear();
                            Ok(())
                        }));
                    self.transfer_jobs(&t.hex, groups.get(&t.hex).map_or(&[][..], |g| g), &mut list);
                    return list;
                }
                if bulk && self.placing_jobs(&mut list) {
                    return list;
                }
                for (h, pieces) in &groups {
                    if bulk {
                        self.mount_jobs(h, pieces, &mut list);
                        self.transfer_jobs(h, pieces, &mut list);
                    }
                    self.water_jobs(h, pieces, &mut list);
                    self.refill_jobs(h, pieces, &mut list);
                    if bulk {
                        self.construction_jobs(h, pieces, &mut list);
                        self.source_jobs(h, pieces, &mut list);
                    }
                    let _ = self.demolition(h, pieces, false, &mut list);
                }
                self.truck_jobs(bulk, &groups, &mut list);
                if bulk {
                    self.road_controls(&mut list);
                    self.protect_jobs(&mut list);
                }
                self.rescue_jobs(&mut list);
                if bulk {
                    self.plane_moves(&mut list);
                }
                if bulk && !s.watered.is(&self.status()) {
                    list.push(Offer::new("water-now", "Give out the water now", "Otherwise it goes out when this phase ends", "", -6., "Water",
                        |r| r.give_water()));
                }
            }
            "convoy" => {
                if let Some(p) = s.plot.get() {
                    self.planning(p, &mut list);
                    return list;
                }
                if self.side == Side::Cw || !self.w.naval_rail {
                    self.rail_jobs(&mut list);
                }
                self.convoy_jobs(&mut list);
                for (h, pieces) in &self.stacks() {
                    let _ = self.demolition(h, pieces, false, &mut list);
                }
                if bulk {
                    self.prisoner_jobs(&mut list);
                    self.manual_group(&mut list);
                    self.salvage_jobs(&mut list);
                    self.road_controls(&mut list);
                    self.return_road(&mut list);
                    self.relocation_jobs(&mut list);
                    self.crew_moves(&mut list);
                }
            }
            "axis-rail" if self.side == Side::Axis && self.w.naval_rail => {
                self.rail_jobs(&mut list);
                return list;
            }
            "truck-repair" => {
                self.repair_jobs(&mut list);
                if bulk {
                    self.relocation_jobs(&mut list);
                }
            }
            _ => {}
        }
        // One click may issue all routine orders, without choosing a
        // destructive action. Each dispatch changes both stock and need.
        let id = format!("auto-{}", self.w.phase);
        if bulk && list.iter().filter(|x| x.priority > 0.).count() > 1 && !s.did(&id) {
            let (title, detail) = match self.w.phase.as_str() {
                "stores" => ("Ration short stacks", "Use half rations only where stores are short."),
                "logistics" => ("Issue local supplies", "Draw water, issue fuel and ammunition, and recover abandoned trucks."),
                "convoy" => ("Supply the front", "Send available trucks to the most urgent shortages."),
                _ => ("Repair eligible trucks", "Roll once at each staffed field repair location."),
            };
            list.push(Offer::new(id, title, detail, "", 20., "Quartermaster", move |r| {
                let mut requested = HashSet::new();
                let quiet = r.quiet;
                while requested.len() < 128 {
                    let next = r.commands(false).into_iter().find(|x| x.priority > 0. && !requested.contains(&x.id));
                    let Some(next) = next else { break };
                    requested.insert(next.id);
                    // Dispatch reports what arrived and any losses en route.
                    r.quiet = quiet || next.section != "Truck deliveries";
                    let result = (next.run)(r);
                    r.quiet = quiet;
                    result?;
                }
                r.emit(format!("{title} · {} order{} completed.", requested.len(), plural(requested.len() as f64)));
                Ok(())
            }));
        }
        list.sort_by(|a, b| b.priority.total_cmp(&a.priority));
        list
    }
    pub fn act(&mut self, id: &str) -> Res<()> {
        let choice = self.commands(true).into_iter().find(|x| x.id == id).ok_or("This logistics order is unavailable.")?;
        (choice.run)(self)?;
        self.mine().actions.push(id.into());
        Ok(())
    }

    pub fn works_builders(&self, side: Option<Side>) -> Vec<String> {
        let sides = side.map_or(vec![Side::Axis, Side::Cw], |s| vec![s]);
        let pipelines = self.projects().iter().filter(|p| side.is_none() || p.side == side)
            .filter(|p| crate::engineering::pipeline(p)).flat_map(|p| p.builders.iter().cloned());
        sides.into_iter().flat_map(|s| self.ledger.army(s).site_projects.list()).map(|p| p.builder.clone()).chain(pipelines).collect()
    }
    pub fn builders(&self, side: Option<Side>) -> Vec<String> {
        let now = self.status();
        let own = side.map(|s| self.ledger.army(s)).filter(|s| s.stage == now).map_or(&[][..], |s| s.builders.list());
        unique(own.iter().cloned().chain(self.works_builders(side)))
    }
    pub fn facility_orders(&self) -> Res<List> {
        let s = self.me();
        let mut list = vec![];
        let projects = s.site_projects.list();
        let all = self.facility_map(true);
        let left = 2 - all.values().filter(|k| *k == "temporary").count() as i64 - projects.iter().filter(|p| p.kind == "build").count() as i64;
        let assigned = self.builders(Some(self.side));
        let mut held = HashSet::new();
        for p in self.own() {
            let h = p.at();
            let site = all.get(h).map(String::as_str);
            if !(p.face.engineer || p.engineer) || p.cp_spent != 0. || assigned.contains(&p.id) || self.w.busy.contains(&p.id)
                || self.x.works.iter().flat_map(|w| w.iter()).any(|p| p.sites.iter().any(|x| x == h)) || self.v.projects.contains_key(h) || projects.iter().any(|x| x.hex == h)
                || held.contains(h) || self.v.rain(h) || self.v.sand(h)
            {
                continue;
            }
            let (kind, label, fuel, stores, turns) = if site == Some("temporary") {
                ("dismantle", "Dismantle temporary workshop", 0., 0., 1.)
            } else if s.closed_sites.list().iter().any(|x| x == h) && site == Some("major") {
                ("rebuild", "Rebuild major workshop", 10., 50., 1.)
            } else {
                ("build", "Build temporary workshop", 50., 250., 1.)
            };
            if kind == "build" && (site.is_some() || left <= 0 || !matches!(map().settlement(h), Some("major-city" | "village"))
                || self.host.works_allowed(h, self.side)? == Some(false))
            {
                continue;
            }
            let walls = if data().base(h) && h.starts_with("E3") { 3. } else { 2. };
            if kind == "rebuild" && self.v.fortifications.get(h).copied().unwrap_or(0.) < walls {
                continue;
            }
            let water = if self.v.hot() { 10. } else { 0. };
            if self.stocked(h, Kind::Fuel) < fuel || self.stocked(h, Kind::Stores) < stores || self.stocked(h, Kind::Water) < water {
                continue;
            }
            held.insert(h);
            let detail = if kind == "dismantle" { "returns 120 stores and 25 fuel".into() } else { format!("{} stores and {} fuel", num(stores), num(fuel)) };
            let (id, at) = (p.id.clone(), h.to_owned());
            let mut offer = Offer::new(format!("facility.{kind}.{h}"), format!("{h} · {label}"),
                format!("{} · {} stage{} · {detail}{}", p.name, num(turns), plural(turns), if water != 0. { " · 10 water" } else { "" }), h, -1.,
                "Repair facilities", move |r| {
                    r.draw_from(&at, Kind::Fuel, fuel)?;
                    r.draw_from(&at, Kind::Stores, stores)?;
                    r.draw_from(&at, Kind::Water, water)?;
                    let s = r.mine();
                    s.site_projects.or_set(Vec::new).push(SiteProject { hex: at.clone(), builder: id, kind: kind.into(), left: turns, ..SiteProject::default() });
                    if kind == "dismantle" {
                        s.close_site(&at);
                        s.site_kinds.or_set(Dict::new).insert(at.clone(), "temporary".into());
                    }
                    r.emit(format!("{at} · {label} · {} stages of engineering work started.", num(turns)));
                    Ok(())
                });
            offer.works = true;
            list.push(offer);
        }
        for p in projects {
            let q = p.clone();
            let mut offer = Offer::new(format!("facility.cancel.{}", p.hex), format!("{} · stop workshop project", p.hex),
                format!("{} stage{} left · no refund", num(p.left), if p.left > 1. { "s" } else { "" }), &p.hex, -4., "Repair facilities", move |r| {
                    let s = r.mine();
                    s.site_projects.get_mut().unwrap().retain(|x| x.hex != q.hex);
                    if q.kind == "dismantle" {
                        s.reopen_site(&q.hex);
                    }
                    r.emit(format!("{} · workshop project stopped.", q.hex));
                    Ok(())
                });
            offer.works = true;
            list.push(offer);
        }
        Ok(list)
    }
    pub fn works_act(&mut self, id: &str) -> Res<()> {
        let item = self.facility_orders()?.into_iter().find(|x| x.id == id).ok_or("§24.8 Workshop project unavailable.")?;
        (item.run)(self)
    }

    pub fn summary(&self) -> Vec<String> {
        let s = self.me();
        let mut t = Stock::default();
        for d in s.dumps.values() {
            t.add(d);
        }
        let dry = s.units.values().filter(|u| u.dry != 0. || u.engine_dry.yes()).count();
        let short = s.units.values().filter(|u| u.short != 0.).count();
        let trucks = s.trucks.iter().filter(|t| t.attached.is_none() && t.parked()).fold(0., |n, t| n + t.count);
        let dumps = s.dumps.keys().filter(|h| s.loose.at(h).is_none()).count();
        let mut lines = vec![
            format!("{dumps} dumps · {} fuel · {} ammo", num(t.fuel), num(t.ammo)),
            format!("{} stores · {} water · {} convoy truck points", num(t.stores), num(t.water), num(trucks)),
        ];
        let loose = s.loose.get().map_or(0, Dict::len);
        if loose != 0 {
            lines.push(format!("{loose} field sites · 50 ammo and 50 stores each. Fuel and water travel on trucks."));
        }
        match self.w.phase.as_str() {
            "truck-repair" => lines.push(format!("{} broken truck points · one roll per hex", num(s.wrecks.iter().fold(0., |n, w| n + w.count)))),
            "stores" => lines.push(format!("{} stacks on half rations · stores issued at the end of this phase", s.half.len())),
            "logistics" => {
                lines.push(if self.v.hot() { "Heat doubles water demand." } else { "Water issues automatically at the end of this phase." }.into());
                if let Some(kind) = s.protect_trucks.get() {
                    lines.push(format!("Truck loss priority · protect {kind}"));
                }
                let known: Vec<String> = self.ledger.wells.keys().filter(|h| self.known_poison(h) || self.known_dry(h))
                    .map(|h| format!("{h}{}", if self.known_poison(h) { " poisoned" } else { " dry" })).collect();
                if !known.is_empty() {
                    lines.push(format!("Well reports · {}", known.join(", ")));
                }
            }
            "convoy" => lines.push("Includes loading and unloading. Road, terrain and weather affect CP.".into()),
            _ => {}
        }
        let moving: Vec<&Transit> = s.trucks.iter().filter_map(|t| t.transit.get()).collect();
        if !moving.is_empty() {
            lines.push(format!("{} off-map columns · {} halted · {} returning", moving.len(),
                moving.iter().filter(|q| q.hold.yes()).count(), moving.iter().filter(|q| q.returning.yes()).count()));
        }
        if let Some(p) = s.plot.get() && let Ok(t) = self.truck(&p.id) {
            let path: Vec<&str> = std::iter::once(t.hex.as_str()).chain(p.path.iter().map(String::as_str)).collect();
            lines.push(format!("{} · {} {} trucks · {}{}", t.id, num(p.count), t.class, path.join(" → "),
                if p.listing { " · choose a destination on the map." } else { "" }));
        }
        if dry != 0 || short != 0 {
            lines.push(format!("{dry} units dry · {short} short of stores"));
        }
        lines
    }
}

