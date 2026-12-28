//! What land orders owe the support records, and what the records forbid
//! the land engine to do.
use crate::data::{data, unique};
use crate::engineering::battlefield;
use crate::ledger::{AmmoSource, AssaultBill, KINDS, Kind, Lot};
use crate::map::on_map;
use crate::record::{Dict, num};
use crate::run::{Res, Run, ensure, quantity};
use crate::view::{Piece, View};
use cna_data::scenario::Side;
use serde::Serialize;
use serde_json::{Value, json};

const SIDES: [Side; 2] = [Side::Axis, Side::Cw];

fn ids(v: &Value) -> Vec<String> {
    v.as_array().into_iter().flatten().filter_map(|x| x.as_str().map(str::to_owned)).collect()
}

fn amount(v: &Value) -> f64 {
    v.as_f64().or_else(|| v.as_str()?.parse().ok()).unwrap_or(0.)
}

/// What JavaScript takes for true.
fn given(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64() != Some(0.),
        Value::String(s) => !s.is_empty(),
        _ => true,
    }
}

struct Bill {
    hex: String,
    costs: Vec<(Kind, f64)>,
    ids: Vec<String>,
    rule: &'static str,
}

/// Why the records refuse a land order.
#[derive(Serialize)]
pub struct Refusal {
    pub reason: String,
    pub rule: &'static str,
    /// Known before the land engine has seen the order.
    pub early: bool,
}

/// What the land engine must know of the records.
#[derive(Default, Serialize)]
pub struct Risk {
    #[serde(skip_serializing_if = "Dict::is_empty")]
    aims: Dict<Dict<Vec<&'static str>>>,
    pasta: Vec<String>,
    armed_dumps: Vec<(Side, String)>,
    pub pinned: Vec<String>,
    immobile: Vec<String>,
    rationed: Vec<String>,
    dry_vehicles: Vec<String>,
    dry_infantry: Vec<String>,
    no_entry: Vec<String>,
    unarmed: Vec<String>,
    no_fuel: Vec<String>,
    half_defence: Vec<String>,
    supplied: Vec<String>,
    dumps: Vec<String>,
    flak_sites: Vec<(String, u32)>,
    convoys: Vec<(Side, String, u32)>,
    trucks: Vec<(Side, String)>,
    loads: Dict<u32>,
    drafts: Vec<(Side, String, u32)>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    axis_rails: Vec<(Vec<String>, u32)>,
    truck_repairs: Vec<Side>,
    temporary_sites: Vec<(Side, String)>,
    closed_sites: Vec<(Side, String)>,
    workers: Vec<String>,
    unused_axis: f64,
    unused_cw: f64,
}

impl<'a> Run<'a> {
    fn field_bills(&self, order: &Value) -> Vec<Bill> {
        let dummy = &order["place-dummy-tank"];
        if given(dummy) {
            return vec![Bill { hex: dummy["hex"].as_str().unwrap_or("").into(), costs: vec![(Kind::Stores, 10.)], ids: vec![], rule: "16.42" }];
        }
        let mut bills: Dict<Bill> = Dict::new();
        for row in order["patrol"]["sources"].as_array().into_iter().flatten() {
            let Some((id, h)) = row[0].as_str().and_then(|id| Some((id, self.v.piece(id)?.hex()?))) else { continue };
            let bill = bills.entry(h.into()).or_insert_with(|| Bill {
                hex: h.into(), costs: vec![(Kind::Ammo, 0.), (Kind::Fuel, 0.)], ids: vec![], rule: "16.16",
            });
            let points = amount(&row[1]);
            bill.costs[0].1 += points;
            bill.costs[1].1 += 2. * points;
            bill.ids.push(id.into());
        }
        bills.into_values().collect()
    }
    /// 8.83. The fuel each unit needs to set out for `to`: all of the
    /// journey, as for trucks, since no box on the way holds a dump. A
    /// stack that turns back uses what it has left and pays the rest.
    fn off_map_bills(&self, order: &Value) -> Vec<(String, f64)> {
        let (units, blocks) = self.off_map_way(order);
        units.iter().map(|p| {
            let trucks = self.off_map_trucks(&p.id, blocks).iter().fold(0., |n, t| n + t.1 - t.2);
            (p.id.clone(), blocks * p.face.fuel_rate + trucks)
        }).filter(|b| b.1 > 0.).collect()
    }
    /// The units that set out and the steps of fuel the way takes.
    fn off_map_way(&self, order: &Value) -> (Vec<&'a Piece>, f64) {
        let mut stack = ids(&order["pieces"]);
        let mut i = 0;
        while i < stack.len() {
            stack.extend(self.v.pieces.values().filter(|p| p.attached_to.as_ref() == Some(&stack[i])).map(|p| p.id.clone()).collect::<Vec<_>>());
            i += 1;
        }
        let v = self.v;
        let units: Vec<&Piece> = unique(stack).iter().filter_map(|id| v.piece(id)).collect();
        let Some(first) = units.first() else { return (vec![], 0.) };
        let cpa = units.iter().map(|p| p.cp_limit()).fold(f64::INFINITY, f64::min);
        let to = order["to"].as_str().unwrap_or("");
        let stages = match first.road() {
            Some(r) if r.to == to => 0.,
            Some(r) => (2. * r.done - data().journey(&r.from, &r.to, cpa)).max(0.),
            None => data().journey(first.off_map_box().unwrap_or("nofilia"), to, cpa),
        };
        let blocks = self.blocks(0., cpa) * stages;
        (units, blocks)
    }
    /// The trucks attached to a unit that go off the map with it: the fuel
    /// each group needs and the part it has in its tanks.
    fn off_map_trucks(&self, id: &str, blocks: f64) -> Vec<(String, f64, f64)> {
        self.me().trucks.iter().filter(|t| t.with(id)).map(|t| {
            let need = blocks * data().load(&t.class).fuel_rate * t.count;
            (t.id.clone(), need, need.min(t.fuel))
        }).collect()
    }
    /// What a stack off the map can pay: the dump of its box first, then
    /// the tanks, which are full on a unit that has not driven yet.
    fn off_map_paid(&self, bills: &[(String, f64)]) -> Vec<(String, f64, f64)> {
        let mut stock = bills.first().and_then(|(id, _)| self.v.piece(id)?.depot()).map_or(0., |h| self.held(h, Kind::Fuel));
        bills.iter().map(|(id, bill)| {
            let drawn = bill.min(stock);
            stock -= drawn;
            let tank = self.me().units.get(id).map(|u| u.fuel).or_else(|| self.v.piece(id).map(Piece::fuel_issue)).unwrap_or(0.);
            (id.clone(), tank.min(bill - drawn), drawn)
        }).collect()
    }
    fn off_map_fuelled(&self, order: &Value) -> Option<Refusal> {
        let bills = self.off_map_bills(order);
        let first = self.v.piece(&bills.first()?.0)?;
        let need = bills.iter().fold(0., |n, b| n + b.1);
        let have = match first.hex() {
            Some(h) if self.fuelled(h, &bills, &ids(&order["pieces"])) => return None,
            Some(h) => self.available(h, Kind::Fuel, &ids(&order["pieces"])),
            None => self.off_map_paid(&bills).iter().fold(0., |n, b| n + b.1 + b.2),
        };
        (have < need).then(|| Refusal { reason: format!("The way off the map takes {} fuel and the units have {}.", num(need), num(have)), rule: "8.83", early: false })
    }
    fn pay_off_map(&mut self, order: &Value) -> Res<()> {
        let bills = self.off_map_bills(order);
        let (units, blocks) = self.off_map_way(order);
        let tanks: Vec<_> = units.iter().flat_map(|p| self.off_map_trucks(&p.id, blocks)).collect();
        for (id, _, tank) in tanks {
            self.truck_mut(&id)?.fuel -= tank;
        }
        let Some(first) = bills.first().and_then(|b| self.v.piece(&b.0)) else { return Ok(()) };
        let paid = if let Some(h) = first.hex() {
            self.burn(h, &bills, &ids(&order["pieces"]))
        } else {
            let mut sum = 0.;
            for (id, tank, drawn) in self.off_map_paid(&bills) {
                let Some(p) = self.v.piece(&id) else { continue };
                if let Some(h) = p.depot() {
                    self.draw_from(h, Kind::Fuel, drawn)?;
                }
                self.mine().units.entry(id).or_insert_with(|| crate::run::unit_for(p)).paid(Kind::Fuel, tank);
                sum += tank + drawn;
            }
            sum
        };
        self.emit(format!("{} fuel for the way off the map (§8.83).", num(paid)));
        Ok(())
    }
    /// The first supply a land order needs and cannot have.
    pub fn refusal(&self, order: &Value) -> Option<Refusal> {
        if !self.repair_allowed(order) {
            return Some(Refusal { reason: "Repairs require supplies at the site.".into(), rule: "22.0", early: true });
        }
        if let Some(short) = self.off_map_fuelled(&order["move-off-map"]) {
            return Some(short);
        }
        for b in self.field_bills(order) {
            for (k, n) in b.costs {
                let have = self.available(&b.hex, k, &b.ids);
                if have < n {
                    return Some(Refusal { reason: format!("{} needs {} {k} and has {}.", b.hex, num(n), num(have)), rule: b.rule, early: false });
                }
            }
        }
        None
    }
    fn pay_field(&mut self, order: &Value) -> Res<()> {
        for Bill { hex, costs, ids, rule } in self.field_bills(order) {
            for &(k, n) in &costs {
                self.consume(&hex, k, n, &ids)?;
            }
            let text = match &costs[..] {
                [(_, ammo), (_, fuel)] => format!("{} ammo and {} fuel for a patrol", num(*ammo), num(*fuel)),
                _ => format!("{} stores for a dummy tank formation", num(costs[0].1)),
            };
            self.emit(format!("{hex} · {text} (§{rule})."));
        }
        Ok(())
    }
    /// The player whose half of the stage it is.
    pub(crate) fn acting(&self) -> Option<Side> {
        let first = self.v.player_a;
        if self.v.clock.half == "A" { first } else { Some(if first == Some(Side::Axis) { Side::Cw } else { Side::Axis }) }
    }
    /// §50.17: only the unit carrying a personal load can spend it.
    /// Reserve the common stock needed by each short gun before applying
    /// anyone's preference to draw on the hex first (§50.15).
    fn pay_shots(&mut self, h: &str, ids: &[String], order: &Value, pay: bool, partial: bool) -> Res<f64> {
        let mut shared = self.available(h, Kind::Ammo, ids);
        let mut due = 0.;
        let mut mandatory = 0.;
        let mut bills = vec![];
        for id in ids {
            let cost = self.fire_cost(std::slice::from_ref(id), order);
            let unit = self.me().units.get(id).filter(|_| {
                self.v.piece(id).is_some_and(|p| p.side == self.side && p.hex() == Some(h))
            });
            let load = unit.map_or(0., |u| u.ammo);
            let own = cost.min(load);
            shared -= load;
            due += cost;
            mandatory += cost - own;
            bills.push((id, cost, own, unit.is_some_and(|u| u.own_first.yes())));
        }
        if !partial && shared < mandatory {
            if !pay {
                return Err(format!("§50.12 {h} has too little ammunition for its defenders."));
            }
            return Err(format!("§50. {h} needs {} ammo and has {}.", num(due), num(due - mandatory + shared)));
        }
        if !pay || !shared.is_finite() {
            return Ok(due);
        }
        let mut spare = (shared - mandatory).max(0.);
        let mut spent = 0.;
        // Several shooters may draw on the same dump or truck. A return
        // must not exceed its balance before the entire group fired.
        let mut opening = Dict::new();
        for (id, cost, own, own_first) in bills {
            let save = if own_first { 0. } else { own.min(spare) };
            spare -= save;
            let private = own - save;
            // Snapshot the actual draw, never infer a source from the
            // later stock or the public report of a whole engagement.
            let record = !partial && cost > 0. && order["assign-forces"].is_object();
            let source = if record {
                let mut lots = vec![(AmmoSource::Unit, self.me().units.get(id).map_or(0., |u| u.ammo)), (AmmoSource::Dump, self.held(h, Kind::Ammo))];
                for i in self.first_line_cargo(h) {
                    let t = &self.me().trucks[i];
                    lots.push((AmmoSource::Truck(t.id.clone()), t.cargo.ammo));
                }
                lots
            } else { vec![] };
            if private > 0. {
                self.unit_mut(id)?.ammo -= private;
            }
            let draw = (cost - private).min(shared);
            if draw > 0. {
                self.consume(h, Kind::Ammo, draw, std::slice::from_ref(id))?;
                shared -= draw;
            }
            if record {
                let mut targets = Dict::new();
                let mut anti = 0.;
                for row in order["assign-forces"]["assignments"].as_array().into_iter().flatten()
                    .filter(|r| r["piece"].as_str() == Some(id.as_str())) {
                    let guns = row.get("anti_armour").unwrap_or(&row["anti_armor"]);
                    for a in guns.as_array().into_iter().flatten() {
                        anti += amount(&a["points"]) * data().ammo["anti-armor"];
                    }
                    for a in row["close_assault"].as_array().into_iter().flatten() {
                        if let Some(target) = a["target"].as_str().filter(|_| amount(&a["points"]) > 0.) {
                            *targets.entry(target.to_owned()).or_insert(0.) += amount(&a["points"]);
                        }
                    }
                }
                if !targets.is_empty() {
                    let mut paid = vec![];
                    let mut draws = Dict::new();
                    for (lot, before) in source {
                        let after = match &lot {
                            AmmoSource::Unit => self.me().units.get(id).map_or(0., |u| u.ammo),
                            AmmoSource::Dump => self.held(h, Kind::Ammo),
                            AmmoSource::Truck(t) => self.truck(t)?.cargo.ammo,
                        };
                        if before > after {
                            let key = lot.key().to_owned();
                            let ceiling = if matches!(&lot, AmmoSource::Unit) { before }
                                else { *opening.entry(key.clone()).or_insert(before) };
                            draws.insert(key, (ceiling, before, after));
                            paid.push((lot, before - after));
                        }
                    }
                    let rate = self.v.piece(id).expect("shooter").face.shot;
                    let bill = AssaultBill { hex: h.into(), rate, anti, targets, paid, draws };
                    if bill.due() == cost && bill.paid.iter().map(|(_, n)| n).sum::<f64>() == cost {
                        self.mine().assault_bills.or_set(Dict::new).insert(id.clone(), bill);
                    }
                }
            }
            spent += private + draw;
        }
        Ok(spent)
    }
    /// The units whose last rounds are now committed to an assault. The
    /// defender only needs them at hand: it spends them when it fires (§50.15).
    fn pay_fire(&mut self, order: &Value, pinned: &[String]) -> Res<Vec<String>> {
        let mut committed = vec![];
        let barrage = given(&order["barrage"]);
        let (key, sub) = if barrage { ("barrage", "fires") } else { ("assign-forces", "assignments") };
        let rows = order[key][sub].as_array().map_or(&[][..], Vec::as_slice);
        let offensive = barrage || self.acting() == Some(self.side);
        let mut groups: Dict<Vec<&Value>> = Dict::new();
        for row in rows {
            let Some(p) = row["piece"].as_str().and_then(|id| self.v.piece(id)) else { continue };
            let Some(h) = p.hex().filter(|_| p.kind != "ship") else { continue };
            let limits = self.restrictions(std::slice::from_ref(&p.id));
            ensure(!offensive || !pinned.contains(&p.id), "§41.9 Pinned units cannot initiate combat.")?;
            // §41.92 with its erratum: in the enemy's half it only defends itself in close assault.
            let anti = |k: &str| row[k].as_array().into_iter().flatten().any(|r| amount(&r["points"]) > 0.);
            ensure(!pinned.contains(&p.id) || !anti("anti_armour") && !anti("anti_armor"), "§41.92 Units pinned from the air fire no anti-armor.")?;
            ensure(!limits.no_ammo && (!offensive || !limits.no_assault),
                format!("§50.12 Insufficient supplies for {}", if p.name.is_empty() { &p.id } else { &p.name }))?;
            groups.entry(h.into()).or_default().push(row);
        }
        for (h, group) in groups {
            let ids = unique(group.iter().filter_map(|r| r["piece"].as_str().map(str::to_owned)));
            let n = self.pay_shots(&h, &ids, &json!({ key: { sub: group } }), offensive, false)?;
            if n != 0. && offensive && !barrage {
                committed.extend(ids);
            }
        }
        Ok(committed)
    }
    /// Spend what the defenders of a hex used (§50.14), as far as it lasts.
    fn defend(&mut self, h: &str, rows: Vec<Value>) -> Res<Vec<String>> {
        let ids: Vec<String> = unique(rows.iter().filter_map(|r| r["piece"].as_str().map(str::to_owned)));
        let Some(side) = ids.first().and_then(|id| self.v.piece(id)).map(|p| p.side) else { return Ok(vec![]) };
        self.on(side, |r| {
            let spent = r.pay_shots(h, &ids, &json!({ "assign-forces": { "assignments": rows } }), true, true)?;
            if spent > 0. {
                r.emit(format!("{side} · {h} · {} ammunition for defence (§50.2).", num(spent)));
            }
            Ok(ids)
        })
    }
    /// §16.33. The trucks that carried infantry lost on patrol go with it.
    fn patrol_trucks(&mut self, order: &Value, events: &[Value]) -> Res<()> {
        let sources = order["patrol"]["sources"].as_array().cloned().unwrap_or_default();
        for event in events {
            let loss = &event["losses"];
            let id = loss["piece"].as_str().unwrap_or("");
            if !id.is_empty() && sources.iter().any(|s| s[0] == id) {
                self.rider_loss(self.side, id, amount(&loss["points"]))?;
            }
        }
        Ok(())
    }

    fn strikes(&mut self, events: &[Value]) -> Res<Vec<String>> {
        let mut defended: Dict<Vec<Value>> = Dict::new();
        for event in events {
            let fired = &event["defender-fired"];
            if given(fired) {
                let id = fired["piece"].as_str().unwrap_or("");
                if let Some(h) = self.v.piece(id).and_then(Piece::hex) {
                    let role = if fired["anti_armour"] == true { "anti_armour" } else { "close_assault" };
                    defended.entry(h.into()).or_default().push(json!({ "piece": id, role: [{ "points": fired["points"] }] }));
                }
                continue;
            }
            let patrol = &event["patrolled"];
            if patrol["objective_truck"] == true {
                let by: Side = serde_json::from_value(patrol["side"].clone()).map_err(|e| e.to_string())?;
                self.truck_loss(by.other(), patrol["target"].as_str().unwrap_or(""), 1., false)?;
                continue;
            }
            let strike = &event["facility-barrage"];
            if given(strike) {
                let by: Side = serde_json::from_value(strike["side"].clone()).map_err(|e| e.to_string())?;
                let (h, kind) = (strike["hex"].as_str().unwrap_or(""), strike["kind"].as_str().unwrap_or(""));
                self.on(by, |r| r.with_air(|r, air| r.artillery(air, by.other(), h, kind, amount(&strike["points"]), amount(&strike["shift"]))))?;
                continue;
            }
            let (barrage, assault) = (&event["barrage-plotted"], &event["forces-assigned"]);
            let plotted = given(barrage);
            let (record, key, rows) = if plotted { (barrage, "barrage", &barrage["fires"]) } else { (assault, "assign-forces", &assault["assignments"]) };
            if !plotted && given(assault) && serde_json::from_value(record["side"].clone()).ok() != self.acting() {
                continue;
            }
            let ids: Vec<String> = rows.as_array().into_iter().flatten().filter_map(|r| r["piece"].as_str().map(str::to_owned)).collect();
            if ids.is_empty() {
                continue;
            }
            let cost = self.fire_cost(&ids, &json!({ key: record }));
            if cost != 0. {
                let side = record["side"].as_str().unwrap_or("").to_uppercase();
                self.emit(format!("{side} · {} ammunition for {} (§50.2).", num(cost), if plotted { "barrage" } else { "combat" }));
            }
        }
        let mut committed = vec![];
        for (h, rows) in defended {
            committed.extend(self.defend(&h, rows)?);
        }
        Ok(committed)
    }
    fn pay_movement(&mut self, order: &Value, events: &[Value], pinned: &[String]) -> Res<()> {
        struct Stack {
            owner: Side,
            ids: Vec<String>,
            path: Vec<String>,
            cp: f64,
            hex: String,
        }
        let mut stacks: Vec<Stack> = vec![];
        for step in events.iter().map(|e| &e["moved"]).filter(|m| given(m)) {
            let list = ids(&step["pieces"]);
            let Some(owner) = list.first().and_then(|id| self.v.piece(id)).map(|p| p.side) else { continue };
            let Some(from) = step["from"].as_str() else { continue };
            let i = stacks.iter().position(|s| s.owner == owner && s.ids == list).unwrap_or_else(|| {
                stacks.push(Stack { owner, ids: list, path: vec![], cp: 0., hex: from.into() });
                stacks.len() - 1
            });
            stacks[i].path.extend(step["to"].as_str().map(str::to_owned));
            stacks[i].cp += amount(&step["cost"]);
        }
        let acting = self.side;
        for Stack { owner, ids, path, cp, hex } in stacks {
            if given(&order["move"]["assault"]) {
                ensure(!ids.iter().any(|id| pinned.contains(id)) && !self.restrictions(&ids).no_assault,
                    "§41.9 or §50.12 This stack cannot initiate an assault.")?;
            }
            let forced = given(&order["retreat"]) || given(&order["assault"]) || owner != acting;
            self.on(owner, |r| {
                let bills = r.fuel_bills(&ids, cp)?;
                if !bills.is_empty() {
                    ensure(forced || r.fuelled(&hex, &bills, &ids), format!("§49.16 {hex} has too little fuel for every unit of the stack."))?;
                    let paid = r.burn(&hex, &bills, &ids);
                    r.emit(if forced {
                        format!("Forced retreat · {} fuel at {hex}", num(paid))
                    } else {
                        format!("{hex} · {} fuel for {} movement CP (§49.13).", num(paid), num(cp))
                    });
                }
                r.escort(&ids, cp, &path, forced)?;
                r.record_movement(&ids, cp)
            })?;
        }
        Ok(())
    }
    /// §15.15. Release only the ammunition reserved against this target
    /// when its whole fighting garrison actually surrendered dry. Other
    /// surrenders (morale, cohesion, armour fire) are not this case.
    fn release_dry_assault(&mut self, order: &Value, events: &[Value]) {
        let Some(target) = order["assault"]["target"].as_str() else { return };
        if self.me().assault_bills.is_none() || events.iter().any(|e| e["assault"].is_object()) { return; }
        let taken: Vec<_> = events.iter().flat_map(|e| ids(&e["surrendered"]["pieces"])).collect();
        if taken.is_empty() { return; }
        let dry = self.on(self.side.other(), |r| {
            let mut any = false;
            for p in r.own().filter(|p| p.fights() && p.at() == target && p.toe > 0.) {
                if !taken.contains(&p.id) || r.available(target, Kind::Ammo, std::slice::from_ref(&p.id)) != 0. {
                    return false;
                }
                any = true;
            }
            any
        });
        if !dry { return; }
        let mut bills = self.mine().assault_bills.clear().unwrap();
        let mut returned = 0.;
        let mut lost = 0.;
        for (id, bill) in &mut bills {
            let before = bill.due();
            if bill.targets.shift_remove(target).is_none() { continue; }
            if self.v.piece(id).is_none_or(|p| p.side != self.side || p.at() != bill.hex || p.face.shot != bill.rate) {
                // No matching shooter remains to establish this charge.
                bill.targets.clear();
                continue;
            }
            // Difference of rounded totals per shooter, including anti-armour.
            let mut left = before - bill.due();
            for (source, paid) in bill.paid.iter_mut().rev() {
                let n = left.min(*paid);
                if n <= 0. { continue; }
                left -= n;
                *paid -= n;
                // A destroyed or relocated carrier cannot receive an issue.
                // Never transfer it to another unit or recreate a vanished lot.
                let Some((ceiling, _, after)) = bill.draws.get_mut(source.key()) else {
                    lost += n;
                    continue;
                };
                *after += n;
                let slot = match source {
                    AmmoSource::Unit if self.v.piece(id).is_some_and(|p| p.at() == bill.hex && p.toe > 0.) =>
                        self.mine().units.get_mut(id).map(|u| &mut u.ammo),
                    AmmoSource::Dump => self.mine().dumps.get_mut(&bill.hex).map(|d| &mut d.ammo),
                    AmmoSource::Truck(t) => self.mine().trucks.iter_mut()
                        .find(|x| x.id == *t && x.hex == bill.hex && x.parked())
                        .filter(|x| {
                            let mut cargo = x.cargo.clone();
                            cargo.ammo += n;
                            data().load(&x.class).space(&cargo) <= x.count + 1e-8
                        }).map(|x| &mut x.cargo.ammo),
                    _ => None,
                };
                if let Some(balance) = slot.filter(|b| **b + n <= *ceiling) {
                    *balance += n;
                    returned += n;
                } else {
                    lost += n;
                }
            }
            bill.paid.retain(|(_, n)| *n > 0.);
            bill.draws.retain(|_, (_, before, after)| *before > *after);
        }
        bills.retain(|_, b| !b.targets.is_empty());
        if !bills.is_empty() { self.mine().assault_bills.set(bills); }
        if returned > 0. { self.emit(format!("{target} · {} unused assault ammunition returned (§15.15).", num(returned))); }
        if lost > 0. { self.emit(format!("{target} · {} ammunition lost with its source.", num(lost))); }
    }

    /// Charge a land order that the engine has accepted. `after` is the
    /// board it left.
    pub fn charge_land(&mut self, order: &Value, events: &[Value], pinned: &[String], after: &'a View) -> Res<Vec<String>> {
        self.pay_field(order)?;
        self.pay_off_map(&order["move-off-map"])?;
        self.charge_repair(order, Some(events))?;
        if given(&order["build"]) {
            self.start_field_work(&order["build"])?;
        }
        if order["assign-forces"].is_object() && self.acting() == Some(self.side) {
            self.mine().assault_bills.clear();
        }
        let mut committed = self.pay_fire(order, pinned)?;
        self.release_dry_assault(order, events);
        if !matches!(after.clock.segment.as_str(), "force-assignment" | "anti-armour" | "close-assault") {
            for side in SIDES { self.ledger.army_mut(side).assault_bills.clear(); }
        }
        self.patrol_trucks(order, events)?;
        committed.extend(self.strikes(events)?);
        self.pay_movement(order, events, pinned)?;
        self.land_events(events, after)?;
        Ok(committed)
    }

    /// The fuel for each move, by its place in `moves`. A forced retreat
    /// spends what it can draw and cannot be vetoed by a fuel shortage.
    pub fn affordable(&self, pieces: &[String], moves: &[Value], forced: bool) -> Res<Vec<(usize, f64, f64)>> {
        let from = pieces.first().and_then(|id| self.v.piece(id)).map_or("", Piece::at);
        let mut quotes = std::collections::BTreeMap::<u64, f64>::new();
        let mut out = vec![];
        for (i, m) in moves.iter().enumerate() {
            // Like pay_movement, bill only the steps. A newly exerted
            // zone can cost CP even before a unit has a contact marker.
            let cp = (amount(&m["cp"]) - amount(&m["break_off_cp"])).max(0.);
            if forced {
                // Routes often share the same cost. Price each only once.
                let key = cp.to_bits();
                if let Some(&paid) = quotes.get(&key) {
                    out.push((i, paid, 0.));
                    continue;
                }
                let bills = self.fuel_bills(pieces, cp)?;
                let paid = if self.unlimited(crate::map::norm(from), Kind::Fuel) {
                    bills.iter().map(|(_, fuel)| fuel).sum()
                } else {
                    self.fuel_paid(from, &bills, pieces).iter().map(|(_, tank, stock)| tank + stock).sum()
                };
                quotes.insert(key, paid);
                out.push((i, paid, 0.));
                continue;
            }
            let bills = self.fuel_bills(pieces, cp)?;
            let fuel = bills.iter().fold(0., |n, (_, bill)| n + bill);
            if self.fuelled(from, &bills, pieces) {
                if let Some(carriers) = self.carrier_fuel(pieces, cp, &crate::api::path(&m["path"])) {
                    out.push((i, fuel, carriers));
                }
            }
        }
        Ok(out)
    }

    /// Explain the active side's ordinary moves without touching the live ledger.
    /// Forced retreats, hidden previews and carrier bills have separate semantics.
    pub fn route_quotes(&mut self, pieces: &[String], moves: &[Value]) -> Res<Value> {
        let routes = self.affordable(pieces, moves, false)?;
        let mut result = json!({"routes": routes});
        let Some(origin) = pieces.first().and_then(|id| self.v.piece(id)).and_then(Piece::hex) else {
            return Ok(result);
        };
        let h = crate::map::norm(origin).to_owned();
        if self.v.to_act != Some(self.side) || self.unlimited(&h, Kind::Fuel)
            || pieces.iter().any(|id| !self.v.piece(id).is_some_and(|p| p.side == self.side && p.hex() == Some(h.as_str()))
                || self.me().carrier(id).is_some()) {
            return Ok(result);
        }
        let cost = |m: &Value| (amount(&m["cp"]) - amount(&m["break_off_cp"])).max(0.);
        if routes.is_empty() {
            // Each unit's bill is nondecreasing in step CP. If even the
            // cheapest raw legal route cannot be funded, none can.
            if let Some(cp) = moves.iter().map(cost).min_by(f64::total_cmp) {
                let bills = self.fuel_bills(pieces, cp)?;
                let need: f64 = bills.iter().map(|(_, n)| *n).sum();
                let available: f64 = self.fuel_paid(&h, &bills, pieces).iter().map(|(_, t, n)| t + n).sum();
                if need > available + 1e-9 {
                    result["fuel_shortfall"] = json!({"need":need,"available":available,"short":need - available});
                }
            }
            return Ok(result);
        }

        let trucks = self.first_line_cargo(&h);
        if !trucks.iter().any(|&i| self.me().trucks[i].cargo.fuel > 0.) {
            return Ok(result);
        }
        // Replay the real burn order once per distinct bill on a private
        // copy of this hex. Equal totals imply equal per-unit bills here.
        let mut seen = std::collections::BTreeSet::new();
        let mut sources = vec![];
        for &(i, fuel, _) in &routes {
            if fuel <= 0. || !seen.insert(fuel.to_bits()) { continue; }
            let bills = self.fuel_bills(pieces, cost(&moves[i]))?;
            let mut ledger = crate::ledger::Ledger::default();
            let scratch = ledger.army_mut(self.side);
            scratch.trucks = trucks.iter().map(|&i| self.me().trucks[i].clone()).collect();
            if let Some(d) = self.me().dumps.get(&h) {
                scratch.dumps.insert(h.clone(), d.clone());
            }
            for id in pieces {
                if let Some(u) = self.me().units.get(id) {
                    scratch.units.insert(id.clone(), u.clone());
                }
            }
            let stock = self.held(&h, Kind::Fuel);
            let mut copy = Run {
                w: self.w, v: self.v, side: self.side, ledger: &mut ledger,
                x: &mut *self.x, host: &mut *self.host, quiet: true,
            };
            copy.burn(&h, &bills, pieces);
            let dump = stock - copy.held(&h, Kind::Fuel);
            let after = ledger.army(self.side);
            let mut tank = fuel - dump;
            let mut loads = vec![];
            for (&idx, t) in trucks.iter().zip(&after.trucks) {
                let before = &self.me().trucks[idx];
                let drawn = before.cargo.fuel - t.cargo.fuel;
                if drawn > 0. {
                    tank -= drawn;
                    loads.push(json!({"id":before.id,"owner":before.attached,"fuel":drawn}));
                }
            }
            if !loads.is_empty() {
                sources.push((fuel, json!({"tank":tank,"dump":dump,"trucks":loads})));
            }
        }
        if !sources.is_empty() { result["sources"] = json!(sources); }
        Ok(result)
    }
    pub fn rail_stops(&self, from: &str, stops: &[String]) -> Vec<bool> {
        stops.iter().map(|h| self.rail_allowed(from, h)).collect()
    }
    /// Limit a sealed plan to the ammunition at hand.
    pub fn arm_options(&self, mut parts: Value, pinned: &[String]) -> Value {
        let allowed = |id: &str, offensive: bool| {
            let Some(p) = self.v.piece(id).filter(|p| p.kind != "ship") else { return true };
            let limits = self.restrictions(std::slice::from_ref(&p.id));
            !(offensive && pinned.iter().any(|x| x == id)) && !limits.no_ammo && (!offensive || !limits.no_assault)
        };
        let quote = |row: &Value, role: &str| {
            let only = [row["piece"].as_str().unwrap_or("").to_owned()];
            let points = amount(&row["points"]);
            let rate = self.fire_cost(&only, &json!({ role: { "points": 1 } }));
            let h = self.v.piece(&only[0]).map_or("", Piece::at);
            (rate, if rate > 0. { points.min((self.available(h, Kind::Ammo, &only) / rate).floor()) } else { points })
        };
        for part in parts.as_object_mut().into_iter().flat_map(|o| o.values_mut()) {
            let phasing = given(&part["phasing"]);
            if let Some(firers) = part.get_mut("firers").and_then(Value::as_array_mut) {
                firers.retain_mut(|f| {
                    if given(&f["ship_points"]) {
                        return true;
                    }
                    if !allowed(f["piece"].as_str().unwrap_or(""), true) {
                        return false;
                    }
                    let (rate, max) = quote(f, "barrage");
                    f["points"] = json!(max);
                    f["ammo"] = json!(rate * max);
                    max > 0.
                });
            }
            if let Some(units) = part.get_mut("units").and_then(Value::as_array_mut) {
                units.retain_mut(|u| {
                    if !allowed(u["piece"].as_str().unwrap_or(""), phasing) {
                        return false;
                    }
                    let (rate, close) = quote(u, "close_assault");
                    let held = pinned.iter().any(|x| u["piece"] == x.as_str());
                    let anti = if given(&u["anti_armour"]) && !held { quote(u, "anti_armour").1 } else { 0. };
                    u["close_max"] = json!(close);
                    u["anti_max"] = json!(anti);
                    u["ammo"] = json!(close * rate);
                    close > 0. || anti > 0.
                });
            }
        }
        parts
    }
    /// The patrols and dummy tanks the local stocks can pay for.
    pub fn field_options(&self, patrols: &[Value], dummies: &[String]) -> (Vec<Value>, Vec<String>) {
        let patrols = patrols.iter().filter_map(|p| {
            let (h, only) = (p["hex"].as_str()?, [p["piece"].as_str()?.to_owned()]);
            let fuel = (self.available(h, Kind::Fuel, &only) / 2.).floor();
            let points = amount(&p["points"]).min(self.available(h, Kind::Ammo, &only)).min(fuel);
            let mut p = p.clone();
            p["points"] = json!(points);
            Some(p).filter(|_| points > 0.)
        }).collect();
        (patrols, dummies.iter().filter(|h| self.available(h, Kind::Stores, &[]) >= 10.).cloned().collect())
    }

    pub fn risk(&mut self, pins: &[String], committed: &[String]) -> Res<Risk> {
        let v = self.v;
        let mut out = Risk::default();
        for side in SIDES {
            if v.clock.segment == "barrage" {
                out.aims.insert(side.to_string(), self.barrage_aims(side));
            }
            let s = self.ledger.army(side);
            if s.wrecks.iter().any(|w| w.count > 0.) {
                out.truck_repairs.push(side);
            }
            out.temporary_sites.extend(s.temporary_sites.list().iter().map(|h| (side, h.clone())));
            out.closed_sites.extend(s.closed_sites.list().iter().chain(s.removed_sites.list()).map(|h| (side, h.clone())));
            out.armed_dumps.extend(s.dumps.iter().filter(|(h, d)| d.ammo > 0. && battlefield(h)).map(|(h, _)| (side, h.clone())));
            out.workers.extend(self.works_builders(Some(side)));
            let air = self.x.air.clone();
            out.workers.extend(self.on(side, |r| air.as_deref().map_or(vec![], |a| r.air_builders(a))));
        }
        out.workers.extend(self.x.works.iter().flat_map(|w| w.iter()).flat_map(|p| p.builders.iter().cloned()));
        out.dumps = self.ledger.axis.dumps.iter().filter(|(h, d)| battlefield(h) && KINDS.into_iter().any(|k| d.get(k) > 0.))
            .map(|(h, _)| h.clone()).collect();
        out.flak_sites = self.x.air.iter().flat_map(|a| [&a.axis, &a.cw]).flat_map(|a| a.bases.values()).flat_map(|b| [Some(b), b.second.get().map(|s| &**s)]).flatten()
            .filter(|b| !b.water && on_map(&b.hex))
            .map(|b| (b.hex.clone(), if b.maximum > 1. { 3 } else { 1 })).collect();
        out.axis_rails = self.on(Side::Axis, |r| r.axis_trains());
        let last = match self.w.scenario.as_str() {
            "operation-crusader" => 65.,
            "the-long-retreat" => 110.,
            "italian-campaign" => 20.,
            _ => 111.,
        };
        let end = self.w.turn == last;
        // §27.35. A patrol that ended a game-turn without its fuel waits.
        out.immobile.extend(self.x.raids.iter().flat_map(|s| s.waits.list()).filter(|id| v.piece(id).is_some()).cloned());
        for p in v.pieces.values().filter(|p| p.fights()) {
            let id = || p.id.clone();
            let limits = self.on(p.side, |r| r.restrictions(std::slice::from_ref(&p.id)));
            if v.campaign_flights.get(&p.id).is_some_and(|f| f.0 == self.w.turn && f.1 == self.w.stage && !f.2) {
                out.immobile.push(id());
                out.pinned.push(id());
            }
            let own = Some(p.side) == v.player_a;
            if pins.contains(&p.id) && !(v.clock.half == "B" && own) {
                out.pinned.push(id());
                if v.clock.half == "A" && !own {
                    out.immobile.push(id());
                }
            }
            if limits.no_move {
                out.immobile.push(id());
            }
            let unit = self.ledger.army(p.side).units.get(&p.id);
            // Immobile and rationed also include unrelated conditions
            // (pinning, half rations). Only water has the §52.51/52 split.
            if let Some(u) = unit.filter(|u| u.thirsty()) {
                if p.vehicle() || u.carrier.is_some() {
                    out.dry_vehicles.push(id());
                } else {
                    out.dry_infantry.push(id());
                }
            }
            if unit.is_some_and(|u| u.half) {
                out.no_entry.push(id());
            }
            if unit.is_some_and(|u| u.pasta) {
                out.pasta.push(id());
            }
            if limits.no_excess {
                out.rationed.push(id());
            }
            if limits.no_ammo && !committed.contains(&p.id) {
                out.unarmed.push(id());
            }
            if limits.fuel_shift != 0. {
                out.no_fuel.push(id());
            }
            if limits.defence_multiplier < 1. {
                out.half_defence.push(id());
            }
            if end && p.kind == "combat" && self.on(p.side, |r| r.score_ready(&p.id)) {
                out.supplied.push(id());
            }
        }
        for side in [Side::Axis, Side::Cw] {
            let mut on_road: Dict<f64> = Dict::new();
            let parked = self.ledger.army(side).trucks.iter().filter(|t| t.transit.is_none() && t.count > 0. && on_map(&t.hex));
            out.trucks.extend(unique(parked.map(|t| t.hex.clone())).into_iter().map(|h| (side, h)));
            for t in &self.ledger.army(side).trucks {
                if t.attached.is_none() && t.rider.is_none() && t.transit.is_none() && t.count > 0. && on_map(&t.hex) {
                    *on_road.entry(t.hex.clone()).or_default() += t.count;
                }
            }
            out.convoys.extend(on_road.into_iter().map(|(h, n)| (side, h, n.ceil() as u32)));
            for t in &self.ledger.army(side).trucks {
                if let Some(id) = t.attached.as_ref().filter(|id| v.piece(id).is_some()) {
                    *out.loads.entry(id.clone()).or_default() += t.count.ceil() as u32;
                }
            }
            let mut waiting: Dict<f64> = Dict::new();
            for x in self.x.pools.iter().flat_map(|p| p.pool(side).stocks.iter()).filter(|x| !x.transit.yes() && on_map(&x.hex)) {
                *waiting.entry(x.hex.clone()).or_default() += x.n;
            }
            out.drafts.extend(waiting.into_iter().map(|(h, n)| (side, h, n.ceil() as u32)));
        }
        if end && let Some(pools) = self.x.pools.clone() {
            let mut unused = |side| {
                let n = self.on(side, |r| r.score(&pools));
                ensure(quantity(n) && n <= 1e7, "Invalid unused production points").map(|()| n)
            };
            (out.unused_axis, out.unused_cw) = (unused(Side::Axis)?, unused(Side::Cw)?);
        }
        Ok(out)
    }
}
