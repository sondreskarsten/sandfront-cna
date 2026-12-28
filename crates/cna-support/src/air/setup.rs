//! Opening air forces, new aircraft and pilots (§§34, 35, 60–64).
use super::*;
use crate::charts::{AirForce, Withdrawal};
use crate::fleet::{Held, Intake};
use crate::record::{Dict, num};
use serde_json::Value;

const ALIASES: [(&str, usize); 65] = [
    ("CR.42", 46), ("CR.32", 45), ("Ba.65", 53), ("Ba.88", 54), ("SM.79", 62), ("SM.81", 63), ("Ca.309", 56), ("Ro.37bis", 61),
    ("Z.501", 58), ("BR.20", 55), ("Z.1007bis", 60), ("Z.1007", 60), ("G.50", 50), ("MC.200", 48), ("MC.202", 49), ("Ju87D", 76),
    ("Ju88", 77), ("Ju88D", 77), ("He111", 72), ("Bf109E", 65), ("Bf109F", 66), ("Bf109G", 67), ("Bf110C", 68), ("Lysander", 36),
    ("Bombay", 32), ("Sunderland", 39), ("Blenheim I", 30), ("Blenheim IV", 31), ("Blenheim IVF", 2), ("Gladiator", 4),
    ("Sea Gladiator", 13), ("Hurricane I", 5), ("Hurricane IIA", 6), ("Hurricane IIB", 7), ("Hurricane IIC", 8), ("Hurricane IID", 9),
    // Uncharted models use the scenario aircraft IDs (F201 A). This maps
    // incoming names only. Never reinterpret a saved squadron's chart index.
    ("Hurricane IIE", 9), ("Morane 406", 21), ("Potez 63/11", 38), ("Valentia", 42), ("Swordfish", 40), ("Beaufighter", 0),
    ("Beaufighter IC", 0), ("Beaufighter VIF", 1), ("Tomahawk", 17), ("Boston", 33), ("Boston III", 33), ("Maryland", 37),
    ("Wellington I", 43), ("Wellington IC", 43), ("Wellington II", 43), ("Wellington V", 44), ("Wellington (model not printed)", 43),
    ("Spitfire VB", 15), ("Spitfire VC", 16), ("Kittyhawk I", 10), ("Kittyhawk II", 11), ("Kittyhawk III", 12),
    ("Mitchell II", 26), ("Baltimore", 28), ("Baltimore I", 28), ("Baltimore II", 28), ("Baltimore III", 28), ("Albacore", 22), ("Hudson", 35),
];

pub fn model_of(name: &str) -> Res<f64> {
    if let Some(i) = charts().planes.iter().position(|p| p.name == name) {
        return Ok(i as f64);
    }
    let key = name.split(" (printed").next().unwrap_or(name);
    ALIASES.iter().find(|a| a.0 == key).map(|a| a.1 as f64).ok_or_else(|| format!("Unrecognised aircraft {name}"))
}

#[cfg(test)]
#[test]
fn uncharted_aircraft_use_the_f201_ratings() {
    for (name, proxy) in [
        ("Hurricane IIE", "Hurricane Mk. IID"),
        ("Wellington II", "Wellington Mk. I"),
        ("Wellington V", "Wellington Mk. IV"),
        ("Wellington (model not printed)", "Wellington Mk. I"),
        ("Baltimore II", "A-30 Baltimore I"),
        ("Baltimore III", "A-30 Baltimore I"),
    ] {
        let model = model_of(name).unwrap();
        assert_eq!(model, model_of(proxy).unwrap(), "{name}");
        assert_eq!(charts().planes[model as usize].name, proxy);
    }
}

/// The first hex number written in a text.
fn printed_hex(text: &str) -> Option<&str> {
    (0..text.len()).filter_map(|i| text.get(i..i + 5)).find(|h| battlefield(h))
}

/// Fixed symbols and maximum levels of the Malta inset. Hal Far's symbol is
/// at M0505, one hex east of its printed place label.
const INSET: [(&str, &str, f64); 6] = [
    ("M0802", "Takali", 6.), ("M0704", "Luqa", 6.), ("M0604", "Safi", 6.), ("M0505", "Hal Far", 6.), ("M0506", "Kalafrana", 3.),
    ("M0805", "Valletta", 1.),
];

pub fn front(group: usize, side: Side) -> &'static str {
    let row = [["C4020", "C4021"], ["A1816", "A4829"], ["C4414", "C4807"], ["D3329", "E3109"]][group - 1];
    row[usize::from(side == Side::Cw)]
}

struct Delivery<'n> {
    nation: &'n str,
    name: &'n str,
    total: f64,
    fit: f64,
    prefer: Option<&'n str>,
    reinforcement: bool,
}

impl Wing {
    fn assign(&mut self, reinforcement: bool, i: usize, n: f64) {
        if reinforcement && !self.axis() && let Some(intake) = self.intake.get_mut() {
            *intake.planes.entry(self.squadrons[i].id.clone()).or_default() += n;
        }
    }
    /// A base of the rear areas that can take aircraft as they arrive.
    fn receives(&self, h: &str) -> bool {
        let offmap = self.bases.get(h).is_some_and(|b| b.offmap);
        if self.axis() {
            return offmap;
        }
        !maltese(h) && (matches!(h, "E3613" | "E3714" | "E1730" | "E1829" | "E1830" | "E1930" | "E1931") || offmap && h != "Ethiopia")
    }
    fn free_slot(&self, h: &str) -> bool {
        self.bases.get(h).is_some_and(|b| self.slots(h) < b.capacity)
    }
    fn choose_base(&self, group: usize, boat: bool, pref: Option<&str>) -> Option<String> {
        let candidate = |h: &str| self.bases.get(h).is_some_and(|b| h == MALTA || boat == b.water) && self.free_slot(h);
        if let Some(h) = pref.filter(|h| candidate(h)) {
            return Some(h.into());
        }
        let dest = pref.filter(|h| battlefield(h)).unwrap_or(front(group, self.side?));
        let far = |h: &str| if battlefield(h) { direct(h, dest) } else { 300. };
        self.bases.keys().filter(|h| *h != MALTA && candidate(h)).min_by(|a, b| far(a).total_cmp(&far(b))).cloned()
    }
    fn add_aircraft(&mut self, group: usize, turn: f64, d: Delivery) -> Res<()> {
        let proto = Squadron { nation: d.nation.into(), model: model_of(d.name)?, ..Squadron::default() };
        let (boat, strategic, total) = (proto.boat(), proto.strategic(), d.total);
        let largest = limits(d.nation, turn)[1];
        let max_at = |h: &str| if south(h) && strategic { 12. } else { largest };
        let med = if d.prefer.is_none() && strategic { (total * 0.75).ceil() } else { 0. };
        let (mut fit, mut remaining) = (d.fit, total);
        while remaining > 0. {
            let added = total - remaining;
            let mut dest = d.prefer;
            if added < med {
                dest = Some(if turn >= 35. && added < (total * 0.5).ceil() { "Crete" } else { "Sicily" });
            }
            if d.reinforcement && dest.is_none() {
                dest = Some(match (self.axis(), boat) {
                    (false, true) => "Port Said",
                    (false, false) => "E3613",
                    (true, true) => "B5331",
                    (true, false) => "Sicily",
                });
            }
            if d.reinforcement {
                let room = |q: &Squadron| max_at(&q.base) - q.qty - self.queued(&q.id);
                let found = self.squadrons.iter().position(|q| {
                    q.qty != 0. && q.model == proto.model && q.nation == d.nation && self.receives(&q.base) && room(q) > 0.
                        && q.strategic != turn && (!strategic || Some(q.base.as_str()) == dest)
                });
                if let Some(i) = found {
                    let n = room(&self.squadrons[i]).min(remaining);
                    let q = &mut self.squadrons[i];
                    q.qty += n;
                    q.fuelled += n;
                    q.armed += n;
                    q.ready += fit.min(n);
                    self.assign(true, i, n);
                    fit = (fit - n).max(0.);
                    remaining -= n;
                    continue;
                }
            }
            let base = if d.reinforcement {
                dest.into_iter().chain(self.bases.keys().map(String::as_str)).find(|h| {
                    self.bases.get(*h).is_some_and(|b| self.receives(h) && b.water == boat) && self.free_slot(h)
                }).map(str::to_owned)
            } else {
                self.choose_base(group, boat, dest)
            };
            let Some(h) = base else {
                if !d.reinforcement {
                    // The automatic §62.33 deployment runs out of land slots.
                    // Keep the unplaced setup flights off the mission roster.
                    if group == 3 && d.nation == "cw" && d.prefer.is_none() && !boat {
                        let qty = remaining.min(largest);
                        let mut held = Held { name: d.name.into(), nation: d.nation.into(), qty, ..Held::default() };
                        held.setup_ready.set(fit.min(qty));
                        self.waiting.push(held);
                        remaining -= qty;
                        fit -= fit.min(qty);
                        continue;
                    }
                    return Err(format!("No air base for {}", d.name));
                }
                match self.waiting.iter_mut().find(|w| w.setup_ready.is_none() && w.name == d.name && w.nation == d.nation) {
                    Some(held) => held.qty += remaining,
                    None => self.waiting.push(Held { name: d.name.into(), nation: d.nation.into(), qty: remaining, ..Held::default() }),
                }
                return Ok(());
            };
            let count = remaining.min(max_at(&h)).min(if added < med { med - added } else { remaining });
            let ready = fit.min(count);
            let id = self.next_id();
            self.squadrons.push(Squadron { id, base: h, qty: count, ready, fuelled: count, armed: count, ..proto.clone() });
            self.assign(d.reinforcement, self.squadrons.len() - 1, count);
            remaining -= count;
            fit -= ready;
        }
        Ok(())
    }
    fn add_pilots(&mut self, nation: &str, ratings: &[(f64, f64)], malta: bool) {
        let mut ratings = ratings.to_vec();
        ratings.sort_by(|a, b| b.0.total_cmp(&a.0));
        for (rating, count) in ratings {
            for _ in 0..count as usize {
                let next = self.squadrons.iter_mut().filter(|q| {
                    q.fighter() && q.nation == nation && (q.base == MALTA) == malta && q.qty != 0. && (q.pilots.len() as f64) < q.qty
                }).min_by(|x, y| x.pilots.len().cmp(&y.pilots.len()).then(y.ready.total_cmp(&x.ready)));
                let Some(q) = next else { break };
                q.pilots.push(rating);
                q.pilots.sort_by(|x, y| y.total_cmp(x));
            }
        }
    }
    /// Spread the one Malta record of a set-up over the fields of the inset.
    pub fn open_island(&mut self) {
        let Some(pool) = self.bases.shift_remove(MALTA) else { return };
        let mut roster: Vec<usize> = (0..self.squadrons.len()).filter(|&i| self.squadrons[i].base == MALTA).collect();
        let total = pool.capacity;
        let boats = f64::from(u8::from(roster.iter().any(|&i| self.squadrons[i].boat())));
        let sea = total.min(4.).min(boats.max((total / 7.).floor()));
        let mut levels = [0., 0., 0., 0., sea.min(3.), (sea - 3.).max(0.)];
        for i in 0..(total - sea) as usize {
            levels[i % 4] += 1.;
        }
        let guns = self.aa.num();
        let (mut allocated, mut before) = (0., 0.);
        for (i, (h, name, max)) in INSET.into_iter().enumerate() {
            self.add_base(h, max, i >= 4, levels[i]);
            allocated += levels[i];
            let current = if total != 0. { (allocated * guns / total + 0.5).floor() } else if i == 0 { 0. } else { guns };
            let b = &mut self.bases[h];
            b.name.set(name.into());
            b.aa.set(current - before);
            before = current;
        }
        roster.sort_by(|&x, &y| self.squadrons[y].qty.total_cmp(&self.squadrons[x].qty));
        for i in roster {
            let boat = self.squadrons[i].boat();
            let room = |b: &Base| b.capacity * 18. - self.on_field(&b.hex);
            let best = self.island().filter(|b| b.water == boat).min_by(|x, y| room(y).total_cmp(&room(x))).map(|b| b.hex.clone());
            if let Some(h) = best {
                self.squadrons[i].base = h;
            }
        }
    }
}

fn ratings(list: &Option<Dict<f64>>) -> Option<Vec<(f64, f64)>> {
    list.as_ref().map(|d| d.iter().map(|(k, &n)| (k.parse().unwrap_or(0.), n)).collect())
}

impl<'a> Run<'a> {
    fn fields(&self, side: Side, a: &mut Wing) {
        let d = charts();
        let g = &d.groups[self.w.group - 1];
        let (cw, group, turn) = (side == Side::Cw, self.w.group, self.w.turn);
        let mut base = |h: &str, max: f64, water: bool| a.add_base(h, max, water, max);
        if cw {
            for row in d.off_map.iter().filter(|r| r.name != "Ethiopia" || turn >= 35.) {
                let h = row.name.split(" (").next().unwrap_or("");
                // §62.33, F218 A. Only the four named off-map sites open.
                let max = match (group, h) {
                    (3, "Abu Seier" | "Fayid") => 1.,
                    (3, "Port Said" | "Kabrit") => row.maximum,
                    (3, _) => continue,
                    _ => row.maximum,
                };
                base(h, max, row.name.starts_with("Port Said"));
            }
        } else {
            base("Sicily basin", 999., true);
            for port in ["Tripolitania", "Tripoli", "Gabes", "Tunis"] {
                base(port, 6., false);
            }
            for port in ["Italy", "Sicily", "Crete"] {
                if port != "Crete" || turn >= 35. {
                    base(port, 999., false);
                }
            }
        }
        if cw {
            let m = &g.commonwealth.malta;
            let level = m.capacity_sgsu.or(m.capacity_squadrons).unwrap_or(if m.capacity == "full" { 28. } else { m.capacity.as_f64().unwrap_or(0.) });
            if self.w.scenario != "the-last-chance" {
                a.add_base(MALTA, 28., false, level);
            }
            a.aa.set(m.aa_points);
        }
        let mut base = |h: &str, max: f64, water: bool| a.add_base(h, max, water, max);
        let own = if cw { &g.commonwealth } else { &g.axis };
        let spec = if g.air_facilities.is_null() { &own.air_facilities } else { &g.air_facilities };
        for (kind, max, sea) in [("airfields", 6., false), ("landing_strips", 1., false), ("flying_boat_basins", 3., true), ("alighting_areas", 1., true)] {
            for entry in spec[kind].as_array().into_iter().flatten().filter_map(Value::as_str) {
                let Some(h) = printed_hex(entry).filter(|_| !entry.contains("off-map")) else { continue };
                // §60.5 misprints this airfield. Sheet E and §§61.33, 62.33 put
                // Amiriya at E3212. The El Alamein dump at E2212 is separate.
                let h = if group == 1 && kind == "airfields" && entry == "Amiriya E2212" { "E3212" } else { h };
                // §60.5 shares one list. Sidi Omar lies on the Egyptian side of the
                // C3618–C3718 border, so the opening Commonwealth wing takes the strip.
                let egypt = h.starts_with(['D', 'E']) || matches!(h, "C3618" | "C3926" | "C4131" | "C4021" | "C0127");
                if group == 1 && cw != egypt {
                    continue;
                }
                base(h, max, sea);
            }
        }
        let mut all = |list: &[&str], max: f64, water: bool| list.iter().for_each(|h| base(h, max, water));
        match (group, cw) {
            (2, true) => all(&["A4130", "C4108", "C4021"], 1., false),
            (2, false) => {
                all(&["A1715"], 6., false);
                all(&["A1714"], 1., false);
            }
            (3, false) => {
                all(&["C4108", "C4218", "C4419"], 1., false);
                all(&["B5331"], 3., true);
            }
            (3, true) => all(&["E3614"], 3., true),
            (4, true) => {
                all(&["E3212", "E3211", "E3213", "E3312", "E3313", "E3112", "E3109", "E3613", "E1730", "E3817", "E3512"], 6., false);
                all(&["E2418", "E2024", "E2025", "E2132"], 1., false);
                all(&["E3614"], 3., true);
                all(&["E3815"], 1., true);
            }
            (4, false) => {
                all(&["D3329", "D3227", "D3323", "D3418", "D3714", "C4414", "C4507", "B5526", "A4829"], 6., false);
                all(&["D3416", "D3516", "D3520", "D3903", "D3231", "C4020", "C3926", "C4131"], 1., false);
                all(&["B5331"], 3., true);
                all(&["B5925"], 1., true);
            }
            _ => {}
        }
    }

    fn enlist(&self, a: &mut Wing, spec: &AirForce, nation: &str, home: Option<&str>) -> Res<()> {
        let (group, turn) = (self.w.group, self.w.turn);
        let mut add = |name: &str, total: f64, fit: f64, prefer: Option<&str>| {
            a.add_aircraft(group, turn, Delivery { nation, name, total, fit, prefer, reinforcement: false })
        };
        for (name, &[total, fit]) in &spec.planes_total_refitted {
            add(name, total, fit, home)?;
        }
        for (name, &n) in &spec.planes_refitted {
            add(name, n, n, home)?;
        }
        for (name, &[total, fit]) in &spec.crete_total_refitted {
            add(name, total, fit, Some("Crete"))?;
        }
        for line in if spec.squadrons.is_empty() { &spec.bases } else { &spec.squadrons } {
            let at = if line.at == "Amiriya complex" { "E3212" } else { printed_hex(&line.at).unwrap_or(&line.at) };
            let at = if at == "C4907" { "C4807" } else { at };
            for (name, &n) in &line.planes {
                add(name, n, n, Some(at))?;
            }
        }
        let crews = ratings(&spec.pilots).or_else(|| ratings(&spec.pilots_italian)).unwrap_or_default();
        a.add_pilots(nation, &crews, home == Some(MALTA));
        Ok(())
    }

    fn roll_pilots(&mut self, a: &mut Wing, nation: &str) -> Res<()> {
        let d = charts();
        let table = match nation {
            "cw" => &d.cw_pilots,
            "it" => &d.it_pilots,
            _ => &d.de_pilots,
        };
        let roll = self.roll()? + self.roll()?;
        let row = table.get(&(roll as i64)).ok_or("No pilot row for this roll.")?;
        let crews: Vec<(f64, f64)> = row.iter().enumerate().map(|(i, &n)| (i as f64 + 1., n)).collect();
        a.add_pilots(nation, &crews, false);
        Ok(())
    }

    fn opening(&mut self, side: Side) -> Res<Wing> {
        let d = charts();
        let g = &d.groups[self.w.group - 1];
        let mut a = Wing { side: Some(side), levels: vec![0.; 4], last_arrival: self.w.turn, ..Wing::default() };
        self.fields(side, &mut a);
        if side == Side::Cw {
            self.enlist(&mut a, &g.commonwealth.air, "cw", None)?;
            if a.bases.contains_key(MALTA) {
                self.enlist(&mut a, &g.commonwealth.malta, "cw", Some(MALTA))?;
                a.open_island();
            }
            return Ok(a);
        }
        let force = &g.axis.air;
        self.enlist(&mut a, force.italian.as_deref().unwrap_or(force), "it", None)?;
        if let Some(german) = &force.german {
            self.enlist(&mut a, german, "de", None)?;
        }
        if self.w.group == 2 {
            for row in d.axis_planes.iter().filter(|r| r.turns[1] <= 26.) {
                for (name, &n) in &row.german {
                    a.add_aircraft(2, self.w.turn, Delivery { nation: "de", name, total: n, fit: n, prefer: None, reinforcement: false })?;
                }
            }
            self.roll_pilots(&mut a, "de")?;
        }
        Ok(a)
    }

    pub fn create_air(&mut self) -> Res<Air> {
        let start = self.clock();
        let axis = self.opening(Side::Axis)?;
        let mut air = Air { start, axis, cw: self.opening(Side::Cw)?, ..Air::default() };
        self.set_up_crews(&mut air);
        Ok(air)
    }

    /// §34.8. The aircraft and pilots due this game-turn.
    pub fn reinforce(&mut self, a: &mut Wing) -> Res<()> {
        let (turn, group) = (self.w.turn, self.w.group);
        if a.last_arrival >= turn {
            return Ok(());
        }
        a.last_arrival = turn;
        let (d, cw) = (charts(), !a.axis());
        if turn == 35. {
            a.add_base(if cw { "Ethiopia" } else { "Crete" }, 999., false, 999.);
        }
        let arrivals = if cw { &d.cw_planes } else { &d.axis_planes };
        let schedule = arrivals.iter().find(|r| r.turns[0] <= turn && r.turns[1] >= turn);
        if cw && a.island().next().is_some() {
            let month = month_of(turn);
            let total = d.cw_planes.iter().filter(|r| month_of(r.turns[0]) == month).flat_map(|r| r.planes.values()).fold(0., |n, x| n + x);
            let sent = a.intake.get().filter(|i| i.month == month).map_or(0., |i| i.sent);
            a.intake.set(Intake { month, stage: self.clock(), quota: (total / 10.).floor(), sent, ..Intake::default() });
        }
        let (mut added, mut withdrawn) = (0., 0.);
        a.retry_waiting(group, turn)?;
        if let Some(row) = schedule {
            let [from, to] = row.turns;
            let weeks = 1. + to - from;
            if turn == from {
                for order in &row.withdraw_squadrons {
                    withdrawn += a.withdraw_squadrons(order);
                }
            }
            for (planes, nation) in [(&row.planes, "cw"), (&row.italian, "it"), (&row.german, "de")] {
                for (name, &n) in planes {
                    let amount = (n / weeks).floor() + f64::from(u8::from(turn - from < n % weeks));
                    if amount != 0. {
                        a.add_aircraft(group, turn, Delivery { nation, name, total: amount, fit: 0., prefer: None, reinforcement: true })?;
                        added += amount;
                    }
                }
            }
        }
        if (7. ..=106.).contains(&turn) && (turn - 3.) % 4. == 0. {
            self.roll_pilots(a, if cw { "cw" } else { "it" })?;
            if !cw && turn >= 23. {
                self.roll_pilots(a, "de")?;
            }
        }
        if !cw && turn == 29. {
            a.add_pilots("de", &[(6., 1.)], false);
        }
        if added != 0. || withdrawn != 0. {
            self.emit(format!("{} · {} aircraft arrived, {} withdrawn (§34.8)", a.name(), num(added), num(withdrawn)));
        }
        Ok(())
    }
}

impl Wing {
    pub(super) fn retry_waiting(&mut self, group: usize, turn: f64) -> Res<()> {
        for w in std::mem::take(&mut self.waiting) {
            if let Some(&fit) = w.setup_ready.get() {
                // Retry before new arrivals. Only an open rear land slot may
                // receive an unplaced flight. It is not a new Malta intake.
                let site = ["Abu Seier", "Fayid", "Kabrit"].into_iter().find(|h| self.bases.get(*h).is_some_and(|b| b.offmap && !b.water) && self.free_slot(h));
                if let Some(h) = site {
                    self.add_aircraft(group, turn, Delivery { nation: &w.nation, name: &w.name, total: w.qty, fit, prefer: Some(h), reinforcement: false })?;
                } else {
                    self.waiting.push(w);
                }
            } else {
                self.add_aircraft(group, turn, Delivery { nation: &w.nation, name: &w.name, total: w.qty, fit: 0., prefer: None, reinforcement: true })?;
            }
        }
        Ok(())
    }

    fn withdraw_squadrons(&mut self, order: &Withdrawal) -> f64 {
        let prefer = |q: &Squadron| if order.condition.contains("Beaufighter") {
            q.label().contains("Beaufighter") && q.qty >= 12.
        } else {
            order.condition.contains("bomb") && q.fuel().iter().any(|x| x.bombload >= 9.)
        };
        let mut list: Vec<usize> = (0..self.squadrons.len()).filter(|&i| {
            let q = &self.squadrons[i];
            q.qty >= 12. && (maltese(&q.base) || q.base.starts_with('E')) && match order.kind.as_str() {
                "combat air patrol" => q.fighter(),
                "bombing" => q.fuel().iter().any(|x| x.bombload != 0.),
                _ => q.fuel().iter().any(|x| x.missions.reconnaissance.is_some()),
            }
        }).collect();
        list.sort_by(|&x, &y| {
            let (x, y) = (&self.squadrons[x], &self.squadrons[y]);
            prefer(y).cmp(&prefer(x)).then(x.qty.total_cmp(&y.qty))
        });
        let mut gone = 0.;
        for i in list.into_iter().take(order.number) {
            let q = &mut self.squadrons[i];
            gone += q.qty;
            q.disband();
            let id = q.id.clone();
            self.queue.retain(|x| x.id != id);
        }
        gone
    }
}
