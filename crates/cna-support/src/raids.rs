//! Desert patrols and the SAS in the land movement segment (§27.5, §27.8).
//! The land engine owns CP, hidden state and the removal of patrols.
use crate::charts::charts;
use crate::choice::{Choice, take};
use crate::engineering::battlefield;
use crate::data::data;
use crate::fleet::{Air, RaidEntry, Raids};
use crate::ledger::{Army, Effect, KINDS, Kind, Truck};
use crate::map::{distance, map};
use crate::orders::numbers;
use crate::record::{Dict, num};
use crate::routes::Leg;
use crate::run::{Res, Run, ensure, quantity};
use crate::view::{Piece, word};
use cna_data::scenario::Side;
use std::collections::HashSet;
use std::sync::Arc;

type Order = Choice<Raids>;
type Deed = Box<dyn FnOnce(&mut Run) -> Res<()>>;

const LAYFORCE: &str = "unit:cw:a";
const PATROLS: [&str; 6] = ["pipe", "field", "planes", "dump", "convoy", "ambush"];

fn month(turn: f64) -> f64 {
    ((turn + 1.) / 4.).floor()
}

fn city(h: &str) -> bool {
    map().raw(h).is_some_and(|c| c.terrain == "major-city" || c.settlement.as_deref() == Some("major-city"))
}

pub(crate) fn commandos(p: &Piece) -> bool {
    let text = format!("{} {}", p.abbreviation, p.name).to_lowercase();
    p.side == Side::Cw && p.kind == "combat" && p.toe > 0.
        && (p.id == "unit:cw:sas" || word(&text, "sas") || text.contains("special air service"))
}

/// A patrol or the SAS, as the orders and the log name it.
#[derive(Clone)]
struct Party {
    id: String,
    short: String,
}

impl Party {
    fn new(p: &Piece) -> Party {
        Party { id: p.id.clone(), short: if p.abbreviation.is_empty() { p.id.clone() } else { p.abbreviation.clone() } }
    }
}

struct Plan {
    kind: &'static str,
    hex: String,
    label: String,
    info: String,
    cp: f64,
    priority: f64,
    key: Option<String>,
    run: Deed,
    /// What entering the hex of the target costs, and whether the patrol
    /// may be spotted there (§§27.41, 27.42).
    entry: f64,
    watched: bool,
}

/// Where a convoy is halted, and by which patrol (§27.59).
pub(crate) struct Ambush {
    pub leg: Leg,
    raider: String,
    home: String,
}

fn mark(r: &Run, s: &mut Raids, p: &str, h: &str, kind: &str) {
    let now = r.step();
    if kind == "sas" {
        s.sas.set(now);
        return;
    }
    if s.stage.get() != Some(&now) {
        s.stage.set(now);
        s.used.set(vec![]);
    }
    s.used.or_set(Vec::new).push(RaidEntry { piece: p.into(), hex: h.into(), kind: kind.into(), missing: false });
    if kind == "field" {
        if s.turn.get() != Some(&r.w.turn) {
            s.turn.set(r.w.turn);
            s.fields.set(vec![]);
        }
        s.fields.or_set(Vec::new).push(h.into());
    }
}

/// The standing preference of the defender picks the protected class first.
/// The patrol then picks a load from the exposed class.
fn exposed<'s>(s: &'s Army, h: &str) -> Vec<&'s Truck> {
    let trucks: Vec<&Truck> = s.trucks.iter()
        .filter(|t| t.hex == h && t.count > 0. && t.attached.is_none() && t.rider.is_none() && t.parked()).collect();
    let first = s.priority();
    let protects = |t: &Truck| first == t.class || KINDS.into_iter().any(|k| k.name() == first && t.cargo.get(k) > 0.);
    let Some(chosen) = trucks.iter().find(|t| !protects(t)).or(trucks.first()).map(|t| t.class.clone()) else { return vec![] };
    trucks.into_iter().filter(|t| t.class == chosen).collect()
}

impl<'a> Run<'a> {
    fn lose_patrol(&mut self, p: &Party, h: &str) {
        self.effect("lose-raider", &p.id, 1.);
        self.emit(format!("{h} · {} patrol eliminated.", p.short));
    }
    fn raid_dump(&mut self, p: &Party, enemy: Side, h: &str, guard: f64) -> Res<()> {
        let guarded = guard >= 0.;
        let limits = &charts().raids.dump;
        if guarded {
            let check = self.roll()? + self.roll()?;
            self.emit(format!("{h} · guard roll {} vs {} raw defence (§27.55).", num(check), num(guard)));
            // Table 27.91 stands over the case text: an equal total passes.
            if check < guard {
                self.lose_patrol(p, h);
                return Ok(());
            }
        }
        let die = self.roll()?;
        if guarded && limits.eliminated.contains(&die) {
            self.lose_patrol(p, h);
            return Ok(());
        }
        let s = self.ledger.army_mut(enemy);
        if s.dummies.iter().any(|x| x == h) {
            s.dummies.retain(|x| x != h);
            self.emit(format!("{h} · roll {} · dummy dump revealed (§27.56).", num(die)));
            return Ok(());
        }
        let result = if limits.success.contains(&die) {
            format!("{} supply points destroyed", num(self.damage(enemy, h, limits.loss, f64::ceil)?))
        } else {
            "no damage".into()
        };
        self.emit(format!("{h} · roll {} · supply dump confirmed · {result} (§27.55).", num(die)));
        Ok(())
    }
    fn raid_field(&mut self, enemy: Side, h: &str) -> Res<()> {
        let die = self.roll()?;
        let status = if charts().raids.field.success.contains(&die) {
            format!("capacity reduced to {}", num(self.with_air(|r, air| r.raid_damage(air, enemy, h, "field", None, 10.))?))
        } else {
            "no damage".into()
        };
        self.emit(format!("{h} · airfield roll {} · {status} (§27.53).", num(die)));
        Ok(())
    }
    fn raid_planes(&mut self, p: &Party, enemy: Side, h: &str, model: f64) -> Res<()> {
        let die = self.roll()?;
        let limits = &charts().raids.planes;
        let lost = if limits.success.contains(&die) {
            self.with_air(|r, air| r.raid_damage(air, enemy, h, "planes", Some(model), limits.loss))?
        } else {
            0.
        };
        self.emit(format!("{h} · aircraft roll {} · {} grounded aircraft destroyed (§27.54).", num(die), num(lost)));
        if limits.eliminated.contains(&die) {
            self.lose_patrol(p, h);
        }
        Ok(())
    }
    fn raid_sas(&mut self, enemy: Side, h: &str) -> Res<()> {
        let die = self.roll()?;
        let pct = charts().sas[die as usize - 1];
        let lost = self.with_air(|r, air| r.raid_damage(air, enemy, h, "sas", None, pct))?;
        self.emit(format!("{h} · SAS roll {} · {}% of each model · {} aircraft destroyed (§27.86).", num(die), num(pct), num(lost)));
        Ok(())
    }

    /// The week's record of supplies drawn, opened afresh each game-turn.
    fn open_week(&self, s: &mut Raids) {
        if s.week.get() != Some(&self.w.turn) {
            s.week.set(self.w.turn);
            s.drew.set(vec![]);
            s.drank.set(vec![]);
        }
    }
    fn had(&self, s: &Raids, list: &crate::record::Opt<Vec<String>>, id: &str) -> bool {
        s.week.get() == Some(&self.w.turn) && list.list().iter().any(|x| x == id)
    }
    fn patrol_issue(&self, h: &str) -> bool {
        self.has_dump(h) && self.stocked(h, Kind::Ammo) >= 1. && self.stocked(h, Kind::Fuel) >= 2.
    }
    fn patrol_water(&self, h: &str) -> bool {
        matches!(map().settlement(h), Some("oasis" | "bir")) || self.has_dump(h) && self.stocked(h, Kind::Water) >= 1.
    }
    /// §27.35. One ammunition and two fuel points a week from a friendly
    /// dump, and water from there, an oasis or a bir.
    fn provision(&mut self, s: &mut Raids, id: &str, h: &str) -> Res<()> {
        self.open_week(s);
        let (fed, wet) = (self.had(s, &s.drew, id), self.had(s, &s.drank, id));
        if !wet && self.patrol_water(h) {
            s.drank.or_set(Vec::new).push(id.into());
        }
        if !fed && self.patrol_issue(h) {
            self.draw_from(h, Kind::Ammo, 1.)?;
            self.draw_from(h, Kind::Fuel, 2.)?;
            s.drew.or_set(Vec::new).push(id.into());
            s.waits.or_set(Vec::new).retain(|x| x != id);
            self.emit(format!("{id} draws the supplies of the week (§27.35)."));
        }
        Ok(())
    }
    /// The close of the game-turn: a patrol draws what its hex offers, one
    /// without water is lost, and one without its fuel waits for it.
    pub fn close_patrols(&mut self) -> Res<()> {
        if self.w.stage != 3. {
            return Ok(());
        }
        let own = self.host.patrols(self.side)?;
        let mut raids = self.x.raids.take().unwrap_or_default();
        let s = Arc::make_mut(&mut raids);
        self.open_week(s);
        for (id, h) in own {
            self.provision(s, &id, &h)?;
            if !self.had(s, &s.drank, &id) {
                self.effect("lose-raider", &id, 2.);
                self.emit(format!("{id} drew no water this game-turn and is eliminated (§27.35)."));
                s.waits.or_set(Vec::new).retain(|x| *x != id);
                s.watch.or_set(Vec::new).retain(|x| *x != id);
            } else if !self.had(s, &s.drew, &id) && !s.waits.list().contains(&id) {
                s.waits.or_set(Vec::new).push(id);
            }
        }
        self.x.raids = Some(raids);
        Ok(())
    }
    /// Orders that cost no CP: the draw of the week, and lying in wait for
    /// convoys (§27.59). The owner decides on an interception beforehand.
    fn patrol_orders(&self, s: &Raids, p: &Piece, h: &str, out: &mut Vec<Order>) {
        let (id, at, name) = (p.id.clone(), h.to_owned(), name_of(p));
        let fuel = !self.had(s, &s.drew, &p.id) && self.patrol_issue(h);
        if fuel || !self.had(s, &s.drank, &p.id) && self.patrol_water(h) {
            let what = if fuel { "1 ammunition, 2 fuel and water for the game-turn" } else { "Water for the game-turn" };
            let (id, at) = (id.clone(), at.clone());
            out.push(Order::new(format!("{id}.draw"), format!("{name} · draw supplies"), format!("{h} · {what} · §27.35"),
                move |r, s| r.provision(s, &id, &at)).hex(h).priority(10.).piece(&p.id));
        }
        if s.waits.list().contains(&p.id) {
            return;
        }
        if s.watch.list().contains(&p.id) {
            out.push(Order::new(format!("{id}.stop"), format!("{name} · stop lying in wait"), format!("{h} · no CP · §27.59"), move |_, s| {
                s.watch.or_set(Vec::new).retain(|x| *x != id);
                s.prey.or_set(Dict::default).shift_remove(&id);
                Ok(())
            }).hex(h).priority(-4.).piece(&p.id));
            return;
        }
        for prey in [None].into_iter().chain(KINDS.map(Some)) {
            let id = p.id.clone();
            let (key, title, goal) = match prey {
                None => (format!("{id}.wait"), format!("{name} · lie in wait for convoys"), "the main cargo".to_owned()),
                Some(k) => (format!("{id}.wait.{}", k.name()), format!("{name} · lie in wait for {}", k.name()), format!("{} first", k.name())),
            };
            out.push(Order::new(key, title,
                format!("{h} · halts the first unescorted convoy that passes within 4 CP in its owner's truck convoy phase and goes for {goal} · 5 CP · §27.59"),
                move |_, s| {
                    if let Some(k) = prey {
                        s.prey.or_set(Dict::default).insert(id.clone(), k.name().into());
                    }
                    s.watch.or_set(Vec::new).push(id);
                    Ok(())
                }).hex(h).priority(-4.).piece(&p.id));
        }
    }
    /// §27.59. The first hex on a convoy's way where a patrol that lies in
    /// wait halts it. A patrol spotted on its way in halts nothing.
    pub(crate) fn waylaid(&mut self, path: &[Leg]) -> Res<Option<Ambush>> {
        let Some(s) = self.x.raids.clone().filter(|s| !s.watch.list().is_empty()) else { return Ok(None) };
        let Some(from) = path.first() else { return Ok(None) };
        let patrols: Vec<(String, String)> = self.host.patrols(self.side.other())?.into_iter()
            .filter(|(id, _)| s.watch.list().contains(id) && !s.waits.list().contains(id) && !self.raided(&s, id, &from.hex, "convoy")).collect();
        let mut gone: Vec<String> = vec![];
        for leg in &path[1..] {
            if city(&leg.hex) || self.host.raid_guard(&leg.hex, self.side)? >= 0. {
                continue;
            }
            for (id, home) in &patrols {
                if gone.contains(id) {
                    continue;
                }
                let way = self.host.raider_way(id, &leg.hex)?;
                if !(0. ..=4.).contains(&way) || self.busy_patrol(id)? {
                    continue;
                }
                if home != &leg.hex && self.host.raider_watched(id, &leg.hex)? && self.roll()? == 6. {
                    self.effect("lose-raider", id, 1.);
                    self.emit(format!("{} · {id} is spotted and eliminated (§27.43).", leg.hex));
                    gone.push(id.clone());
                    continue;
                }
                return Ok(Some(Ambush { leg: leg.clone(), raider: id.clone(), home: home.clone() }));
            }
        }
        Ok(None)
    }
    /// Whether a patrol has halted a convoy already this stage.
    fn busy_patrol(&self, id: &str) -> Res<bool> {
        Ok(self.x.raids.as_deref().is_some_and(|s| s.stage.get() == Some(&self.step())
            && s.used.list().iter().any(|x| x.piece == id && x.kind == "ambush")))
    }
    /// The raid on a halted convoy, five CP for both, after which the
    /// patrol goes back where it lay (§§27.58, 27.59).
    pub(crate) fn ambushed(&mut self, truck: &str, a: &Ambush) -> Res<()> {
        let h = &a.leg.hex;
        if let Ok(t) = self.truck_mut(truck) {
            let most = data().load(&t.class).cpa_convoy;
            t.cp = t.cp.max(most.min(t.cp + 5.));
        }
        self.host.effect(Effect { hex: Some(h.clone()), ..Effect::piece("intercept", &a.raider, 1.) });
        let mut raids = self.x.raids.take().unwrap_or_default();
        mark(self, Arc::make_mut(&mut raids), &a.raider, h, "ambush");
        self.x.raids = Some(raids);
        let die = self.roll()?;
        let prey = self.x.raids.as_deref().and_then(|s| s.prey.at(&a.raider)).and_then(|name| KINDS.into_iter().find(|k| k.name() == name));
        let lost = if charts().raids.convoy.success.contains(&die) { self.raid_truck(self.side, truck, prey) } else { 0. };
        self.emit(format!("{h} · {} halts a convoy · roll {} · {} truck points lost with cargo (§27.59).", a.raider, num(die), num(lost)));
        if a.home != *h {
            self.host.effect(Effect { hex: Some(a.home.clone()), ..Effect::piece("raider-back", &a.raider, 1.) });
        }
        Ok(())
    }

    fn rested_sas(&self, s: &Raids) -> bool {
        let Some(&previous) = s.sas.get() else { return true };
        self.step() - previous > charts().raids.sas_rest && month(self.w.turn) != month((previous / 3.).ceil())
    }
    fn raided(&self, s: &Raids, id: &str, h: &str, kind: &str) -> bool {
        s.stage.get() == Some(&self.step())
            && s.used.list().iter().any(|x| x.piece == id && x.kind == kind && (x.hex == h || kind == "pipe"))
    }
    pub fn raid_orders(&self) -> Res<Vec<Order>> {
        let mut out = vec![];
        let v = self.v;
        let retreating = v.pending && v.clock.segment == "retreat-before-assault";
        if v.over || v.clock.phase != "movement-combat" || v.to_act != Some(self.side)
            || !(retreating || !v.pending && (v.clock.segment == "movement" || self.acting() == Some(self.side)))
        {
            return Ok(out);
        }
        if retreating {
            self.blow_orders(true, &mut out)?;
            return Ok(out);
        }
        // The phasing side blows its dumps in any segment (54.14), and the
        // SAS raids in any segment (27.85); the rest belongs to movement.
        let moving = v.clock.segment == "movement";
        if moving {
            self.fuel_orders(&mut out);
            self.landing_orders(&mut out)?;
        }
        let none = Raids::default();
        let s = self.x.raids.as_deref().unwrap_or(&none);
        let air = self.air()?;
        for p in v.pieces.values() {
            let sas = commandos(p);
            let Some(h) = p.hex().filter(|h| p.side == self.side && battlefield(h) && (sas || moving && p.kind == "raider")) else { continue };
            if !sas {
                self.patrol_orders(s, p, h, &mut out);
            }
            if !self.host.raid_allowed(&p.id, if sas { 3. } else { 5. })? {
                continue;
            }
            for plan in if sas { self.sas_plans(s, &air, h)? } else { self.patrol_plans(s, &air, p, h)? } {
                if !self.host.raid_allowed(&p.id, plan.entry + plan.cp)? {
                    continue;
                }
                out.push(order(p, plan));
            }
        }
        self.blow_orders(false, &mut out)?;
        Ok(out)
    }
    fn blow_orders(&self, retreating: bool, out: &mut Vec<Order>) -> Res<()> {
        let mut list = vec![];
        for (h, pieces) in &self.stacks() {
            self.demolition(h, pieces, retreating, &mut list)?;
        }
        out.extend(list.into_iter().map(|o| Order::new(o.id, o.title, o.detail, move |r, _| (o.run)(r)).hex(&o.hex).priority(o.priority)));
        Ok(())
    }
    /// Layforce and the SAS put ashore from a ship off a coastal hex, and
    /// Layforce taken back aboard (§§27.72, 27.73, 27.77, 27.83).
    fn landing_orders(&self, out: &mut Vec<Order>) -> Res<()> {
        let ships: Vec<&str> = self.v.pieces.values().filter(|p| p.side == self.side && p.kind == "ship").filter_map(|p| p.hex()).collect();
        if ships.is_empty() {
            return Ok(());
        }
        for p in self.own().filter(|p| p.id == LAYFORCE || commandos(p)) {
            for to in crate::data::unique(ships.iter().map(|h| (*h).to_owned())) {
                let cp = self.host.commando_landing(&p.id, &to)?;
                if cp < 0. {
                    continue;
                }
                let (piece, hex, title) = (p.id.clone(), to.clone(), format!("{} · land from the sea", name_of(p)));
                let said = title.clone();
                out.push(Order::new(format!("{}.land.{to}", p.id), title, format!("{to} · {} CP · supplied for three stages", num(cp)), move |r, _| {
                    r.host.effect(Effect { hex: Some(hex.clone()), ..Effect::piece("land-commandos", &piece, 1.) });
                    r.emit(format!("{said} at {hex} · {} CP.", num(cp)));
                    Ok(())
                }).hex(&to).piece(&p.id));
            }
            if self.host.commando_landing(&p.id, "")? >= 0. {
                let (piece, h) = (p.id.clone(), p.hex().unwrap_or_default().to_owned());
                let title = format!("{} · go back aboard", name_of(p));
                let said = title.clone();
                out.push(Order::new(format!("{}.aboard", p.id), title, "The ship returns to Alexandria at once · §27.77".to_owned(), move |r, _| {
                    r.effect("return-commandos", &piece, 1.);
                    r.emit(format!("{said} and return to Alexandria."));
                    Ok(())
                }).hex(&h).piece(&p.id));
            }
        }
        Ok(())
    }
    /// Fuel moved between two units, or taken from enemy vehicles, in the
    /// movement segment (§49.17). The print leaves the emergency to the
    /// players; here it is a unit whose tank cannot pay for its next 5 CP.
    fn fuel_orders(&self, out: &mut Vec<Order>) {
        let charge = data().siphon_cp;
        let units = &self.me().units;
        let tank = |p: &Piece| units.get(&p.id).map_or(0., |u| u.fuel);
        let able = |p: &&Piece| p.side == self.side && p.face.fuel_rate > 0. && units.contains_key(&p.id) && self.left(p) >= charge;
        for to in self.v.pieces.values().filter(able).filter(|p| tank(p) < p.face.fuel_rate) {
            let Some(h) = to.hex().filter(|h| battlefield(h)) else { continue };
            let room = to.fuel_issue() - tank(to);
            if room <= 0. {
                continue;
            }
            for x in self.salvage_fuel(h) {
                let (n, id, owner, source, label) = (room.min(x.fuel), to.id.clone(), x.owner, x.tank, x.label.clone());
                let title = format!("{} · take {} fuel from {label}", name_of(to), num(n));
                let said = title.clone();
                out.push(Order::new(format!("{id}.fuel.{h}.{}", x.id), title, format!("{h} · {} CP · §49.17", num(charge)), move |r, _| {
                    r.unit_mut(&id)?.fuel += n;
                    r.spend(&id, charge)?;
                    r.siphon(owner, source, n, charge);
                    r.emit(format!("{said} · {} CP.", num(charge)));
                    Ok(())
                }).hex(h).priority(-3.).piece(&to.id));
            }
            for from in self.v.pieces.values().filter(able).filter(|p| p.id != to.id && p.hex() == Some(h) && tank(p) > 0.) {
                let max = room.min(tank(from));
                for n in numbers([max, (max / 2.).floor(), to.face.fuel_rate.min(max)]).into_iter().filter(|&n| n > 0.) {
                    let (taker, giver) = (to.id.clone(), from.id.clone());
                    let title = format!("{} · take {} fuel from {}", name_of(to), num(n), name_of(from));
                    let said = title.clone();
                    out.push(Order::new(format!("{taker}.fuel.{h}.{giver}.{}", num(n)), title,
                        format!("{h} · {} CP each · §49.17", num(charge)), move |r, _| {
                            r.unit_mut(&giver)?.fuel -= n;
                            r.unit_mut(&taker)?.fuel += n;
                            r.spend(&giver, charge)?;
                            r.spend(&taker, charge)?;
                            r.emit(format!("{said} · {} CP each.", num(charge)));
                            Ok(())
                        }).hex(h).priority(-3.).piece(&to.id));
                }
            }
        }
    }
    fn sas_plans(&self, s: &Raids, air: &Air, h: &str) -> Res<Vec<Plan>> {
        let enemy = self.side.other();
        if !self.rested_sas(s) || !air.axis.bases.contains_key(h) || self.host.raid_guard(h, enemy)? >= 0.
            || self.raid_targets(air, enemy, h, true).models.is_empty()
        {
            return Ok(vec![]);
        }
        let at = h.to_owned();
        Ok(vec![Plan {
            kind: "sas", hex: h.into(), label: "Raid grounded aircraft".into(), info: "SAS · up to 50% of each model".into(),
            cp: charts().raids.sas_cp, priority: 9., key: None, entry: 0., watched: false, run: Box::new(move |r| r.raid_sas(enemy, &at)),
        }])
    }
    fn patrol_plans(&self, s: &Raids, air: &Air, p: &Piece, h: &str) -> Res<Vec<Plan>> {
        let (enemy, rules) = (self.side.other(), &charts().raids);
        let stock = self.ledger.army(enemy);
        let mut out = vec![];
        for target in crate::data::unique(stock.dumps.keys().cloned().chain(stock.dummies.iter().cloned())) {
            if !battlefield(&target) || distance(h, &target) > 1. || city(&target) || stock.loose.at(&target) == Some(&true)
                || self.raided(s, &p.id, &target, "dump")
            {
                continue;
            }
            let (entry, watched) = if target == h { (0., false) } else {
                (self.host.raider_way(&p.id, &target)?, self.host.raider_watched(&p.id, &target)?)
            };
            if entry < 0. {
                continue;
            }
            let guard = self.host.raid_guard(&target, enemy)?;
            let info = if guard < 0. {
                "Unguarded · 1–2 destroys 10%".into()
            } else {
                format!("Guards · roll {} or more on two dice or lose patrol", num(guard))
            };
            let (party, at) = (Party::new(p), target.clone());
            out.push(Plan {
                kind: "dump", hex: target, label: "Raid suspected dump".into(), info, cp: rules.dump.cp,
                priority: if guard > 6. { 0. } else { 4. }, key: None, entry, watched, run: Box::new(move |r| r.raid_dump(&party, enemy, &at, guard)),
            });
        }
        if city(h) || self.host.raid_guard(h, enemy)? >= 0. {
            return Ok(out);
        }
        if (stock.pipeline.contains_key(h) || stock.pipe.contains_key(h)) && !self.raided(s, &p.id, h, "pipe") {
            let at = h.to_owned();
            out.push(Plan {
                kind: "pipe", hex: h.into(), label: "Cut water pipeline".into(), info: "1–4 destroys the pipe".into(), cp: rules.pipe.cp,
                priority: 7., key: None, entry: 0., watched: false, run: Box::new(move |r| {
                    let die = r.roll()?;
                    let cut = charts().raids.pipe.success.contains(&die) && r.break_pipe(enemy, &at, true);
                    r.emit(format!("{at} · pipeline roll {} · {} (§27.52).", num(die), if cut { "water line cut" } else { "no damage" }));
                    Ok(())
                }),
            });
        }
        if air.wing(enemy).bases.contains_key(h) {
            let target = self.raid_targets(air, enemy, h, false);
            let field = target.field && !(s.turn.get() == Some(&self.w.turn) && s.fields.list().iter().any(|x| x == h));
            if field {
                let at = h.to_owned();
                out.push(Plan {
                    kind: "field", hex: h.into(), label: "Sabotage airfield".into(), info: "1–2 reduces capacity by one".into(),
                    cp: rules.field.cp, priority: 6., key: None, entry: 0., watched: false, run: Box::new(move |r| r.raid_field(enemy, &at)),
                });
            }
            for m in target.models.iter().filter(|_| !self.raided(s, &p.id, h, "planes")) {
                let (model, info) = (m.model, "1–2 destroys 10% · 6 loses patrol");
                let (party, at) = (Party::new(p), h.to_owned());
                out.push(Plan {
                    kind: "planes", hex: h.into(), label: format!("Raid {} first", m.name), info: info.into(), cp: rules.planes.cp,
                    priority: 5., key: Some(num(model)), entry: 0., watched: false, run: Box::new(move |r| r.raid_planes(&party, enemy, &at, model)),
                });
                if field {
                    let (party, at) = (Party::new(p), h.to_owned());
                    out.push(Plan {
                        kind: "both", hex: h.into(), label: format!("Airfield + {}", m.name), info: format!("Runway first · {info}"),
                        cp: rules.field.cp + rules.planes.cp, priority: 8., key: Some(num(model)), entry: 0., watched: false, run: Box::new(move |r| {
                            r.raid_field(enemy, &at)?;
                            r.raid_planes(&party, enemy, &at, model)
                        }),
                    });
                }
            }
        }
        if self.raided(s, &p.id, h, "convoy") {
            return Ok(out);
        }
        for t in exposed(stock, h) {
            let held: Vec<Kind> = KINDS.into_iter().filter(|&k| t.cargo.get(k) > 0.).collect();
            let picks = if held.len() > 1 { held.into_iter().map(Some).collect() } else { vec![held.first().copied()] };
            for pick in &picks {
                let (at, id, pick) = (h.to_owned(), t.id.clone(), *pick);
                let cargo = pick.map_or("empty", |k| k.name());
                out.push(Plan {
                    kind: "convoy", hex: h.into(),
                    label: if picks.len() > 1 { format!("Raid {} trucks for the {cargo}", t.class) } else { format!("Raid {} trucks", t.class) },
                    info: format!("{} · {cargo} · 1–2 destroys one truck point", t.id), cp: rules.convoy.cp, priority: 3.,
                    key: Some(if picks.len() > 1 { format!("{}.{cargo}", t.id) } else { t.id.clone() }),
                    entry: 0., watched: false, run: Box::new(move |r| {
                        let die = r.roll()?;
                        let lost = if charts().raids.convoy.success.contains(&die) { r.raid_truck(enemy, &id, pick) } else { 0. };
                        r.emit(format!("{at} · convoy roll {} · {} truck points lost with {cargo} (§27.58).", num(die), num(lost)));
                        Ok(())
                    }),
                });
            }
        }
        Ok(out)
    }
    pub fn act_raid(&mut self, id: &str) -> Res<()> {
        let order = take(self.raid_orders()?, id).ok_or("Unavailable raid (§27)")?;
        let mut raids = self.x.raids.take().unwrap_or_default();
        let out = order(self, Arc::make_mut(&mut raids));
        self.x.raids = Some(raids);
        out
    }
}

pub(crate) fn name_of(p: &Piece) -> &str {
    [&p.abbreviation, &p.name].into_iter().find(|s| !s.is_empty()).unwrap_or(&p.id)
}

fn order(p: &Piece, plan: Plan) -> Order {
    let Plan { kind, hex, label, info, cp, priority, key, run, entry, watched } = plan;
    let id = [Some(p.id.as_str()), Some(kind), Some(&hex), key.as_deref()].into_iter().flatten().collect::<Vec<_>>().join(".");
    let title = format!("{} · {label}", name_of(p));
    let (piece, h, said, party) = (p.id.clone(), hex.clone(), title.clone(), Party::new(p));
    let inside = p.hex() == Some(&hex);
    Order::new(id, title, format!("{hex} · {} CP · {info}", num(cp + entry)), move |r, s| {
        if !inside {
            r.host.effect(Effect { hex: Some(h.clone()), ..Effect::piece("raider-enter", &piece, 1.) });
            if watched {
                let die = r.roll()?;
                r.emit(format!("{h} · spotting roll {} (§27.41).", num(die)));
                if die == 6. {
                    r.lose_patrol(&party, &h);
                    return Ok(());
                }
            }
        }
        r.effect("raid", &piece, cp);
        let kinds = if kind == "both" { vec!["field", "planes"] } else { vec![kind] };
        for kind in kinds {
            mark(r, s, &piece, &h, kind);
        }
        r.emit(format!("{said} at {h} · {} CP.", num(cp + entry)));
        run(r)
    }).hex(&hex).priority(priority).piece(&p.id)
}

pub fn validate_raids(r: &Raids) -> Res<()> {
    let time = |n: Option<&f64>| n.is_some_and(|&n| quantity(n) && n > 0. && n <= 333.);
    ensure(r.sas.is_none() || time(r.sas.get()), "Invalid raiding calendar")?;
    if r.turn.is_some() || r.fields.is_some() {
        let fields = r.fields.list();
        ensure(time(r.turn.get()) && r.turn.num() <= 111. && r.fields.is_some() && fields.iter().all(|h| battlefield(h))
            && fields.iter().collect::<HashSet<_>>().len() == fields.len(), "Invalid airfield raid ledger")?;
    }
    if r.stage.is_some() || r.used.is_some() {
        ensure(time(r.stage.get()) && r.used.is_some(), "Invalid raiding stage")?;
        let mut seen = HashSet::new();
        for x in r.used.list() {
            ensure(!x.missing && PATROLS.contains(&x.kind.as_str()) && !x.piece.is_empty() && x.piece.len() <= 160 && battlefield(&x.hex),
                "Invalid patrol entry")?;
            ensure(seen.insert((&x.piece, &x.kind, if x.kind == "pipe" { "" } else { &x.hex })), "Duplicate patrol entry")?;
        }
    }
    let once = |list: &[String]| list.iter().collect::<HashSet<_>>().len() == list.len() && list.iter().all(|x| !x.is_empty() && x.len() <= 160);
    ensure((r.week.is_none() || time(r.week.get()) && r.week.num() <= 111.)
        && [&r.drew, &r.drank, &r.waits, &r.watch].into_iter().all(|x| once(x.list())), "Invalid patrol supplies")?;
    Ok(())
}
