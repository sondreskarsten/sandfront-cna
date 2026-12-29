//! The flights and crew changes a side may order (§§37–43).
use super::combat::{anti_air, armored, may_recall, ship_hex, shoots_low};
use super::fields::Order;
use super::setup::front;
use super::*;
use crate::choice::take;
use crate::fleet::{Commitment, Fight, Flight, PilotPick, Posting, Recall};
use crate::record::{Dict, Opt, num};
use crate::view::word;
use std::collections::BTreeSet;

/// Minimum time between successful drops of the same unit (§42.48).
const DROP_INTERVAL: f64 = 12.;

/// What a hex offers to a flight, in the order it was found.
#[derive(Clone, Default)]
struct Tags(Vec<&'static str>);

impl Tags {
    fn add(&mut self, tag: &'static str) {
        if !self.has(tag) {
            self.0.push(tag);
        }
    }
    fn has(&self, tag: &str) -> bool {
        self.0.contains(&tag)
    }
    fn any(&self, tags: &[&str]) -> bool {
        tags.iter().any(|t| self.has(t))
    }
}

#[derive(Default)]
struct Found {
    list: Vec<Order>,
    sizes: Vec<f64>,
}

/// What stays the same while flights are matched to targets.
struct Desk<'r> {
    available: Vec<usize>,
    people: Dict<Vec<&'r Piece>>,
    strategic: bool,
    held_for_suez: bool,
}

fn whole(o: &Flight) -> bool {
    o.extra != 0. || o.personnel.is_some() || o.mission == "transfer" || o.stay.yes()
}

/// §45.7. Whether a flight has bombs or extra tanks that hold back its fighters.
pub fn droppable(q: &Squadron, o: &Flight) -> bool {
    if !q.fighter() || o.extra != 0. || o.cargo != 0. || o.personnel.is_some() || o.mission == "transfer" {
        return false;
    }
    let range = routed(&q.base, &o.h, o.via.get().map(String::as_str));
    let (Some(own), Some(clean)) = (loadout(q, &o.mission, range, o.night), loadout(q, "cap", 0., o.night)) else { return false };
    bombs(&o.mission) && clean.maneuver >= own.maneuver || clean.maneuver > own.maneuver
}

fn section_of(kind: &str) -> &'static str {
    if bombs(kind) { "Bombing" } else if kind.starts_with("strafe") { "Strafing" }
    else if cargo_mission(kind) || kind == "transfer" { "Transport" }
    else if kind == "recon" { "Reconnaissance" } else { "Fighters" }
}

/// §44.4. The Malta commitment limits each Mediterranean type.
fn malta_strength(a: &Wing, q: &Squadron, fit: f64) -> (f64, f64) {
    let Some(row) = a.commitment.as_ref().and_then(|c| c.row.as_deref()) else { return (0., 0.) };
    let same = |t: &&Squadron| t.model == q.model && t.nation == q.nation;
    let size = a.squadrons.iter().filter(same).filter(|t| italy(&t.base)).fold(0., |n, t| n + t.qty);
    let (real, extra) = ((size * row[0] / 100.).floor(), (size * row[1] / 100.).floor());
    let flown = |t: &Squadron| a.orders.iter().filter(|o| o.id == t.id).fold([0., 0.], |n, o| [n[0] + o.count, n[1] + o.extra]);
    let [used, sent] = a.squadrons.iter().filter(same).filter(|t| italy(&t.base) == italy(&q.base)).map(flown)
        .fold([0., 0.], |n, x| [n[0] + x[0], n[1] + x[1]]);
    if !italy(&q.base) {
        return (fit.min((real + extra - used).max(0.)), 0.);
    }
    // The extra planes are a share of those in play, ready or not (44.25), so
    // the squadrons that have not flown yet lead them out between them.
    let left = a.squadrons.iter().filter(same).filter(|t| italy(&t.base) && !a.orders.iter().any(|o| o.id == t.id)).fold(0., |n, t| n + t.qty);
    let lead = if left != 0. { ((extra - sent) * q.qty / left).ceil().min(extra - sent) } else { 0. };
    (fit.min((real - used).max(0.)), lead)
}

fn pilot_choices<'w>(a: &'w Wing, from: &'w Squadron) -> impl Iterator<Item = (usize, &'w Squadron)> {
    a.squadrons.iter().enumerate().filter(move |(_, q)| {
        let coming = a.training.get().and_then(Option::as_deref).unwrap_or(&[]).iter().filter(|t| t.to == q.id).count();
        q.id != from.id && q.nation == from.nation && q.fighter() && q.qty > (q.pilots.len() + coming) as f64
    })
}

fn by_priority(mut list: Vec<Order>) -> Vec<Order> {
    list.sort_by(|a, b| b.priority.total_cmp(&a.priority));
    list
}

/// The sheets, rows and hexes under a part of a hex number.
fn grid(part: &str) -> Vec<&'static str> {
    let next = if part.is_empty() { 1 } else { part.len() + 2 };
    let mut seen = BTreeSet::new();
    map().ids.iter().filter(|h| battlefield(h) && h.starts_with(part)).map(|h| &h[..next]).filter(|h| seen.insert(*h)).collect()
}

impl<'a> Run<'a> {
    /// §§27 and 42.41. The printed sheet grants drop qualification. A
    /// custom unit outside the OA uses its name, as in is_airborne.
    fn airborne(&self, p: &Piece) -> bool {
        if p.id.starts_with("unit:") {
            return cna_data::oa::airborne(&p.id).is_some();
        }
        let text = format!("{} {}", p.name, p.abbreviation).to_lowercase();
        if text.contains("libyan") && text.contains("parachute") {
            return false;
        }
        ["folgore", "ramcke", "fallschirm", "airborne", "parachute", "special air service"]
            .iter().any(|s| text.contains(s)) || word(&text, "sas")
    }
    fn loadable(&self, p: &Piece) -> bool {
        if p.side != self.side || p.land().is_none() || p.attached_to.is_some() || p.engaged || p.contact || p.cp_spent != 0.
            || p.status == "broken-down"
        {
            return false;
        }
        let name = p.name.to_lowercase();
        let kind = p.unit_type.to_lowercase();
        let cycle = cna_data::oa::motorcycle(&p.id);
        let airborne = self.airborne(p);
        let motor = || ["motorised", "motorized", "motor infantry"].iter().any(|w| name.contains(w)) || word(&name, "mtr");
        if !cycle && (!kind.contains("infantry") && !airborne || p.motorised != 0. || p.carriable.is_empty() && motor()) {
            return false;
        }
        if !airborne && p.weapons.iter().any(|w| w.points != 0.) {
            return false;
        }
        !(self.has_logistics() && self.me().trucks.iter().any(|t| t.attached.as_ref() == Some(&p.id) && t.count != 0.))
    }
    fn drop_zone(&self, air: &Air, h: &str) -> bool {
        let clear = map().raw(h).is_some_and(|c| matches!(c.terrain.as_str(), "clear" | "gravel" | "desert"));
        if !battlefield(h) || !clear || !self.troops(self.side.other(), h).is_empty()
            || self.v.to_act == Some(self.side) && self.v.zoned(h)
        {
            return false;
        }
        let (x, y) = axial(h);
        (-2i32..=2).flat_map(|i| (-2i32..=2).map(move |j| (i, j))).filter(|(i, j)| (i + j).abs() <= 2).any(|(i, j)| {
            let near = at_axial(x + f64::from(i), y + f64::from(j));
            map().features.contains(&near) || SIDES.iter().any(|&s| {
                air.wing(s).bases.get(&near).is_some_and(|b| b.sites().any(Base::open))
            })
        })
    }
    fn air_cargo(&self, q: &Squadron, fit: &Fit, count: f64, kind: &str) -> f64 {
        let lift = fit.transport.as_ref().map_or(0., |t| t.supply_tons);
        if lift == 0. || !battlefield(&q.base) || !self.has_logistics() {
            return 0.;
        }
        let k = good(kind);
        let tons = match k {
            Kind::Ammo => 4.,
            Kind::Stores => 1.,
            Kind::Fuel => 0.125,
            Kind::Water => 1. / 6.,
        };
        (count * lift / tons).floor().min(self.available(&q.base, k, &[]))
    }

    fn terrain_tags(&self, air: &Air, h: &str, tags: Option<&Tags>) -> Tags {
        let mut tags = tags.cloned().unwrap_or_default();
        if !battlefield(h) || map().raw(h).is_none() {
            return tags;
        }
        let v = self.v;
        // §§42.43, 42.46. Friendly troops in the hex lift the limits of enemy zones and landmarks, not that of the terrain.
        let open = map().raw(h).is_some_and(|c| matches!(c.terrain.as_str(), "clear" | "gravel" | "desert"));
        if open && !tags.has("enemy") && (tags.has("friendly") || self.drop_zone(air, h)) {
            tags.add("drop");
        }
        for (kind, printed, built, lost) in [
            ("road", &map().roads, &v.built_hexsides.roads, &v.destroyed_roads),
            ("railroad", &map().railroads, &v.built_hexsides.railroads, &v.destroyed_railroads),
        ] {
            if (printed.contains(h) || built.iter().any(|e| e.iter().any(|x| x == h))) && !lost.iter().any(|x| x == h) {
                tags.add(kind);
            }
        }
        if self.level(h) > 0. && !tags.has("friendly") {
            tags.add("fort");
        }
        tags
    }

    fn targets(&self, air: &Air) -> Res<Dict<Tags>> {
        let (side, enemy, v) = (self.side, self.side.other(), self.v);
        let mut out: Dict<Tags> = Dict::new();
        let mut add = |h: &str, tag: &'static str| {
            if !h.is_empty() && !self.storm(h) {
                match out.get_mut(h) {
                    Some(tags) => tags.add(tag),
                    None => {
                        out.insert(h.into(), Tags(vec![tag]));
                    }
                }
            }
        };
        for p in v.pieces.values() {
            if let Some(h) = ship_hex(p) && v.fleet.get(&p.id).is_some_and(|f| f.guns != 0.) {
                add(h, if side == Side::Axis { "fleet" } else { "friendly" });
            }
            let Some(h) = p.land() else { continue };
            if p.side == side {
                add(h, "friendly");
                continue;
            }
            add(h, "enemy");
            let kind = p.unit_type.to_lowercase();
            if kind.contains("infantry") || kind.contains("engineer") {
                add(h, "infantry");
            }
            if shoots_low(p) {
                add(h, "aa");
            }
            if armored(p) {
                add(h, "armor");
            }
        }
        for h in v.dummy_tanks.get(enemy).into_iter().flatten() {
            add(h, "armor");
            add(h, "enemy");
        }
        for b in air.wing(enemy).bases.values().filter(|b| battlefield(&b.hex)) {
            if b.capacity != 0. {
                add(&b.hex, "base");
            }
            if b.second.get().is_some_and(|s| s.capacity != 0.) {
                add(&b.hex, "secondary");
            }
        }
        for b in air.wing(side).bases.values() {
            if b.sites().any(Base::open) && (battlefield(&b.hex) || maltese(&b.hex)) {
                add(&b.hex, "friendlyBase");
            }
        }
        for h in self.facility_targets(air, enemy, "workshop") {
            add(&h, "workshop");
        }
        if self.has_logistics() {
            let s = self.ledger.army(enemy);
            for h in s.pipeline.keys().filter(|h| battlefield(h)) {
                add(h, "pipe");
            }
            for (h, d) in s.dumps.iter().filter(|(h, _)| battlefield(h)) {
                if [d.ammo, d.fuel, d.stores, d.water].iter().any(|&n| n > 0.) {
                    add(h, "dump");
                }
            }
            // §54.12. From the air a dummy is a dump until it is struck.
            for h in s.dummies.iter().filter(|h| battlefield(h)) {
                add(h, "dump");
            }
            for t in s.trucks.iter().filter(|t| t.count != 0. && battlefield(&t.hex) && t.transit.is_none()) {
                add(&t.hex, "trucks");
            }
        }
        if let Some(sea) = &self.x.sea {
            for p in sea.ports.iter().filter(|p| p.owner == Some(enemy) && p.level() != 0.) {
                add(&p.hex, "port");
            }
        }
        Ok(out)
    }

    fn missions(&self, a: &Wing, h: &str, tags: &Tags) -> Vec<&'static str> {
        if maltese(h) {
            // Ships at Valletta are a target of land support like any others (41.34).
            return if tags.has("fleet") { vec!["fleet", "torpedo", "escort", "suppress"] }
                else if tags.has("friendly") { vec!["transfer", "cap", "scramble"] }
                else { vec!["transfer"] };
        }
        let mut list = vec!["cap", "escort", "scramble"];
        let (major, level) = (self.major(h), self.level(h));
        if tags.has("workshop") {
            list.push("workshop");
        }
        if tags.has("secondary") {
            list.push("secondary");
            if !tags.has("base") && !major {
                list.push("strafe-base");
            }
        }
        if tags.has("armor") && !major {
            list.push("strafe-armor");
        }
        if tags.has("pipe") && !major {
            list.push("strafe-pipe");
        }
        if tags.has("fleet") {
            list.extend(["fleet", "torpedo"]);
        }
        if tags.has("fort") || level > 0. && tags.any(&["enemy", "base", "port", "dump", "trucks", "fleet"]) {
            list.push("fort");
        }
        list.extend(["road", "railroad"].into_iter().filter(|t| tags.has(t)));
        if tags.has("friendlyBase") {
            list.extend(["transfer", "carry-fuel", "carry-water", "carry-stores", "carry-ammo"]);
        }
        if tags.has("drop") {
            list.extend(["drop-stores", "drop-ammo"]);
        }
        if tags.has("enemy") {
            if !major || level <= 1. {
                list.push("pin");
            }
            if !major {
                list.push("recon");
            }
            if tags.has("infantry") && !major {
                list.push("strafe-infantry");
            }
            if tags.has("aa") {
                list.push("flak");
            }
        }
        if tags.has("port") {
            list.extend(["port", "mine"]);
            if !major && a.orders.iter().any(|o| o.h == h && o.mission == "port" && !o.night) {
                list.push("strafe-port");
            }
        }
        for (kind, strafe) in [("base", "strafe-base"), ("dump", "strafe-dump"), ("trucks", "strafe-trucks")] {
            if !tags.has(kind) {
                continue;
            }
            if kind != "trucks" || !major || level == 0. {
                list.push(kind);
            }
            if !major {
                list.push(strafe);
            }
        }
        if tags.any(&["enemy", "base", "fleet"]) {
            list.push("suppress");
        }
        list
    }

    /// Recalls and pilot postings. True when one of their menus is open.
    fn crew_orders(&self, a: &Wing, out: &mut Vec<Order>) -> Res<bool> {
        let (side, now) = (self.side, self.clock());
        let mut offer = |section: &'static str, c: Order| out.push(c.section(section));
        if let Some(index) = a.abort_menu.get().copied().flatten() {
            let index = index as usize;
            let o = &a.orders[index];
            let detail = format!("{} · {} → {} · fuel and bomb load spent", o.id, a.squad(&o.id)?.label(), o.h);
            offer("Recall", Order::new("back", "Back to flight plans", "Keep existing orders", move |_, air| {
                air.wing_mut(side).abort_menu.clear();
                Ok(())
            }));
            if o.abort.is_some() {
                offer("Recall", Order::new("abort.cancel", "Continue mission", &*detail, move |_, air| {
                    let a = air.wing_mut(side);
                    a.orders[index].abort.clear();
                    a.abort_menu.clear();
                    Ok(())
                }));
            }
            let least = if whole(o) { o.count } else { 1. };
            let mut n = o.count;
            while n >= least {
                for (condition, label) in [("contact", "If enemy CAP appears"), ("outnumbered", "If enemy fighters outnumber ours"), ("now", "Before combat")] {
                    offer(label, Order::new(format!("abort.{condition}.{}", num(n)), format!("Recall {} · {label}", num(n + o.extra)), &*detail, move |_, air| {
                        let a = air.wing_mut(side);
                        a.orders[index].abort.set(Recall { condition: condition.into(), count: n, ..Recall::default() });
                        a.abort_menu.clear();
                        Ok(())
                    }));
                }
                n -= 1.;
            }
            return Ok(true);
        }
        if let Some(menu) = a.pilot_menu.get().and_then(Option::as_ref) {
            offer("Pilots", Order::new("back", "Back to flight plans", "Leave pilots in place", move |_, air| {
                air.wing_mut(side).pilot_menu.clear();
                Ok(())
            }));
            let Some(from) = menu.from.get().and_then(Option::as_deref) else {
                for q in &a.squadrons {
                    if !q.fighter() || q.pilots.is_empty() || q.aloft() != 0. || pilot_choices(a, q).next().is_none() {
                        continue;
                    }
                    for rating in crate::choice::distinct(q.pilots.iter().copied()) {
                        let count = q.pilots.iter().filter(|&&r| r == rating).count();
                        let id = q.id.clone();
                        offer(nation_name(&q.nation), Order::new(format!("pilot.{}.{}", q.id, num(rating)),
                            format!("{} · {} · rating +{}", q.id, q.label(), num(rating)),
                            format!("{} · {count} available · select one pilot", q.base), move |_, air| {
                                let mut menu = PilotPick::default();
                                menu.from.set(Some(id));
                                menu.rating.set(rating);
                                air.wing_mut(side).pilot_menu.set(Some(menu));
                                Ok(())
                            }));
                    }
                }
                return Ok(true);
            };
            let from = a.squad(from)?;
            let rating = menu.rating.num();
            for (_, q) in pilot_choices(a, from) {
                let conversion = from.model != q.model;
                let strategic = self.w.phase == "strategic-air";
                let due = now + if conversion { 3. } else if strategic { 0. } else { 1. };
                let wait = if conversion { "3 stages to retrain" } else if strategic { "available after strategic air" } else { "available next stage" };
                let (source, to) = (from.id.clone(), q.id.clone());
                offer(if conversion { "Retrain" } else { "Same type" }, Order::new(format!("post.{}", q.id),
                    format!("{} · {} · {}", q.id, q.label(), q.base), format!("{} pilot +{} · {wait}", from.id, num(rating)), move |r, air| {
                        let a = air.wing_mut(side);
                        a.squad_mut(&source)?.drop_pilot(rating);
                        r.emit(format!("{} · pilot +{} from {source} to {to} · {wait} (§40.1)", side_name(side), num(rating)));
                        a.training.or_set(|| None).get_or_insert_default().push(Posting { from: source, to, rating, due, ..Posting::default() });
                        a.pilot_menu.clear();
                        Ok(())
                    }));
            }
            return Ok(true);
        }
        if a.orders.is_empty() && a.squadrons.iter().any(|q| !q.pilots.is_empty() && q.fighter() && pilot_choices(a, q).next().is_some()) {
            offer("Pilots", Order::new("pilots", "Reassign a pilot", "Change squadron or retrain on another type", move |_, air| {
                air.wing_mut(side).pilot_menu.set(Some(PilotPick::default()));
                Ok(())
            }));
        }
        for (i, o) in a.orders.iter().enumerate().filter(|(_, o)| may_recall(&o.mission)) {
            let status = o.abort.get().map_or("Continue mission".to_owned(), |x| {
                format!("{} recalled {}", num(x.count + o.extra), match x.condition.as_str() { "contact" => "if intercepted", "outnumbered" => "if outnumbered", _ => "before combat" })
            });
            let task = |id: String, section: &'static str, label: String| {
                let (h, mission) = (o.h.clone(), o.mission.clone());
                (section, format!("{} · {} → {}", title(&mission).unwrap_or(""), o.id, h), id, label, h, mission)
            };
            let mut aims: Vec<(String, String)> = vec![];
            match o.mission.as_str() {
                // §12.23, §41.31. The class of target is named, not the unit.
                "pin" => {
                    let classes = [("infantry", "Infantry first"), ("armor", "Armor first"), ("gun", "Guns first")];
                    // A combined flight has already chosen infantry.
                    // Ordinary bombers retain their priority for spare hits.
                    let combined = a.orders.iter().any(|x| x.h == o.h && x.mission == "pin" && x.strafe.is_some());
                    let ordinary = a.orders.iter().any(|x| x.h == o.h && x.mission == "pin" && x.strafe.is_none());
                    aims.extend(classes.into_iter().filter(|(k, _)| ordinary || *k == "infantry")
                        .map(|(k, t)| (k.to_owned(), t.to_owned())));
                    let first = o.aim.get().and_then(|x| x.split(',').next());
                    if let Some(&(first, text)) = classes.iter().find(|c| Some(c.0) == first && ordinary) {
                        aims.extend([("infantry", "infantry"), ("armor", "armor"), ("gun", "guns")].into_iter().filter(|c| c.0 != first)
                            .map(|(k, t)| (format!("{first},{k}"), format!("{text}, then {t}"))));
                    }
                    if combined && ordinary {
                        for (_, label) in &mut aims {
                            label.push_str(" after combined infantry target");
                        }
                    }
                }
                "strafe-infantry" => aims.extend([("one", "All at one battalion"), ("spread", "Each flight at its own battalion")]
                    .map(|(k, t)| (k.to_owned(), t.to_owned()))),
                "fleet" | "torpedo" => {
                    let ships = self.warships(&o.h);
                    if ships.len() > 1 {
                        aims.extend(ships.iter().map(|s| (s.piece.clone(), format!("{} first", self.v.piece(&s.piece).map_or(&s.piece, |p| &p.name)))));
                    }
                }
                _ => {}
            }
            // One order for all flights of a mission over a hex.
            if !a.orders[..i].iter().any(|x| x.h == o.h && x.mission == o.mission) {
                for (aim, label) in aims.into_iter().filter(|x| o.aim.get() != Some(&x.0)) {
                    let (section, detail, id, label, h, mission) = task(format!("aim.{i}.{aim}"), "Targets", label);
                    offer(section, Order::new(id, format!("{label} · {h}"), detail, move |_, air| {
                        for x in air.wing_mut(side).orders.iter_mut().filter(|x| x.h == h && x.mission == mission) {
                            x.aim.set(aim.clone());
                        }
                        Ok(())
                    }));
                }
            }
            if droppable(a.squad(&o.id)?, o) {
                let drop = !o.jettison.yes();
                let what = if bombs(&o.mission) { "bombs" } else { "extra tanks" };
                let (section, detail, id, label, ..) = task(format!("jettison.{i}"), "Jettison",
                    if drop { format!("Drop {what} if enemy fighters attack · {}", o.id) } else { format!("Keep the {what} · {}", o.id) });
                offer(section, Order::new(id, label, detail, move |_, air| {
                    let o = &mut air.wing_mut(side).orders[i];
                    if drop {
                        o.jettison.set(true);
                    } else {
                        o.jettison.clear();
                    }
                    Ok(())
                }));
            }
            offer("Recall", Order::new(format!("recall.{i}"), format!("Recall orders · {} → {}", o.id, o.h),
                format!("{} · {status}", title(&o.mission).unwrap_or("")), move |_, air| {
                    air.wing_mut(side).abort_menu.set(Some(i as f64));
                    Ok(())
                }));
        }
        Ok(false)
    }

    fn malta_levels(&self) -> Vec<Option<f64>> {
        let (group, scenario) = (self.w.group, self.w.scenario.as_str());
        let index = if scenario.contains("campaign") && scenario != "italian-campaign" { 0 }
            else if group == 4 { if scenario == "the-last-chance" { 4 } else { 5 } } else { group };
        charts().malta_levels.1[index].iter().map(|limit| match limit {
            serde_json::Value::Number(n) => n.as_f64().filter(|&n| n != 0.),
            serde_json::Value::String(_) => Some(f64::INFINITY),
            _ => None,
        }).collect()
    }

    fn malta_raids(&self, a: &Wing) -> Vec<Order> {
        self.malta_levels().into_iter().enumerate().filter_map(|(i, limit)| {
            let limit = limit.filter(|&n| a.levels[i] < n)?;
            let detail = if limit == f64::INFINITY { "Unlimited · roll 2d6".into() } else { format!("{} uses left", num(limit - a.levels[i])) };
            Some(Order::new(format!("level.{i}"), format!("Malta · level {}", charts().malta_levels.0[i]), detail, move |r, air| {
                let roll = r.roll()? + r.roll()?;
                let row = charts().malta_rolls.get(&(roll as i64)).and_then(|row| row[i].clone());
                r.emit(match &row {
                    Some(row) => format!("Malta availability {}% + {}% extra (§44.42)", num(row[0]), num(row[1])),
                    None => "Malta raid unavailable (§44.42)".into(),
                });
                air.axis.levels[i] += 1.;
                air.axis.commitment = Some(Commitment { level: i as f64, roll, row, ..Commitment::default() });
                Ok(())
            }).priority(2. + i as f64))
        }).collect()
    }

    /// §§33.0, 41.0. Each squadron is kept for land support or set aside for
    /// strategic missions before the roll for Malta.
    fn assign_orders(&self, air: &Air) -> Vec<Order> {
        let (side, turn) = (self.side, self.w.turn);
        let a = air.wing(side);
        let island: Vec<&Base> = air.cw.island().collect();
        let raids = |q: &Squadron| side == Side::Axis && self.w.scenario != "the-last-chance" && q.base != "Crete" && island.iter().any(|b| {
            let range = routed(&q.base, &b.hex, None);
            ["base", "cap", "suppress"].iter().any(|kind| loadout(q, kind, range, false).is_some())
        });
        let able = |q: &Squadron| self.can_fly(air, side, q, true) && self.aircraft_ready(air, q) != 0.
            && (side == Side::Cw && maltese(&q.base) || raids(q) || self.convoy_plane(air, q).is_some());
        let home = |q: &Squadron| if side == Side::Axis { italy(&q.base) } else { maltese(&q.base) };
        let set = |ids: Vec<String>, on: bool| move |r: &mut Run, air: &mut Air| {
            let a = air.wing_mut(side);
            for q in a.squadrons.iter_mut().filter(|q| ids.contains(&q.id)) {
                if on {
                    q.assigned.set(turn);
                } else {
                    q.assigned.clear();
                }
            }
            r.emit(format!("{} · {} {}", side_name(side), ids.join(", "), if on { "set aside for strategic missions (§41.0)" } else { "back to land support" }));
            Ok(())
        };
        let (aside, free): (Vec<&Squadron>, Vec<&Squadron>) = a.squadrons.iter().filter(|q| able(q)).partition(|q| q.assigned.get() == Some(&turn));
        let mut list = vec![];
        let ids: Vec<String> = free.iter().filter(|q| home(q)).map(|q| q.id.clone()).collect();
        if !ids.is_empty() {
            let place = if side == Side::Axis { "Italy and Sicily" } else { MALTA };
            list.push(Order::new("assign.home", format!("Set aside all squadrons in {place}"), format!("{} squadrons · strategic missions only this game turn", ids.len()), set(ids, true)).priority(6.));
        }
        let mut scouts = 0;
        for q in free {
            let scout = side == Side::Cw && !home(q) && scouts < 2 && naval_loadout(q, "recon").is_some();
            scouts += usize::from(scout);
            list.push(Order::new(format!("assign.{}", q.id), format!("{} · {} · {}", q.id, q.label(), q.base), "Set aside for strategic missions", set(vec![q.id.clone()], true))
                .priority(if scout { 3. } else { 0. }).section("Land support"));
        }
        for q in aside {
            list.push(Order::new(format!("release.{}", q.id), format!("{} · {} · {}", q.id, q.label(), q.base), "Back to land support", set(vec![q.id.clone()], false)).section("Strategic"));
        }
        by_priority(list)
    }

    /// §§40.32–40.34. With every counter down, each squadron ordered to
    /// scramble takes off at one enemy hex in reach or stays on the ground.
    fn scramble_orders(&self, air: &Air) -> Res<Vec<Order>> {
        if air.joined.yes() {
            return self.fight_orders(air);
        }
        let a = air.wing(self.side);
        let enemy = &air.wing(self.side.other()).orders;
        let mut out = vec![];
        for o in air.scrambles(self.side) {
            let q = &a.squadrons[a.at(&o.id)?];
            let over: Vec<&crate::fleet::Flight> = enemy.iter().filter(|e| e.night == o.night && e.mission != "scramble").collect();
            let reach = loadout(q, "scramble", 0., o.night).map_or(0., |f| f.range.min(15.));
            for h in crate::data::unique(over.iter().map(|e| e.h.clone()).filter(|h| battlefield(h) == battlefield(&q.base))) {
                let guarded: Vec<&str> = over.iter().filter(|e| e.h != h && battlefield(&e.h) && matches!(e.mission.as_str(), "cap" | "escort"))
                    .map(|e| e.h.as_str()).collect();
                let way = detour(&q.base, &h, &guarded);
                if way > reach || battlefield(&h) && self.storm(&h) {
                    continue;
                }
                let (id, to) = (o.id.clone(), h.clone());
                out.push(Order::new(format!("scramble.{id}.{h}"), format!("{id} · scramble to {h}"),
                    format!("{} {} · {} hexes (§40.4){}", num(o.count), q.label(), num(way), if o.h == h { " · chosen" } else { "" }), move |r, air| {
                    let list = &mut air.wing_mut(r.side).orders;
                    list.iter_mut().find(|o| o.id == id && o.mission == "scramble").ok_or("No scramble order.")?.h = to;
                    Ok(())
                }).hex(&h).section("Scramble"));
            }
            let id = o.id.clone();
            out.push(Order::new(format!("scramble.{id}.stay"), format!("{id} · stay on the ground"),
                "Keeps its fuel and stays ready (§40.32)", move |r, air| {
                let a = air.wing_mut(r.side);
                let i = a.orders.iter().position(|o| o.id == id && o.mission == "scramble").ok_or("No scramble order.")?;
                let count = a.orders.remove(i).count;
                a.squad_mut(&id)?.flying -= count;
                Ok(())
            }).section("Scramble"));
        }
        // §§40.26, 40.27. With the counters down the owner of a patrol says
        // which of the raids near it is met.
        for (h, list) in self.patrol_choices(air, self.side) {
            let Some(now) = a.prey.at(&h).cloned() else { continue };
            for to in list.into_iter().filter(|to| *to != now) {
                let (from, hex) = (h.clone(), to.clone());
                out.push(Order::new(format!("prey.{h}.{to}"), format!("Patrol over {h} · meet the planes for {to}"),
                    format!("Now ordered against those for {now} · §40.26"), move |r, air| {
                        air.wing_mut(r.side).prey.or_set(Dict::default).insert(from, to);
                        Ok(())
                    }).hex(&hex).priority(-1.).section("Patrols"));
            }
        }
        for h in a.scouted.list() {
            for p in self.troops(self.side, h) {
                if a.stated.at(&p.id).is_some() {
                    continue;
                }
                for by in [-2., -1., 1., 2.].into_iter().filter(|by| p.toe + by >= 0.) {
                    let (id, said) = (p.id.clone(), num(p.toe + by));
                    out.push(Order::new(format!("state.{id}.{}", num(by)), format!("{} · report strength {said}", if p.name.is_empty() { &p.id } else { &p.name }),
                        format!("{h} · {} TOE points in truth · told to enemy air reconnaissance (§42.24)", num(p.toe)), move |r, air| {
                        air.wing_mut(r.side).stated.or_set(Dict::default).insert(id, by);
                        Ok(())
                    }).hex(h).section("Reports"));
                }
            }
        }
        Ok(by_priority(out))
    }

    /// §§45.14 to 45.33. The scrambles are up and both sides see how many
    /// planes of each type meet over a hex.
    fn fight_orders(&self, air: &Air) -> Res<Vec<Order>> {
        let side = self.side;
        let a = air.wing(side);
        let mut own = vec![];
        if self.crew_orders(a, &mut own)? {
            return Ok(own);
        }
        let mut out: Vec<Order> = vec![];
        for (n, x) in a.fights.list().iter().enumerate() {
            let here = |o: &Flight| o.aloft() && o.night == x.night && o.over() == x.h;
            let fighters = |side: Side| air.wing(side).orders.iter().filter(|o| here(o) && (o.mission == "escort" || !may_recall(&o.mission)))
                .fold(0., |n, o| n + o.count + o.extra);
            let screened = |side: Side| air.wing(side).orders.iter().any(|o| here(o) && o.mission != "escort" && may_recall(&o.mission));
            let hunts = |side: Side| air.wing(side).orders.iter().any(|o| here(o) && !may_recall(&o.mission));
            let (ours, theirs) = (fighters(side), fighters(side.other()));
            let detail = self.meeting(air, x);
            let mut offer = |id: String, title: String, case: &str, run: Box<dyn Fn(&mut Wing)>| {
                out.push(Order::new(format!("fight.{n}.{id}"), title, format!("{detail} · {case}"), move |_, air| {
                    run(air.wing_mut(side));
                    Ok(())
                }).hex(&x.h).priority(-12.).section("Air battles"));
            };
            let avoids = |o: &Flight| o.abort.get().is_some_and(|a| a.condition != "outnumbered" && a.count >= o.count);
            let (h, night) = (x.h.clone(), x.night);
            let escorts = move |a: &mut Wing, on: bool| {
                for o in a.orders.iter_mut().filter(|o| o.aloft() && o.night == night && o.over() == h && o.mission == "escort") {
                    if on {
                        o.abort.set(Recall { condition: "contact".into(), count: o.count, ..Recall::default() });
                    } else {
                        o.abort.clear();
                    }
                }
            };
            if ours > 0. && theirs > 0. && !hunts(side) {
                let away = a.orders.iter().filter(|o| here(o) && o.mission == "escort").all(avoids);
                offer(if away { "join" } else { "avoid" }.into(), format!("{} · {}", x.h, if away { "Start air combat" } else { "Avoid air combat" }),
                    if away { "§45.14" } else { "if the enemy avoids it too, all planes go home and no mission is flown; if not, the fighters try to abort · §45.14" },
                    Box::new(move |a| escorts(a, !away)));
            }
            let attacks = ours > theirs || ours == theirs && self.v.initiative == Some(side);
            type Slot = fn(&mut Fight) -> &mut Opt<String>;
            let mut menu: Vec<(Slot, &Opt<String>, &str, &str, &str, &str)> = vec![];
            if theirs > 0. && ours > theirs {
                menu.extend([("strong", "Double up on the best enemy fighters first"), ("weak", "Double up on the weakest enemy fighters first"),
                    ("strong-one", "All spare fighters on the best enemy fighter"), ("weak-one", "All spare fighters on the weakest enemy fighter")]
                    .map(|(k, t)| ((|f| &mut f.double) as Slot, &x.double, "double", k, t, "after every enemy fighter is attacked once · §45.23")));
            }
            if ours > 0. && theirs > ours && !attacks {
                menu.extend([("strong", "Fire at the best attacker"), ("weak", "Fire at the weakest attacker")]
                    .map(|(k, t)| ((|f| &mut f.reply) as Slot, &x.reply, "reply", k, t, "§45.24")));
            }
            if ours > 0. && screened(side.other()) {
                menu.extend([("spread", "Spare fighters spread over the other planes"), ("one", "Spare fighters all at one bomber"), ("none", "Leave the other planes alone")]
                    .map(|(k, t)| ((|f| &mut f.spare) as Slot, &x.spare, "spare", k, t, "fighters in excess of the enemy's after the first fight · §45.32"))
                    .into_iter().filter(|m| m.3 != "none" || theirs > 0. || !hunts(side)));
            }
            for (slot, now, kind, key, title, case) in menu {
                if now.get().is_some_and(|x| x == key) {
                    continue;
                }
                offer(format!("{kind}.{key}"), format!("{} · {title}", x.h), case, Box::new(move |a| {
                    if let Some(f) = a.fights.get_mut().and_then(|l| l.get_mut(n)) {
                        slot(f).set(key.into());
                    }
                }));
            }
        }
        // Recall, tanks and targets of the planes that meet the enemy.
        let met: Vec<usize> = (0..a.orders.len()).filter(|&i| {
            let o = &a.orders[i];
            o.aloft() && a.fights.list().iter().any(|x| x.night == o.night && x.h == o.over())
        }).collect();
        own.retain(|c| ["recall.", "jettison."].iter().any(|k| c.id.strip_prefix(k).is_some_and(|i| i.parse().is_ok_and(|i: usize| met.contains(&i)))));
        for c in own {
            out.push(c.priority(-12.));
        }
        Ok(by_priority(out))
    }

    // Pick a position using only the commander's own guns. No information about
    // enemy missions, their number or their targets enters either planning menu.
    fn flak_orders(&self, a: &Wing, selected: &str) -> Vec<Order> {
        let side = self.side;
        let mut out = vec![Order::new("aa.back", "Return to air orders", "Keep existing fire orders", move |_, air| {
            air.wing_mut(side).flak_menu.clear();
            Ok(())
        })];
        let mut sites = std::collections::BTreeMap::<String, f64>::new();
        for p in self.v.pieces.values().filter(|p| p.side == side && p.land().is_some()) {
            let guns = anti_air(p, false);
            if guns > 0. {
                *sites.entry(p.at().into()).or_default() += guns;
            }
        }
        for (h, strength) in sites {
            let reserved = a.fighter_reserve.at(&h).copied();
            let saved = reserved.map_or_else(|| "Full fire at each group".to_owned(),
                |n| format!("Divided fire · up to {} reserved for fighters", num(n)));
            let site = h.clone();
            if selected.is_empty() {
                out.push(Order::new(format!("aa.site.{h}"), format!("{h} · {} ground AA", num(strength)), saved, move |_, air| {
                    air.wing_mut(side).flak_menu.set(site);
                    Ok(())
                }).hex(&h).section("Anti-aircraft"));
                continue;
            }
            if selected != h { continue; }
            let plan = a.flak_missions.at(&h);
            if a.mission_menu.yes() {
                return flak::editor(side, &h, plan);
            }
            out.push(flak::open(side, &h, plan));
            // §46.27. The guns fire at as many groups as their owner wishes.
            let order = a.flak_order.at(&h).cloned();
            for (id, text) in [("bomber", "Bombers first"), ("low", "Low-flying planes first"), ("fighter", "Fighters first"),
                ("only-bomber", "Only at bombers"), ("only-low", "Only at low-flying planes"), ("only-fighter", "Only at fighters")]
            {
                if order.as_deref() == Some(id) { continue; }
                let site = h.clone();
                out.push(Order::new(format!("aa.order.{id}"), text, format!("{h} · each group fired at costs ammunition · §46.27"), move |_, air| {
                    let a = air.wing_mut(side);
                    a.flak_order.or_set(Dict::new).insert(site, id.into());
                    a.flak_menu.clear();
                    Ok(())
                }).hex(&h).section("Anti-aircraft"));
            }
            if order.is_some() {
                let site = h.clone();
                out.push(Order::new("aa.order.all", "Every group in turn", h.clone(), move |_, air| {
                    let a = air.wing_mut(side);
                    let orders = a.flak_order.or_set(Dict::new);
                    orders.shift_remove(&site);
                    if orders.is_empty() { a.flak_order.clear(); }
                    a.flak_menu.clear();
                    Ok(())
                }).hex(&h).section("Anti-aircraft"));
            }
            if reserved.is_some() {
                out.push(Order::new("aa.full", "Full fire at each group", format!("{h} · each engagement costs ammunition"), move |_, air| {
                    let a = air.wing_mut(side);
                    let limits = a.fighter_reserve.or_set(Dict::new);
                    limits.shift_remove(&site);
                    if limits.is_empty() { a.fighter_reserve.clear(); }
                    a.flak_menu.clear();
                    Ok(())
                }).hex(&h).section("Anti-aircraft"));
            }
            for n in 0..=strength.floor() as usize {
                if reserved == Some(n as f64) { continue; }
                let site = h.clone();
                out.push(Order::new(format!("aa.split.{n}"), format!("Reserve up to {n} AA for fighters · remainder against the first raid"),
                    format!("{h} · A lone group faces all guns. With several groups, only the first raid and fighters are targeted. Each whole gun fires and pays once, even when only part of its strength is used."), move |_, air| {
                        let a = air.wing_mut(side);
                        a.fighter_reserve.or_set(Dict::new).insert(site, n as f64);
                        a.flak_menu.clear();
                        Ok(())
                    }).hex(&h).section("Anti-aircraft"));
            }
        }
        out
    }

    /// What the players settle before the first flight.
    fn set_up_choices(&self, air: &Air, out: &mut Vec<Order>) {
        let single = air.single.yes();
        out.push(Order::new("refit.method", if single { "Refit by squadron" } else { "Refit plane by plane" },
            if single { "One die for each squadron · §38.34" } else { "Optional method · two dice for each plane · for both sides · §38.39" }, move |r, air| {
                if single { air.single.clear(); } else { air.single.set(true); }
                r.emit(if single { "Planes are refitted by squadron (§38.34)" } else { "Planes are refitted one by one (§38.39)" }.into());
                Ok(())
            }).priority(-12.).section("Set-up"));
        self.join_types(air, out);
    }

    pub fn air_orders(&self, air: &Air) -> Res<Vec<Order>> {
        if self.w.phase == "works" {
            return self.project_orders(air);
        }
        if self.w.phase == "air-plan" {
            return Ok(self.assign_orders(air));
        }
        if self.w.phase == "scramble" {
            return self.scramble_orders(air);
        }
        let strategic = self.w.phase == "strategic-air";
        if !strategic && self.w.phase != "air" {
            return Ok(vec![]);
        }
        let side = self.side;
        let a = air.wing(side);
        let mut found = Found::default();
        let menus = a.target.is_none() && a.grid().is_none();
        if menus && !strategic && let Some(site) = a.flak_menu.get() {
            return Ok(self.flak_orders(a, site));
        }
        if menus && self.crew_orders(a, &mut found.list)? {
            return Ok(found.list);
        }
        if menus && self.clock() == air.start {
            self.set_up_choices(air, &mut found.list);
        }
        let island: Vec<&Base> = air.cw.island().collect();
        let committed = air.axis.commitment.as_ref().is_some_and(|c| c.row.is_some());
        // §63.46 bars the Axis raid, not Malta's facilities or aircraft.
        if strategic && (self.w.scenario == "the-last-chance" || island.is_empty() || side == Side::Cw && !committed) {
            return Ok(vec![]);
        }
        let available: Vec<usize> = (0..a.squadrons.len())
            .filter(|&i| {
                let q = &a.squadrons[i];
                q.fuelled != 0. && self.can_use(air, side, q, strategic)
                    || strategic && side == Side::Axis && italy(&q.base) && q.qty != 0. && !a.orders.iter().any(|o| o.id == q.id)
            }).collect();
        if strategic {
            if side == Side::Axis && a.commitment.is_none() {
                if !a.squadrons.iter().any(|q| italy(&q.base) && q.qty != 0.) {
                    return Ok(vec![]);
                }
                found.list.extend(self.malta_raids(a));
            } else if side == Side::Axis && !committed {
                return Ok(vec![]);
            } else {
                let desk = Desk { available, people: Dict::new(), strategic, held_for_suez: false };
                for b in island {
                    let mut tags = Tags::default();
                    if b.capacity != 0. {
                        tags.add("base");
                    }
                    if !tags.0.is_empty() {
                        self.match_flights(air, &desk, &b.hex, &tags, Some(&mut found))?;
                    }
                }
            }
            return Ok(if found.list.iter().all(|o| o.id == "pilots") { vec![] } else { by_priority(found.list) });
        }
        let mut people: Dict<Vec<&Piece>> = Dict::new();
        if self.w.landable {
            for p in self.v.pieces.values().filter(|p| self.loadable(p)) {
                if !a.orders.iter().any(|o| o.personnel.get() == Some(&p.id)) {
                    people.entry(p.at().into()).or_default().push(p);
                }
            }
        }
        let desk = Desk { available, people, strategic, held_for_suez: self.suez(a).is_some_and(|d| d.block) };
        let targets = self.targets(air)?;
        let Some(current) = a.target.as_deref() else {
            return self.sectors(air, &desk, &targets, found.list);
        };
        let hex_only = |c: Order| if battlefield(current) || current.starts_with('M') { c.hex(current) } else { c };
        found.list.push(hex_only(Order::new("back", "Choose another sector", "Cancel target selection", move |_, air| {
            let a = air.wing_mut(side);
            a.target = None;
            a.flight_size.set(Some(0.));
            Ok(())
        })));
        if battlefield(current) && waypoints(a.via()).last() != Some(current) {
            let via = waypoints(a.via()).chain([current]).collect::<Vec<_>>().join(" ");
            found.list.push(hex_only(Order::new(format!("via.{current}"), format!("Fly via {current}"),
                "Add a waypoint, then choose another or a destination", move |_, air| {
                    let a = air.wing_mut(side);
                    a.via.set(Some(via));
                    a.target = None;
                    a.flight_size.set(Some(0.));
                    Ok(())
                })).section("Route"));
        }
        let tags = self.terrain_tags(air, current, targets.get(current));
        self.match_flights(air, &desk, current, &tags, Some(&mut found))?;
        let chosen = a.flight_size();
        if chosen != 0. && !found.sizes.contains(&0.) {
            found.sizes.push(0.);
        }
        for size in std::mem::take(&mut found.sizes).into_iter().filter(|&n| n != chosen) {
            let text = if size != 0. { format!("Send {} aircraft", num(size)) } else { "Use all available planes".into() };
            found.list.push(hex_only(Order::new(format!("size.{}", num(size)), text, format!("Applies to your next flight at {current}"), move |_, air| {
                air.wing_mut(side).flight_size.set(Some(size));
                Ok(())
            })).section("Flight size"));
        }
        Ok(by_priority(found.list))
    }

    /// The first menu of the air phase: bases, map sectors and known targets.
    fn sectors(&self, air: &Air, desk: &Desk, targets: &Dict<Tags>, mut out: Vec<Order>) -> Res<Vec<Order>> {
        let side = self.side;
        let a = air.wing(side);
        let key = a.grid().unwrap_or("");
        if key.is_empty() {
            let focus = a.concentrate.yes();
            if focus || a.orders.iter().any(|o| matches!(o.mission.as_str(), "escort" | "cap" | "scramble") && o.count >= 2.) {
                let (id, text, detail) = if focus {
                    ("fighters.spread", "Spread spare fighters across the raid", "Engage separate targets after the fighter battle")
                } else {
                    ("fighters.focus", "Concentrate spare fighters on one bomber", "A bomber can return fire at each attacker. A dive bomber fires back just once.")
                };
                out.push(Order::new(id, text, detail, move |_, air| {
                    let plan = &mut air.wing_mut(side).concentrate;
                    if focus { plan.clear(); } else { plan.set(true); }
                    Ok(())
                }).section("Fighter tactics"));
                // §§45.23, 45.24. Types are named over the hex, pilots are not.
                for (id, text) in [("strong", "Double up on the best enemy fighters first"), ("weak", "Double up on the weakest enemy fighters first"),
                    ("strong-one", "All spare fighters on the best enemy fighter"), ("weak-one", "All spare fighters on the weakest enemy fighter")]
                {
                    if a.double.get().is_some_and(|x| x == id) {
                        continue;
                    }
                    out.push(Order::new(format!("double.{id}"), text, "After every enemy fighter is attacked once · §45.23", move |_, air| {
                        air.wing_mut(side).double.set(id.into());
                        Ok(())
                    }).priority(-1.).section("Fighter tactics"));
                }
                for (id, text) in [("strong", "Fire at the best attacker"), ("weak", "Fire at the weakest attacker")] {
                    if a.reply.get().is_some_and(|x| x == id) {
                        continue;
                    }
                    out.push(Order::new(format!("reply.{id}"), text, "A fighter attacked by several fires at one of them · §45.24", move |_, air| {
                        air.wing_mut(side).reply.set(id.into());
                        Ok(())
                    }).priority(-1.).section("Fighter tactics"));
                }
            }
            let hold = !a.hold_fire.yes();
            let (id, label) = if hold { ("aa.hold", "Anti-aircraft guns hold their fire") } else { ("aa.fire", "Anti-aircraft guns fire") };
            if self.v.pieces.values().any(|p| p.side == side && p.land().is_some() && anti_air(p, false) > 0.) {
                if hold {
                    out.push(Order::new("aa.plan", "Divide fire at a gun position", "Reserve guns for fighters when they accompany a raid", move |_, air| {
                        air.wing_mut(side).flak_menu.set(String::new());
                        Ok(())
                    }).section("Anti-aircraft"));
                }
                out.push(Order::new(id, label, "Fire costs ammunition; this holds for the stage (§46.27)", move |_, air| {
                    let a = air.wing_mut(side);
                    if hold {
                        a.hold_fire.set(true);
                    } else {
                        a.hold_fire.clear();
                    }
                    Ok(())
                }).section("Anti-aircraft"));
            }
            if side == Side::Axis && a.orders.is_empty() {
                self.mediterranean_orders(a, &mut out);
            }
            if side == Side::Cw {
                self.island_orders(air, &mut out);
            }
        }
        if desk.available.is_empty() {
            return Ok(out);
        }
        for next in grid(key) {
            if next.len() < 5 {
                let name = if next.len() == 1 { "Map sheet " } else { "Hex row " };
                out.push(Order::new(format!("grid.{next}"), format!("{name}{next}"), "Patrols, routes, transport and strikes", move |_, air| {
                    air.wing_mut(side).grid.set(Some(next.into()));
                    Ok(())
                }).section("Map patrols"));
                continue;
            }
            if self.storm(next) {
                continue;
            }
            let tags = self.terrain_tags(air, next, targets.get(next));
            if !self.match_flights(air, desk, next, &tags, None)? {
                continue;
            }
            let detail: Vec<&str> = map().raw(next).map(|c| c.terrain.as_str()).into_iter().chain(tags.0.iter().copied()).collect();
            out.push(Order::new(format!("sector.{next}"), format!("Plan flight · {next}"), detail.join(" · "), move |_, air| {
                let a = air.wing_mut(side);
                a.target = Some(next.into());
                a.grid.set(None);
                Ok(())
            }).hex(next).section("Map patrols"));
        }
        if !key.is_empty() {
            out.push(Order::new("back", "Return to sectors", "Close map selection", move |_, air| {
                air.wing_mut(side).grid.set(None);
                Ok(())
            }));
            return Ok(out);
        }
        if a.via().is_some() {
            out.push(Order::new("direct", "Clear waypoints", "Resume direct flights", move |_, air| {
                air.wing_mut(side).via.set(None);
                Ok(())
            }));
        }
        let (n, enemy) = (a.orders.len(), side.other());
        for (h, tags) in targets {
            if !self.match_flights(air, desk, h, tags, None)? {
                continue;
            }
            let dummies = self.v.dummy_tanks.get(enemy).into_iter().flatten().filter(|x| *x == h).count();
            let count = self.troops(enemy, h).len() + dummies;
            let mut summary: Vec<String> = vec![];
            if count != 0 {
                summary.push(format!("{count} enemy units"));
            }
            for (tag, text) in [("trucks", "Trucks"), ("dump", "Supply dump"), ("base", "Hostile field"), ("friendlyBase", "Friendly field"),
                ("port", "Port"), ("fleet", "CW fleet"), ("workshop", "Repair site"), ("armor", "Armor"), ("pipe", "Water pipeline")]
            {
                if tags.has(tag) {
                    summary.push(text.into());
                }
            }
            let far = if battlefield(h) { direct(h, front(self.w.group, side)) } else { 100. };
            let urgency = (1. - far / 40.).max(0.);
            let priority = if n >= 3 || a.visited.list().contains(h) { 0. }
                else if n < 2 && tags.any(&["enemy", "dump", "base", "fleet"]) { 5. + count.min(5) as f64 + urgency }
                else if n == 2 && tags.has("friendly") { 3. + urgency } else { 0. };
            let section = if tags.has("fleet") { "Fleet" } else if tags.has("enemy") { "Enemy troops" } else if tags.has("port") { "Ports" }
                else if tags.has("base") { "Enemy airfields" } else if tags.any(&["dump", "trucks", "pipe", "workshop"]) { "Enemy supply" }
                else if tags.has("friendlyBase") { "Friendly airfields" } else { "Friendly troops" };
            let detail = if summary.is_empty() { "Friendly troops · patrol".into() } else { summary.join(" · ") };
            let to = h.clone();
            let order = Order::new(format!("sector.{h}"), format!("Plan flight · {h}"), detail, move |_, air| {
                air.wing_mut(side).target = Some(to);
                Ok(())
            });
            let order = if battlefield(h) || h.starts_with('M') { order.hex(h) } else { order };
            out.push(order.priority(priority).section(section));
        }
        Ok(out)
    }

    /// The flights that can reach a hex. Without `found`, whether any can.
    fn match_flights(&self, air: &Air, desk: &Desk, h: &str, tags: &Tags, mut found: Option<&mut Found>) -> Res<bool> {
        let (side, strategic) = (self.side, desk.strategic);
        let a = air.wing(side);
        let kinds = if !strategic { self.missions(a, h, tags) } else if side == Side::Cw { vec!["escort"] } else {
            // The strategic raid goes to the air facilities (44.21, 44.24).
            let mut list = if tags.has("base") { vec!["base"] } else { vec![] };
            list.extend(["cap", "suppress"]);
            list
        };
        let (via, chosen, n) = (a.via(), a.flight_size(), a.orders.len());
        let here = |f: &dyn Fn(&Flight) -> bool| a.orders.iter().any(|o| o.h == h && f(o));
        let base_of = |o: &Flight| a.squad(&o.id).map_or("", |q| q.base.as_str());
        let guarded = here(&|o| o.mission == "escort" && battlefield(base_of(o)));
        let crete_bombs = here(&|o| bombs(&o.mission) && base_of(o) == "Crete");
        let (bombed, watched, lifted) = (here(&|o| bombs(&o.mission)), here(&|o| o.mission == "recon"), here(&|o| o.personnel.is_some()));
        let (major, coastal) = (self.major(h), map().raw(h).is_some_and(|c| c.coastal));
        for &i in &desk.available {
            let q = &a.squadrons[i];
            if strategic && if side == Side::Cw { !maltese(&q.base) } else { q.base == "Crete" } {
                continue;
            }
            let near = maltese(h) && maltese(&q.base);
            if !strategic && near && !tags.has("friendly") || via.is_some() && (waypoints(via).next() == Some(&q.base) || waypoints(via).last() == Some(h) || !battlefield(h)) {
                continue;
            }
            let range = routed(&q.base, h, via);
            let stretch = if tags.has("friendlyBase") { 2. } else { 1. };
            if !range.is_finite() || !q.fuel().iter().any(|x| range <= x.range * stretch) {
                continue;
            }
            // Planes from outside the game also raid with a squadron that stays behind.
            let usable = if strategic && !self.can_use(air, side, q, true) { 0. } else { self.aircraft_ready(air, q) };
            let most = if strategic { usable } else { self.flyable(air, q) };
            if most != 0. && h != q.base && battlefield(h) && !tags.has("enemy") && !lifted
                && let Some(people) = desk.people.get(&q.base)
                && q.fuel().iter().any(|x| x.transport.as_ref().is_some_and(|t| t.toe_points != 0.))
                && self.lifts(air, i, people, h, tags, range, most, found.as_deref_mut())?
            {
                return Ok(true);
            }
            for &kind in &kinds {
                if kind == "scramble" && a.orders.iter().any(|o| o.id == q.id && o.mission == "scramble")
                    || q.base == "Crete" && bombs(kind) && (desk.held_for_suez || guarded)
                    || kind == "escort" && battlefield(&q.base) && crete_bombs
                    || kind == "transfer" && (near || h == q.base || !a.bases.contains_key(h)
                        // §42.12. Another detachment may follow a transfer. Keep mixed
                        // missions and the separate Malta accounting out of this case.
                        || q.flying != 0. && (maltese(&q.base) || maltese(h)
                            || a.orders.iter().any(|o| o.id == q.id && (o.mission != "transfer" || maltese(&o.h))))
                        || !a.may_post(i, h, self.w.group, self.w.turn) || !a.transfer_room(q, h))
                    || kind == "recon" && bombed || bombs(kind) && watched
                {
                    continue;
                }
                let remain = kind.starts_with("carry-") && !near && a.bases.contains_key(h) && a.may_post(i, h, self.w.group, self.w.turn)
                    && a.transfer_room(q, h);
                for (night, stay) in [(false, false), (true, false), (false, true)] {
                    if stay && !remain {
                        continue;
                    }
                    if night && !matches!(kind, "port" | "cap" | "escort" | "scramble") && !(matches!(kind, "fort" | "workshop") && major)
                        && !(kind == "road" && coastal)
                    {
                        continue;
                    }
                    let Some(fit) = loadout(q, kind, stretched(range, stay), night) else { continue };
                    // §37.17. Planes without ammunition may fly where nothing is bombed or strafed.
                    let most = if fights_ground(kind) { usable } else { most };
                    let mut count = if kind == "transfer" { (q.fuelled.min(q.qty) - q.flying).max(0.) } else if usable != 0. { usable } else { most };
                    let mut extra = 0.;
                    if strategic && side == Side::Axis {
                        (count, extra) = malta_strength(a, q, count);
                    }
                    if !strategic && let Some(found) = found.as_deref_mut() {
                        if kind == "transfer" {
                            // §42.11. Planes transfer, not whole squadrons only.
                            for k in 1..count as usize {
                                if !found.sizes.contains(&(k as f64)) {
                                    found.sizes.push(k as f64);
                                }
                            }
                        } else {
                            let mut k = if kind == "mine" { 6. } else { 1. };
                            while if usable == most { k < count } else { k <= most } {
                                if !found.sizes.contains(&k) && (!cargo_mission(kind) || q.base != h && self.air_cargo(q, fit, k, kind) != 0.) {
                                    found.sizes.push(k);
                                }
                                k += 1.;
                            }
                        }
                        if chosen != 0. {
                            if if kind == "transfer" { count } else { most.max(count) } < chosen {
                                continue;
                            }
                            count = chosen;
                        }
                    }
                    let cargo = if cargo_mission(kind) { self.air_cargo(q, fit, count, kind) } else { 0. };
                    if cargo_mission(kind) && (cargo == 0. || q.base == h) || count + extra == 0. || kind == "mine" && count < 6.
                    {
                        continue;
                    }
                    let Some(found) = found.as_deref_mut() else { return Ok(true) };
                    let priority = if n >= 3 || night || stay { 0. } else {
                        match kind {
                            "strafe-armor" => 9.,
                            "pin" | "torpedo" => 8.,
                            "fort" | "fleet" | "strafe-infantry" | "base" => 7.,
                            "dump" => 6.,
                            "escort" => 5.,
                            "cap" => 4.,
                            "recon" => 2.,
                            _ => 0.,
                        }
                    };
                    let bare = if strategic || kind == "transfer" { 0. } else { (count - usable).max(0.) };
                    let priority = if bare > 0. && priority < 6. { 0. } else { priority };
                    let id = format!("{}.{kind}.{}.{h}{}", q.id, if night { "night" } else { "day" },
                        if chosen != 0. { format!(".{}", num(count)) } else { String::new() });
                    let id = if stay { format!("{id}.stay") } else { id };
                    let strafe = combined_target(kind).filter(|_| {
                        !strategic && !night && fit.missions.strafe_or_bomb.is_some() && (kind != "pin" || tags.has("infantry")) && !major
                    });
                    let name = air.cw.bases.get(h).and_then(|b| b.name.get()).map(String::as_str);
                    let load = if cargo != 0. {
                        format!("{} {}", num(cargo), good(kind))
                    } else if kind == "torpedo" {
                        format!("{} torpedo pts", num(fit.torpedo * (count + extra)))
                    } else if bombs(kind) {
                        format!("{} bomb pts", num(if fit.bombload != 0. { fit.bombload } else { fit.torpedo } * (count + extra)))
                    } else {
                        format!("TacAir {}", num(fit.tacair))
                    };
                    let bald = if bare > 0. { format!(" · {} without ammunition", num(bare)) } else { String::new() };
                    let detail = format!("{} · {} → {} · {} hexes · {load}{bald}{}", q.id, q.base, name.unwrap_or(h), num(range),
                        if stay { " · the planes stay there (§42.32)" } else { "" });
                    for second in [None, strafe].into_iter().take(if strafe.is_some() { 2 } else { 1 }) {
                        let mut order = Flight { id: q.id.clone(), mission: kind.into(), h: h.into(), count, extra, night, cargo, ..Flight::default() };
                        if let Some(via) = via {
                            order.via.set(via.into());
                        }
                        if let Some(second) = second {
                            order.strafe.set(second.into());
                        }
                        if bare > 0. {
                            order.bare.set(bare);
                        }
                        if stay {
                            order.stay.set(true);
                        }
                        let text = format!("{}{}{} · {}× {}", title(kind).unwrap_or(""), if second.is_some() { " + strafe" } else if stay { " · one way" } else { "" },
                            if night { " · night" } else { "" }, num(count + extra), q.label());
                        let choice = Order::new(if second.is_some() { format!("{id}.dual") } else { id.clone() }, text, &*detail, move |r, air| {
                            if cargo != 0. {
                                let base = air.wing(side).squadrons[i].base.clone();
                                r.consume(&base, good(kind), cargo, &[])?;
                            }
                            r.seal(air.wing_mut(side), i, order, strategic);
                            Ok(())
                        }).priority(priority).section(if strategic { name.unwrap_or(MALTA).to_owned().into() } else {
                            std::borrow::Cow::Borrowed(section_of(kind))
                        });
                        found.list.push(if battlefield(h) || h.starts_with('M') { choice.hex(h) } else { choice });
                    }
                }
            }
        }
        Ok(false)
    }

    fn seal(&mut self, a: &mut Wing, i: usize, order: Flight, strategic: bool) {
        let turn = self.w.turn;
        let q = &mut a.squadrons[i];
        q.flying += order.count;
        if strategic {
            if order.count != 0. {
                q.flown.set(order.count + if q.strategic == turn { q.flown.num() } else { 0. });
                q.strategic = turn;
            }
        } else {
            q.tactical = turn;
        }
        a.via.set(None);
        a.flight_size.set(Some(0.));
        a.visited.or_set(Vec::new).push(order.h.clone());
        a.target = None;
        a.orders.push(order);
        self.emit(format!("{} · sealed air assignment {}", a.name(), a.orders.len()));
    }

    /// §42.1 and §42.5. Troops flown in or dropped.
    #[allow(clippy::too_many_arguments)]
    fn lifts(&self, air: &Air, i: usize, people: &[&Piece], h: &str, tags: &Tags, range: f64, usable: f64, mut found: Option<&mut Found>) -> Res<bool> {
        let side = self.side;
        let a = air.wing(side);
        let q = &a.squadrons[i];
        for (mode, stay) in [("airlift", false), ("airdrop", false), ("airlift", true)] {
            let drop = mode == "airdrop";
            if stay && !(a.bases.contains_key(h) && a.may_post(i, h, self.w.group, self.w.turn) && a.transfer_room(q, h)) {
                continue;
            }
            let Some(rate) = loadout(q, mode, stretched(range, stay), false).and_then(|f| f.transport.as_ref()).map(|t| t.toe_points) else { continue };
            if !drop && !tags.has("friendlyBase") {
                continue;
            }
            for p in people {
                let needed = (p.toe / rate).ceil();
                if needed > usable || a.flight_size() != 0. && a.flight_size() != needed {
                    continue;
                }
                let last = a.last_drop.at(&p.id).copied().unwrap_or(-DROP_INTERVAL);
                if drop && (!self.airborne(p) || self.clock() - last < DROP_INTERVAL || !self.drop_zone(air, h)) || !self.host.air_landable(&p.id, h, drop)? {
                    continue;
                }
                let Some(found) = found.as_deref_mut() else { return Ok(true) };
                let mut order = Flight { id: q.id.clone(), mission: mode.into(), h: h.into(), count: needed, ..Flight::default() };
                order.personnel.set(p.id.clone());
                let bare = (needed - self.aircraft_ready(air, q)).max(0.);
                if bare > 0. {
                    order.bare.set(bare);
                }
                if let Some(via) = a.via() {
                    order.via.set(via.into());
                }
                if stay {
                    order.stay.set(true);
                }
                let name = if p.name.is_empty() { &p.id } else { &p.name };
                let mut detail = format!("{} · {}× {} · {} TOE · {} → {h}", q.id, num(needed), q.label(), num(p.toe), q.base);
                if drop {
                    // The land host charges §42.47 only after the troops land.
                    detail.push_str(&format!(" · On landing, spend 5 CP and wait {DROP_INTERVAL} stages to drop again."));
                }
                found.list.push(Order::new(format!("{}.{mode}.{h}.{}{}", q.id, p.id, if stay { ".stay" } else { "" }),
                    format!("{} · {name}{}", title(mode).unwrap_or(""), if stay { " · one way, the planes stay" } else { "" }),
                    detail, move |r, air| {
                        r.seal(air.wing_mut(side), i, order, false);
                        Ok(())
                    }).hex(h).section("Transport"));
            }
        }
        Ok(false)
    }

    pub fn act_air(&mut self, id: &str) -> Res<()> {
        self.with_air(|r, air| {
            let run = take(r.air_orders(air)?, id).ok_or("Unavailable air order (§37–41)")?;
            run(r, air)
        })
    }
}
