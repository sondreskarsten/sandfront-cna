//! The road and track stacking limit (SPI 8.34, 9.33, 9.34): five
//! stacking points on the road or track in a hex. A motorised unit that
//! would pass it goes round the units standing there, entering the hex
//! without the road or track. §32 ignores the limit (32.9).

use crate::data::Data;
use crate::piece::{Piece, PieceId};
use crate::state::GameState;
use cna_data::map::{HexId, Hexside, HexsideFeature};
use std::borrow::Cow;

/// The stacking points that fit on the road or track in a hex (9.33).
const ROAD_SP: u32 = 5;

impl GameState {
    /// Whether the limit is played: always but with the supply of §32,
    /// which ignores it (32.9).
    fn road_limited(&self) -> bool {
        !self.modules.abstract_supply
    }

    /// Whether the unit works on a project: builders take no room on a road
    /// or track (24.12).
    fn building(&self, id: &PieceId) -> bool {
        self.support.workers.contains(id) || self.projects.values().any(|p| p.builders.contains(id))
    }

    /// Whether the road or track in `to` is too full for the stack: the
    /// units that stand on it, foot units too, and the stack together
    /// pass five points. An empty road takes any stack. The stack counts
    /// whole, so breaking it up is no way past (9.34).
    fn road_full(&self, data: &Data, pieces: &[PieceId], to: &HexId) -> bool {
        if !self.road_limited() {
            return false;
        }
        let Some(first) = pieces.first().map(|id| &self.pieces[id]) else {
            return false;
        };
        let there: Vec<&Piece> = self
            .pieces_at(to)
            .into_iter()
            .filter(|p| p.side == first.side && !p.off_road && !pieces.contains(&p.id) && !self.building(&p.id))
            .collect();
        // Half a point for every five truck points in convoy or part of
        // them (9.29).
        let convoys: u32 = self
            .support
            .convoys
            .iter()
            .filter(|(side, hex, _)| *side == first.side && hex == to)
            .map(|(_, _, points)| points.div_ceil(5))
            .sum();
        let standing = 2 * self.points_of(data, to, &there) + convoys;
        if standing == 0 {
            return false;
        }
        // Home exemptions (9.16) do not travel. A retreat or reaction may
        // also leave its parent behind without severing the recorded link.
        let mut apart;
        let leaving = self.parting_from(pieces);
        let column = if leaving.is_empty() {
            self
        } else {
            apart = self.clone();
            for (id, _) in leaving {
                apart.pieces.get_mut(&id).expect("moving").attached_to = None;
            }
            &apart
        };
        let stack: Vec<&Piece> = pieces.iter().map(|id| &column.pieces[id]).collect();
        let entering = column.formation_points(data, &stack);
        // What went through as part of the same formation this stage (9.34).
        let whole: Vec<&PieceId> = pieces.iter().map(|id| self.road_whole(id)).collect();
        let parts: Vec<&Piece> = self
            .road_parts
            .get(to)
            .into_iter()
            .flatten()
            .filter(|id| !pieces.contains(id) && whole.contains(&self.road_whole(id)))
            .filter_map(|id| self.pieces.get(id))
            .filter(|p| p.hex() != Some(to))
            .collect();
        standing + 2 * (entering + self.formation_points(data, &parts)) > 2 * ROAD_SP
    }

    /// The unit a piece was part of when the stage began (9.34).
    fn road_whole<'a>(&'a self, id: &'a PieceId) -> &'a PieceId {
        self.road_split.get(id).unwrap_or(id)
    }

    /// The hexside from `at` to `to` as a motorised piece of the stack
    /// takes it: without its road and track where the road is full (9.33).
    pub(crate) fn hexside_round<'a>(
        &self,
        data: &'a Data,
        pieces: &[PieceId],
        at: &HexId,
        to: &HexId,
    ) -> Option<Cow<'a, Hexside>> {
        let hs = self.hexside(data, at, to)?;
        if !(hs.road() || hs.track()) || !self.road_full(data, pieces, to) {
            return Some(hs);
        }
        let mut hs = hs.into_owned();
        hs.features.retain(|f| {
            !matches!(
                f,
                HexsideFeature::Road | HexsideFeature::Track | HexsideFeature::UnfinishedRoad
            )
        });
        Some(Cow::Owned(hs))
    }

    /// Notes for each piece that stepped from `at` to `to` whether it now
    /// stands on the road or track there: what came in without one does
    /// not count against the next (9.33).
    pub(crate) fn note_road(&mut self, data: &Data, pieces: &[PieceId], at: &HexId, to: &HexId) {
        if !self.road_limited() {
            return;
        }
        let on = |hs: Option<Cow<Hexside>>| hs.is_some_and(|hs| hs.road() || hs.track());
        let foot = on(self.hexside(data, at, to));
        let motorised = on(self.hexside_round(data, pieces, at, to));
        for id in pieces {
            let by_road = if self.mobility(data, &self.pieces[id]).motorised() {
                motorised
            } else {
                foot
            };
            self.pieces.get_mut(id).expect("checked").off_road = !by_road;
            if by_road && self.road_split.iter().any(|(part, whole)| part == id || whole == id) {
                self.road_parts.entry(to.clone()).or_default().insert(id.clone());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::piece::Location;
    use crate::reach::Purpose;
    use crate::state::Modules;
    use cna_data::cp::Cp;
    use cna_data::scenario::Side;
    use cna_rules::movement::Mobility;

    /// A vehicle of one point, and five one-point units of its side.
    fn column(abstract_supply: bool) -> (Data, GameState, PieceId, Vec<PieceId>, HexId, HexId) {
        let data = Data::load("operation-crusader").unwrap();
        let mut state = GameState::with_modules(&data, 1, Modules::ALL).unwrap();
        state.modules.abstract_supply = abstract_supply;
        state.combined = true;
        let ones: Vec<PieceId> = state
            .pieces
            .values()
            .filter(|p| {
                p.side == Side::Cw
                    && p.kind == crate::piece::PieceKind::Combat
                    && p.hex().is_some()
                    && p.attached_to.is_none()
                    && state.points_of(&data, p.hex().unwrap(), &[p]) == 1
            })
            .map(|p| p.id.clone())
            .collect();
        let mover = ones
            .iter()
            .find(|id| state.mobility(&data, &state.pieces[*id]) == Mobility::Vehicle)
            .expect("a vehicle of one point")
            .clone();
        let others: Vec<PieceId> = ones.into_iter().filter(|id| *id != mover).take(5).collect();
        assert_eq!(others.len(), 5);
        let (a, b) = data
            .map
            .hexes()
            .flat_map(|h| data.map.neighbours(&h.id).into_iter().map(|n| (h.id.clone(), n)))
            .find(|(a, b)| {
                data.map
                    .hexside(a, b)
                    .is_some_and(|hs| hs.features == [HexsideFeature::Road])
                    && data.map.hex(b).unwrap().terrain == cna_data::map::Terrain::Clear
                    && state.pieces_at(a).is_empty()
                    && state.pieces_at(b).is_empty()
            })
            .expect("a plain road hexside");
        state.pieces.get_mut(&mover).unwrap().location = Location::Hex(a.clone());
        (data, state, mover, others, a, b)
    }

    fn stand(state: &mut GameState, ids: &[PieceId], at: &HexId) {
        for id in ids {
            let p = state.pieces.get_mut(id).unwrap();
            p.location = Location::Hex(at.clone());
            p.parent = None;
        }
    }

    fn price(data: &Data, state: &GameState, id: &PieceId, a: &HexId, b: &HexId) -> Cp {
        let mover = state.mover(data, std::slice::from_ref(id), Purpose::Move);
        state.step_into(data, &mover, a, b, false).unwrap().0
    }

    #[test]
    fn a_vehicle_goes_round_a_full_road_9_33() {
        let (data, mut state, mover, others, a, b) = column(false);
        let free = price(&data, &state, &mover, &a, &b);
        stand(&mut state, &others[..4], &b);
        assert_eq!(price(&data, &state, &mover, &a, &b), free);
        stand(&mut state, &others, &b);
        assert!(price(&data, &state, &mover, &a, &b) > free);
        state.pieces.get_mut(&others[0]).unwrap().off_road = true;
        assert_eq!(price(&data, &state, &mover, &a, &b), free);
    }

    #[test]
    fn a_garrison_loses_its_home_exemption_on_departure_9_16() {
        let (data, mut state, mover, others, a, b) = column(false);
        state.pieces.get_mut(&mover).unwrap().garrison_of = Some(a.clone());
        assert_eq!(state.stacked(&data, &a), 0);
        stand(&mut state, &others[..4], &b);
        let free = price(&data, &state, &mover, &a, &b);
        stand(&mut state, &others, &b);
        assert!(price(&data, &state, &mover, &a, &b) > free);
        state.pieces.get_mut(&others[0]).unwrap().garrison_of = Some(b.clone());
        assert_eq!(price(&data, &state, &mover, &a, &b), free);
    }

    #[test]
    fn trucks_in_convoy_take_room_on_the_road_9_29() {
        let (data, mut state, mover, others, a, b) = column(false);
        let free = price(&data, &state, &mover, &a, &b);
        stand(&mut state, &others[..4], &b);
        state.support.convoys = vec![(Side::Axis, b.clone(), 30)];
        assert_eq!(price(&data, &state, &mover, &a, &b), free);
        state.support.convoys = vec![(Side::Cw, b.clone(), 1)];
        assert!(price(&data, &state, &mover, &a, &b) > free);
    }

    #[test]
    fn builders_take_no_room_on_the_road_24_12() {
        let (data, mut state, mover, others, a, b) = column(false);
        let free = price(&data, &state, &mover, &a, &b);
        stand(&mut state, &others, &b);
        assert!(price(&data, &state, &mover, &a, &b) > free);
        state.support.workers.insert(others[0].clone());
        assert_eq!(price(&data, &state, &mover, &a, &b), free);
    }

    #[test]
    fn a_unit_that_went_round_is_not_on_the_road_9_33() {
        let (data, mut state, mover, others, a, b) = column(false);
        let one = std::slice::from_ref(&mover);
        state.note_road(&data, one, &a, &b);
        assert!(!state.pieces[&mover].off_road);
        stand(&mut state, &others, &b);
        state.note_road(&data, one, &a, &b);
        assert!(state.pieces[&mover].off_road);
    }

    #[test]
    fn abstract_supply_ignores_the_road_limit_32_9() {
        let (data, mut state, mover, others, a, b) = column(true);
        let free = price(&data, &state, &mover, &a, &b);
        stand(&mut state, &others, &b);
        assert_eq!(price(&data, &state, &mover, &a, &b), free);
    }
}
