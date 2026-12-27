//! Morale training in the schools of the Delta (§17.3). It neither takes
//! nor makes the replacement points of §20.43.
use crate::charts::charts;
use crate::choice::Choice;
use crate::fleet::{Study, Training};
use crate::record::{Dict, num};
use crate::run::{Res, Run, ensure, quantity};
use crate::view::Piece;
use cna_data::scenario::Side;

type Order = Choice<Training>;

fn check(ok: bool, text: &str) -> Res<()> {
    ensure(ok, format!("Replacement production · {text}"))
}

pub fn schools() -> Vec<String> {
    let mut list = charts().rear();
    list.extend(["E1430", "E3212", "E3815", "E3512"].map(str::to_owned));
    list
}

fn label(p: &Piece) -> String {
    if p.abbreviation.is_empty() { p.name.clone() } else { p.abbreviation.clone() }
}

fn tanks(p: &Piece) -> bool {
    const MODELS: [&str; 9] = ["matilda", "stuart", "grant", "sherman", "crusader", "valentine", "churchill", "mk vi light", "mark vi light"];
    p.unit_type.to_lowercase().starts_with("tank") || p.weapons.iter().any(|w| {
        let name = w.weapon.to_lowercase();
        let cruiser = |c: &str| name.strip_prefix(c).is_some_and(|s| !s.starts_with(|c: char| c.is_ascii_alphanumeric() || c == '_'));
        MODELS.iter().any(|m| name.contains(m)) || ["a9", "a10", "a13"].into_iter().any(cruiser)
    })
}

/// §17.35. The same battalion strength and morale test applies to both
/// whole units and replacement points. Only the former reserve the
/// instructor for a zero-CP morale lesson.
pub(crate) fn can_teach(u: &Piece, armour: bool, ratings: Option<(f64, f64)>) -> bool {
    let basic = u.max_morale.or_else(|| ratings.map(|r| r.0));
    let assigned = u.toe_max.or_else(|| ratings.map(|r| r.1));
    u.kind == "combat" && u.equivalent == "battalion" && u.status != "in-training"
        && u.morale.zip(basic).is_some_and(|(now, best)| now >= best)
        && u.toe > 0. && 3. * u.toe >= assigned.filter(|&n| n != 0.).unwrap_or(u.toe)
        && u.unit_type.to_lowercase().starts_with(if armour { "tank" } else { "infantry" })
}

fn instructor(u: &Piece, p: &Piece) -> bool {
    u.id != p.id && u.hex() == p.hex() && u.cp_spent == 0. && can_teach(u, tanks(p), None)
}

impl Study {
    fn leave(&mut self) {
        self.stage.clear();
        self.teacher.clear();
        self.hex.clear();
    }
}

fn enrol(s: &mut Training, id: &str, now: f64, teacher: &str, h: &str) {
    let slot = s.roster.or_set(Dict::new).entry(id.into()).or_default();
    slot.stage.set(now);
    slot.teacher.set(teacher.into());
    slot.hex.set(h.into());
}

/// A unit that may leave its school.
struct Leaver {
    id: String,
    note: String,
}

fn release(r: &mut Run, s: &mut Training, u: &Leaver) {
    if let Some(record) = s.roster.get_mut().and_then(|x| x.get_mut(&u.id)) {
        record.leave();
    }
    r.effect("release-training", &u.id, 1.);
    r.emit(u.note.clone());
}

impl<'a> Run<'a> {
    pub fn with_training<T>(&mut self, f: impl FnOnce(&mut Self, &mut Training) -> Res<T>) -> Res<T> {
        let mut training = self.x.training.take().ok_or("No training record.")?;
        let out = f(self, std::sync::Arc::make_mut(&mut training));
        self.x.training = Some(training);
        out
    }

    pub fn lessons(&self) -> Vec<Order> {
        let mut list: Vec<Order> = vec![];
        let Some(state) = self.x.training.as_deref().filter(|_| self.side == Side::Cw) else { return list };
        let mut add = |c: Order| list.push(c.section("Morale training"));
        let (here, now) = (schools(), self.step());
        let units: Vec<(&Piece, f64, f64)> = self.v.pieces.values().filter(|p| {
            p.side == Side::Cw && p.hex().is_some() && (p.kind == "hq" || p.kind == "combat" && p.toe > 0.)
        }).filter_map(|p| Some((p, p.morale?, p.max_morale?))).collect();
        let mut learn: Vec<[String; 3]> = vec![];
        let mut leavers: Vec<Leaver> = vec![];
        for &(p, morale, best) in &units {
            let (h, name) = (p.at(), label(p));
            let record = state.roster.at(&p.id);
            let chosen = record.is_some_and(|x| x.stage.get() == Some(&now));
            let teacher = units.iter().map(|u| u.0).find(|u| morale < best && here.iter().any(|s| s == h) && instructor(u, p));
            if p.status == "in-training" {
                let leaver = || Leaver { id: p.id.clone(), note: format!("{name} released at morale {}.", num(morale)) };
                leavers.push(leaver());
                let one = leaver();
                add(Order::new(format!("release-{}", p.id), format!("Release {name}"),
                    format!("{h} · retain morale {} and allow deployment.", num(morale)), move |r, s| {
                        release(r, s, &one);
                        Ok(())
                    }).priority(if morale >= best { 4. } else if teacher.is_none() && !chosen { 1. } else { 0. }).hex(h));
            }
            let Some(teacher) = teacher.filter(|_| !chosen && p.cp_spent == 0.) else { continue };
            learn.push([p.id.clone(), teacher.id.clone(), h.into()]);
            let (id, with, at, who) = (p.id.clone(), teacher.id.clone(), h.to_owned(), name.clone());
            add(Order::new(format!("study-{}", p.id), format!("Train {name} · {} → {}", num(morale), num(morale + 1.)),
                format!("{h} · {}/6 stages · instructor {}", num(record.map_or(0., |x| x.completed)), label(teacher)), move |r, s| {
                    enrol(s, &id, now, &with, &at);
                    r.emit(format!("{who} assigned to train at {at}."));
                    Ok(())
                }).priority(if learn.len() == 1 { 3. } else { 0. }).hex(h));
        }
        if learn.len() > 1 {
            let n = learn.len();
            add(Order::new("study-all", "Train all eligible units",
                format!("Assign {n} units for this stage. Keep instructors and trainees at zero CP."), move |r, s| {
                    for [id, teacher, h] in &learn {
                        enrol(s, id, now, teacher, h);
                    }
                    r.emit(format!("{n} units assigned to morale training."));
                    Ok(())
                }).priority(5.));
        }
        if leavers.len() > 1 {
            add(Order::new("release-all", "Release all trainees",
                format!("Allow {} units to deploy at their present morale.", leavers.len()), move |r, s| {
                    leavers.iter().for_each(|u| release(r, s, u));
                    Ok(())
                }));
        }
        list
    }
    pub fn act_training(&mut self, id: &str) -> Res<()> {
        let order = crate::choice::take(self.lessons(), id).ok_or("Replacement production · Choose an available training order.")?;
        self.with_training(|r, s| order(r, s))
    }
    pub fn training_summary(&self) -> [String; 2] {
        let now = self.step();
        let roster = self.x.training.as_deref().and_then(|s| s.roster.get());
        let count = roster.map_or(0, |x| x.values().filter(|s| s.stage.get() == Some(&now)).count());
        [format!("{count} studying this stage · six completed stages per morale point"),
            "Keep trainees and instructors together at zero CP. Release permits movement at current morale.".into()]
    }

    pub fn close_schools(&mut self) -> Res<()> {
        let now = self.step();
        if self.side != Side::Cw || self.x.training.as_deref().is_none_or(|s| s.closed.get().copied().flatten() == Some(now)) {
            return Ok(());
        }
        self.with_training(|r, s| {
            s.closed.set(Some(now));
            if r.x.pools.is_some() {
                r.with_pools(|r, p| {
                    r.train_replacements(p);
                    r.drill_commandos(p);
                    Ok(())
                })?;
            }
            let Some(records) = s.roster.get_mut() else { return Ok(()) };
            for id in records.keys().cloned().collect::<Vec<_>>() {
                let piece = r.v.piece(&id).filter(|p| p.hex().is_some());
                let stay = piece.filter(|p| !p.morale.zip(p.max_morale).is_some_and(|(now, best)| now >= best));
                let Some(p) = stay else {
                    records.shift_remove(&id);
                    continue;
                };
                let record = &mut records[&id];
                if record.stage.get() != Some(&now) {
                    continue;
                }
                let kept = record.hex.is(p.at()) && p.cp_spent == 0. && r.v.piece(record.teacher.text()).is_some_and(|u| instructor(u, p));
                record.leave();
                let name = label(p);
                if !kept {
                    r.emit(format!("{name} training interrupted. {}/6 completed stages retained.", num(record.completed)));
                    continue;
                }
                record.completed += 1.;
                if record.completed < charts().courses[4] {
                    continue;
                }
                record.completed = 0.;
                let morale = p.morale.unwrap_or(0.) + 1.;
                r.effect("morale", &id, 1.);
                r.emit(format!("{name} completed six stages · morale {}.", num(morale)));
                if p.max_morale.is_some_and(|best| morale >= best) {
                    if p.status == "in-training" {
                        r.effect("release-training", &id, 1.);
                    }
                    records.shift_remove(&id);
                }
            }
            Ok(())
        })
    }
}

pub fn validate_training(s: &Training) -> Res<()> {
    let date = |n: f64| quantity(n) && n <= 333.;
    check([&s.arrivals_axis, &s.arrivals_cw, &s.closed].into_iter().all(|n| n.get().copied().flatten().is_none_or(date)), "Invalid track receipt.")?;
    let here = schools();
    for (id, r) in s.roster.get().into_iter().flatten() {
        check(!id.is_empty() && !r.missing && quantity(r.completed) && r.completed < 6. && r.stage.get().is_none_or(|&n| {
            date(n) && n > 0. && r.hex.get().is_some_and(|h| here.contains(h)) && !r.teacher.text().is_empty() && !r.teacher.is(id)
        }), "Invalid training assignment.")?;
    }
    Ok(())
}
