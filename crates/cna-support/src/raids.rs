//! Desert patrols and the SAS in the land movement segment (§27.5, §27.8).
//! The land engine owns CP, hidden state and the removal of patrols.
use crate::charts::charts;
use crate::choice::{Choice, take};
use crate::engineering::battlefield;
use crate::data::data;
use crate::fleet::{Air, RaidEntry, Raids};
use crate::ledger::{Army, Effect, KINDS, Truck};
use crate::map::{distance, map};
use crate::orders::numbers;
use crate::record::num;
use crate::run::{Res, Run, ensure, quantity};
use crate::view::{Piece, word};
use cna_data::scenario::Side;
use std::collections::HashSet;
use std::sync::Arc;

type Order = Choice<Raids>;
type Deed = Box<dyn FnOnce(&mut Run) -> Res<()>>;

const LAYFORCE: &str = "unit:cw:a";
const PATROLS: [&str; 5] = ["pipe", "field", "planes", "dump", "convoy"];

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
            if check <= guard {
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

    fn rested_sas(&self, s: &Raids) -> bool {
        let Some(&previous) = s.sas.get() else { return true };
        self.step() - previous >= charts().raids.sas_rest && month(self.w.turn) != month((previous / 3.).ceil())
    }
    fn raided(&self, s: &Raids, p: &Piece, h: &str, kind: &str) -> bool {
        s.stage.get() == Some(&self.step())
            && s.used.list().iter().any(|x| x.piece == p.id && x.kind == kind && (x.hex == h || kind == "pipe"))
    }
    pub fn raid_orders(&self) -> Res<Vec<Order>> {
        let mut out = vec![];
        let v = self.v;
        let retreating = v.pending && v.clock.segment == "retreat-before-assault";
        if v.over || v.clock.phase != "movement-combat" || v.to_act != Some(self.side)
            || !(retreating || !v.pending && v.clock.segment == "movement")
        {
            return Ok(out);
        }
        if retreating {
            self.blow_orders(true, &mut out)?;
            return Ok(out);
        }
        self.fuel_orders(&mut out);
        self.landing_orders(&mut out)?;
        let none = Raids::default();
        let s = self.x.raids.as_deref().unwrap_or(&none);
        let air = self.air()?;
        for p in v.pieces.values() {
            let sas = commandos(p);
            let Some(h) = p.hex().filter(|h| p.side == self.side && battlefield(h) && (sas || p.kind == "raider")) else { continue };
            if !self.host.raid_allowed(&p.id, if sas { 3. } else { 5. })? {
                continue;
            }
            for plan in if sas { self.sas_plans(s, &air, h)? } else { self.patrol_plans(s, &air, p, h)? } {
                if !self.host.raid_allowed(&p.id, plan.cp)? {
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
            cp: charts().raids.sas_cp, priority: 9., key: None, run: Box::new(move |r| r.raid_sas(enemy, &at)),
        }])
    }
    fn patrol_plans(&self, s: &Raids, air: &Air, p: &Piece, h: &str) -> Res<Vec<Plan>> {
        let (enemy, rules) = (self.side.other(), &charts().raids);
        let stock = self.ledger.army(enemy);
        let mut out = vec![];
        for target in crate::data::unique(stock.dumps.keys().cloned().chain(stock.dummies.iter().cloned())) {
            if !battlefield(&target) || distance(h, &target) > 1. || city(&target) || stock.loose.at(&target) == Some(&true)
                || self.raided(s, p, &target, "dump")
            {
                continue;
            }
            let guard = self.host.raid_guard(&target, enemy)?;
            let info = if guard < 0. {
                "Unguarded · 1–2 destroys 10%".into()
            } else {
                format!("Guards · exceed {} on two dice or lose patrol", num(guard))
            };
            let (party, at) = (Party::new(p), target.clone());
            out.push(Plan {
                kind: "dump", hex: target, label: "Raid suspected dump".into(), info, cp: rules.dump.cp,
                priority: if guard > 6. { 0. } else { 4. }, key: None, run: Box::new(move |r| r.raid_dump(&party, enemy, &at, guard)),
            });
        }
        if city(h) || self.host.raid_guard(h, enemy)? >= 0. {
            return Ok(out);
        }
        if (stock.pipeline.contains_key(h) || stock.pipe.contains_key(h)) && !self.raided(s, p, h, "pipe") {
            let at = h.to_owned();
            out.push(Plan {
                kind: "pipe", hex: h.into(), label: "Cut water pipeline".into(), info: "1–4 destroys the pipe".into(), cp: rules.pipe.cp,
                priority: 7., key: None, run: Box::new(move |r| {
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
                    cp: rules.field.cp, priority: 6., key: None, run: Box::new(move |r| r.raid_field(enemy, &at)),
                });
            }
            for m in target.models.iter().filter(|_| !self.raided(s, p, h, "planes")) {
                let (model, info) = (m.model, "1–2 destroys 10% · 6 loses patrol");
                let (party, at) = (Party::new(p), h.to_owned());
                out.push(Plan {
                    kind: "planes", hex: h.into(), label: format!("Raid {} first", m.name), info: info.into(), cp: rules.planes.cp,
                    priority: 5., key: Some(num(model)), run: Box::new(move |r| r.raid_planes(&party, enemy, &at, model)),
                });
                if field {
                    let (party, at) = (Party::new(p), h.to_owned());
                    out.push(Plan {
                        kind: "both", hex: h.into(), label: format!("Airfield + {}", m.name), info: format!("Runway first · {info}"),
                        cp: rules.field.cp + rules.planes.cp, priority: 8., key: Some(num(model)), run: Box::new(move |r| {
                            r.raid_field(enemy, &at)?;
                            r.raid_planes(&party, enemy, &at, model)
                        }),
                    });
                }
            }
        }
        if self.raided(s, p, h, "convoy") {
            return Ok(out);
        }
        for t in exposed(stock, h) {
            let cargo: Vec<&str> = KINDS.into_iter().filter(|&k| t.cargo.get(k) > 0.).map(|k| k.name()).collect();
            let cargo = if cargo.is_empty() { "empty".into() } else { cargo.join(", ") };
            let (at, id) = (h.to_owned(), t.id.clone());
            out.push(Plan {
                kind: "convoy", hex: h.into(), label: format!("Raid {} trucks", t.class),
                info: format!("{} · {cargo} · 1–2 destroys one truck point", t.id), cp: rules.convoy.cp, priority: 3.,
                key: Some(t.id.clone()), run: Box::new(move |r| {
                    let die = r.roll()?;
                    let lost = if charts().raids.convoy.success.contains(&die) { r.raid_truck(enemy, &id) } else { 0. };
                    r.emit(format!("{at} · convoy roll {} · {} truck points lost with cargo (§27.58).", num(die), num(lost)));
                    Ok(())
                }),
            });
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

fn name_of(p: &Piece) -> &str {
    [&p.abbreviation, &p.name].into_iter().find(|s| !s.is_empty()).unwrap_or(&p.id)
}

fn order(p: &Piece, plan: Plan) -> Order {
    let Plan { kind, hex, label, info, cp, priority, key, run } = plan;
    let id = [Some(p.id.as_str()), Some(kind), Some(&hex), key.as_deref()].into_iter().flatten().collect::<Vec<_>>().join(".");
    let title = format!("{} · {label}", name_of(p));
    let (piece, h, said) = (p.id.clone(), hex.clone(), title.clone());
    Order::new(id, title, format!("{hex} · {} CP · {info}", num(cp)), move |r, s| {
        r.effect("raid", &piece, cp);
        let kinds = if kind == "both" { vec!["field", "planes"] } else { vec![kind] };
        for kind in kinds {
            mark(r, s, &piece, &h, kind);
        }
        r.emit(format!("{said} at {h} · {} CP.", num(cp)));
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
    Ok(())
}
