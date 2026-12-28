//! Checks on an air record that comes from a save.
use super::*;
use super::fields::PROJECTS;
use crate::run::{ensure, quantity};
use std::collections::{HashMap, HashSet};

fn rating(n: f64) -> bool {
    [1., 2., 3., 4., 6.].contains(&n)
}

fn numbered(id: &str, letter: char) -> bool {
    id.strip_prefix(letter).is_some_and(|n| n.starts_with(|c: char| ('1'..='9').contains(&c)) && n.bytes().all(|b| b.is_ascii_digit()))
}

pub fn validate_air(x: &Air) -> Res<()> {
    ensure(!x.joined.yes() || x.placed.yes(), "Air battles without a window")?;
    if let Some(w) = x.works_hit.get() {
        ensure(!w.missing && quantity(w.stage) && w.hexes.iter().all(|h| battlefield(h)), "Invalid fortification damage")?;
    }
    ensure(quantity(x.start) && (1. ..=333.).contains(&x.start), "Invalid air calendar")?;
    for side in SIDES {
        wing(x.wing(side), side)?;
    }
    Ok(())
}

fn wing(a: &Wing, side: Side) -> Res<()> {
    let cw = side == Side::Cw;
    ensure(!a.missing && a.side == Some(side), "Invalid air record")?;
    if let Some(h) = a.flak_menu.get() {
        ensure(h.is_empty() || map().raw(h).is_some(), "Invalid gun position")?;
    }
    if a.mission_menu.is_some() {
        ensure(a.mission_menu.yes() && !a.flak_menu.text().is_empty(), "Invalid gun mission menu")?;
    }
    if let Some(plans) = a.flak_missions.get() {
        ensure(!plans.is_empty() && plans.iter().all(|(h, plan)| map().raw(h).is_some() && plan.valid()),
            "Invalid flak mission order")?;
    }
    if let Some(splits) = a.fighter_reserve.get() {
        ensure(splits.iter().all(|(h, &n)| map().raw(h).is_some() && quantity(n) && n.fract() == 0.),
            "Invalid anti-aircraft allocation")?;
    }
    ensure([a.sorties, a.losses, a.serial, a.last_arrival].into_iter().all(quantity)
        && a.levels.len() == 4 && a.levels.iter().copied().all(quantity), "Invalid air accounting")?;
    for (h, root) in &a.bases {
        for b in root.sites() {
            if !cw && let Some((_, max)) = setup::BOX_AA.iter().find(|(port, _)| *port == h.as_str()) {
                ensure(b.aa.get().is_none_or(|n| quantity(*n) && n <= max), "Invalid box anti-aircraft points")?;
            }
            ensure(!b.missing && b.hex == *h && quantity(b.capacity) && quantity(b.maximum) && b.capacity <= b.maximum
                && b.offmap != battlefield(h), "Invalid airfield")?;
        }
    }
    if cw && a.bases.contains_key("M0802") {
        let guns = a.aa.get().copied().unwrap_or(-1.);
        ensure(quantity(guns) && guns <= 48. && a.island().all(|b| b.aa.get().is_some_and(|&n| quantity(n)))
            && a.island().fold(0., |n, b| n + b.aa.num()) == guns, "Invalid Malta air defence")?;
    }
    let find = |id: &str| a.squadrons.iter().find(|q| q.id == id);
    let mut ids: HashSet<&str> = HashSet::new();
    let mut crews: HashSet<&String> = HashSet::new();
    for q in &a.squadrons {
        let nation = if cw { q.nation == "cw" } else { q.nation == "de" || q.nation == "it" };
        let ok = !q.missing && !ids.contains(q.id.as_str()) && numbered(&q.id, if cw { 'C' } else { 'A' }) && quantity(q.model)
            && (q.model as usize) < charts().planes.len() && a.bases.contains_key(&q.base) && quantity(q.qty) && q.qty <= 24.
            && q.pilots.iter().copied().all(rating) && nation && q.fuel_debt.iter().all(|&n| quantity(n) && n > 0.)
            && [q.arm_debt, q.strategic, q.tactical].into_iter().all(quantity)
            && [q.ready, q.flying, q.fuelled, q.armed].into_iter().all(|n| quantity(n) && n <= q.qty)
            && q.flown.get().is_none_or(|&n| quantity(n) && n <= 24.)
            && q.crew.get().is_none_or(|c| c.starts_with("unit:") && (crews.insert(c) || find(q.mate.text()).is_some_and(|m| m.crew.is(c))))
            && q.mate.get().is_none_or(|m| *m != q.id && find(m).is_some_and(|x| x.mate.is(&q.id) && x.nation == q.nation)) && q.crew_lost.get().is_none_or(|&n| quantity(n))
            && q.away.get().is_none_or(|&n| quantity(n) && n + q.flying <= q.qty)
            && q.prize.get().is_none_or(|&n| quantity(n)) && q.make.get().is_none_or(|m| if cw { m == "de" || m == "it" } else { m == "cw" });
        ensure(ok, format!("Invalid squadron {}", q.id))?;
        ids.insert(&q.id);
    }
    for t in a.training.get().and_then(Option::as_deref).unwrap_or(&[]) {
        let ok = find(&t.from).zip(find(&t.to)).is_some_and(|(from, to)| {
            from.id != to.id && from.nation == to.nation && from.fighter() && to.fighter() && rating(t.rating) && quantity(t.due)
        });
        ensure(ok, "Invalid pilot posting")?;
    }
    let pilots = a.pilot_menu.get().and_then(Option::as_ref);
    if let Some(i) = a.abort_menu.get().copied().flatten() {
        let order = if quantity(i) { a.orders.get(i as usize) } else { None };
        ensure(order.is_some_and(|o| combat::may_recall(&o.mission)) && pilots.is_none(), "Invalid recall selection")?;
    }
    if let Some(m) = pilots {
        let from = m.from.get().and_then(Option::as_deref);
        ensure(a.orders.is_empty() && a.grid().is_none() && a.target.is_none() && from.is_none_or(|id| {
            find(id).is_some_and(|q| q.fighter() && m.rating.get().is_some_and(|r| q.pilots.contains(r)))
        }), "Invalid pilot selection")?;
    }
    let sheet = |g: &str| (g.len() == 1 || g.len() == 3) && matches!(g.as_bytes()[0], b'A'..=b'E') && g.bytes().skip(1).all(|b| b.is_ascii_digit());
    ensure(waypoints(a.via()).all(battlefield) && a.grid().is_none_or(sheet), "Invalid route")?;
    let size = a.flight_size();
    ensure(quantity(size) && size <= 18. && (size == 0. || a.target.is_some()), "Invalid flight size")?;
    let mut reserved = HashSet::new();
    for j in a.building() {
        ensure(!j.missing && reserved.insert(&j.builder) && battlefield(&j.hex) && quantity(j.checked)
            && (!j.crew || ids.contains(j.builder.as_str())) && quantity(j.left)
            && PROJECTS.iter().any(|p| p.kind == j.kind && j.left <= p.time), "Invalid air construction")?;
    }
    ensure(a.aa_month.get().copied().flatten().is_none_or(quantity), "Invalid AA assignment")?;
    if let Some(i) = a.intake.get() {
        ensure([i.month, i.stage, i.quota, i.sent].into_iter().all(quantity) && i.sent <= i.quota
            && i.planes.iter().all(|(id, &n)| ids.contains(id.as_str()) && quantity(n)), "Invalid Malta reinforcement")?;
    }
    if let Some(s) = a.suez.get() {
        ensure(quantity(s.month) && quantity(s.used) && s.used <= 4., "Invalid Crete calendar")?;
    }
    ensure(a.last_drop.get().is_none_or(|d| d.values().copied().all(quantity)), "Invalid airborne calendar")?;
    let (mut assigned, mut loaded): (HashMap<&str, f64>, HashMap<&str, f64>) = (HashMap::new(), HashMap::new());
    let (mut scrambled, mut passengers) = (HashSet::new(), HashSet::new());
    ensure(a.stated.get().into_iter().flat_map(|m| m.values()).all(|n| matches!(n.abs(), 1. | 2.)), "Invalid reconnaissance report")?;
    ensure(a.flak_order.get().into_iter().flatten().all(|(h, x)| battlefield(h)
        && matches!(x.strip_prefix("only-").unwrap_or(x), "fighter" | "low" | "bomber")), "Invalid flak order")?;
    ensure([a.double.get(), a.reply.get()].into_iter().flatten().all(|x| matches!(x.as_str(), "strong" | "weak" | "strong-one" | "weak-one"))
        && a.prey.get().into_iter().flatten().all(|(h, to)| battlefield(h) && battlefield(to)), "Invalid fighter orders")?;
    ensure(a.fights.list().iter().all(|x| !x.missing && battlefield(&x.h)
        && [x.double.get(), x.reply.get()].into_iter().flatten().all(|k| matches!(k.as_str(), "strong" | "weak" | "strong-one" | "weak-one"))
        && x.spare.get().is_none_or(|k| matches!(k.as_str(), "spread" | "one" | "none"))), "Invalid battle orders")?;
    for o in &a.orders {
        let q = find(&o.id).ok_or("Invalid flight")?;
        let via = o.via.get().map(String::as_str).filter(|v| !v.is_empty());
        let range = stretched(routed(&q.base, &o.h, via), o.stay.yes());
        let whole = o.extra != 0. || o.personnel.is_some() || o.mission == "transfer" || o.stay.yes();
        let ok = !o.missing && title(&o.mission).is_some() && quantity(o.count) && o.count + o.extra != 0. && o.count <= q.flying
            && quantity(o.extra) && o.extra <= 3. * q.qty && quantity(o.cargo)
            && (!o.night || matches!(o.mission.as_str(), "port" | "cap" | "escort" | "scramble" | "fort" | "workshop" | "road"))
            && waypoints(via).all(battlefield) && range.is_finite() && cargo_mission(&o.mission) == (o.cargo > 0.)
            && (o.mission != "transfer" || a.bases.contains_key(&o.h) && o.count <= q.qty)
            && (!o.stay.yes() || (o.mission.starts_with("carry-") || o.mission == "airlift") && a.bases.contains_key(&o.h) && !o.night);
        ensure(o.up.get().is_none_or(|n| matches!(n, -1. | 0. | 1.)) && o.met.get().is_none_or(|h| map().raw(h).is_some()), "Invalid battle")?;
        ensure(ok && loadout(q, &o.mission, range, o.night).is_some(), "Invalid flight")?;
        if let Some(x) = o.abort.get() {
            ensure(combat::may_recall(&o.mission) && matches!(x.condition.as_str(), "now" | "contact" | "outnumbered") && quantity(x.count) && x.count != 0.
                && x.count <= o.count && (!whole || x.count == o.count), "Invalid recall order")?;
        }
        ensure(o.aim.get().is_none_or(|x| match o.mission.as_str() {
            "pin" => x.split(',').all(|x| matches!(x, "infantry" | "armor" | "gun")),
            "strafe-infantry" => matches!(x.as_str(), "one" | "spread"),
            m => matches!(m, "fleet" | "torpedo") && !x.is_empty(),
        }), "Invalid target order")?;
        ensure(!o.jettison.yes() || orders::droppable(q, o), "Invalid jettison order")?;
        if let Some(strafe) = o.strafe.get() {
            ensure(!o.night && combined_target(&o.mission) == Some(strafe)
                && loadout(q, &o.mission, range, false).is_some_and(|f| f.missions.strafe_or_bomb.is_some()), "Invalid combined strike")?;
        }
        ensure(carries_troops(&o.mission) == o.personnel.is_some() && o.personnel.get().is_none_or(|p| {
            passengers.insert(p) && battlefield(&o.h) && !o.night && o.extra == 0.
        }), "Invalid personnel flight")?;
        ensure(o.mission != "scramble" || scrambled.insert(&o.id), "Second scramble order")?;
        let bare = o.bare.num();
        ensure(o.bare.get().is_none_or(|&n| quantity(n) && n != 0. && n <= o.count && o.extra == 0.
            && o.mission != "transfer" && !fights_ground(&o.mission)), "Invalid unarmed flight")?;
        let n = assigned.entry(&o.id).or_default();
        *n += o.count;
        let most = q.ready.min(limits(&q.nation, 111.)[0]);
        let armed = loaded.entry(&o.id).or_default();
        *armed += o.count - bare;
        ensure(*n <= q.fuelled && (o.mission == "transfer" || *n <= most && *armed <= q.armed), "Unavailable flight strength")?;
    }
    ensure(a.squadrons.iter().all(|q| q.flying == assigned.get(q.id.as_str()).copied().unwrap_or(0.)), "Missing flight")?;
    for x in &a.queue {
        ensure(!x.missing && ids.contains(x.id.as_str()) && quantity(x.due) && (x.pilot == 0. || rating(x.pilot)), "Invalid recovery record")?;
    }
    for x in &a.deliveries {
        ensure(battlefield(&x.h) && Kind::parse(&x.good).is_some() && quantity(x.amount), "Invalid air cargo")?;
    }
    for x in &a.waiting {
        ensure(quantity(x.qty) && setup::model_of(&x.name).is_ok(), "Invalid arrivals")?;
    }
    Ok(())
}
