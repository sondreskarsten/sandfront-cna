//! Checks on a ledger read from a save.
use crate::data::{data, unique};
use crate::ledger::{Army, KINDS, Kind, Ledger, Stock, TYPES};
use crate::map::{on_map, valid};
use crate::run::{Res, ensure, quantity};
use cna_data::scenario::Side;

fn stock(v: &Stock) -> bool {
    !v.missing && KINDS.into_iter().all(|k| quantity(v.get(k)))
}

fn positive(n: f64) -> bool {
    n.is_finite() && n >= 0.
}

fn distinct<'a>(list: impl Iterator<Item = &'a String>) -> bool {
    let all: Vec<String> = list.cloned().collect();
    all.len() == unique(all.clone()).len()
}

fn stamp(s: &str) -> bool {
    s.split_once('.').is_some_and(|(turn, stage)| !turn.is_empty() && turn.bytes().all(|b| b.is_ascii_digit()) && matches!(stage, "1" | "2" | "3"))
}

pub fn validate(state: &Ledger) -> Res<()> {
    ensure(!state.missing && state.version == 1., "Unknown logistics version.")?;
    for side in [Side::Axis, Side::Cw] {
        army(state.army(side), side)?;
    }
    Ok(())
}

fn army(s: &Army, side: Side) -> Res<()> {
    ensure(!s.missing && quantity(s.serial) && quantity(s.turn), "Invalid quartermaster data.")?;
    for (id, b) in s.assault_bills.get().into_iter().flatten() {
        let rates = &data().ammo;
        let mut sources = std::collections::HashSet::new();
        for (source, n) in &b.paid {
            let key = source.key();
            if let crate::ledger::AmmoSource::Truck(truck) = source {
                ensure(truck.strip_prefix('T').is_some_and(|s| !s.is_empty() && s.bytes().all(|c| c.is_ascii_digit())),
                    "Invalid assault ammunition carrier.")?;
            }
            ensure(sources.insert(key) && b.draws.get(key).is_some_and(|&(ceiling, before, after)|
                quantity(ceiling) && quantity(before) && quantity(after) && ceiling >= before && before - after == *n),
                "Invalid assault ammunition source.")?;
        }
        ensure(sources.len() == b.draws.len(), "Unmatched assault ammunition source.")?;
        ensure(!id.is_empty() && on_map(&b.hex) && !b.targets.is_empty()
            && ["close assault, armor", "close assault, machinegun infantry", "close assault, other infantry"]
                .iter().any(|k| rates[*k] == b.rate)
            && positive(b.anti) && b.targets.iter().all(|(h, n)| on_map(h) && quantity(*n) && *n > 0.)
            && b.paid.iter().all(|(_, n)| quantity(*n) && *n > 0.)
            && quantity(b.due()) && b.paid.iter().map(|(_, n)| n).sum::<f64>() == b.due(),
            "Invalid assault ammunition payment.")?;
    }
    ensure(s.rail_pipe_cuts.get().into_iter().flatten().all(|(h, v)| on_map(h) && *v && !s.pipe.contains_key(h) && !s.pipeline.contains_key(h)),
        "Invalid rail pipeline outage.")?;
    ensure(s.dumps.iter().all(|(h, d)| valid(h) && stock(d)), "Invalid dump stock.")?;
    ensure(s.received.iter().all(|(h, d)| valid(h) && stock(d)), "Invalid cargo entry.")?;
    for (id, u) in &s.units {
        ensure(!id.is_empty() && !u.missing && KINDS.into_iter().all(|k| quantity(u.get(k)))
            && [u.dry, u.short, u.cp, u.issue].into_iter().all(quantity), "Invalid personal supply record.")?;
    }
    ensure(distinct(s.trucks.iter().map(|t| &t.id)), "Invalid truck record.")?;
    for t in &s.trucks {
        let serial = t.id.strip_prefix('T').is_some_and(|n| !n.is_empty() && !n.starts_with('0') && n.bytes().all(|b| b.is_ascii_digit()));
        ensure(!t.missing && valid(&t.hex) && TYPES.contains(&t.class.as_str()) && quantity(t.count) && t.count != 0. && quantity(t.fuel)
            && stock(&t.cargo) && serial && positive(t.cp), "Invalid truck record.")?;
        let row = data().load(&t.class);
        ensure(t.fuel <= t.count * row.fuel_capacity && [t.bp, t.storm, t.column, t.drive.num()].into_iter().all(positive),
            "Invalid truck fuel or movement.")?;
        if let Some(rider) = t.rider.get() {
            ensure(t.with(rider) && s.units.get(rider).is_some_and(|u| u.carrier.is(&t.id)) && t.cargo.total() == 0., "Invalid troop carrier.")?;
        }
        ensure(t.abandoned.is_none() || t.attached.is_none() && t.transit.is_none(), "Invalid abandoned truck group.")?;
        if let Some(q) = t.transit.get() {
            let left = q.left.num();
            let floor = if q.unloading.yes() { 0. } else { left * t.count * row.fuel_capacity };
            ensure(valid(q.to.text()) && quantity(left) && left > 0. && t.attached.is_none()
                && q.length.get().is_none_or(|n| *n == 2. || *n == 4.)
                && q.budget.get().is_none_or(|n| quantity(*n) && *n >= floor)
                && q.elapsed.get().is_none_or(|n| quantity(*n)), "Invalid off-map transit.")?;
        }
        ensure(row.space(&t.cargo) <= t.count + 1e-8, "Cargo exceeds truck capacity.")?;
    }
    for sites in [&s.temporary_sites, &s.removed_sites, &s.closed_sites] {
        ensure(sites.list().iter().all(|h| valid(h)) && distinct(sites.list().iter()), "Invalid repair locations.")?;
    }
    let projects = s.site_projects.list();
    ensure(projects.iter().all(|p| !p.missing && on_map(&p.hex) && s.units.contains_key(&p.builder)
        && ["build", "rebuild", "dismantle"].contains(&p.kind.as_str()) && quantity(p.left) && p.left <= 3.)
        && distinct(projects.iter().map(|p| &p.builder)) && distinct(projects.iter().map(|p| &p.hex)), "Invalid repair construction.")?;
    ensure(s.vehicle_fuel.list().iter().all(|x| {
        let transit = side == Side::Axis && x.origin == Some(side)
            && crate::events::TRIPOLI_TOW[1..6].contains(&x.hex.as_str());
        (valid(&x.hex) || transit) && x.origin.is_some() && quantity(x.fuel) && quantity(x.points)
    }), "Invalid salvage fuel.")?;
    ensure(s.builders.list().iter().all(|id| s.units.contains_key(id)), "Invalid builder assignment.")?;
    ensure(s.protect_trucks.get().is_none_or(|k| k == "riders" || TYPES.contains(&k.as_str()) || Kind::parse(k).is_some()), "Invalid truck loss priority.")?;
    ensure(s.loose.get().into_iter().flatten().all(|(h, v)| on_map(h) && *v && s.dumps.get(h).is_some_and(stock)), "Invalid field stocks.")?;
    let way = |d: &str| d == "east" || d == "west";
    ensure(s.freight.text().is_empty() || way(s.freight.text()), "Invalid freight direction.")?;
    ensure(s.rail_loads.get().into_iter().flatten().all(|(d, (k, tons))| way(d)
        && matches!(k.as_str(), "ammo" | "stores" | "fuel") && *tons > 0. && tons.is_finite()),
        "Invalid rail load.")?;
    ensure(s.troops.list().iter().all(|d| way(d)), "Invalid troop rail directions.")?;
    for w in &s.wrecks {
        ensure(!w.missing && valid(&w.hex) && TYPES.contains(&w.class.as_str()) && quantity(w.count)
            // Earlier saves keep the Nofilia marker and remaining stages until arrival.
            && w.tow_road.get().is_none_or(|r| matches!(w.hex.as_str(), "A2802" | "A2703") && quantity(r.left) && r.left > 0. && r.left <= 5.)
            && w.captured_from.get().is_none_or(|h| valid(h)) && w.fuel.get().is_none_or(|n| quantity(*n))
            && w.cargo.get().is_none_or(stock), "Invalid broken truck group.")?;
    }
    for (id, u) in &s.units {
        ensure(u.move_stage.is_none() && u.move_cp.is_none() || stamp(u.move_stage.text()) && u.move_cp.get().is_some_and(|n| positive(*n)),
            "Invalid movement fuel ledger.")?;
        ensure(u.carrier.is_none() || s.carrier(id).is_some(), "Missing troop carrier.")?;
        if let Some(list) = u.water_receipt.get() {
            ensure(list.iter().all(|x| !x.missing && quantity(x.amount)) && list.iter().fold(0., |n, x| n + x.amount) == u.issue,
                "Invalid vehicle water receipt.")?;
        }
    }
    let placed = s.placed.list();
    ensure(placed.iter().all(|d| !d.missing && stock(&d.lot) && valid(&d.hex)) && distinct(placed.iter().map(|d| &d.hex)), "Invalid opening dumps.")?;
    ensure(s.placing.get().is_none_or(|h| valid(h)), "Invalid opening dump choice.")?;
    ensure(s.transfer.get().is_none_or(|t| valid(&t.hex) && s.units.contains_key(&t.unit)), "Invalid fuel transfer.")?;
    if let Some(p) = s.plot.get() {
        let kind = ["", "empty", "aboard"].contains(&p.kind.as_str()) || Kind::parse(&p.kind).is_some();
        ensure(!p.missing && kind && quantity(p.count) && p.count > 0. && quantity(p.amount) && p.path.len() <= 160 && p.path.iter().all(|h| on_map(h))
            && s.trucks.iter().any(|t| t.id == p.id && t.attached.is_none() && t.transit.is_none() && p.count <= t.count), "Invalid truck route.")?;
    }
    Ok(())
}
