//! Squadron ground support units, the mechanics and lorries of an air
//! squadron (34.82, 35.1). A counter has no combat strength, no stacking
//! points and no ZOC (10.12, 35.12). It drives in its owner's truck
//! convoy phase on the CPA of its counter, as a vehicle, and enters no
//! hex the enemy holds or controls. An enemy combat unit that moves next
//! to one without a combat unit of its own side eliminates it, unless it
//! can react.
//!
//! 8.53a says that a ground support unit that stands alone never reacts;
//! 35.12 says that it may. 35.12 is the unit's own case and is followed.
//! The support module of the campaign decides when a counter arrives,
//! where it goes and which planes it looks after.

use crate::clock::Phase;
use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::{Location, PieceId, PieceKind};
use crate::state::GameState;
use crate::zoc::Zoc;
use cna_data::characteristics::Rating;
use cna_data::cp::Cp;
use cna_data::map::HexId;
use cna_data::off_map::OffMapPlace;
use cna_data::scenario::Side;
use cna_rules::movement::{Mobility, Step, step_cost};
use std::collections::{BTreeMap, BTreeSet};

/// Each hex a counter can drive to, with the hex it is entered from and
/// the cost of that step.
type Ways = BTreeMap<HexId, (Cp, Option<(HexId, Cp)>)>;

impl GameState {
    /// Puts a counter on the map or in a Tripoli or Tunisia box (34.82).
    pub(crate) fn place_ground_support(&mut self, id: &PieceId, side: Side, cpa: i32, at: Location) {
        let mut p = crate::setup::supply_piece(side, PieceKind::GroundSupport, id.clone(), at, None);
        p.nation = id.unit().map(|u| u.nation());
        p.cpa = Some(Rating { value: Some(cpa), mark: None, raw: cpa.to_string() });
        self.pieces.insert(id.clone(), p);
    }

    fn driver(&self, id: &PieceId) -> Option<&crate::piece::Piece> {
        self.pieces.get(id).filter(|p| {
            p.kind == PieceKind::GroundSupport && self.clock.phase == Phase::TruckConvoy && self.phasing() == Some(p.side)
        })
    }

    /// The ways from `start` that cost up to `limit`, and the one to `home`
    /// at any cost.
    fn ground_support_ways(&self, data: &Data, start: &HexId, side: Side, limit: Cp, home: Option<&HexId>) -> Ways {
        let (declared, possible) = self.campaign_zones(data, side);
        let held: BTreeSet<&HexId> = self.pieces.values().filter(|p| p.side != side && p.kind.holds_ground()).filter_map(|p| p.hex()).collect();
        let mut home = home.filter(|h| *h != start);
        let mut ways: Ways = BTreeMap::from([(start.clone(), (Cp::ZERO, None))]);
        let mut open = BTreeSet::from([(Cp::ZERO, start.clone())]);
        while let Some((cost, at)) = open.pop_first() {
            if home == Some(&at) {
                home = None;
            }
            if home.is_none() && cost > limit {
                break;
            }
            for next in data.map.neighbours(&at) {
                if declared.contains(&next) || possible.contains(&next) || held.contains(&next) {
                    continue;
                }
                let built = self.hexside(data, &at, &next);
                let hexside = built.as_deref();
                let step = Step {
                    from: data.map.hex(&at).expect("on the map"),
                    to: data.map.hex(&next).expect("on the map"),
                    hexside,
                    climbs: hexside.is_some_and(|hs| hs.climbs(&at, &next)),
                    weather: self.weather_at(data, &next),
                };
                let Ok(step) = step_cost(&data.terrain, Mobility::Vehicle, &step) else { continue };
                let sum = cost + step;
                if ways.get(&next).is_none_or(|(best, _)| sum < *best) {
                    if let Some((old, _)) = ways.insert(next.clone(), (sum, Some((at.clone(), step)))) {
                        open.remove(&(old, next.clone()));
                    }
                    open.insert((sum, next));
                }
            }
        }
        ways
    }

    fn ground_support_cp(&self, id: &PieceId) -> Cp {
        let p = &self.pieces[id];
        Cp::whole(self.cpa(p).unwrap_or(0)).saturating_sub(p.cp_spent)
    }

    /// The steps of the way to `to` that the CP left allow.
    fn ground_support_steps(&self, ways: &Ways, id: &PieceId, to: &HexId) -> Vec<(HexId, Cp)> {
        let mut left = self.ground_support_cp(id);
        let mut path = vec![];
        let mut at = to;
        while let Some((_, Some((from, step)))) = ways.get(at) {
            path.push((at.clone(), *step));
            at = from;
        }
        path.reverse();
        path.into_iter()
            .take_while(|(_, step)| {
                let ok = *step <= left;
                left = left.saturating_sub(*step);
                ok
            })
            .collect()
    }

    /// Where a counter that sets out for each of `to` stands at the end of
    /// this truck convoy phase; `None` when it cannot get nearer. Only the
    /// way to `home` may take more than this phase. From an off-map box it
    /// takes the road to the western edge of the map (8.89).
    pub fn ground_support_reach(&self, data: &Data, id: &PieceId, home: Option<&HexId>, to: &[HexId]) -> Vec<Option<HexId>> {
        let none = vec![None; to.len()];
        let Some(p) = self.driver(id) else { return none };
        match &p.location {
            Location::Hex(h) if self.zoc_at(data, h, p.side) == Zoc::Clear => {
                let ways = self.ground_support_ways(data, h, p.side, self.ground_support_cp(id), home);
                to.iter().map(|t| self.ground_support_steps(&ways, id, t).pop().map(|(h, _)| h)).collect()
            }
            Location::Box(_) | Location::Transit { .. } if p.cp_spent == Cp::ZERO => {
                to.iter().map(|_| Some(Self::western_exit())).collect()
            }
            _ => none,
        }
    }

    /// The steps toward `to` in this truck convoy phase; none from a box.
    pub fn ground_support_path(&self, data: &Data, id: &PieceId, to: &HexId) -> Vec<(HexId, Cp)> {
        match self.driver(id).map(|p| (&p.location, p.side)) {
            Some((Location::Hex(h), side)) if self.zoc_at(data, h, side) == Zoc::Clear => {
                self.ground_support_steps(&self.ground_support_ways(data, h, side, self.ground_support_cp(id), Some(to)), id, to)
            }
            _ => vec![],
        }
    }

    /// Drives a counter toward `to`, as far as its CP allow (35.12).
    pub(crate) fn drive_ground_support(&mut self, data: &Data, id: &PieceId, to: &HexId) -> Result<Vec<Event>, Illegal> {
        let refused = |why: &str| Illegal::new("35.12", format!("{id} {why}"));
        let p = self.driver(id).ok_or_else(|| refused("does not move now"))?;
        let side = p.side;
        let Location::Hex(from) = p.location.clone() else {
            return self.move_off_map(data, side, std::slice::from_ref(id), OffMapPlace::Nofilia);
        };
        if self.zoc_at(data, &from, side) != Zoc::Clear {
            return Err(refused("is in an enemy zone of control"));
        }
        let ways = self.ground_support_ways(data, &from, side, self.ground_support_cp(id), Some(to));
        let steps = self.ground_support_steps(&ways, id, to);
        if steps.is_empty() {
            return Err(refused("cannot get nearer"));
        }
        let mut events = Vec::new();
        let mut at = from;
        for (next, cost) in steps {
            self.pieces.get_mut(id).expect("checked").location = Location::Hex(next.clone());
            events.push(Event::Moved { pieces: vec![id.clone()], from: at, to: next.clone(), cost });
            self.charge(id, cost, false, &mut events);
            at = next;
        }
        Ok(events)
    }

    /// Whether an enemy combat unit stands next to a counter in `hex`.
    pub(crate) fn enemy_beside(&self, data: &Data, hex: &HexId, side: Side) -> bool {
        data.map.neighbours(hex).iter().any(|h| self.friendly_combat_in(h, side.other(), &[]))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::clock::Segment;
    use crate::movement::test_support::{hex, moving, mv, pid};
    use crate::order::Order;
    use crate::state::Pending;

    const CREW: &str = "unit:it:sgsu-1";
    const KRRC: &str = "unit:cw:1-krrc";

    fn graziani() -> Data {
        Data::load("grazianis-offensive").unwrap()
    }

    /// Phase H of `side`, with an Axis or Commonwealth counter at `at`.
    fn convoy_phase(data: &Data, side: Side, id: &str, at: Location) -> GameState {
        let mut state = moving(data, 3, side);
        state.clock.phase = Phase::TruckConvoy;
        state.clock.segment = None;
        state.place_ground_support(&pid(id), side, 20, at);
        state
    }

    /// The Commonwealth's movement segment, with an Axis counter alone in
    /// C3924 and the battalion of C3922 about to come up to it.
    fn approached(data: &Data) -> GameState {
        let mut state = moving(data, 3, Side::Cw);
        assert_eq!(state.clock.segment, Some(Segment::Movement));
        state.modules.capture_on_move = true;
        state.place_ground_support(&pid(CREW), Side::Axis, 20, Location::Hex(hex("C3924")));
        state
    }

    #[test]
    fn it_drives_its_allowance_in_the_truck_convoy_phase_only_35_12() {
        let data = graziani();
        let far = hex("C4807");
        let mut state = convoy_phase(&data, Side::Axis, CREW, Location::Hex(hex("C4414")));
        let id = pid(CREW);
        let stop = state.ground_support_reach(&data, &id, Some(&far), std::slice::from_ref(&far)).pop().unwrap();
        let events = state.drive_ground_support(&data, &id, &far).unwrap();
        let spent = events.iter().fold(Cp::ZERO, |n, e| if let Event::Moved { cost, .. } = e { n + *cost } else { n });
        assert!(spent > Cp::ZERO && spent <= Cp::whole(20));
        assert_eq!(state.pieces[&id].cp_spent, spent);
        assert_eq!(state.pieces[&id].hex(), stop.as_ref());
        let mut state = moving(&data, 3, Side::Axis);
        state.place_ground_support(&id, Side::Axis, 20, Location::Hex(hex("C4414")));
        assert_eq!(state.drive_ground_support(&data, &id, &far).unwrap_err().case, "35.12");
        let to = data.map.neighbours(&hex("C4414"))[0].to_string();
        assert_eq!(state.apply(&data, Side::Axis, mv(&[CREW], &[&to])).unwrap_err().case, "35.12");
    }

    #[test]
    fn a_place_that_is_not_home_is_offered_only_within_the_allowance_35_12() {
        let data = graziani();
        let state = convoy_phase(&data, Side::Axis, CREW, Location::Hex(hex("C4414")));
        let to = [hex("D3714"), hex("C4415")];
        let stops = state.ground_support_reach(&data, &pid(CREW), None, &to);
        assert_ne!(stops[0].as_ref(), Some(&to[0]));
        assert_eq!(stops[1].as_ref(), Some(&to[1]));
    }

    #[test]
    fn it_enters_no_hex_the_enemy_holds_or_controls_10_12() {
        let data = graziani();
        let krrc = pid(KRRC);
        let mut state = convoy_phase(&data, Side::Axis, CREW, Location::Hex(hex("C4414")));
        let at = state.pieces[&krrc].hex().unwrap().clone();
        assert_eq!(state.drive_ground_support(&data, &pid(CREW), &at).unwrap_err().case, "35.12");
        let (declared, possible) = state.campaign_zones(&data, Side::Axis);
        let to: Vec<HexId> = declared.into_iter().chain(possible).chain([at]).collect();
        let state = convoy_phase(&data, Side::Axis, CREW, Location::Hex(hex("C4020")));
        let stops = state.ground_support_reach(&data, &pid(CREW), None, &to);
        assert!(to.iter().zip(stops).all(|(t, s)| s.as_ref() != Some(t)));
    }

    #[test]
    fn one_landed_at_tripoli_sets_out_at_once_and_comes_out_at_nofilia_8_86_8_89() {
        let data = graziani();
        let at = Location::Box(cna_data::scenario::OffMapBox::Tripoli);
        let mut state = convoy_phase(&data, Side::Axis, CREW, at);
        let (id, goal) = (pid(CREW), hex("C4807"));
        state.drive_ground_support(&data, &id, &goal).unwrap();
        assert!(matches!(state.pieces[&id].location, Location::Transit { .. } | Location::Hex(_)));
    }

    #[test]
    fn it_takes_no_stacking_points_and_controls_nothing_35_12() {
        let data = graziani();
        let mut state = approached(&data);
        let (id, at) = (pid(CREW), hex("C3924"));
        assert!(!state.is_combatant(&state.pieces[&id]));
        for n in data.map.neighbours(&at) {
            state.pieces.retain(|k, p| *k == id || p.hex() != Some(&n));
        }
        assert_eq!(state.zoc_at(&data, &hex("C3923"), Side::Cw), Zoc::Clear);
    }

    #[test]
    fn alone_it_may_react_and_is_lost_when_it_stays_35_12() {
        let data = graziani();
        let mut state = approached(&data);
        let events = state.apply(&data, Side::Cw, mv(&[KRRC], &["C3923"])).unwrap();
        assert!(events.iter().any(|e| matches!(e, Event::ReactionOffered { .. })), "{events:?}");
        assert!(matches!(&state.pending, Some(Pending::Reaction { .. })));
        let mut fled = state.clone();
        let events = state.apply(&data, Side::Axis, Order::Pass).unwrap();
        assert!(events.iter().any(|e| matches!(e, Event::Captured { piece, .. } if *piece == pid(CREW))), "{events:?}");
        let to = fled
            .reachable(&data, Side::Axis, &[pid(CREW)], crate::reach::Purpose::React)
            .unwrap()
            .into_iter()
            .find(|r| !data.map.neighbours(&hex("C3923")).contains(&r.hex))
            .unwrap();
        fled.apply(&data, Side::Axis, Order::React { pieces: vec![pid(CREW)], path: to.path }).unwrap();
        assert_eq!(fled.pieces[&pid(CREW)].hex(), Some(&to.hex));
    }

    #[test]
    fn a_combat_unit_in_its_hex_keeps_it_35_12() {
        let data = graziani();
        let mut state = approached(&data);
        let guard = pid("unit:it:vi-libyan-bn");
        state.pieces.get_mut(&guard).unwrap().attached_to = None;
        state.put(&guard, Location::Hex(hex("C3924")));
        state.apply(&data, Side::Cw, mv(&[KRRC], &["C3923"])).unwrap();
        while state.to_act() == Some(Side::Axis) {
            state.apply(&data, Side::Axis, Order::Pass).unwrap();
        }
        assert_eq!(state.pieces[&pid(CREW)].hex(), Some(&hex("C3924")));
    }
}
