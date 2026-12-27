//! Field engineering (§24). Roads, railways and field works share one list
//! of workers with shipping, dumps and airfields.
use crate::choice::{Choice, take};
use crate::fleet::Project;
use crate::ledger::{Effect, Kind};
use crate::map::{distance, map};
use crate::record::{Dict, num};
use crate::run::{Res, Run, ensure, plural};
use crate::view::Piece;
use cna_data::scenario::Side;
use serde::Serialize;
use serde_json::Value;
use std::cell::RefCell;
use std::collections::{HashMap, HashSet};
use std::sync::Arc;

type Order = Choice<Vec<Project>>;

const TASKS: [(&str, &str); 7] = [("road-repair", "Restore road"), ("road-build", "Finish road"), ("rail-repair", "Restore rail"),
    ("rail-build", "Extend rail"), ("railroad", "Demolish rail"), ("pipeline", "Extend pipeline"), ("rail-pipeline", "Repair rail pipeline")];

pub(crate) fn pipeline(p: &Project) -> bool {
    matches!(p.kind.as_str(), "pipeline" | "rail-pipeline")
}

fn task(kind: &str) -> Option<(&'static str, &'static str)> {
    TASKS.into_iter().find(|t| t.0 == kind)
}

fn title(kind: &str) -> &'static str {
    task(kind).map_or("", |t| t.1)
}

pub fn battlefield(h: &str) -> bool {
    h.len() == 5 && matches!(h.as_bytes()[0], b'A'..=b'E') && h.as_bytes()[1..].iter().all(u8::is_ascii_digit)
}

fn zealander(id: &str) -> bool {
    matches!(id, "unit:cw:10-nz-rr" | "unit:cw:13-nz-rr")
}

fn african(id: &str) -> bool {
    id == "unit:cw:1-sarc"
}

fn road_crew(p: &Piece) -> bool {
    p.engineer || african(&p.id)
}

fn rail_crew(p: &Piece) -> bool {
    zealander(&p.id) || p.engineer && (p.side == Side::Cw || p.kind != "hq")
}

fn team(p: &Piece) -> &str {
    [&p.name, &p.abbreviation].into_iter().find(|s| !s.is_empty()).unwrap_or(&p.id)
}

fn stages(n: f64) -> String {
    format!("{} stage{}", num(n), plural(n))
}

/// The sites one side may still start work on.
struct Sites<'r, 'a> {
    r: &'r Run<'a>,
    taken: HashSet<&'r str>,
    open: RefCell<HashMap<String, bool>>,
}

impl Sites<'_, '_> {
    fn clear(&self, h: &str) -> Res<bool> {
        if let Some(&ok) = self.open.borrow().get(h) {
            return Ok(ok);
        }
        let ok = !self.taken.contains(h) && !self.r.v.projects.contains_key(h) && self.r.host.works_allowed(h, self.r.side)? == Some(true);
        self.open.borrow_mut().insert(h.into(), ok);
        Ok(ok)
    }
    fn offer(&self, out: &mut Vec<Order>, kind: &'static str, h: &str, crew: &[&Piece], sites: &[&str], left: f64) -> Res<()> {
        for site in sites {
            if !self.clear(site)? {
                return Ok(());
            }
        }
        let r = self.r;
        let count = sites.len() as f64;
        let builders: Vec<String> = crew.iter().map(|p| p.id.clone()).collect();
        let stores = count * if kind == "railroad" { 0. } else if kind.starts_with("road") { 2. } else { 1. };
        let water = if kind == "railroad" || !r.v.hot() { 0. } else { 10. * count };
        if stores > r.available(h, Kind::Stores, &builders) || water > r.available(h, Kind::Water, &builders) {
            return Ok(());
        }
        let label = title(kind);
        let id = std::iter::once(kind).chain(builders.iter().map(String::as_str)).chain(sites.iter().copied()).collect::<Vec<_>>().join(".");
        let mut detail = format!("{} · {}", crew.iter().map(|p| team(p)).collect::<Vec<_>>().join(" + "), stages(left));
        if stores != 0. {
            detail += &format!(" · {} stores", num(stores));
        }
        if water != 0. {
            detail += &format!(" · {} water", num(water));
        }
        let priority = match kind {
            "railroad" => -1.,
            "road-build" => 0.,
            "rail-build" => 5. - left,
            _ => 6. + count,
        };
        let (at, sites): (String, Vec<String>) = (h.into(), sites.iter().map(|&s| s.into()).collect());
        out.push(Order::new(id, format!("{label} · {}", sites.join(" / ")), detail, move |r, projects| {
            if stores != 0. {
                r.pay_works(&at, &builders, stores, 0., count)?;
            }
            let wet = if water != 0. { format!(", {} water", num(water)) } else { String::new() };
            let text = format!("{label} at {} · {} stores{wet} spent. Remain at {at} for {}.", sites.join(", "), num(stores), stages(left));
            projects.push(Project { side: Some(r.side), hex: at, kind: kind.into(), sites, builders, left, missing: false });
            r.emit(text);
            Ok(())
        }).hex(h).section(label).priority(priority));
        Ok(())
    }
    /// A crew works on its own hex and as many as two neighbours. They
    /// share one project, so the workers spend no CP.
    fn spread(&self, out: &mut Vec<Order>, kind: &'static str, h: &str, crew: &[&Piece], targets: &[&str]) -> Res<()> {
        let mut near = vec![];
        for &t in targets {
            if distance(h, t) == 1. && self.clear(t)? {
                near.push(t);
            }
        }
        let own = if targets.contains(&h) && self.clear(h)? { vec![h] } else { vec![] };
        for (i, a) in near.iter().enumerate() {
            for b in &near[i + 1..] {
                self.offer(out, kind, h, crew, &[&own[..], &[a, b]].concat(), 1.)?;
            }
            self.offer(out, kind, h, crew, &[&own[..], &[a]].concat(), 1.)?;
        }
        Ok(())
    }
}

fn joined(lists: [String; 3]) -> String {
    let rows: Vec<&str> = lists.iter().map(|l| &l[1..l.len() - 1]).filter(|l| !l.is_empty()).collect();
    format!("[{}]", rows.join(","))
}

/// What the map shows of damage and work at a hex.
#[derive(Debug, Clone, Default, Serialize)]
pub struct Marker {
    pub hex: String,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub work: bool,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub closed: bool,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub road: bool,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub rail: bool,
}

impl<'a> Run<'a> {
    pub(crate) fn projects(&self) -> &[Project] {
        self.x.works.as_deref().map_or(&[], Vec::as_slice)
    }

    // §§24.11–15, 52.24. Keep the network dry until an uninterrupted
    // stage counts. Cancellation uses the same stop order as other works.
    pub(crate) fn pipe_site_free(&self, h: &str) -> bool {
        !self.projects().iter().any(|p| p.sites.iter().any(|s| s == h) || (pipeline(p) && p.side == Some(self.side)))
            && !self.me().site_projects.list().iter().any(|p| p.hex == h)
    }

    pub(crate) fn start_pipe(&mut self, h: &str, builder: &str, repair: bool) -> Res<()> {
        let now = self.status();
        self.mine().pipe_built.set(now);
        self.with_works(|r, projects| {
            projects.push(Project {
                side: Some(r.side), hex: h.to_owned(), sites: vec![h.to_owned()],
                kind: String::from(if repair { "rail-pipeline" } else { "pipeline" }),
                builders: vec![builder.to_owned()], left: 1., missing: false,
            });
            r.emit(format!("{h} · Pipeline work started. Keep the crew in place without spending CP for one stage."));
            Ok(())
        })
    }
    /// Every unit of the side that a project keeps in place.
    pub fn engaged_builders(&self) -> Vec<String> {
        let field = self.v.projects.values().flat_map(|p| p["builders"].as_array().into_iter().flatten());
        let mut ids: Vec<String> = field.filter_map(|b| b.as_str().map(str::to_owned)).collect();
        ids.extend(self.projects().iter().flat_map(|p| p.builders.iter().cloned()));
        ids.extend(self.builders(Some(self.side)));
        ids.extend(self.x.air.as_deref().into_iter().flat_map(|a| self.air_builders(a)));
        ids.extend(self.x.sea.as_deref().into_iter().flat_map(|s| self.sea_builders(s)));
        crate::data::unique(ids)
    }
    fn pay_works(&mut self, h: &str, ids: &[String], stores: f64, ammo: f64, sites: f64) -> Res<()> {
        let water = if self.v.hot() { 10. * sites } else { 0. };
        for (kind, amount) in [(Kind::Stores, stores), (Kind::Ammo, ammo), (Kind::Water, water)] {
            if amount != 0. {
                self.consume(h, kind, amount, ids)?;
            }
        }
        Ok(())
    }
    /// The land engine checks terrain and personnel. This debit is part of
    /// the same transaction and uses the stock from before the order.
    pub fn start_field_work(&mut self, order: &Value) -> Res<()> {
        let (item, h) = (order["item"].as_str().unwrap_or(""), order["hex"].as_str().unwrap_or(""));
        let builders: Vec<String> = order["builders"].as_array().into_iter().flatten().filter_map(|b| b.as_str().map(str::to_owned)).collect();
        let busy = self.engaged_builders();
        ensure(!builders.iter().any(|id| busy.contains(id) || zealander(id) || african(id)),
            "§24.15 A specialist or a builder already at work cannot start this project.")?;
        ensure(!self.projects().iter().any(|p| p.hex == h || p.sites.iter().any(|s| s == h)), "§24.47 Another project is under way here.")?;
        let (stores, ammo) = match item {
            "fortification" => (30., 0.),
            "real-minefield" => (15., 15.),
            "dummy-minefield" => (3., 0.),
            "clear-minefield" => (0., 0.),
            _ => return Err(format!("Unknown field work {item}.")),
        };
        self.pay_works(h, &builders, stores, ammo, 1.)?;
        let water = if self.v.hot() { ", 10 water" } else { "" };
        self.emit(format!("{h} · Started {} · {} stores, {} ammo{water}.", item.replace('-', " "), num(stores), num(ammo)));
        Ok(())
    }

    /// 24.16. Work may be stopped at any time.
    fn stops(&self) -> Vec<Order> {
        let mut out: Vec<Order> = vec![];
        for (h, p) in self.v.projects.iter().filter(|(_, p)| p["side"] == self.side.to_string().as_str()) {
            let (hex, item) = (h.clone(), p["item"].as_str().unwrap_or("work").replace('-', " "));
            out.push(Order::new(format!("stop.field.{h}"), format!("Stop work at {h}"), format!("{item} · Supplies already spent"),
                move |r, _| {
                    r.host.effect(Effect::hex("stop-work", &hex));
                    r.emit(format!("{hex} · Work abandoned."));
                    Ok(())
                }).hex(h).section("Cancel project").priority(-3.));
        }
        for (i, p) in self.projects().iter().enumerate().filter(|(_, p)| p.side == Some(self.side)) {
            let h = p.hex.clone();
            out.push(Order::new(format!("stop.{}", p.builders[0]), format!("Stop work at {h}"),
                format!("{} · Supplies already spent", title(&p.kind)), move |r, projects| {
                    projects.remove(i);
                    r.emit(format!("{h} · Work abandoned."));
                    Ok(())
                }).hex(&p.hex).section("Cancel project").priority(-3.));
        }
        out
    }
    /// The orders that stop work, as a JSON list for the other windows.
    pub fn stop_orders(&self) -> Res<String> {
        let mut air = self.x.air.as_deref().map_or(Ok(vec![]), |a| self.project_orders(a))?;
        air.retain(|c| c.id.starts_with("airworks.cancel."));
        let mut sites = self.facility_orders()?;
        sites.retain(|c| c.id.starts_with("facility.cancel."));
        Ok(joined([crate::record::json(&self.stops()), crate::record::json(&sites), crate::record::json(&air)]))
    }

    fn plans(&self) -> Res<Vec<Order>> {
        let (v, m) = (self.v, map());
        let mut out = self.stops();
        let used: HashSet<String> = if self.w.busy.is_empty() { self.engaged_builders() } else { self.w.busy.clone() }.into_iter().collect();
        let mut open: Vec<&str> = vec![];
        for pair in &m.unfinished {
            if v.built_hexsides.roads.iter().any(|e| e.contains(&pair[0]) && e.contains(&pair[1])) {
                continue;
            }
            for h in pair {
                if !open.contains(&h.as_str()) {
                    open.push(h);
                }
            }
        }
        let track = |h: &str| h.as_bytes()[0] >= b'C' && m.railroads.contains(h) || v.built_hexsides.railroads.iter().flatten().any(|x| x == h);
        let mut groups: Dict<Vec<&Piece>> = Dict::new();
        for p in v.pieces.values() {
            let Some(h) = p.hex() else { continue };
            if p.side != self.side || !battlefield(h) || used.contains(&p.id) || p.toe == 0. && p.kind != "hq"
                || v.projects.contains_key(h) || !(zealander(&p.id) || road_crew(p) || p.infantry_work)
            {
                continue;
            }
            groups.entry(h.into()).or_default().push(p);
        }
        let s = Sites { r: self, taken: self.projects().iter().flat_map(|p| p.sites.iter().map(String::as_str)).collect(), open: RefCell::default() };
        let rebuild: Vec<&str> = v.destroyed_roads.iter().map(String::as_str).collect();
        let rails: Vec<&str> = v.destroyed_railroads.iter().map(String::as_str).collect();
        for (h, group) in &groups {
            let h = h.as_str();
            let infantry: Vec<&Piece> = group.iter().copied().filter(|p| p.infantry_work && !zealander(&p.id) && !african(&p.id)).collect();
            let companies: Vec<&Piece> = group.iter().copied().filter(|p| zealander(&p.id)).collect();
            if let Some([next, head]) = &v.rail_extension
                && self.side == Side::Cw && !companies.is_empty() && (h == head || h == next) && s.clear(h)?
            {
                // The construction chart: one company, one stage.
                for &p in &companies {
                    s.offer(&mut out, "rail-build", h, &[p], &[next], 1.)?;
                }
            }
            for &p in group {
                if rail_crew(p) {
                    if rails.contains(&h) {
                        s.offer(&mut out, "rail-repair", h, &[p], &[h], 1.)?;
                    }
                    if !rails.is_empty() && s.clear(h)? {
                        s.spread(&mut out, "rail-repair", h, &[p], &rails)?;
                    }
                }
                if zealander(&p.id) {
                    continue;
                }
                if track(h) && !rails.contains(&h) && !african(&p.id) {
                    s.offer(&mut out, "railroad", h, &[p], &[h], 1.)?;
                }
                if road_crew(p) || p.equivalent == "battalion" && infantry.iter().any(|q| q.id == p.id) {
                    if rebuild.contains(&h) {
                        s.offer(&mut out, "road-repair", h, &[p], &[h], 1.)?;
                    } else if open.contains(&h) {
                        s.offer(&mut out, "road-build", h, &[p], &[h], 1.)?;
                    }
                }
            }
            for &p in group.iter().filter(|p| road_crew(p)) {
                let teams: Vec<Vec<&Piece>> = if p.equivalent == "battalion" {
                    vec![vec![p]]
                } else {
                    infantry.iter().filter(|q| q.id != p.id && q.equivalent == "battalion").map(|&q| vec![p, q]).collect()
                };
                for crew in teams {
                    if !s.clear(h)? {
                        continue;
                    }
                    if !rebuild.is_empty() {
                        s.spread(&mut out, "road-repair", h, &crew, &rebuild)?;
                    }
                    s.spread(&mut out, "road-build", h, &crew, &open)?;
                }
            }
        }
        Ok(out)
    }
    /// The orders of the engineering window, as a JSON list.
    pub fn engineering_orders(&self) -> Res<String> {
        let air = self.x.air.as_deref().map_or(Ok(vec![]), |a| self.air_orders(a))?;
        let lists = [crate::record::json(&self.plans()?), crate::record::json(&self.facility_orders()?), crate::record::json(&air)];
        Ok(joined(lists))
    }
    pub fn act_engineering(&mut self, id: &str) -> Res<()> {
        if id.starts_with("facility.") {
            return self.works_act(id);
        }
        if id.starts_with("airworks.cancel.") {
            return self.with_air(|r, air| {
                let run = take(r.project_orders(air)?, id).ok_or("Unavailable air order (§24.16)")?;
                run(r, air)
            });
        }
        if id.starts_with("airworks.") {
            return self.act_air(id);
        }
        let list = if id.starts_with("stop.") { self.stops() } else { self.plans()? };
        let order = take(list, id).ok_or("§24 This project is not available.")?;
        self.with_works(|r, projects| order(r, projects))
    }
    fn with_works<T>(&mut self, f: impl FnOnce(&mut Self, &mut Vec<Project>) -> Res<T>) -> Res<T> {
        let mut works = self.x.works.take().unwrap_or_default();
        let out = f(self, Arc::make_mut(&mut works));
        self.x.works = Some(works);
        out
    }

    /// §24.11: the end of a stage counts it (`finish` false), and the start
    /// of the next construction segment finishes what is done.
    pub fn complete_engineering(&mut self, pins: &[String], finish: bool) -> Res<()> {
        self.with_works(|r, projects| {
            for i in (0..projects.len()).rev() {
                let p = &mut projects[i];
                let side = p.side.unwrap_or(r.side);
                if finish && p.left > 0. {
                    continue;
                }
                let mut lost = !finish && p.builders.iter().any(|id| r.v.piece(id).and_then(Piece::hex) != Some(&p.hex));
                for h in &p.sites {
                    // Isolated logistics boards can omit the land-site callback.
                    lost = lost || !finish && !r.host.works_allowed(h, side)?.unwrap_or(pipeline(p));
                }
                if lost {
                    r.emit(format!("{} · Work lost when the site or crew became unavailable.", p.hex));
                } else if !finish && (p.builders.iter().any(|id| !r.v.workers_rested.contains(id) || pins.contains(id))
                    || p.sites.iter().any(|h| r.v.rain(h) || r.v.sand(h)))
                {
                    r.emit(format!("{} · No progress this stage. Check weather, pinning and CP spent.", p.hex));
                    continue;
                } else if !finish {
                    p.left -= 1.;
                    if p.left > 0. {
                        r.emit(format!("{} · One more stage to finish the extension.", p.hex));
                    }
                    continue;
                } else {
                    let (kind, label) = task(&p.kind).ok_or("Invalid field project")?;
                    if pipeline(p) {
                        // The incoming stage can belong to the other side.
                        r.on(side, |run| run.lay_pipe(&p.hex, kind == "rail-pipeline"));
                    } else {
                        for h in &p.sites {
                            r.host.effect(Effect::hex(kind, h));
                        }
                    }
                    r.emit(format!("{label} · {} complete.", p.sites.join(", ")));
                }
                projects.remove(i);
            }
            Ok(())
        })
    }
    pub fn engineering_summary(&self) -> Vec<String> {
        let v = self.v;
        let mut out = vec![format!("{} road and {} rail hexes damaged.", v.destroyed_roads.len(), v.destroyed_railroads.len())];
        if let Some([next, head]) = v.rail_extension.as_ref().filter(|_| self.side == Side::Cw) {
            out.push(format!("Next rail extension · {head} to {next}"));
        }
        out.extend(self.me().site_projects.list().iter().map(|j| format!("Workshop at {} · {}", j.hex, j.kind)));
        let air = self.x.air.as_deref().map_or(&[][..], |a| a.wing(self.side).building());
        out.extend(air.iter().map(|j| format!("Air facility at {} · {} left.", j.hex, stages(j.left))));
        out.extend(self.projects().iter().filter(|p| p.side == Some(self.side))
            .map(|p| format!("{} at {} · {} left.", title(&p.kind), p.sites.join(", "), stages(p.left))));
        out.push("Red crosses mark cuts. Gold tools mark work in progress.".into());
        out
    }
    /// What `side` may aim its guns at besides troops, by hex.
    pub fn barrage_aims(&self, side: Side) -> Dict<Vec<&'static str>> {
        let (v, m) = (self.v, map());
        let enemy = side.other();
        let s = self.ledger.army(enemy);
        let mut out: Dict<Vec<&'static str>> = Dict::new();
        let mut add = |h: &str, k: &'static str| {
            if !battlefield(h) {
                return;
            }
            if let Some(list) = out.get_mut(h) {
                if !list.contains(&k) {
                    list.push(k);
                }
            } else {
                out.insert(h.into(), vec![k]);
            }
        };
        s.dumps.iter().filter(|(_, d)| crate::ledger::KINDS.into_iter().any(|k| d.get(k) > 0.)).for_each(|(h, _)| add(h, "dump"));
        s.dummies.iter().for_each(|h| add(h, "dump"));
        if let Some(air) = self.x.air.as_deref() {
            for kind in ["base", "workshop"] {
                self.facility_targets(air, enemy, kind).iter().for_each(|h| add(h, kind));
            }
        }
        m.cities().filter(|h| v.fortifications.get(*h) != Some(&0.)).for_each(|h| add(h, "fort"));
        v.fortifications.iter().filter(|(_, l)| **l > 0.).for_each(|(h, _)| add(h, "fort"));
        let rails = m.railroads.iter().filter(|h| h.as_bytes()[0] >= b'C' && h.as_bytes()[0] <= b'E');
        rails.chain(v.built_hexsides.railroads.iter().flatten()).filter(|h| !v.destroyed_railroads.contains(h)).for_each(|h| add(h, "railroad"));
        m.roads.iter().chain(v.built_hexsides.roads.iter().flatten()).filter(|h| !v.destroyed_roads.contains(h)).for_each(|h| add(h, "road"));
        out.sort_unstable_keys();
        out
    }
    pub fn field_markers(&self) -> Vec<Marker> {
        let (v, s) = (self.v, self.me());
        let mut out: Dict<Marker> = Dict::new();
        let mut mark = |h: &str, set: fn(&mut Marker)| set(out.entry(h.into()).or_insert_with(|| Marker { hex: h.into(), ..Marker::default() }));
        let air = self.x.air.as_deref().map_or(&[][..], |a| a.wing(self.side).building());
        air.iter().map(|j| &j.hex).chain(s.site_projects.list().iter().map(|j| &j.hex)).for_each(|h| mark(h, |m| m.work = true));
        s.closed_sites.list().iter().for_each(|h| mark(h, |m| m.closed = true));
        v.destroyed_roads.iter().for_each(|h| mark(h, |m| m.road = true));
        v.destroyed_railroads.iter().for_each(|h| mark(h, |m| m.rail = true));
        self.projects().iter().filter(|p| p.side == Some(self.side)).flat_map(|p| &p.sites).for_each(|h| mark(h, |m| m.work = true));
        out.into_values().collect()
    }
}

pub fn validate_works(projects: &Vec<Project>) -> Res<()> {
    let (mut ids, mut taken) = (HashSet::new(), HashSet::new());
    let mut pipes = Vec::new();
    ensure(projects.len() <= 1000, "Invalid engineering record")?;
    for p in projects {
        ensure(!p.missing && p.side.is_some() && battlefield(&p.hex) && task(&p.kind).is_some() && (1..=2).contains(&p.builders.len()) && (1..=3).contains(&p.sites.len())
            && (p.left == 0. || p.left == 1. || p.left == 2. && p.kind == "rail-build"), "Invalid field project")?;
        if pipeline(p) {
            ensure(p.builders.len() == 1 && p.sites.len() == 1 && p.sites[0] == p.hex && !pipes.contains(&p.side),
                "Invalid pipeline project")?;
            pipes.push(p.side);
        }
        for id in &p.builders {
            ensure(id.len() <= 150 && ids.insert(id), "Conflicting construction crews")?;
        }
        for h in &p.sites {
            ensure(battlefield(h) && taken.insert(h), "Conflicting construction sites")?;
        }
    }
    Ok(())
}
