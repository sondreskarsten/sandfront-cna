//! What the owner places before play begins (§§59.4, 59.5): the dumps and
//! dummies that a scenario leaves open, and the loads of the trucks. The
//! choice is open in the supply segment of the first stage.
use crate::data::data;
use crate::ledger::{Army, Depot, KINDS, Lot, Stock};
use crate::map::{distance, egypt, map};
use crate::orders::Offer;
use crate::record::num;
use crate::run::{Res, Run};
use cna_data::scenario::Side;

/// The places that §§62.35 and 62.45 name.
const NAMED: [&str; 5] = ["C3532", "C3419", "C3721", "B4933", "B4432"];
/// §63.35. One dump each at El Alamein, E2805 and E2403.
const HELD: [&str; 3] = ["E3002", "E2805", "E2403"];

fn sheet(h: &str) -> char {
    h.chars().next().unwrap_or(' ')
}

/// The most and the least of a kind that one dump may hold.
fn bounds(group: usize, side: Side, total: f64) -> (f64, f64) {
    match (group, side) {
        (2, Side::Axis) => (total / 2., 0.),
        (2, Side::Cw) => (total / 4., total.min(50.)),
        (3, _) => (f64::INFINITY, total / 5.),
        (4, Side::Axis) => ((total / 3.).ceil(), 0.),
        _ => (f64::INFINITY, 0.),
    }
}

fn case(group: usize, side: Side) -> &'static str {
    match (group, side) {
        (1, Side::Axis) => "60.34",
        (1, Side::Cw) => "60.44",
        (2, Side::Axis) => "61.44",
        (2, Side::Cw) => "61.36",
        (3, Side::Axis) => "62.45",
        (3, Side::Cw) => "62.35",
        (_, Side::Axis) => "63.45",
        (_, Side::Cw) => "63.35",
    }
}

impl Army {
    fn depot(&self, h: &str) -> Option<&Depot> {
        self.placed.list().iter().find(|d| d.hex == h)
    }
}

impl<'a> Run<'a> {
    /// §63.35. The hexes east of an Axis unit and next to it.
    fn front_line(&self) -> Vec<String> {
        let axis = self.v.hexes(Side::Axis);
        let near = |h: &str| axis.iter().any(|a| distance(a, h) == 1. && crate::map::column(h) > crate::map::column(a));
        map().ids.iter().filter(|h| "DE".contains(sheet(h)) && !axis.contains(&h.as_str()) && near(h)).cloned()
            .chain(HELD.map(str::to_owned)).collect()
    }
    fn on_field(&self, h: &str, side: Side) -> bool {
        self.w.air.as_ref().is_some_and(|a| match side {
            Side::Axis => &a.axis,
            Side::Cw => &a.cw,
        }.iter().any(|b| b.hex == h))
    }
    /// The hexes to which a dump or a dummy may go from where it stands.
    fn sites(&self, from: &str) -> Vec<String> {
        let (s, side, group) = (self.me(), self.side, self.w.group);
        let pool = s.depot(from).map_or("", |d| d.pool.as_str());
        let dummy = pool.is_empty();
        let enemy = self.enemy_hexes();
        let front = if group == 4 && side == Side::Cw { self.front_line() } else { vec![] };
        // Ten dumps in all, at least five of them on maps A to C (§63.45).
        let east = s.placed.list().iter().map(|d| &d.hex).chain(&s.dummies).filter(|h| h.as_str() != from && sheet(h) == 'D').count();
        let zone = |h: &str| match (group, side) {
            (1, Side::Axis) => sheet(h) == 'C' && !egypt(h) && enemy.iter().all(|e| distance(e, h) > 4.),
            (1, Side::Cw) => "CD".contains(sheet(h)) && egypt(h),
            (2, Side::Axis) => distance(h, "A1816") + distance(h, "A2703") <= distance("A1816", "A2703") + 2.,
            (2, Side::Cw) => false,
            (3, Side::Axis) => !NAMED.contains(&from) && !NAMED.contains(&h) && sheet(h) == 'B',
            (3, Side::Cw) => !NAMED.contains(&from) && !NAMED.contains(&h) && sheet(h) == sheet(from),
            (_, Side::Axis) => match pool {
                "map D dumps" => sheet(h) == 'D',
                "" => sheet(h) < 'D' || sheet(h) == 'D' && east < 5,
                _ => sheet(h) < 'D',
            },
            (_, Side::Cw) => match pool {
                "front line dumps" => !HELD.contains(&from) && front.iter().any(|f| f == h),
                _ => sheet(h) == 'E' && front.iter().all(|f| distance(f, h) > 1.),
            },
        };
        let swaps = matches!((group, side), (2 | 3, _));
        map().ids.iter().filter(|h| {
            if h.as_str() == from || map().cell(h).is_none() || !crate::air::battlefield(h) {
                return false;
            }
            if s.dummies.contains(h) {
                return !dummy && swaps;
            }
            let field = self.on_field(h, side);
            !enemy.contains(&h.as_str()) && s.depot(h).is_none() && zone(h)
                && if dummy { !field && !self.on_field(h, side.other()) && !s.dumps.contains_key(*h) } else { field || !s.dumps.contains_key(*h) }
        }).cloned().collect()
    }

    fn move_dump(&mut self, from: &str, to: &str) -> Res<()> {
        let side = self.side;
        // An air facility keeps the supplies that are its own (§59.52).
        let shared = self.on_field(from, side) || data().base(from);
        let s = self.mine();
        let swap = s.dummies.iter().any(|h| h == to);
        s.dummies.retain(|h| h != to);
        if swap || s.depot(from).is_none() {
            s.dummies.retain(|h| h != from);
            s.dummies.push(if swap { from } else { to }.into());
        }
        if let Some(d) = s.placed.get_mut().and_then(|l| l.iter_mut().find(|d| d.hex == from)) {
            let held = s.dumps.get_mut(from).ok_or("The dump is gone.")?;
            let mut lot = Stock::default();
            for k in KINDS {
                *lot.slot(k) = if shared { d.lot.get(k).min(held.get(k)) } else { held.get(k) };
                *held.slot(k) -= lot.get(k);
            }
            if !shared {
                s.dumps.shift_remove(from);
            }
            d.hex = to.into();
            d.lot = lot.clone();
            s.stock(to, &lot);
        }
        s.placing.clear();
        Ok(())
    }

    fn placing_menu(&self, at: &str, list: &mut Vec<Offer>) {
        let (s, side, group) = (self.me(), self.side, self.w.group);
        let rule = case(group, side);
        list.push(Offer::new("place-back", "Back to supply orders", "Leave the dump where it is.", at, 1., "Before play", |r| {
            r.mine().placing.clear();
            Ok(())
        }));
        for to in self.sites(at) {
            let from = at.to_owned();
            let swap = s.dummies.contains(&to);
            list.push(Offer::new(format!("place-to-{to}"), if swap { format!("Change places with the dummy at {to}") } else { format!("Place it at {to}") },
                format!("§{rule} · before play begins"), &to.clone(), -2., "Before play", move |r| {
                    r.move_dump(&from, &to)?;
                    r.emit(format!("{from} → {to} · supply dump placed before play (§{rule})."));
                    Ok(())
                }));
        }
        let Some(here) = s.depot(at) else { return };
        for k in KINDS {
            let pool = || s.placed.list().iter().filter(|d| d.pool == here.pool);
            let total = pool().fold(0., |n, d| n + d.lot.get(k));
            let (most, least) = bounds(group, side, total);
            for d in pool().filter(|d| d.hex != here.hex) {
                let spare = (d.lot.get(k).min(self.held(&d.hex, k)) - least).floor();
                let n = (total / 10.).ceil().min(spare).min((most - here.lot.get(k)).floor()).min(self.capacity(at, k) - self.held(at, k));
                if n <= 0. {
                    continue;
                }
                let (from, to) = (d.hex.clone(), at.to_owned());
                list.push(Offer::new(format!("place-take-{k}-{from}"), format!("Take {} {k} from {from}", num(n)),
                    format!("{at} has {} · §{rule}", num(here.lot.get(k))), at, -3., "Before play", move |r| {
                        let s = r.mine();
                        for d in s.placed.get_mut().into_iter().flatten() {
                            if d.hex == from {
                                *d.lot.slot(k) -= n;
                            } else if d.hex == to {
                                *d.lot.slot(k) += n;
                            }
                        }
                        *s.dumps.get_mut(&from).ok_or("The dump is gone.")?.slot(k) -= n;
                        *s.dumps.get_mut(&to).ok_or("The dump is gone.")?.slot(k) += n;
                        r.emit(format!("{from} → {to} · {} {k} placed before play (§{rule}).", num(n)));
                        Ok(())
                    }));
            }
        }
    }

    /// True while a dump is being placed: no other order is open then.
    pub fn placing_jobs(&self, list: &mut Vec<Offer>) -> bool {
        let s = self.me();
        if s.placed.is_none() {
            return false;
        }
        if let Some(h) = s.placing.get() {
            self.placing_menu(h, list);
            return true;
        }
        let rule = case(self.w.group, self.side);
        let depots = s.placed.list().iter().filter(|d| s.dumps.contains_key(&d.hex)).map(|d| (d.hex.clone(), d.pool.as_str())).chain(s.dummies.iter().map(|h| (h.clone(), "dummy")));
        for (h, pool) in depots {
            let at = h.clone();
            list.push(Offer::new(format!("place-{h}"), format!("{h} · place this {} before play", if pool == "dummy" { "dummy" } else { "dump" }),
                format!("{pool} · choose its hex and its share of the supplies · §{rule}"), &h, -12., "Before play", move |r| {
                    r.mine().placing.set(at);
                    Ok(())
                }));
        }
        // §59.45. Trucks that carry no men start with any supplies, beside
        // those of the scenario.
        for t in s.trucks.iter().filter(|t| t.parked() && !t.moved.yes() && t.rider.is_none() && t.count != 0.) {
            let row = data().load(&t.class);
            let room = t.count - row.space(&t.cargo);
            let label = format!("{} · {} {} trucks", t.hex, num(t.count), t.class);
            for k in KINDS {
                let full = (room * row.get(k) + 1e-8).floor();
                for (part, n) in [("", full), ("-half", (full / 2.).floor())] {
                    if n <= 0. {
                        continue;
                    }
                    let id = t.id.clone();
                    list.push(Offer::new(format!("start-{id}-{k}{part}"), format!("{label} · start with {} {k}", num(n)),
                        format!("{id} · without cost before play · §59.45"), &t.hex, -13., "Loaded before play", move |r| {
                            let t = r.truck_mut(&id)?;
                            *t.cargo.slot(k) += n;
                            let h = t.hex.clone();
                            r.emit(format!("{h} · {id} starts with {} {k} (§59.45).", num(n)));
                            Ok(())
                        }));
                }
            }
            if t.cargo.total() != 0. {
                let id = t.id.clone();
                list.push(Offer::new(format!("start-{id}-empty"), format!("{label} · start empty"), format!("{id} · to choose another load · §59.45"),
                    &t.hex, -14., "Loaded before play", move |r| {
                        r.truck_mut(&id)?.cargo = Stock::default();
                        r.emit(format!("{id} starts empty (§59.45)."));
                        Ok(())
                    }));
            }
        }
        false
    }

    /// Supplies of a scenario shared over dumps that the owner may move.
    pub fn divide_pool(&mut self, pool: &str, hexes: &[String], cargo: &Stock) {
        for (i, h) in hexes.iter().enumerate() {
            let mut lot = Stock::default();
            for k in KINDS {
                *lot.slot(k) = crate::setup::share(cargo.get(k), hexes.len(), i);
            }
            let s = self.mine();
            s.stock(h, &lot);
            s.placed.or_set(Vec::new).push(Depot { pool: pool.into(), hex: h.clone(), lot, ..Depot::default() });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_third_of_a_pool_may_stand_in_one_dump() {
        assert_eq!(bounds(4, Side::Axis, 500.), (167., 0.));
        assert_eq!(bounds(2, Side::Cw, 1700.), (425., 50.));
        assert_eq!(bounds(2, Side::Cw, 0.), (0., 0.));
    }
    #[test]
    fn the_frontier_decides_where_dump_one_stands() {
        assert!(!egypt("C4707"));
        assert!(egypt("D3701"));
    }
}
