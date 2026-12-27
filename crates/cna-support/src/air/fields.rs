//! Airfields: construction (§24.7), Malta (§44), the Mediterranean bases
//! (§43) and fields that the enemy reaches (§§35.27, 37.33).
use super::*;
use crate::choice::{Choice, distinct};
use crate::fleet::{AirProject, Suez};
use crate::record::num;

pub type Order = Choice<Air>;

pub struct Project {
    pub kind: &'static str,
    pub name: &'static str,
    pub maximum: f64,
    pub water: bool,
    pub fuel: f64,
    pub stores: f64,
    pub time: f64,
}

const fn project(kind: &'static str, name: &'static str, maximum: f64, water: bool, fuel: f64, stores: f64, time: f64) -> Project {
    Project { kind, name, maximum, water, fuel, stores, time }
}

pub const PROJECTS: [Project; 5] = [
    project("field", "Airfield", 6., false, 50., 100., 3.),
    project("strip", "Landing strip", 1., false, 10., 20., 1.),
    project("basin", "Flying boat basin", 3., true, 25., 50., 3.),
    project("water", "Alighting area", 1., true, 10., 10., 1.),
    project("repair", "Repair airfield", 6., false, 10., 20., 1.),
];

fn plan(kind: &str) -> Res<&'static Project> {
    PROJECTS.iter().find(|p| p.kind == kind).ok_or_else(|| format!("Unknown air construction {kind}."))
}

struct Worker {
    id: String,
    hex: String,
    large: bool,
    label: String,
    crew: bool,
}

/// How the Crete force stands to its Suez duty this month.
pub struct Duty {
    pub month: f64,
    pub index: f64,
    pub previous: f64,
    pub required: f64,
    pub block: bool,
}

#[derive(Default)]
struct Posted {
    total: f64,
    based: f64,
    crete: f64,
    strength: f64,
    north: f64,
}

impl Posted {
    fn enough(&self, turn: f64) -> bool {
        4. * self.based >= 3. * self.total && (turn < 35. || 2. * self.crete >= self.total)
    }
}

impl Wing {
    pub fn transfer_room(&self, q: &Squadron, h: &str) -> bool {
        let Some(b) = self.facility(h, q.boat()).filter(|b| b.open()) else { return false };
        let orders = self.orders.iter().filter(|o| (o.mission == "transfer" || o.stay.yes()) && o.h == h);
        if maltese(h) {
            return self.on_field(h) + orders.fold(0., |n, o| n + o.count) + q.qty <= b.capacity * 18.;
        }
        let slot = self.slot(h, q.boat());
        let here = self.squadrons.iter().filter(|x| x.base == h && x.qty != 0. && self.station_slot(x) == slot).count();
        let coming = orders.filter(|o| self.squad(&o.id).is_ok_and(|x| x.boat() == b.water)).count();
        ((here + coming) as f64) < b.capacity
    }
    fn posted(&self, moved: Option<(usize, &str)>) -> Posted {
        let mut n = Posted::default();
        for (i, x) in self.squadrons.iter().enumerate() {
            let h = moved.filter(|m| m.0 == i).map_or(x.base.as_str(), |m| m.1);
            n.strength += x.qty;
            if italy(h) {
                n.north += x.qty;
            }
            if !x.strategic() {
                continue;
            }
            n.total += x.qty;
            if south(h) {
                n.based += x.qty;
            }
            if h == "Crete" {
                n.crete += x.qty;
            }
        }
        n
    }
    /// §43.1. Whether a squadron may leave for another base.
    pub fn may_post(&self, i: usize, h: &str, group: usize, turn: f64) -> bool {
        if !self.axis() {
            return true;
        }
        let q = &self.squadrons[i];
        let n = self.posted(Some((i, h)));
        if group == 4 && italy(h) && !italy(&q.base) && 10. * n.north > n.strength {
            return false;
        }
        !q.strategic() || n.enough(turn)
    }
    /// §§35.27 and 36.15. The planes on the ground, the facilities and the losses.
    pub fn overrun(&mut self, h: &str) -> Option<(f64, Vec<Squadron>, Base)> {
        if !self.bases.get(h)?.sites().any(|s| s.capacity != 0.) {
            return None;
        }
        let (mut lost, mut taken) = (0., vec![]);
        for i in 0..self.squadrons.len() {
            if self.squadrons[i].base == h {
                let (n, caught) = self.catch(i);
                lost += n;
                taken.extend(caught);
            }
        }
        let b = &mut self.bases[h];
        let field = b.clone();
        b.capacity = 0.;
        if let Some(second) = b.second.get_mut() {
            second.capacity = 0.;
        }
        Some((lost, taken, field))
    }
    /// The planes of a squadron on the ground fall to the enemy, with those
    /// under repair.
    fn catch(&mut self, i: usize) -> (f64, Option<Squadron>) {
        let id = self.squadrons[i].id.clone();
        let q = &mut self.squadrons[i];
        let away = q.away.num();
        let here = q.qty - away;
        let mut taken = None;
        if here != 0. {
            let mut caught = q.clone();
            caught.qty = here;
            for n in [&mut caught.ready, &mut caught.fuelled, &mut caught.armed] {
                *n = n.min(here);
            }
            caught.fuel_debt.truncate((here - caught.fuelled).max(0.) as usize);
            caught.arm_debt = caught.arm_debt.min(here);
            taken = Some(caught);
        }
        // Planes on strategic missions are not in the hex (§33.0).
        let crew = q.pilots.split_off(q.pilots.len().saturating_sub(away as usize));
        let debt = q.fuel_debt.split_off(q.fuel_debt.len().saturating_sub(away as usize));
        let owed = q.arm_debt.min(away);
        q.disband();
        (q.qty, q.pilots, q.fuel_debt, q.arm_debt) = (away, crew, debt, owed);
        if away != 0. {
            q.away.set(away);
        }
        let lost = here + self.queued(&id);
        self.queue.retain(|x| x.id != id);
        self.losses += lost;
        (lost, taken)
    }
    /// §36.15. A captured facility serves its new owner at its present level.
    fn seize(&mut self, field: &Base) {
        for b in field.sites().filter(|b| b.capacity != 0.) {
            match self.facility_mut(&b.hex, b.water) {
                Some(own) => (own.maximum, own.capacity) = (b.maximum, b.capacity),
                None => self.add_base(&b.hex, b.maximum, b.water, b.capacity),
            }
        }
    }
    /// §35.27. Captured planes fly for their new owner a game-turn later.
    fn capture(&mut self, q: Squadron, nation: &str, turn: f64) {
        let make = q.make.get().cloned().unwrap_or_else(|| q.nation.clone());
        let home = (make == "cw") != self.axis();
        let mut prize = Squadron {
            id: self.next_id(), nation: if home { make.clone() } else { nation.into() }, model: q.model, base: q.base,
            qty: q.qty, ready: q.ready, fuelled: q.fuelled, armed: q.armed, fuel_debt: q.fuel_debt, arm_debt: q.arm_debt,
            ..Squadron::default()
        };
        if !home {
            prize.make.set(make);
        }
        prize.prize.set(turn + 1.);
        self.squadrons.push(prize);
    }
}

impl<'a> Run<'a> {
    pub fn air_builders(&self, air: &Air) -> Vec<String> {
        air.wing(self.side).building().iter().filter(|j| !j.crew).map(|j| j.builder.clone()).collect()
    }

    fn air_workers(&self, air: &Air, a: &Wing) -> Vec<Worker> {
        let mut out = vec![];
        for p in self.v.pieces.values() {
            let Some(h) = p.hex() else { continue };
            let hq = p.kind == "hq";
            if p.side != self.side || !p.engineer || p.cp_spent != 0. || p.attached_to.is_some() || hq && p.side != Side::Cw
                || matches!(p.id.as_str(), "unit:cw:10-nz-rr" | "unit:cw:13-nz-rr" | "unit:cw:1-sarc")
                || !hq && p.toe <= 0. || p.engaged
            {
                continue;
            }
            let label = if p.name.is_empty() { &p.id } else { &p.name };
            out.push(Worker { id: p.id.clone(), hex: h.into(), large: p.equivalent == "battalion" || hq, label: label.clone(), crew: false });
        }
        let taken = |id: &str| self.w.busy.iter().any(|x| x == id) || a.building().iter().any(|j| j.builder == id);
        let mut offered: Vec<String> = vec![];
        for q in &a.squadrons {
            let Some(h) = self.crew_at(air, q).filter(|h| battlefield(h)) else { continue };
            if (q.qty != 0. || air.counted()) && !taken(&q.id) && !offered.contains(&h) {
                out.push(Worker { id: q.id.clone(), hex: h.clone(), large: !a.axis(), label: format!("{} ground crew", q.id), crew: true });
                offered.push(h);
            }
        }
        out.retain(|w| !taken(&w.id));
        out
    }

    pub fn project_orders(&self, air: &Air) -> Res<Vec<Order>> {
        let side = self.side;
        let a = air.wing(side);
        let mut out: Vec<Order> = vec![];
        let mut offer = |c: Order, h: &str| {
            let id = format!("airworks.{}", c.id);
            out.push(Order { id, ..c }.hex(h).section("Air facilities"));
        };
        for (i, job) in a.building().iter().enumerate() {
            let p = plan(&job.kind)?;
            offer(Order::new(format!("cancel.{}.{}", job.builder, job.kind), format!("Stop · {}", p.name),
                format!("{} · {} stages remaining · supplies spent", job.hex, num(job.left)), move |r, air| {
                    let a = air.wing_mut(side);
                    let job = a.construction.get_mut().and_then(Option::as_mut).ok_or("No air construction.")?.remove(i);
                    if let Some(field) = a.facility_mut(&job.hex, p.water) {
                        field.upgrading.clear();
                    }
                    r.emit(format!("{} · air construction stopped", job.hex));
                    Ok(())
                }), &job.hex);
        }
        // §35.27. Captured planes may be destroyed at will.
        for (i, q) in a.squadrons.iter().enumerate() {
            if q.prize.get().is_none() || q.qty == 0. || q.aloft() != 0. {
                continue;
            }
            offer(Order::new(format!("burn.{}", q.id), format!("Destroy {}× {} · {}", num(q.qty), q.label(), q.base),
                "Captured planes · §35.27", move |r, air| {
                    let a = air.wing_mut(side);
                    let q = &mut a.squadrons[i];
                    let text = format!("{} · {} captured {} destroyed (§35.27)", q.base, num(q.qty), q.label());
                    q.disband();
                    r.emit(text);
                    Ok(())
                }).priority(-4.), &q.base);
        }
        // §36.15. Land combat units may destroy the field in their hex.
        for (h, field) in &a.bases {
            if !battlefield(h) || !field.sites().any(|b| b.capacity != 0.) || self.troops(side, h).is_empty()
                || a.squadrons.iter().any(|q| q.base == *h && q.qty != 0.) || a.building().iter().any(|j| j.hex == *h)
            {
                continue;
            }
            let hex = h.clone();
            offer(Order::new(format!("raze.{h}"), format!("Destroy the air facility · {h}"), "Combat units in the hex · §36.15", move |r, air| {
                let b = &mut air.wing_mut(side).bases[&hex];
                b.capacity = 0.;
                if let Some(second) = b.second.get_mut() {
                    second.capacity = 0.;
                }
                r.emit(format!("{hex} · air facility destroyed (§36.15)"));
                Ok(())
            }).priority(-4.), h);
        }
        if !self.has_logistics() {
            return Ok(out);
        }
        for worker in self.air_workers(air, a) {
            let h = worker.hex;
            let Some(cell) = map().raw(&h).filter(|_| battlefield(&h)) else { continue };
            if self.storm(&h) || self.host.works_allowed(&h, side)? != Some(true) {
                continue;
            }
            let ids = if worker.crew { vec![] } else { vec![worker.id.clone()] };
            for p in &PROJECTS {
                let busy = a.building().iter().any(|j| j.hex == h && plan(&j.kind).is_ok_and(|x| x.water == p.water));
                if !worker.large && p.time == 3. || busy {
                    continue;
                }
                let old = a.facility(&h, p.water);
                if p.kind == "repair" {
                    if old.is_none_or(|b| b.maximum != 6. || b.capacity >= b.maximum) {
                        continue;
                    }
                } else {
                    if old.is_some_and(|b| b.maximum == 6. && !p.water || b.capacity != 0. && b.maximum >= p.maximum
                        && !(p.water && b.maximum == 3. && p.maximum == 3. && b.capacity < 3.))
                    {
                        continue;
                    }
                    let ground = matches!(cell.terrain.as_str(), "clear" | "gravel" | "major-city" | "desert");
                    if if p.water { !cell.coastal } else { !ground } {
                        continue;
                    }
                }
                let upgrade = old.is_some_and(|b| b.capacity > 0.) && p.time == 3.;
                let water = if self.v.hot() { 10. } else { 0. };
                let cost = [(Kind::Fuel, p.fuel), (Kind::Stores, p.stores), (Kind::Water, water)];
                if cost.iter().any(|&(k, n)| n > 0. && self.available(&h, k, &ids) < n) {
                    continue;
                }
                let detail = format!("{} · {} stage{} · {} fuel, {} stores{}", worker.label, num(p.time), if p.time == 1. { "" } else { "s" },
                    num(p.fuel), num(p.stores), if water != 0. { ", 10 water" } else { "" });
                let lead = if !upgrade { "" } else if old.is_some_and(|b| b.maximum == 1.) { "Upgrade to " } else { "Rebuild " };
                let (builder, crew, label) = (worker.id.clone(), worker.crew, worker.label.clone());
                let (hex, ids) = (h.clone(), ids.clone());
                offer(Order::new(format!("{}.{}", p.kind, worker.id), format!("{lead}{} · {h}", p.name), detail, move |r, air| {
                    for (k, n) in cost {
                        if n != 0. {
                            r.consume(&hex, k, n, &ids)?;
                        }
                    }
                    let a = air.wing_mut(side);
                    if upgrade && let Some(old) = a.facility_mut(&hex, p.water) {
                        old.upgrading.set(true);
                    }
                    let text = format!("{hex} · {label} started work on {} (§24.7)", p.name);
                    a.construction.or_set(|| None).get_or_insert_default().push(AirProject {
                        builder, crew, hex, kind: p.kind.into(), left: p.time, checked: r.clock(), ..AirProject::default()
                    });
                    r.emit(text);
                    Ok(())
                }), &h);
            }
        }
        Ok(out)
    }

    /// §24.11: the end of a stage counts it (`finish` false), and the start
    /// of the next construction segment finishes what is done. `before` is
    /// the board of the stage that has ended.
    pub fn complete_air_works(&mut self, air: &mut Air, before: &'a View, pins: &[String], finish: bool) -> Res<()> {
        let (side, clock) = (self.side, self.clock());
        let counted = air.counted();
        let crews: Vec<(String, String)> = air.wing(side).squadrons.iter().filter(|q| q.qty != 0. || counted)
            .filter_map(|q| Some((q.id.clone(), self.crew_at(air, q)?))).collect();
        let a = air.wing_mut(side);
        let Some(Some(jobs)) = a.construction.get_mut().map(Option::take) else { return Ok(()) };
        let mut left = vec![];
        for mut job in jobs {
            if finish && job.left != 0. || !finish && job.checked >= clock {
                left.push(job);
                continue;
            }
            let p = plan(&job.kind)?;
            let (h, id) = (job.hex.clone(), job.builder.clone());
            let here = finish || if job.crew {
                crews.iter().any(|c| c.0 == id && c.1 == h)
            } else {
                self.v.piece(&id).and_then(Piece::hex) == Some(&h)
            };
            if !here || !finish && self.host.works_allowed(&h, side)? == Some(false) {
                if let Some(b) = a.facility_mut(&h, p.water) {
                    b.upgrading.clear();
                }
                self.emit(format!("{h} · {} abandoned, builder unavailable", p.name));
                continue;
            }
            if !finish && (pins.contains(&id) || self.seen(before, |r| r.storm(&h)) || !job.crew && !self.v.workers_rested.contains(&id)) {
                self.emit(format!("{h} · {} delayed this stage", p.name));
                left.push(job);
                continue;
            }
            if !finish {
                job.checked = clock;
                job.left -= 1.;
                left.push(job);
                continue;
            }
            match a.facility_mut(&h, p.water) {
                None => a.add_base(&h, p.maximum, p.water, p.maximum),
                Some(b) => {
                    b.maximum = p.maximum;
                    b.capacity = if p.kind == "repair" { p.maximum.min(b.capacity + 1.) } else { p.maximum };
                    b.upgrading.clear();
                }
            }
            let level = a.facility(&h, p.water).map_or(0., |b| b.capacity);
            self.emit(format!("{h} · {} complete · level {} (§24.7)", p.name, num(level)));
        }
        a.construction.set(Some(left));
        Ok(())
    }

    pub fn island_orders(&self, air: &Air, out: &mut Vec<Order>) {
        let a = &air.cw;
        let fields: Vec<&Base> = a.island().collect();
        if !a.orders.is_empty() || fields.is_empty() || self.w.phase != "air" {
            return;
        }
        let (month, now, turn) = (month_of(self.w.turn), self.clock(), self.w.turn);
        let mut offer = |c: Order, h: &str| out.push(c.hex(h).section("Malta"));
        let name = |b: &Base| b.name.text().to_owned();
        let total = a.aa.get().copied().unwrap_or(f64::NAN);
        if a.aa_month.get().copied().flatten() != Some(month) && total < 48. {
            for lot in self.malta_aa() {
                for b in fields.iter().filter(|_| total + lot.points <= 48.) {
                    let (hex, label) = (b.hex.clone(), name(b));
                    offer(Order::new(format!("defend.{}.{}", num(lot.uid), b.hex), format!("Send AA to {label}"),
                        format!("{} · +{} AA · once per month", lot.name, num(lot.points)), move |r, air| {
                            let points = r.with_pools(|r, p| r.send_malta_aa(p, lot.uid))?;
                            let a = &mut air.cw;
                            a.aa_month.set(Some(month));
                            a.aa.set(a.aa.num() + points);
                            let b = &mut a.bases[&hex];
                            b.aa.set(b.aa.num() + points);
                            r.emit(format!("{label} · +{} AA · Malta {}/48 (§44.18)", num(points), num(a.aa.num())));
                            Ok(())
                        }), &b.hex);
                }
            }
        }
        if let Some(intake) = a.intake.get().filter(|i| i.stage == now) {
            let remaining = intake.quota - intake.sent;
            for (id, &number) in &intake.planes {
                let Ok(i) = a.at(id) else { continue };
                let q = &a.squadrons[i];
                for b in fields.iter().filter(|b| b.water == q.boat()) {
                    let max = remaining.min(number).min(q.qty - q.ready).min(q.armed).min(q.fuelled).min(18. * b.capacity - a.on_field(&b.hex));
                    if max < 1. {
                        continue;
                    }
                    for n in distinct([max, 1.]) {
                        let (hex, label) = (b.hex.clone(), name(b));
                        offer(Order::new(format!("arrival.{}.{}.{}", q.id, b.hex, num(n)), format!("Base {}× {} at {label}", num(n), q.label()),
                            format!("New arrivals · {} aircraft allowed this month", num(remaining)), move |r, air| {
                                let a = &mut air.cw;
                                let q = &mut a.squadrons[i];
                                q.qty -= n;
                                q.armed -= n;
                                q.fuelled -= n;
                                let (id, model, plane) = (q.id.clone(), q.model, q.label());
                                if let Some(intake) = a.intake.get_mut() {
                                    intake.sent += n;
                                    intake.planes[&id] -= n;
                                }
                                let to = a.squadrons.iter().position(|t| t.model == model && t.base == hex
                                    && t.qty + n + a.queued(&t.id) <= limits(&t.nation, turn)[1]);
                                match to {
                                    Some(t) => {
                                        let t = &mut a.squadrons[t];
                                        t.qty += n;
                                        t.fuelled += n;
                                        t.armed += n;
                                    }
                                    None => {
                                        let id = a.next_id();
                                        a.squadrons.push(Squadron {
                                            id, model, nation: "cw".into(), qty: n, base: hex, fuelled: n, armed: n, ..Squadron::default()
                                        });
                                    }
                                }
                                r.emit(format!("{}× {plane} sent to {label} (§34.81)", num(n)));
                                Ok(())
                            }), &b.hex);
                    }
                }
            }
        }
        for (i, q) in a.squadrons.iter().enumerate() {
            if !maltese(&q.base) || q.qty == 0. || q.relocated.get() == Some(&now) {
                continue;
            }
            for b in &fields {
                if b.hex == q.base || b.water != q.boat() || a.on_field(&b.hex) + q.qty > 18. * b.capacity {
                    continue;
                }
                let hex = b.hex.clone();
                let from = a.bases.get(&q.base).map_or("", |b| b.name.text());
                offer(Order::new(format!("move.{}.{}", q.id, b.hex), format!("Rebase · {} to {}", q.id, name(b)),
                    format!("{}× {} · from {from} · no sortie", num(q.qty), q.label()), move |_, air| {
                        let q = &mut air.cw.squadrons[i];
                        q.base = hex;
                        q.relocated.set(now);
                        Ok(())
                    }), &b.hex);
            }
        }
        for from in fields.iter().filter(|b| b.aa.num() != 0. && b.aa_moved.get() != Some(&now)) {
            for dest in fields.iter().filter(|b| b.hex != from.hex) {
                let have = from.aa.num();
                for n in distinct([1., have.min(4.), have]) {
                    let (source, hex) = (from.hex.clone(), dest.hex.clone());
                    offer(Order::new(format!("aa.{}.{}.{}", from.hex, dest.hex, num(n)), format!("Move {} AA to {}", num(n), name(dest)),
                        format!("{} · {} AA available", name(from), num(have)), move |_, air| {
                            let from = &mut air.cw.bases[&source];
                            from.aa.set(have - n);
                            from.aa_moved.set(now);
                            let dest = &mut air.cw.bases[&hex];
                            dest.aa.set(dest.aa.num() + n);
                            Ok(())
                        }), &dest.hex);
                }
            }
        }
    }

    pub fn suez(&self, a: &Wing) -> Option<Duty> {
        let turn = self.w.turn;
        if turn < 35. || !a.axis() {
            return None;
        }
        let month = ((turn - 35.) / 4.).floor();
        let index = (turn - 35.) % 4. * 3. + self.w.stage - 1.;
        let plan = a.suez.get();
        let previous = plan.filter(|p| p.month == month).map_or(index.min(4.), |p| p.used);
        let required = 4. - previous;
        let decided = plan.is_some_and(|p| p.decision.get() == Some(&self.clock()));
        let reserve = plan.is_some_and(|p| p.reserve.yes());
        let block = required > 0. && (12. - index <= required || decided && reserve || !decided && index < 4.);
        Some(Duty { month, index, previous, required, block })
    }

    pub fn enforce_bases(&mut self, a: &mut Wing) {
        if !a.axis() {
            return;
        }
        let (turn, now) = (self.w.turn, self.clock());
        if turn >= 35. {
            a.add_base("Crete", 999., false, 999.);
        }
        let mut list: Vec<usize> = (0..a.squadrons.len()).filter(|&i| {
            let q = &a.squadrons[i];
            q.strategic() && q.qty != 0. && q.base != "Crete" && q.flying == 0.
        }).collect();
        list.sort_by(|&x, &y| {
            let (x, y) = (&a.squadrons[x], &a.squadrons[y]);
            south(&x.base).cmp(&south(&y.base)).then(y.qty.total_cmp(&x.qty))
        });
        let mut moved = 0.;
        let home = if turn < 35. { "Sicily" } else { "Crete" };
        for i in list {
            if a.posted(None).enough(turn) {
                break;
            }
            let q = &mut a.squadrons[i];
            if turn < 35. && south(&q.base) {
                continue;
            }
            q.base = home.into();
            q.rebased.set(now);
            moved += q.qty;
        }
        if moved != 0. {
            self.emit(format!("{} German bombers in transit to {home} (§43.1)", num(moved)));
        }
    }

    pub fn mediterranean_orders(&self, a: &Wing, out: &mut Vec<Order>) {
        let now = self.clock();
        let mut offer = |c: Order| out.push(c.section("Mediterranean bases"));
        if let Some(d) = self.suez(a) && d.required > 0. && d.required < 12. - d.index
            && a.suez.get().and_then(|p| p.decision.get()) != Some(&now)
        {
            offer(Order::new("suez", if d.block { "Defer Suez commitment" } else { "Assign this stage to Suez" },
                format!("{} of {} stages still required · §43.23", num(d.required), num(12. - d.index)), move |_, air| {
                    let mut plan = Suez { month: d.month, used: d.previous, ..Suez::default() };
                    plan.decision.set(now);
                    plan.reserve.set(!d.block);
                    air.axis.suez.set(plan);
                    Ok(())
                }));
        }
        for (i, q) in a.squadrons.iter().enumerate() {
            if !south(&q.base) || q.qty == 0. || q.rebased.get() == Some(&now) || q.strategic == self.w.turn {
                continue;
            }
            for h in ["Italy", "Sicily", "Crete"] {
                if h == q.base || !a.bases.contains_key(h) || !a.may_post(i, h, self.w.group, self.w.turn) {
                    continue;
                }
                offer(Order::new(format!("post.{}.{h}", q.id), format!("{} · {} → {h}", q.id, q.base),
                    format!("{}× {} · spends this stage", num(q.qty), q.label()), move |r, air| {
                        let q = &mut air.axis.squadrons[i];
                        q.base = h.into();
                        q.rebased.set(now);
                        let text = format!("{} transferred to {h} (§43.14)", q.id);
                        r.emit(text);
                        Ok(())
                    }));
            }
        }
    }

    pub fn occupy(&mut self, air: &mut Air, side: Side, h: &str) {
        let Some((lost, taken, field)) = air.wing_mut(side).overrun(h) else { return };
        let enemy = side.other();
        if lost != 0. {
            self.emit(format!("{h} · overrun · {} {} aircraft lost (§35.27)", num(lost), side_name(side)));
        }
        let nation = match enemy {
            Side::Cw => "cw".to_owned(),
            Side::Axis => self.troops(enemy, h).first().map_or(String::new(), |p| p.nation.clone()),
        };
        let a = air.wing_mut(enemy);
        a.seize(&field);
        let planes = taken.iter().fold(0., |n, q| n + q.qty);
        for q in taken {
            a.capture(q, &nation, self.w.turn);
        }
        if planes != 0. {
            self.emit(format!("{h} · {} captures {} aircraft, usable next game-turn (§35.27)", side_name(enemy), num(planes)));
        }
    }

    /// §35.27. The planes on the ground with a ground support unit that is
    /// lost. The enemy may use the field as well (§36.15).
    pub fn lose_planes(&mut self, air: &mut Air, side: Side, i: usize) {
        let a = air.wing_mut(side);
        let h = a.squadrons[i].base.clone();
        let field = a.bases.get(&h).cloned();
        let (lost, taken) = a.catch(i);
        if lost == 0. {
            return;
        }
        self.emit(format!("{h} · {} {} aircraft lost on the ground (§35.27)", num(lost), side_name(side)));
        let enemy = side.other();
        let beside = self.v.pieces.values().find(|p| p.side == enemy && p.land().is_some_and(|at| direct(at, &h) <= 1.));
        let nation = if enemy == Side::Cw { "cw".to_owned() } else { beside.map_or("it".to_owned(), |p| p.nation.clone()) };
        let a = air.wing_mut(enemy);
        if let Some((q, field)) = taken.zip(field) {
            a.seize(&field);
            self.emit(format!("{h} · {} captures {} aircraft, usable next game-turn (§35.27)", side_name(enemy), num(q.qty)));
            a.capture(q, &nation, self.w.turn);
        }
    }

    /// Fields the enemy has just reached or come up to.
    pub fn emergency(&mut self, air: &mut Air, before: &'a View) -> Res<()> {
        let moving: Vec<&Piece> = self.v.pieces.values().filter(|p| {
            p.land().is_some_and(|h| before.piece(&p.id).and_then(Piece::hex) != Some(h))
        }).collect();
        for side in SIDES {
            let enemy = side.other();
            let moves: Vec<&str> = moving.iter().filter(|p| p.side == enemy).filter_map(|p| p.land()).collect();
            if moves.is_empty() {
                continue;
            }
            for h in air.wing(side).bases.keys().cloned().collect::<Vec<_>>() {
                let a = air.wing_mut(side);
                if !a.bases[&h].sites().any(Base::open) || !battlefield(&h) {
                    continue;
                }
                if moves.contains(&h.as_str()) {
                    if self.troops(enemy, &h).iter().any(|p| p.id != "unit:cw:sas") {
                        self.occupy(air, side, &h);
                    }
                    continue;
                }
                if !moves.iter().any(|m| direct(m, &h) == 1.) || self.storm(&h) || self.major(&h) || self.seen(before, |r| r.threat(side, &h)) {
                    continue;
                }
                let here: Vec<usize> = (0..a.squadrons.len()).filter(|&i| {
                    let q = &a.squadrons[i];
                    q.base == h && q.qty != 0. && q.flying == 0.
                }).collect();
                for i in here {
                    let q = &a.squadrons[i];
                    let (attempts, id, fighter) = (q.ready.min(q.fuelled).min(q.qty - q.away.num()), q.id.clone(), q.fighter());
                    if attempts == 0. {
                        continue;
                    }
                    let Some((dest, fit)) = self.alternate(a, i, &h, f64::INFINITY) else {
                        self.emit(format!("{h} · {id} has no safe alternate in range"));
                        continue;
                    };
                    let mut crew = vec![];
                    let mut n = 0.;
                    for k in 0..attempts as usize {
                        if self.roll()? <= if fighter { 3. } else { 2. } {
                            n += 1.;
                            crew.extend(a.squadrons[i].pilots.get(k).copied().filter(|&p| p != 0.));
                        }
                    }
                    Self::relocate(a, i, &dest, n, &crew, fit);
                    a.sorties += n;
                    self.emit(format!("{h} · {} {id} · {}/{} escaped to {dest} (§37.33)", a.name(), num(n), num(attempts)));
                }
            }
        }
        self.lose_crews(air, before);
        Ok(())
    }
}
