//! The ledger's calls by name, as the page and the other support modules
//! make them. Arguments and answers are JSON.
use crate::events::cargo_of;
use crate::ledger::{Kind, Ledger};
use crate::record::json;
use crate::routes::Leg;
use crate::run::{Host, Res, Run, Window};
use crate::validate::validate;
use crate::view::View;
use cna_data::scenario::Side;
use serde::de::DeserializeOwned;
use serde_json::Value;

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
        let hex = |h: &Value| h.as_str().or_else(|| h["hex"].as_str()).or_else(|| h["to"].as_str()).unwrap_or("").to_owned();
        self.at(i).as_array().into_iter().flatten().map(hex).collect()
    }
}

const NOTHING: &str = "null";

/// Calls that leave the ledger as it is.
pub fn reads(name: &str) -> bool {
    matches!(name, "options" | "summary" | "validate" | "available" | "builders" | "worksBuilders" | "worksOptions" | "repairAllowed"
        | "railAllowed" | "escortAllowed" | "reachDraft" | "restrictions" | "scoreReady" | "movementCost" | "fireCost" | "route")
}

pub fn call(ledger: &mut Ledger, view: &View, after: Option<&View>, window: &Window, host: &mut dyn Host, name: &str, args: &str) -> Res<String> {
    let args = Args(serde_json::from_str(args).map_err(|e| e.to_string())?);
    let mut r = Run { w: window, v: view, side: window.side.unwrap_or(Side::Axis), ledger, host, quiet: false };
    let done = |r: Res<()>| r.map(|()| NOTHING.to_owned());
    match name {
        "create" => done(r.create()),
        "begin" => done(r.begin()),
        "finish" => done(r.finish()),
        "options" => Ok(json(&r.commands(true))),
        "act" => done(r.act(args.text(0))),
        "summary" => Ok(json(&r.summary())),
        "validate" => validate(r.ledger).map(|()| "true".into()),
        "available" => Ok(json(&amount(r.available(args.text(0), args.kind(1)?, &args.ids(2))))),
        "consume" => done(r.consume(args.text(0), args.kind(1)?, args.num(2), &args.ids(3))),
        "deposit" => {
            let (cargo, trucks) = cargo_of(&args.get(1)?)?;
            r.deposit(args.text(0), &cargo, &trucks).map(|d| json(&d))
        }
        "damage" => r.damage(args.get(0)?, args.text(1), args.num(2), f64::ceil).map(|n| json(&n)),
        "truckLoss" => r.truck_loss(args.get(0)?, args.text(1), args.num(2), args.text(3) == "unattached").map(|n| json(&n)),
        "raidTruck" => Ok(json(&r.raid_truck(args.get(0)?, args.text(1)))),
        "riderLoss" => r.rider_loss(args.get(0)?, args.text(1), args.num(2)).map(|n| json(&n)),
        "reveal" => {
            let (side, h): (Side, String) = (args.get(0)?, args.get(1)?);
            r.ledger.army_mut(side).dummies.retain(|x| *x != h);
            Ok(NOTHING.into())
        }
        "breakPipe" => Ok(json(&r.break_pipe(args.get(0)?, args.text(1), args.at(2) == &Value::Bool(true)))),
        "builders" => Ok(json(&r.builders(window.side))),
        "worksBuilders" => Ok(json(&r.works_builders(window.side))),
        "worksOptions" => Ok(json(&r.facility_orders()?)),
        "worksAct" => done(r.works_act(args.text(0))),
        "completeWorks" => done(r.complete_works(window.side, &args.ids(0))),
        "facilityHit" => Ok(json(&r.facility_hit(args.get(0)?, args.text(1)))),
        "repairAllowed" => Ok(json(&r.repair_allowed(args.at(0)))),
        "chargeRepair" => done(r.charge_repair(args.at(0), args.at(1).as_array().map(Vec::as_slice))),
        "landEvents" => {
            let events: Vec<Value> = args.get(0)?;
            done(r.land_events(&events, after.unwrap_or(view)))
        }
        "railAllowed" => Ok(json(&r.rail_allowed(args.text(0), args.text(1)))),
        "railHop" => Ok(json(&r.rail_hop(args.text(0), args.text(1), args.num(2), args.at(3) == &Value::Bool(true)))),
        "refresh" => {
            r.refresh();
            Ok(NOTHING.into())
        }
        "escort" => done(r.escort(&args.ids(0), args.num(1), &args.path(2), args.at(3) == &Value::Bool(true))),
        "escortAllowed" => Ok(json(&r.escort_allowed(&args.ids(0), args.num(1), &args.path(2)))),
        "reachDraft" => Ok(json(&r.reach_draft(args.text(0), class(&args, 1)).map_or(vec![], |p| p.legs().collect::<Vec<Leg>>()))),
        "truckHop" => r.truck_hop(args.text(0), args.text(1), args.num(2), args.at(3) == &Value::Bool(true)).map(|q| json(&q)),
        "restrictions" => Ok(json(&r.restrictions(&args.ids(0)))),
        "scoreReady" => Ok(json(&r.score_ready(args.text(0)))),
        "movementCost" => r.movement_cost(&args.ids(0), args.num(1)).map(|n| json(&n)),
        "recordMovement" => done(r.record_movement(&args.ids(0), args.num(1))),
        "fireCost" => Ok(json(&r.fire_cost(&args.ids(0), args.at(1)))),
        "route" => Ok(json(&r.route(args.text(0), args.text(1), class(&args, 2)))),
        _ => Err(format!("Unknown supply call {name}.")),
    }
}

fn class<'v>(args: &'v Args, i: usize) -> &'v str {
    if args.at(i).is_null() { "medium" } else { args.text(i) }
}

/// JSON has no infinity. The page reads `null` as an unlimited stock.
fn amount(n: f64) -> Option<f64> {
    n.is_finite().then_some(n)
}
