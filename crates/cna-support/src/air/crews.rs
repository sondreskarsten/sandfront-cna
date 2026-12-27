//! Squadron ground support units (§§34.82, 35.1), counters of the land
//! board that the air record links to their squadrons. A record without
//! counters, of a game begun before them, has each crew with its planes.
//!
//! An off-map facility is taken to have the crews of the squadrons it
//! holds, up to its printed limit (§36.5b): a counter stands for a crew on
//! the map or on the road to it.
use super::*;
use super::fields::Order;
use crate::ledger::Effect;
use crate::orders::Offer;
use crate::record::num;

/// The hexes of Alexandria and Cairo.
pub const CITIES: [&str; 7] = ["E3613", "E3714", "E1730", "E1829", "E1830", "E1930", "E1931"];
/// The first game-turn of August 1942 (§35.18).
const USAAF: f64 = 91.;
/// The models that may share a squadron (§60.42).
const MORANE: f64 = 21.;
const POTEZ: f64 = 38.;

/// The CPA and the number of the counters printed for a nation.
fn printed(nation: &str) -> (f64, usize) {
    match nation {
        "it" => (20., 41),
        "de" => (25., 38),
        _ => (25., 50),
    }
}

impl Wing {
    /// A free counter number.
    fn next_crew(&self, nation: &str, v: &View) -> String {
        (1..).map(|n| format!("unit:{nation}:sgsu-{n}"))
            .find(|id| v.piece(id).is_none() && !self.squadrons.iter().any(|q| q.crew.is(id)))
            .unwrap_or_default()
    }
    /// Two types in one squadron have one counter (§60.42).
    fn give_crew(&mut self, i: usize, id: &str) {
        for i in std::iter::once(i).chain(self.mate(i)) {
            let q = &mut self.squadrons[i];
            q.crew.set(id.into());
            q.crew_lost.clear();
        }
    }
    /// Whether another squadron with planes has the same counter.
    fn crew_shared(&self, i: usize) -> bool {
        let q = &self.squadrons[i];
        self.squadrons.iter().enumerate().any(|(j, x)| j != i && x.qty != 0. && x.crew.is_some() && x.crew.get() == q.crew.get())
    }
    /// The largest number of squadrons a hex may have (§36.12).
    fn stands(&self, h: &str) -> f64 {
        self.bases.get(h).map_or(f64::INFINITY, |b| b.sites().fold(0., |n, b| n + b.maximum))
    }
    /// Planes change squadron on the ground, the ready ones first. Rated
    /// pilots have orders of their own (§40.13).
    fn join_planes(&mut self, from: usize, to: usize, n: f64) {
        let q = &mut self.squadrons[from];
        let (ready, fuelled, armed) = (q.ready.min(n), q.fuelled.min(n), q.armed.min(n));
        q.qty -= n;
        q.ready -= ready;
        q.fuelled -= fuelled;
        q.armed -= armed;
        let debt = q.fuel_debt.split_off(q.fuel_debt.len().min((q.qty - q.fuelled) as usize));
        let owed = (q.arm_debt - (q.qty - q.armed)).max(0.);
        q.arm_debt -= owed;
        let t = &mut self.squadrons[to];
        t.qty += n;
        t.ready += ready;
        t.fuelled += fuelled;
        t.armed += armed;
        t.fuel_debt.extend(debt);
        t.arm_debt += owed;
    }
    /// §34.82. A nation's ground support units may number this many.
    pub fn crew_limit(&self, nation: &str) -> f64 {
        let planes = self.squadrons.iter().filter(|q| q.nation == nation && battlefield(&q.base)).fold(0., |n, q| n + q.qty);
        if self.axis() { (planes / 10.).ceil() } else { (planes / 12. + 2.).ceil() }
    }
    /// §34.82. Counters beyond those printed: the Commonwealth's off-map
    /// facilities full to their printed capacity, or 30% of the nation's
    /// planes off the map.
    fn extra_crews(&self, nation: &str) -> bool {
        if !self.axis() {
            return self.bases.values().filter(|b| b.offmap && !maltese(&b.hex) && b.hex != "Ethiopia").all(|b| self.slots(&b.hex) >= b.maximum);
        }
        let all = self.squadrons.iter().filter(|q| q.nation == nation);
        let (total, away) = all.fold((0., 0.), |(n, m), q| (n + q.qty, if battlefield(&q.base) { m } else { m + q.qty }));
        10. * away >= 3. * total
    }
}

impl<'a> Run<'a> {
    /// The counter of a squadron's ground support unit.
    pub fn crew(&self, q: &Squadron) -> Option<&'a Piece> {
        q.crew.get().and_then(|id| self.v.piece(id))
    }
    /// The hex or off-map base where a squadron's ground support unit is.
    pub fn crew_at(&self, air: &Air, q: &Squadron) -> Option<String> {
        if q.captured() {
            None
        } else if air.counted() && q.crew.is_some() {
            self.crew(q)?.hex().map(str::to_owned)
        } else {
            (!air.counted() || !battlefield(&q.base)).then(|| q.base.clone())
        }
    }
    /// §§35.22, 35.23, 35.25. How many planes `from` may hand to `to` in the
    /// same hex: all that fit when it has lost its ground support unit, else
    /// as many as bring `to` back above half its ready planes.
    pub fn planes_to_join(&self, air: &Air, from: &Squadron, to: &Squadron) -> f64 {
        let housed = |q: &Squadron| self.crew_at(air, q).as_deref() == Some(&q.base);
        let ours = |q: &Squadron| !q.captured() && q.flying == 0.;
        if from.id == to.id || from.base != to.base || from.nation != to.nation || from.model != to.model
            || !ours(from) || !ours(to) || !housed(to) {
            return 0.;
        }
        let [ready, total] = limits(&to.nation, self.w.turn);
        let wanted = if !housed(from) { total - to.qty } else if to.qty < ready / 2. { (ready / 2.).floor() + 1. - to.qty } else { 0. };
        wanted.min(from.qty - from.away.num()).max(0.)
    }
    /// Whether a squadron's own ground support unit works on planes in `h`.
    pub fn crewed(&self, air: &Air, a: &Wing, q: &Squadron, h: &str) -> bool {
        !q.captured() && !a.crew_works(q)
            && (self.crew_at(air, q).as_deref() == Some(h) || air.counted() && !battlefield(h) && q.base == h && q.qty != 0.)
    }
    fn crews_in(&self, a: &Wing, h: &str) -> f64 {
        crate::data::unique(a.squadrons.iter().filter_map(|q| self.crew(q)).filter(|p| p.hex() == Some(h)).map(|p| p.id.clone())).len() as f64
    }

    /// Counters for the squadrons that a scenario sets up on the map.
    pub fn set_up_crews(&mut self, air: &mut Air) {
        if !self.w.crews {
            return;
        }
        air.crews.set(true);
        let group = &charts().groups[self.w.group - 1];
        for side in SIDES {
            // §§60.32, 60.42 list a single opening allowance for each side.
            // Place planes in full. A squadron beyond this allowance starts
            // without a counter. Later arrivals use §34.82 independently.
            let force = if side == Side::Axis { &group.axis } else { &group.commonwealth };
            let mut remaining = force.air.sgsu.as_u64().unwrap_or(u64::MAX);
            for i in 0..air.wing(side).squadrons.len() {
                let q = &air.wing(side).squadrons[i];
                if remaining > 0 && q.qty != 0. && battlefield(&q.base) {
                    let (h, cpa) = (q.base.clone(), printed(&q.nation).0);
                    self.place_crew(air.wing_mut(side), i, &h, cpa);
                    remaining -= 1;
                }
            }
        }
    }
    fn place_crew(&mut self, a: &mut Wing, i: usize, h: &str, cpa: f64) {
        let id = a.next_crew(&a.squadrons[i].nation, self.v);
        let on_map = battlefield(h);
        self.host.effect(Effect {
            cpa: Some(cpa), side: a.side, hex: on_map.then(|| h.into()), weapon: (!on_map).then(|| h.into()),
            ..Effect::piece("ground-support", &id, 1.)
        });
        a.give_crew(i, &id);
    }

    /// §60.42. The Morane 406 and the Potez 63/11 of the Free French may be
    /// one squadron: one ground support unit, one place at a facility and
    /// one limit of planes. Decided as the planes are set up.
    pub fn join_types(&self, air: &Air, out: &mut Vec<Order>) {
        let side = self.side;
        let a = air.wing(side);
        for (i, q) in a.squadrons.iter().enumerate().filter(|(_, q)| q.model == MORANE && q.mate.is_none()) {
            for (j, t) in a.squadrons.iter().enumerate().filter(|(_, t)| t.model == POTEZ && t.mate.is_none()) {
                if q.qty == 0. || t.qty == 0. || q.captured() || t.captured() || q.flying + t.flying != 0. || q.qty + t.qty > limits(&q.nation, self.w.turn)[1] {
                    continue;
                }
                out.push(Order::new(format!("squadron.join.{}.{}", q.id, t.id), format!("{} and {} · one squadron", q.label(), t.label()),
                    format!("{}× and {}× at {} · one ground support unit · §60.42", num(q.qty), num(t.qty), q.base), move |r, air| {
                        let a = air.wing_mut(side);
                        let (first, base) = (a.squadrons[i].id.clone(), a.squadrons[i].base.clone());
                        let second = a.squadrons[j].id.clone();
                        a.squadrons[i].mate.set(second.clone());
                        let t = &mut a.squadrons[j];
                        t.mate.set(first.clone());
                        t.base = base.clone();
                        let spare = t.crew.clear();
                        let keep = a.squadrons[i].crew.get().cloned();
                        if let Some(id) = keep.clone().or_else(|| spare.clone().filter(|id| r.v.piece(id).and_then(Piece::hex) == Some(&base))) {
                            a.give_crew(i, &id);
                        }
                        if let Some(id) = spare.filter(|id| !a.squadrons[i].crew.is(id)) {
                            r.host.effect(Effect::piece("dismiss-ground-support", &id, 1.));
                        }
                        r.emit(format!("{base} · {first} and {second} are one squadron (§60.42)"));
                        Ok(())
                    }).hex(&q.base).priority(-12.).section("Set-up"));
            }
        }
    }

    /// §34.82. Ground support units that come in with the convoys, and
    /// those without planes that take over a squadron in their hex
    /// (§§35.22, 35.25).
    pub fn crew_arrivals(&self, air: &Air) -> Vec<Order> {
        let mut out = vec![];
        if !air.counted() {
            return out;
        }
        let (side, now) = (self.side, self.clock());
        let a = air.wing(side);
        let idle: Vec<usize> = (0..a.squadrons.len()).filter(|&i| {
            let q = &a.squadrons[i];
            q.qty == 0. && a.queued(&q.id) == 0. && self.crew(q).is_some() && !a.crew_shared(i)
        }).collect();
        for (i, q) in a.squadrons.iter().enumerate() {
            if q.qty == 0. || q.captured() || self.crew(q).is_some() || a.mate(i).is_some_and(|j| j < i && a.squadrons[j].qty != 0.) {
                continue;
            }
            let on_map = battlefield(&q.base);
            let what = format!("{}× {} at {}", num(q.qty), q.label(), q.base);
            if let Some(&j) = idle.iter().find(|&&j| a.squadrons[j].nation == q.nation && self.crew(&a.squadrons[j]).and_then(Piece::hex) == Some(&q.base)) {
                out.push(Order::new(format!("crew.join.{}", q.id), format!("{} · take over a ground support unit", q.id),
                    format!("{what} · the unit in the hex has no planes · §35.22"), move |r, air| {
                        let a = air.wing_mut(side);
                        if let Some(id) = a.squadrons[j].crew.get().cloned() {
                            for q in a.squadrons.iter_mut().filter(|q| q.crew.is(&id)) {
                                q.crew.clear();
                            }
                            a.give_crew(i, &id);
                        }
                        let text = format!("{} · {} has a ground support unit (§35.22)", a.squadrons[i].base, a.squadrons[i].id);
                        r.emit(text);
                        Ok(())
                    }).hex(&q.base).priority(4.).section("Ground support units"));
                continue;
            }
            // One complete game-turn between a loss and the replacement.
            if q.crew_lost.get().is_some_and(|&at| now - at <= 3.) {
                continue;
            }
            let mut own: Vec<&Piece> = a.squadrons.iter().filter(|x| x.nation == q.nation).filter_map(|x| self.crew(x)).collect();
            own.sort_by(|x, y| x.id.cmp(&y.id));
            own.dedup_by(|x, y| x.id == y.id);
            let american = own.iter().filter(|p| p.cp_limit() == 30.).count();
            let (cpa, mix) = printed(&q.nation);
            let usaaf = side == Side::Cw && self.w.turn >= USAAF && american < 3;
            if own.len() as f64 >= a.crew_limit(&q.nation) || !usaaf && own.len() - american >= mix && !a.extra_crews(&q.nation) {
                continue;
            }
            let cpa = if usaaf { 30. } else { cpa };
            let mut places: Vec<&str> = if side == Side::Axis { vec!["Tripoli", "Tunisia"] } else {
                CITIES.into_iter().filter(|h| self.troops(Side::Axis, h).is_empty() && self.crews_in(a, h) < a.stands(h)).collect()
            };
            if side == Side::Cw && on_map {
                places.sort_by(|x, y| direct(x, &q.base).total_cmp(&direct(y, &q.base)));
            }
            for (k, h) in places.into_iter().enumerate() {
                let c = Order::new(format!("crew.{}.{h}", q.id), format!("{} · ground support unit at {h}", q.id),
                    format!("{what} · CPA {} · {} of {} in play · §34.82", num(cpa), own.len(), num(a.crew_limit(&q.nation))), move |r, air| {
                        let a = air.wing_mut(side);
                        r.place_crew(a, i, h, cpa);
                        r.emit(format!("{h} · ground support unit for {} (§34.82)", air.wing(side).squadrons[i].id));
                        Ok(())
                    }).priority(if on_map && k == 0 { 3. } else { -2. }).section("Ground support units");
                out.push(if battlefield(h) { c.hex(h) } else { c });
            }
        }
        out
    }

    /// §§35.22, 35.25. Planes that change squadron without a flight.
    pub fn plane_moves(&self, list: &mut Vec<Offer>) {
        let Some(air) = self.x.air.as_deref().filter(|a| a.counted()) else { return };
        let side = self.side;
        let a = air.wing(side);
        for (i, from) in a.squadrons.iter().enumerate() {
            for (j, to) in a.squadrons.iter().enumerate() {
                let n = self.planes_to_join(air, from, to);
                if n == 0. {
                    continue;
                }
                let h = if battlefield(&from.base) { from.base.as_str() } else { "" };
                list.push(Offer::new(format!("crew.planes.{}.{}", from.id, to.id), format!("{} · {} plane{} to {}", from.id, num(n), crate::run::plural(n), to.id),
                    format!("{} at {} · {} has {} · §35.22", from.label(), from.base, to.id, num(to.qty)), h, -2., "Planes between squadrons", move |r| {
                        r.with_air(|r, air| {
                            let a = air.wing_mut(side);
                            a.join_planes(i, j, n);
                            let (q, t) = (&a.squadrons[i], &a.squadrons[j]);
                            r.emit(format!("{} · {}× {} go from {} to {} (§35.22)", t.base, num(n), t.label(), q.id, t.id));
                            Ok(())
                        })
                    }));
            }
        }
    }

    /// §35.12. Where the ground support units may go in the truck convoy
    /// phase: after their planes, or to a facility or dump in reach.
    pub fn crew_moves(&self, list: &mut Vec<Offer>) {
        let Some(air) = self.x.air.as_deref().filter(|a| a.counted()) else { return };
        let a = air.wing(self.side);
        let mut places: Vec<String> = a.bases.iter().filter(|(h, b)| battlefield(h) && b.sites().any(|b| b.capacity != 0.)).map(|(h, _)| h.clone()).collect();
        places.extend(self.me().dumps.keys().filter(|h| battlefield(h)).cloned());
        let places = crate::data::unique(places);
        let mut known: Vec<((String, f64, f64, Option<&str>), Vec<String>)> = vec![];
        let mut follow = 0;
        for (i, q) in a.squadrons.iter().enumerate() {
            let Some(p) = self.crew(q).filter(|_| !a.crew_works(q) && !(q.qty == 0. && a.crew_shared(i))) else { continue };
            // One counter for two types follows the first of them (§60.42).
            if a.squadrons[..i].iter().any(|x| x.crew.is(&p.id) && (x.qty != 0. || q.qty == 0.)) {
                continue;
            }
            if p.cp_spent >= p.cp_limit() {
                continue;
            }
            // Without planes of its own it goes to the nearest that have no crew.
            let goal = if q.qty != 0. { Some(q.base.as_str()) } else {
                a.squadrons.iter().filter(|x| x.qty != 0. && x.nation == q.nation && battlefield(&x.base) && self.crew(x).is_none() && !x.captured())
                    .map(|x| x.base.as_str()).min_by(|x, y| p.hex().map_or(0., |h| direct(h, x)).total_cmp(&p.hex().map_or(0., |h| direct(h, y))))
            };
            let home = goal.filter(|h| p.hex() != Some(h) && places.iter().any(|x| x == h));
            let key = (p.hex().map_or_else(|| p.id.clone(), str::to_owned), p.cp_spent, p.cp_limit(), home);
            let stops = match known.iter().find(|k| k.0 == key) {
                Some(k) => k.1.clone(),
                None => {
                    let stops = self.host.crew_ways(&p.id, home, &places);
                    known.push((key, stops.clone()));
                    stops
                }
            };
            for (h, stop) in places.iter().zip(stops).filter(|(_, stop)| !stop.is_empty()) {
                let home = goal == Some(h);
                if !home && stop != *h || p.hex() == Some(h) || self.crews_in(a, h) >= a.stands(h) {
                    continue;
                }
                let detail = format!("{} · from {} · {}", p.name, p.hex().unwrap_or("the off-map box"),
                    if stop == *h { "arrives in this phase".to_owned() } else { format!("as far as {stop} in this phase") });
                let (id, to) = (p.id.clone(), h.clone());
                follow += usize::from(home);
                let title = format!("{} · ground support unit to {h}{}", q.id, if home { ", after its planes" } else { "" });
                list.push(Offer::new(format!("crew.{}.{h}", q.id), title, detail, h, if home { 2. } else { -3. }, "Ground support units", move |r| {
                    r.drive_crew(&id, &to, &stop)
                }));
            }
        }
        if follow > 1 {
            list.push(Offer::new("crews", "Send the ground support units after their planes", format!("{follow} units · §35.12"), "", 19., "Ground support units", |r| {
                let mut moves = vec![];
                r.crew_moves(&mut moves);
                for m in moves.into_iter().filter(|m| m.priority == 2.) {
                    (m.run)(r)?;
                }
                Ok(())
            }));
        }
    }
    fn drive_crew(&mut self, id: &str, to: &str, stop: &str) -> Res<()> {
        let (cp, path) = self.host.crew_path(id, to);
        self.escort(&[id.to_owned()], cp, &path, false)?;
        self.host.effect(Effect { hex: Some(to.into()), ..Effect::piece("drive-ground-support", id, 1.) });
        self.emit(format!("Ground support unit drives to {stop} (§35.12)"));
        Ok(())
    }

    /// §§35.12, 35.27. A lost ground support unit leaves its planes on the
    /// ground to the enemy.
    pub fn lose_crews(&mut self, air: &mut Air, before: &'a View) {
        if !air.counted() {
            return;
        }
        for side in SIDES {
            let mut gone: Vec<String> = vec![];
            for i in 0..air.wing(side).squadrons.len() {
                let q = &air.wing(side).squadrons[i];
                let Some(id) = q.crew.get().filter(|id| self.v.piece(id).is_none_or(Piece::lost)).cloned() else { continue };
                let Some(h) = before.piece(&id).and_then(Piece::hex) else { continue };
                let (name, now) = (q.id.clone(), self.clock());
                let q = &mut air.wing_mut(side).squadrons[i];
                q.crew.clear();
                q.crew_lost.set(now);
                self.emit(format!("{h} · ground support unit of {name} lost (§35.12)"));
                if !gone.contains(&id) {
                    self.host.effect(Effect::piece("dismiss-ground-support", &id, 1.));
                    gone.push(id);
                }
                if q.base == h {
                    self.lose_planes(air, side, i);
                }
            }
        }
    }
}
