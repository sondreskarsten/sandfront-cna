//! What each air window does when it opens and closes (§§38, 42.35, 44).
use super::*;
use crate::record::{Dict, num};
use indexmap::IndexMap;

impl<'a> Run<'a> {
    /// §35.14, F162 A. The counter needs upkeep where it stands even
    /// when the squadron has no planes or flew a strategic mission.
    /// Two types can share one counter. Check the whole cost before
    /// consuming anything, and keep failure local to this OpStage.
    fn supply_ground_crews(&mut self, a: &mut Wing) -> Res<()> {
        let (now, turn) = (self.clock(), self.w.turn);
        let stores = if self.w.stage == 1. { 1. } else { 0. };
        let cost = [(Kind::Fuel, 1.), (Kind::Water, 1.), (Kind::Stores, stores)];
        let mut paid = IndexMap::new();
        for q in &mut a.squadrons {
            let Some(p) = self.crew(q).filter(|p| p.side == self.side && p.kind == "ground-support") else { continue };
            let Some(h) = p.hex().filter(|h| battlefield(h)) else { continue };
            let id = &p.id;
            let supplied = if let Some(&ok) = paid.get(id) {
                ok
            } else {
                let ids = std::slice::from_ref(id);
                let ok = q.service.get() == Some(&now) || self.has_logistics()
                    && cost.iter().all(|&(kind, n)| self.available(h, kind, ids) >= n);
                if ok && q.service.get() != Some(&now) {
                    for (kind, n) in cost {
                        self.consume(h, kind, n, ids)?;
                    }
                }
                paid.insert(id.clone(), ok);
                ok
            };
            if supplied {
                q.service.set(now);
                if stores > 0. {
                    q.served.set(turn);
                }
            }
        }
        Ok(())
    }

    /// §38. Service, refit, fuel and bombs at each field.
    pub fn refit(&mut self, air: &mut Air, side: Side, strategic: bool) -> Res<()> {
        let (now, turn) = (self.clock(), self.w.turn);
        if now == air.start {
            return Ok(());
        }
        if air.counted() && !strategic {
            self.on(side, |r| r.supply_ground_crews(air.wing_mut(side)))?;
        }
        let single = air.single.yes();
        let (mut restored, mut pending) = (0., 0.);
        let mut used: Vec<((String, bool), f64)> = vec![];
        let (own, others): (Vec<usize>, Vec<usize>) = (0..air.wing(side).squadrons.len()).partition(|&i| {
            let a = air.wing(side);
            self.crewed(air, a, &a.squadrons[i], &a.squadrons[i].base)
        });
        let mut done: Vec<(usize, [f64; 2])> = vec![];
        for i in own.into_iter().chain(others) {
            let a = air.wing(side);
            let q = &a.squadrons[i];
            if q.qty == 0. || strategic != (q.strategic == turn) {
                continue;
            }
            let h = q.base.clone();
            let Some((slot, b)) = a.station_slot(q).zip(a.station(q)) else { continue };
            let key = (h.clone(), slot);
            let row = used.iter().position(|u| u.0 == key);
            let taken = row.map_or(0., |r| used[r].1);
            // §60.42. The second type of a squadron takes no place of its own.
            let first = a.mate(i).filter(|&j| a.squadrons[j].crew.get() == q.crew.get() && done.iter().any(|d| d.0 == j));
            if !b.open() || taken >= b.capacity && first.is_none() {
                continue;
            }
            let spent = |j: usize| done.iter().find(|d| d.0 == j).map_or([0.; 2], |d| d.1);
            let most = |j: usize| limits(&a.squadrons[j].nation, turn)[1];
            let foreign = !self.crewed(air, a, q, &h);
            let crew = if foreign {
                (0..a.squadrons.len()).find(|&j| {
                    let c = &a.squadrons[j];
                    self.crewed(air, a, c, &h) && (air.counted() || c.qty != 0. && a.station_slot(c) == Some(slot)) && spent(j).iter().any(|&n| n < most(j))
                })
            } else {
                first.or(Some(i))
            };
            let Some(crew) = crew else { continue };
            let [mends, fills] = if foreign || first.is_some() { spent(crew).map(|n| (most(crew) - n).max(0.)) } else { [f64::INFINITY; 2] };
            let share = taken + if maltese(&h) { q.qty / 18. } else if first.is_some() { 0. } else { 1. };
            match row {
                Some(r) => used[r].1 = share,
                None => used.push((key, share)),
            }
            let (waiting, dry) = (q.qty - q.ready, q.qty - q.fuelled);
            let q = &a.squadrons[crew];
            // Under F162 A the separate strategic maintenance has no
            // upkeep step. An unpaid tactical crew cannot repair planes,
            // but fuel and ammunition are still purchased separately.
            let can_repair = !air.counted() || strategic || !battlefield(&h) || q.service.get() == Some(&now);
            if !air.counted() && q.service.get() != Some(&now) {
                let stores = if q.served.get() == Some(&turn) { 0. } else { 1. };
                if !self.bill(side, &h, &[(Kind::Stores, stores), (Kind::Fuel, 1.), (Kind::Water, 1.)])? {
                    let q = &air.wing(side).squadrons[i];
                    pending += q.qty - q.ready.min(q.fuelled).min(q.armed);
                    continue;
                }
                let q = &mut air.wing_mut(side).squadrons[crew];
                q.served.set(turn);
                q.service.set(now);
            }
            let before = self.aircraft_ready(air, &air.wing(side).squadrons[i]);
            let q = &mut air.wing_mut(side).squadrons[i];
            let (mended, filled) = (if can_repair { waiting.min(mends) } else { 0. }, dry.min(fills));
            match done.iter_mut().find(|d| d.0 == crew) {
                Some(d) => d.1 = [d.1[0] + mended, d.1[1] + filled],
                None => done.push((crew, [mended, filled])),
            }
            if mended > 0. {
                if !self.bill(side, &h, &[(Kind::Stores, 1.)])? {
                    pending += q.qty - q.ready;
                    continue;
                }
                let nation = match q.make.get().unwrap_or(&q.nation).as_str() {
                    "it" => 2.,
                    "de" => 1.,
                    _ => 0.,
                };
                if single {
                    // §38.39. Two dice for each plane.
                    for _ in 0..mended as usize {
                        let n = self.roll()? + self.roll()? + if foreign { 2. } else { 0. };
                        q.ready += f64::from(u8::from(n <= 8. - nation));
                    }
                } else {
                    let n = self.roll()? + nation + f64::from(u8::from(foreign));
                    let pct = charts().refit.iter().find(|r| r.0.is_some_and(|(low, high)| n >= low && n <= high)).map_or(0., |r| r.1);
                    q.ready += (mended * pct / 100.).ceil();
                }
            }
            let full = q.fuelled + filled;
            while q.fuelled < full {
                let fuel = q.fuel_debt.first().copied().filter(|&n| n != 0.).unwrap_or(q.fuel()[0].fuel);
                if !self.bill(side, &h, &[(Kind::Fuel, fuel)])? {
                    break;
                }
                q.fuelled += 1.;
                if !q.fuel_debt.is_empty() {
                    q.fuel_debt.remove(0);
                }
            }
            q.fuel_debt.truncate((q.qty - q.fuelled) as usize);
            q.arm_debt = q.arm_debt.min(q.qty - q.armed);
            if q.armed < q.qty {
                // One point for the squadron's TacAir if it used any, and
                // one for each plane's bombs (§38.43, §38.44, §50.2).
                let guns = f64::from(u8::from(q.guns.yes() || q.qty - q.armed > q.arm_debt));
                let bombs = q.arm_debt.min((self.field_stock(side, &h, Kind::Ammo) - guns).max(0.));
                let armed = q.qty - q.armed - q.arm_debt + bombs;
                if armed != 0. && self.bill(side, &h, &[(Kind::Ammo, guns + bombs)])? {
                    q.armed += armed;
                    q.arm_debt -= bombs;
                    q.guns.clear();
                }
            }
            let q = &air.wing(side).squadrons[i];
            restored += (self.aircraft_ready(air, q) - before).max(0.);
            pending += q.qty - q.ready.min(q.fuelled).min(q.armed);
        }
        if restored != 0. || pending != 0. {
            self.emit(format!("{} maintenance · {} returned to readiness, {} pending (§38)", side_name(side), num(restored), num(pending)));
        }
        Ok(())
    }

    /// §42.35. Cargo flown in is handed out with the next supplies.
    pub fn deliver_air(&mut self, air: &mut Air) -> Res<()> {
        let side = self.side;
        for x in std::mem::take(&mut air.wing_mut(side).deliveries) {
            if self.troops(side.other(), &x.h).is_empty() {
                self.give(side, &x.h, Kind::parse(&x.good).ok_or("Invalid air cargo")?, x.amount)?;
                self.emit(format!("{} · {} {} distributed from airlift (§42.35)", x.h, num(x.amount), x.good));
            } else {
                self.emit(format!("{} · airlift lost to enemy occupation", x.h));
            }
        }
        Ok(())
    }

    pub fn begin_air(&mut self, air: &mut Air) -> Res<()> {
        let (side, now) = (self.side, self.clock());
        let strategic = matches!(self.w.phase.as_str(), "air-plan" | "strategic-air");
        let a = air.wing_mut(side);
        a.pilot_menu.clear();
        a.abort_menu.clear();
        a.target = None;
        a.grid.set(None);
        a.via.set(None);
        a.flight_size.set(Some(0.));
        a.visited.set(vec![]);
        if (strategic || self.w.phase == "air") && let Some(Some(list)) = a.training.get_mut().map(Option::take) {
            let (arrived, waiting): (Vec<_>, Vec<_>) = list.into_iter().partition(|t| t.due <= now);
            for t in arrived {
                let q = a.squad_mut(&t.to)?;
                q.pilots.push(t.rating);
                q.pilots.sort_by(|x, y| y.total_cmp(x));
                self.emit(format!("{} · {} receives pilot +{} (§40.1)", side_name(side), t.to, num(t.rating)));
            }
            a.training.set(Some(waiting));
        }
        if strategic {
            self.enforce_bases(a);
            if side == Side::Axis && air.cw.bases.contains_key(MALTA) && air.axis.orders.is_empty() {
                air.cw.open_island();
            }
            air.wing_mut(side).commitment = None;
            return Ok(());
        }
        if self.w.phase == "maintenance" {
            return self.return_strategic(a);
        }
        if self.w.phase != "air" {
            return Ok(());
        }
        self.reinforce(a)?;
        self.enforce_bases(a);
        let (due, waiting): (Vec<_>, Vec<_>) = std::mem::take(&mut a.queue).into_iter().partition(|x| x.due <= now);
        a.queue = waiting;
        for x in due {
            let i = a.at(&x.id)?;
            let base = a.squadrons[i].base.clone();
            let back = x.plane && (x.crash.yes() || self.bill(side, &base, &[(Kind::Fuel, 1.), (Kind::Stores, 1.)])?);
            if x.plane && !back {
                a.losses += 1.;
            }
            let q = &mut a.squadrons[i];
            if back {
                q.qty += 1.;
                if q.fuel().iter().any(|x| x.bombload != 0.) {
                    q.arm_debt += 1.;
                }
            }
            if x.pilot != 0. {
                q.pilots.push(x.pilot);
            }
        }
        let mut sandy: IndexMap<String, Vec<usize>> = IndexMap::new();
        for i in 0..a.squadrons.len() {
            let q = &air.wing(side).squadrons[i];
            if q.qty == 0. || !battlefield(&q.base) {
                continue;
            }
            let h = q.base.clone();
            if !self.troops(side.other(), &h).is_empty() {
                self.occupy(air, side, &h);
            } else if self.v.sand(&h) {
                sandy.entry(h).or_default().push(i);
            }
        }
        // §38.37: a fifth of all the refitted planes in the hex, rounded up once.
        for list in sandy.values() {
            let all = &mut air.wing_mut(side).squadrons;
            let mut owed = (list.iter().fold(0., |n, &i| n + all[i].ready) / 5.).ceil();
            while owed > 0. {
                for &i in list {
                    if owed > 0. && all[i].ready > 0. {
                        all[i].ready -= 1.;
                        owed -= 1.;
                    }
                }
            }
        }
        Ok(())
    }

    pub fn finish_air(&mut self, air: &mut Air) -> Res<()> {
        let side = self.side;
        let a = air.wing_mut(side);
        a.pilot_menu.clear();
        a.abort_menu.clear();
        a.target = None;
        a.grid.set(None);
        a.via.set(None);
        a.flight_size.set(Some(0.));
        if self.w.phase == "air-plan" {
            return Ok(());
        }
        if self.w.phase == "maintenance" {
            self.refit(air, side, true)?;
            let early = self.w.group == 1 && self.w.turn < 3. || self.w.group == 2 && self.w.turn < 27.;
            if side == Side::Cw && !early {
                for b in air.cw.bases.values_mut().filter(|b| maltese(&b.hex) && b.capacity < b.maximum) {
                    let before = b.capacity;
                    let n = charts().malta_repair[self.roll()? as usize - 1];
                    b.capacity = b.maximum.min(b.capacity + n);
                    if b.capacity > before {
                        let name = b.name.get().map_or(MALTA, String::as_str);
                        self.emit(format!("{name} · air capacity {} → {} (§44.13)", num(before), num(b.capacity)));
                    }
                }
            }
            return Ok(());
        }
        if self.w.phase == "air" && let Some(d) = self.suez(a) {
            let used = d.previous + f64::from(u8::from(d.block));
            a.suez.set(crate::fleet::Suez { month: d.month, used, ..Default::default() });
        }
        if self.w.phase == "air" && self.w.last_side {
            self.deploy(air);
            self.scouted(air);
            for side in SIDES {
                let choices: Dict<String> = self.patrol_choices(air, side).into_iter().filter(|(_, to)| to.len() > 1)
                    .map(|(h, to)| (h, to[0].clone())).collect();
                if !choices.is_empty() {
                    air.wing_mut(side).prey.set(choices);
                }
            }
            if self.scrambled(air) || SIDES.iter().any(|&side| air.wing(side).prey.is_some()) || SIDES.iter().any(|&side| !air.wing(side).scouted.list().is_empty()) {
                air.placed.set(true);
                return Ok(());
            }
        }
        if self.w.last_side {
            if self.w.phase != "strategic-air" && !air.joined.yes() {
                self.join_battles(air)?;
                self.name_fights(air);
                air.joined.set(true);
                if SIDES.iter().any(|&side| air.decides(side)) {
                    air.placed.set(true);
                    return Ok(());
                }
            }
            air.placed.clear();
            self.resolve_air(air)?;
            air.joined.clear();
            for side in SIDES {
                let a = air.wing_mut(side);
                a.fights.clear();
                a.abort_menu.clear();
                a.scouted.clear();
                a.stated.clear();
                a.prey.clear();
            }
            if self.w.phase != "strategic-air" {
                for side in SIDES {
                    self.refit(air, side, false)?;
                }
            }
        }
        Ok(())
    }

    /// §§34.73, 37.13. One counter for each class of plane over a hex; a
    /// scramble is still on the ground (§40.3).
    fn counters(&self, air: &Air, side: Side) -> Res<IndexMap<String, Vec<&'static str>>> {
        let a = air.wing(side);
        let mut out: IndexMap<String, Vec<&'static str>> = IndexMap::new();
        for o in a.orders.iter().filter(|o| o.mission != "scramble") {
            let q = &a.squadrons[a.at(&o.id)?];
            let class = match o.mission.as_str() {
                "cap" | "escort" | "recon" => if q.fighter() { "fighter" } else { "bomber" },
                m if carries_troops(m) || cargo_mission(m) => "transport",
                m if q.fighter() && (m.starts_with("strafe") || m == "transfer") => "fighter",
                _ => "bomber",
            };
            let list = out.entry(o.h.clone()).or_default();
            if !list.contains(&class) {
                list.push(class);
            }
        }
        for list in out.values_mut() {
            list.sort_by_key(|c| ["fighter", "bomber", "transport"].iter().position(|x| x == c));
        }
        Ok(out)
    }
    fn deploy(&mut self, air: &Air) {
        for side in SIDES {
            for (h, list) in self.counters(air, side).unwrap_or_default() {
                self.emit(format!("{h} · {} counters · {} (§37.13)", side_name(side), list.join(", ")));
            }
        }
    }
    /// §42.24. With enemy reconnaissance out, a side may misstate the units
    /// under any enemy planes. All those hexes are listed, so that the list
    /// does not tell which planes scout.
    fn scouted(&self, air: &mut Air) {
        for side in SIDES {
            let enemy = &air.wing(side.other()).orders;
            let held = |h: &str| battlefield(h) && !self.troops(side, h).is_empty();
            if enemy.iter().any(|o| o.mission == "recon" && held(&o.h)) {
                let over = crate::data::unique(enemy.iter().filter(|o| o.mission != "scramble").map(|o| o.h.clone()).filter(|h| held(h)));
                air.wing_mut(side).scouted.set(over);
            }
        }
    }
    /// Whether planes stand ready to scramble at an enemy over the map.
    fn scrambled(&self, air: &Air) -> bool {
        SIDES.iter().any(|&side| air.scrambles(side).next().is_some()
            && air.wing(side.other()).orders.iter().any(|o| o.mission != "scramble"))
    }

    pub fn air_summary(&self, air: &Air) -> Vec<String> {
        let (side, now, phase) = (self.side, self.clock(), self.w.phase.as_str());
        let a = air.wing(side);
        let q: Vec<&Squadron> = a.squadrons.iter().filter(|q| q.qty != 0.).collect();
        let sum = |f: &dyn Fn(&Squadron) -> f64| q.iter().fold(0., |n, q| n + f(q));
        let mut lines = vec![
            format!("{} ready · {} aircraft · {} squadrons", num(sum(&|q| self.planes_ready(air, q))), num(sum(&|q| q.qty)), q.len()),
            format!("{} sorties · {} lost · {} rated pilots", num(a.sorties), num(a.losses), num(sum(&|q| q.pilots.len() as f64))),
        ];
        if let Some(list) = a.training.get().and_then(Option::as_deref).filter(|l| !l.is_empty()) {
            let first: Vec<String> = list.iter().take(3).map(|t| {
                let wait = if t.due > now { format!("{} stages", num(t.due - now)) } else { "next phase".into() };
                format!("+{} to {} · {wait}", num(t.rating), t.to)
            }).collect();
            lines.push(format!("{} pilots transferring · {}", list.len(), first.join(", ")));
        }
        if !a.waiting.is_empty() {
            lines.push(format!("{} awaiting a free airfield slot", num(a.waiting.iter().fold(0., |n, w| n + w.qty))));
        }
        if phase == "scramble" && air.joined.yes() {
            for x in a.fights.list() {
                lines.push(format!("{}{} · {}", x.h, if x.night { " by night" } else { "" }, self.meeting(air, x)));
            }
        } else if phase == "scramble" {
            for side in SIDES {
                let list: Vec<String> = self.counters(air, side).unwrap_or_default().iter()
                    .map(|(h, c)| format!("{h} {}", c.join(", "))).collect();
                if !list.is_empty() {
                    lines.push(format!("{} counters · {}", side_name(side), list.join(" · ")));
                }
            }
        }
        if phase == "air" && let Some(d) = self.suez(a) {
            lines.push(format!("Crete · {} · {} Suez stages left", if d.block { "Suez duty" } else { "bombing open" }, num(d.required)));
        }
        if let Some(via) = a.via() {
            lines.push(format!("Next flight via {via}"));
        }
        if let Some(grid) = a.grid() {
            lines.push(format!("Select a sector · {grid}"));
        }
        if let Some(target) = &a.target {
            let size = a.flight_size();
            let planes = if size != 0. { format!("{} planes", num(size)) } else { "all ready".into() };
            lines.push(format!("Flight to {target} · {planes} · filter by Flight size to change"));
        }
        if !a.orders.is_empty() {
            let last: Vec<String> = a.orders.iter().skip(a.orders.len().saturating_sub(3)).map(|o| {
                let recall = o.abort.get().map_or(String::new(), |x| {
                    format!(" · recall {}{}", num(x.count + o.extra), match x.condition.as_str() { "contact" => " on CAP", "outnumbered" => " if outnumbered", _ => "" })
                });
                format!("{} {} {}{recall}", o.id, title(&o.mission).unwrap_or(""), o.h)
            }).collect();
            lines.push(format!("{} sealed · {}", a.orders.len(), last.join(", ")));
        }
        if let Some(i) = a.intake.get().filter(|i| i.stage == now && i.sent < i.quota) {
            lines.push(format!("Malta · up to {} new arrivals may be assigned this month", num(i.quota - i.sent)));
        }
        if side == Side::Cw && phase == "strategic-air" && a.island().next().is_some() {
            let list: Vec<String> = a.island().map(|b| {
                format!("{} {}/{}", b.name.get().map_or(MALTA, String::as_str), num(b.capacity), num(b.aa.num()))
            }).collect();
            lines.push(format!("Malta · levels/AA · {}", list.join(" · ")));
        }
        if phase == "air-plan" {
            let set = a.squadrons.iter().filter(|q| q.assigned.get() == Some(&self.w.turn));
            lines.push(format!("{} squadrons set aside · the others fly land support", set.count()));
        }
        if phase == "strategic-air" && let Some(c) = &a.commitment {
            lines.push(format!("Malta · {}", match c.row.as_deref() {
                Some(row) => format!("{}% + {}% extra", num(row[0]), num(row[1])),
                None => "no raid this turn".into(),
            }));
        }
        let mut stations: Vec<(&str, f64)> = vec![];
        for q in &q {
            let n = self.planes_ready(air, q);
            match stations.iter_mut().find(|s| s.0 == q.base) {
                Some(s) => s.1 += n,
                None => stations.push((&q.base, n)),
            }
        }
        stations.sort_by(|x, y| y.1.total_cmp(&x.1));
        let list: Vec<String> = stations.iter().take(6).map(|(h, n)| format!("{h} {}", num(*n))).collect();
        lines.push(format!("Ready by field · {}", list.join(" · ")));
        lines
    }
}
