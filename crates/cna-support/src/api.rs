//! The support calls by name, as the page and the other support modules
//! make them. Arguments and answers are JSON.
use crate::Support;
use crate::air::validate::validate_air;
use crate::engineering::validate_works;
use crate::events::cargo_of;
use crate::choice::Choice;
use crate::fleet::{Pools, Sea};
use crate::ledger::Kind;
use crate::pools::{product, validate_pools};
use crate::raids::validate_raids;
use crate::record::{Dict, json};
use crate::routes::Leg;
use crate::run::{Host, Res, Run, Window};
use crate::sea::{air_distance, validate_sea};
use crate::training::validate_training;
use crate::validate::validate;
use crate::view::View;
use cna_data::scenario::Side;
use serde::de::DeserializeOwned;
use serde_json::Value;
use std::sync::Arc;

struct Args(Vec<Value>);

impl Args {
    fn get<T: DeserializeOwned>(&self, i: usize) -> Res<T> {
        serde_json::from_value(self.0.get(i).cloned().unwrap_or(Value::Null)).map_err(|e| e.to_string())
    }
    fn at(&self, i: usize) -> &Value {
        self.0.get(i).unwrap_or(&Value::Null)
    }
    fn text(&self, i: usize) -> &str {
        self.at(i).as_str().unwrap_or("")
    }
    fn num(&self, i: usize) -> f64 {
        self.at(i).as_f64().unwrap_or(f64::NAN)
    }
    fn ids(&self, i: usize) -> Vec<String> {
        self.at(i).as_array().into_iter().flatten().filter_map(|x| x.as_str().map(str::to_owned)).collect()
    }
    fn kind(&self, i: usize) -> Res<Kind> {
        Kind::parse(self.text(i)).ok_or("Invalid supply quantity or type.".into())
    }
    fn path(&self, i: usize) -> Vec<String> {
        path(self.at(i))
    }
    fn rows(&self, i: usize) -> &[Value] {
        self.at(i).as_array().map_or(&[], Vec::as_slice)
    }
}

pub fn path(v: &Value) -> Vec<String> {
    let hex = |h: &Value| h.as_str().or_else(|| h["hex"].as_str()).or_else(|| h["to"].as_str()).unwrap_or("").to_owned();
    v.as_array().into_iter().flatten().map(hex).collect()
}

const NOTHING: &str = "null";

/// Calls that leave the records as they are.
pub fn reads(name: &str) -> bool {
    matches!(name.split_once('.').map_or(name, |n| n.1), "options" | "summary" | "validate" | "available" | "builders" | "worksBuilders"
        | "worksOptions" | "repairAllowed" | "railAllowed" | "escortAllowed" | "reachDraft" | "restrictions" | "scoreReady"
        | "movementCost" | "fireCost" | "route" | "raidTargets" | "targets" | "ready" | "readiness" | "convoyPlanes" | "flak"
        | "intercept" | "ports" | "lanes" | "airDistance" | "laneReach" | "forecast" | "distance" | "score" | "product" | "maltaAA"
        | "busy" | "aims" | "markers" | "refusal" | "affordable" | "railStops" | "arm" | "field" | "risk")
}

/// The units that a campaign's projects keep in place.
pub fn busy(records: &mut Support, view: &View, window: &Window, host: &mut dyn Host) -> Vec<String> {
    let Some(ledger) = &mut records.ledger else { return vec![] };
    let ledger = Arc::make_mut(ledger);
    Run { w: window, v: view, side: window.side.unwrap_or(Side::Axis), ledger, x: &mut records.extra, host, quiet: false }.engaged_builders()
}

pub fn call(records: &mut Support, view: &View, after: Option<&View>, window: &Window, host: &mut dyn Host, name: &str, args: &str) -> Res<String> {
    let args = Args(serde_json::from_str(args).map_err(|e| e.to_string())?);
    let ledger = Arc::make_mut(records.ledger.get_or_insert_default());
    let mut r = Run { w: window, v: view, side: window.side.unwrap_or(Side::Axis), ledger, x: &mut records.extra, host, quiet: false };
    match name.split_once('.') {
        Some(("air", name)) => air(&mut r, after.unwrap_or(view), name, &args),
        Some(("convoys", name)) => convoys(&mut r, name, &args),
        Some(("production", name)) => production(&mut r, name, &args),
        Some(("training", name)) => training(&mut r, name, &args),
        Some(("works", name)) => works(&mut r, name, &args),
        Some(("raids", name)) => raids(&mut r, name, &args),
        Some(("land", name)) => land(&mut r, after.unwrap_or(view), name, &args),
        _ => supply(&mut r, after.unwrap_or(view), name, &args),
    }
}

fn done(r: Res<()>) -> Res<String> {
    r.map(|()| NOTHING.to_owned())
}

fn valid<T>(record: &Option<Arc<T>>, check: impl FnOnce(&T) -> Res<()>) -> Res<String> {
    check(record.as_deref().ok_or("No record.")?).map(|()| "true".into())
}

fn list<S>(orders: Dict<Choice<S>>) -> String {
    json(&orders.into_values().collect::<Vec<_>>())
}

fn supply<'a>(r: &mut Run<'a>, after: &'a View, name: &str, args: &Args) -> Res<String> {
    match name {
        "create" => done(r.create()),
        "begin" => done(r.begin()),
        "finish" => done(r.finish()),
        "options" => Ok(json(&r.commands(true))),
        "act" => done(r.act(args.text(0))),
        "summary" => Ok(json(&r.summary())),
        "validate" => validate(r.ledger).map(|()| "true".into()),
        "available" => Ok(json(&finite(r.available(args.text(0), args.kind(1)?, &args.ids(2))))),
        "consume" => done(r.consume(args.text(0), args.kind(1)?, args.num(2), &args.ids(3))),
        "deposit" => {
            let (cargo, trucks) = cargo_of(&args.get(1)?)?;
            r.deposit(args.text(0), &cargo, &trucks).map(|d| json(&d))
        }
        "damage" => r.damage(args.get(0)?, args.text(1), args.num(2), f64::ceil).map(|n| json(&n)),
        "truckLoss" => r.truck_loss(args.get(0)?, args.text(1), args.num(2), args.text(3) == "unattached").map(|n| json(&n)),
        "raidTruck" => Ok(json(&r.raid_truck(args.get(0)?, args.text(1), None))),
        "riderLoss" => r.rider_loss(args.get(0)?, args.text(1), args.num(2)).map(|n| json(&n)),
        "reveal" => {
            let (side, h): (Side, String) = (args.get(0)?, args.get(1)?);
            r.ledger.army_mut(side).dummies.retain(|x| *x != h);
            Ok(NOTHING.into())
        }
        "breakPipe" => Ok(json(&r.break_pipe(args.get(0)?, args.text(1), args.at(2) == &Value::Bool(true)))),
        "builders" => Ok(json(&r.builders(r.w.side))),
        "worksBuilders" => Ok(json(&r.works_builders(r.w.side))),
        "worksOptions" => Ok(json(&r.facility_orders()?)),
        "worksAct" => done(r.works_act(args.text(0))),
        "completeWorks" => done(r.complete_works(r.w.side, &args.ids(0), args.at(1) == &Value::Bool(true))),
        "facilityHit" => Ok(json(&r.facility_hit(args.get(0)?, args.text(1)))),
        "repairAllowed" => Ok(json(&r.repair_allowed(args.at(0)))),
        "chargeRepair" => done(r.charge_repair(args.at(0), args.at(1).as_array().map(Vec::as_slice))),
        "landEvents" => {
            let events: Vec<Value> = args.get(0)?;
            done(r.land_events(&events, after))
        }
        "railAllowed" => Ok(json(&r.rail_allowed(args.text(0), args.text(1)))),
        "railHop" => Ok(json(&r.rail_hop(args.text(0), args.text(1), args.num(2), args.at(3) == &Value::Bool(true)))),
        "refresh" => {
            r.refresh();
            Ok(NOTHING.into())
        }
        "escort" => done(r.escort(&args.ids(0), args.num(1), &args.path(2), args.at(3) == &Value::Bool(true))),
        "escortAllowed" => Ok(json(&r.carrier_fuel(&args.ids(0), args.num(1), &args.path(2)).is_some())),
        "reachDraft" => Ok(json(&r.reach_draft(args.text(0), class(args, 1)).map_or(vec![], |p| p.legs().collect::<Vec<Leg>>()))),
        "truckHop" => r.truck_hop(args.text(0), args.text(1), args.num(2), args.at(3) == &Value::Bool(true)).map(|q| json(&q)),
        "restrictions" => Ok(json(&r.restrictions(&args.ids(0)))),
        "scoreReady" => Ok(json(&r.score_ready(args.text(0)))),
        "movementCost" => r.movement_cost(&args.ids(0), args.num(1)).map(|n| json(&n)),
        "recordMovement" => done(r.record_movement(&args.ids(0), args.num(1))),
        "fireCost" => Ok(json(&r.fire_cost(&args.ids(0), args.at(1)))),
        "route" => Ok(json(&r.route(args.text(0), args.text(1), class(args, 2)))),
        _ => Err(format!("Unknown supply call {name}.")),
    }
}

fn air<'a>(r: &mut Run<'a>, after: &'a View, name: &str, args: &Args) -> Res<String> {
    match name {
        "create" => r.create_air().map(|air| json(&air)),
        "begin" => done(r.with_air(|r, air| r.begin_air(air))),
        "deliver" => done(r.with_air(|r, air| r.deliver_air(air))),
        "finish" => done(r.with_air(|r, air| r.finish_air(air))),
        "options" => Ok(json(&r.air_orders(&*r.air()?)?)),
        "act" => done(r.act_air(args.text(0))),
        "summary" => Ok(json(&r.air_summary(&*r.air()?))),
        "validate" => valid(&r.x.air, validate_air),
        "builders" => Ok(json(&r.air_builders(&*r.air()?))),
        "completeWorks" => done(r.with_air(|r, air| r.complete_air_works(air, after, &args.ids(0), args.at(1) == &Value::Bool(true)))),
        "emergency" => done(r.with_air(|r, air| r.emergency(air, after))),
        "ready" => {
            let air = r.air()?;
            Ok(json(&r.squad_ready(&air, air.wing(r.side).squad(args.text(0))?)))
        }
        "readiness" => {
            let air = r.air()?;
            Ok(json(&air.wing(r.side).squadrons.iter().map(|q| r.squad_ready(&air, q)).collect::<Vec<_>>()))
        }
        "targets" => Ok(json(&r.facility_targets(&*r.air()?, args.get(0)?, args.text(1)))),
        "raidTargets" => Ok(json(&r.raid_targets(&*r.air()?, args.get(0)?, args.text(1), args.at(2) == &Value::Bool(true)))),
        "raidDamage" => {
            let (side, pct) = (args.get(0)?, args.at(4).as_f64().unwrap_or(10.));
            r.with_air(|r, air| r.raid_damage(air, side, args.text(1), args.text(2), args.at(3).as_f64(), pct)).map(|n| json(&n))
        }
        "artillery" => {
            let (side, shift) = (args.get(0)?, args.at(4).as_f64().unwrap_or(0.));
            r.with_air(|r, air| r.artillery(air, side, args.text(1), args.text(2), args.num(3), shift)).map(|n| json(&n))
        }
        "convoyPlanes" => Ok(json(&r.convoy_planes(&*r.air()?))),
        "flyConvoy" => {
            let mission = args.at(4).as_str().unwrap_or("bomb");
            done(r.fly_convoy(args.text(0), args.num(1), args.at(2).as_f64().unwrap_or(0.), args.at(3) == &Value::Bool(true), mission, false))
        }
        "flak" => r.flak(args.num(0), args.num(1), args.at(2) == &Value::Bool(true), args.at(3) == &Value::Bool(true)).map(|f| json(&f)),
        _ => Err(format!("Unknown air call {name}.")),
    }
}

fn sea(r: &Run) -> Res<Arc<Sea>> {
    r.x.sea.clone().ok_or("No convoy record.".into())
}

fn pools(r: &Run) -> Res<Arc<Pools>> {
    r.x.pools.clone().ok_or("No production record.".into())
}

fn convoys(r: &mut Run, name: &str, args: &Args) -> Res<String> {
    match name {
        "create" => Ok(json(&r.create_sea())),
        "begin" => done(r.with_sea(|r, s| r.begin_sea(s))),
        "finish" => done(r.with_sea(|r, s| r.finish_sea(s))),
        "closeStage" => done(r.with_sea(|r, s| {
            r.recover_ports(s);
            r.close_patrols()
        })),
        "options" => Ok(list(r.sea_orders(&*sea(r)?)?)),
        "act" => done(r.act_sea(args.text(0))),
        "summary" => Ok(json(&r.sea_summary(&*sea(r)?))),
        "validate" => valid(&r.x.sea, validate_sea),
        "ports" => Ok(json(&r.harbours(&*sea(r)?))),
        "damage" => r.with_sea(|r, s| r.damage_port(s, args.text(0), args.num(1), args.text(2) == "mine")).map(|n| json(&n)),
        "lanes" => Ok(json(&r.lanes(&*sea(r)?, args.at(0).as_f64().unwrap_or(r.w.turn)))),
        "airDistance" => Ok(json(&finite(air_distance(args.text(0), args.num(1) as u32)))),
        "laneReach" => Ok(json(&r.lane_reach(&*sea(r)?, args.at(0).as_f64().unwrap_or(r.w.turn)))),
        "builders" => Ok(json(&r.sea_builders(&*sea(r)?))),
        "forecast" => Ok(json(&r.forecast(&*sea(r)?, args.num(0)))),
        "distance" => Ok(json(&crate::map::distance(args.text(0), args.text(1)))),
        _ => Err(format!("Unknown convoy call {name}.")),
    }
}

fn production(r: &mut Run, name: &str, args: &Args) -> Res<String> {
    match name {
        "create" => Ok(json(&r.create_pools())),
        "begin" => done(r.with_pools(|r, p| r.begin_pools(p))),
        "finish" => done(r.with_pools(|r, p| {
            r.finish_pools(p);
            Ok(())
        })),
        "options" if r.x.pools.is_none() => Ok("[]".into()),
        "options" => r.pool_orders(&*pools(r)?).map(list),
        "act" => done(r.act_pools(args.text(0))),
        "summary" => Ok(json(&r.pool_summary(&*pools(r)?))),
        "validate" => valid(&r.x.pools, validate_pools),
        "score" => Ok(json(&r.x.pools.as_deref().map_or(0., |p| r.score(p)))),
        "arrivals" => done(r.arrivals()),
        "product" => Ok(product(args.text(0)).map_or(NOTHING.into(), json)),
        "land" => {
            let cargo = args.get(1)?;
            done(r.with_pools(|r, p| r.land_drafts(p, args.text(0), &cargo)))
        }
        "maltaAA" => Ok(json(&r.malta_aa())),
        "sendMaltaAA" => r.with_pools(|r, p| r.send_malta_aa(p, args.num(0))).map(|n| json(&n)),
        _ => Err(format!("Unknown production call {name}.")),
    }
}

fn training(r: &mut Run, name: &str, args: &Args) -> Res<String> {
    match name {
        "options" => Ok(json(&r.lessons())),
        "act" => done(r.act_training(args.text(0))),
        "summary" => Ok(json(&r.training_summary())),
        "closeStage" => done(r.close_schools()),
        "validate" => valid(&r.x.training, validate_training),
        _ => Err(format!("Unknown training call {name}.")),
    }
}

fn works(r: &mut Run, name: &str, args: &Args) -> Res<String> {
    match name {
        "options" => r.engineering_orders(),
        "act" => done(r.act_engineering(args.text(0))),
        "stops" => r.stop_orders(),
        "summary" => Ok(json(&r.engineering_summary())),
        "build" => done(r.start_field_work(args.at(0))),
        "validate" => valid(&r.x.works, validate_works),
        "complete" => done(r.complete_engineering(&args.ids(0), args.at(1) == &Value::Bool(true))),
        "markers" => Ok(json(&r.field_markers())),
        "busy" => Ok(json(&r.engaged_builders())),
        "aims" => Ok(json(&r.barrage_aims(args.get(0)?))),
        _ => Err(format!("Unknown engineering call {name}.")),
    }
}

fn raids(r: &mut Run, name: &str, args: &Args) -> Res<String> {
    match name {
        "options" => Ok(json(&r.raid_orders()?)),
        "act" => done(r.act_raid(args.text(0))),
        "validate" => valid(&r.x.raids, validate_raids),
        _ => Err(format!("Unknown raid call {name}.")),
    }
}

fn land<'a>(r: &mut Run<'a>, after: &'a View, name: &str, args: &Args) -> Res<String> {
    match name {
        "refusal" => Ok(json(&r.refusal(args.at(0)))),
        "settle" => r.charge_land(args.at(0), args.rows(1), &args.ids(2), after).map(|ids| json(&ids)),
        "affordable" if args.at(3) == &Value::Bool(true) && args.at(2) != &Value::Bool(true) =>
            r.route_quotes(&args.ids(0), args.rows(1)).map(|q| json(&q)),
        "affordable" => r.affordable(&args.ids(0), args.rows(1), args.at(2) == &Value::Bool(true)).map(|list| json(&list)),
        "railStops" => Ok(json(&r.rail_stops(args.text(0), &args.ids(1)))),
        "arm" => Ok(json(&r.arm_options(args.at(0).clone(), &args.ids(1)))),
        "field" => Ok(json(&r.field_options(args.rows(0), &args.ids(1)))),
        "risk" => r.risk(&args.ids(0), &args.ids(1)).map(|risk| json(&risk)),
        _ => Err(format!("Unknown land call {name}.")),
    }
}

fn class<'v>(args: &'v Args, i: usize) -> &'v str {
    if args.at(i).is_null() { "medium" } else { args.text(i) }
}

/// JSON has no infinity. The page reads `null` as one.
fn finite(n: f64) -> Option<f64> {
    n.is_finite().then_some(n)
}
