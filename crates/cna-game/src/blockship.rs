//! The *San Giorgio* (30.17, R-151): the half-sunk Italian cruiser in
//! Tobruk harbour, an immobile gun under the `fleet` module. It fires its
//! counter's 2 gun points, as actual points needing no ammunition, into an
//! adjacent hex once an OpStage until enemy engineers have removed it,
//! whoever holds the hex; nothing on land may attack it. The engineers
//! remove it by clearing the harbour (55.26, `cna-support`'s ports), which
//! arrives as the effect `wreck`. Its fire at ships (30.39) is in `coast`.

use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::{Location, Piece, PieceId, PieceKind};
use crate::state::GameState;
use cna_data::map::HexId;
use cna_data::oa::{Blockship, Nation};
use cna_data::scenario::Side;

/// The OA unit that is a blockship, with its values.
fn blockship_row(data: &Data) -> Option<(PieceId, &Blockship)> {
    data.oa
        .units()
        .find_map(|u| Some((PieceId::from(&u.id), u.blockship.as_ref()?)))
}

impl GameState {
    /// Places the *San Giorgio* in its hex when the fleet is in play and
    /// the scenario starts on Game-Turn 1 or 26: 60.7 and 61.6 print it in
    /// the harbour, the later scenarios do not.
    pub(crate) fn place_blockship(&mut self, data: &Data) -> anyhow::Result<()> {
        if !self.modules.fleet || !matches!(data.scenario.start.game_turn, 1 | 26) {
            return Ok(());
        }
        let Some((id, row)) = blockship_row(data) else {
            return Ok(());
        };
        let hex = HexId::parse(&row.hex)?;
        let mut p = crate::setup::supply_piece(
            Side::Axis,
            PieceKind::Blockship,
            id.clone(),
            Location::Hex(hex),
            None,
        );
        p.nation = Some(Nation::It);
        self.pieces.insert(id, p);
        Ok(())
    }

    /// The blockship's gun rating while it may still fire: once an
    /// OpStage (30.17, 30.24).
    pub(crate) fn blockship_ready(&self, data: &Data, ship: &Piece) -> Result<u32, Illegal> {
        let row = blockship_row(data).filter(|(id, _)| self.modules.fleet && *id == ship.id);
        let (Some((_, row)), Some(_)) = (row, ship.hex()) else {
            return Err(Illegal::new(
                "30.17",
                format!("{}: not a blockship in play", ship.id),
            ));
        };
        if self.blockship_fired {
            return Err(Illegal::new(
                "30.17",
                format!("{} has fired this OpStage: once a stage", ship.id),
            ));
        }
        Ok(row.gun_rating)
    }

    /// The actual barrage points the blockship fires at an enemy unit in
    /// `at` (R-151): its gun rating, into an adjacent hex.
    pub(crate) fn blockship_points(
        &self,
        data: &Data,
        ship: &Piece,
        at: &HexId,
    ) -> Result<u32, Illegal> {
        let points = self.blockship_ready(data, ship)?;
        let from = ship.hex().expect("in play");
        if !data.map.adjacent(from, at) {
            return Err(Illegal::new(
                "30.17",
                format!("{at} is not adjacent to {} at {from}", ship.id),
            ));
        }
        Ok(points)
    }

    /// Whether the blockship may fire at an enemy unit now: opens a
    /// barrage step with no land fire in it, reading only what both sides
    /// see (3.61).
    pub(crate) fn blockship_may_fire(&self, data: &Data) -> bool {
        self.pieces
            .values()
            .filter(|p| p.kind == PieceKind::Blockship)
            .any(|ship| {
                self.pieces.values().any(|t| {
                    t.side != ship.side
                        && matches!(t.kind, PieceKind::Combat | PieceKind::Hq)
                        && t.hex()
                            .is_some_and(|at| self.blockship_points(data, ship, at).is_ok())
                })
            })
    }

    /// The Commonwealth's engineers have cleared the harbour (30.17, 55.26).
    pub(crate) fn remove_blockship(&mut self, id: &PieceId, events: &mut Vec<Event>) {
        self.pieces.get_mut(id).expect("a piece").location = Location::Eliminated;
        events.push(Event::Eliminated { piece: id.clone() });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::combat::segment::test_support::at_sollum;
    use crate::movement::test_support::{hex, pid};
    use crate::order::{Fire, Order};
    use crate::raiders::tests::graziani;
    use crate::state::Modules;

    const WRECK: &str = "unit:it:the-san-giorgio";
    const TARGET: &str = "unit:cw:1-krrc";

    fn fleet_on() -> Modules {
        Modules {
            fleet: true,
            ..Modules::default()
        }
    }

    #[test]
    fn the_wreck_lies_in_tobruk_in_the_scenarios_that_print_it_60_7_61_6() {
        let data = graziani();
        let state = GameState::with_modules(&data, 7, fleet_on()).unwrap();
        let p = &state.pieces[&pid(WRECK)];
        assert_eq!(p.kind, PieceKind::Blockship);
        assert_eq!(p.side, Side::Axis);
        assert_eq!(p.nation, Some(Nation::It));
        assert_eq!(p.location, Location::Hex(hex("C4807")));
        assert!(!p.kind.holds_ground(), "no ZOC, no stacking, never blocks");
        assert!(p.equivalent.is_none() && p.toe == 0);

        let off = GameState::with_modules(&data, 7, Modules::default()).unwrap();
        assert!(!off.pieces.contains_key(&pid(WRECK)), "fleet off: no wreck");

        // 61.6 still prints it in Tobruk; Crusader's set-up does not.
        for (name, there) in [("rommels-arrival", true), ("operation-crusader", false)] {
            let later = crate::data::Data::load(name).unwrap();
            let state = GameState::with_modules(&later, 7, fleet_on()).unwrap();
            assert_eq!(state.pieces.contains_key(&pid(WRECK)), there, "{name}");
        }
    }

    /// Sollum's combat with the wreck moved into C4020, the 1st Libyan
    /// Division's hex beside the Commonwealth stack at C4021, the gun
    /// positions answered and the barrage step open. The Commonwealth
    /// (phasing) has plotted nothing.
    fn at_barrage(data: &Data) -> GameState {
        let mut state = at_sollum(data);
        state.modules.fleet = true;
        state.place_blockship(data).unwrap();
        state.pieces.get_mut(&pid(WRECK)).unwrap().location = Location::Hex(hex("C4020"));
        for side in [Side::Cw, Side::Axis] {
            state
                .apply(data, side, Order::GunPositions { forward: vec![] })
                .unwrap();
        }
        assert_eq!(state.clock.segment, Some(crate::clock::Segment::Barrage));
        state
            .apply(data, Side::Cw, Order::Barrage { fires: vec![] })
            .unwrap();
        state
    }

    fn fire(points: u32) -> Order {
        Order::Barrage {
            fires: vec![Fire {
                piece: pid(WRECK),
                points,
                target: pid(TARGET),
            }],
        }
    }

    #[test]
    fn the_wreck_barrages_an_adjacent_hex_with_its_two_gun_points_r151() {
        let data = graziani();
        let mut state = at_barrage(&data);
        let options = state.sealed_options(&data, Side::Axis).unwrap();
        let crate::combat::options::SealedOptions::Barrage { firers } = options else {
            panic!("a barrage step");
        };
        let wreck = firers
            .iter()
            .find(|f| f.piece == pid(WRECK))
            .expect("offered");
        assert_eq!(wreck.ship_points.get(&pid(TARGET)), Some(&2));
        assert_eq!(wreck.ammo, 0);

        let err = state.clone().apply(&data, Side::Axis, fire(3)).unwrap_err();
        assert_eq!(err.case, "30.2x");
        let events = state.apply(&data, Side::Axis, fire(2)).unwrap();
        let points = events.iter().find_map(|e| match e {
            Event::Barrage { firers, points, .. } if firers == &vec![pid(WRECK)] => Some(*points),
            _ => None,
        });
        assert_eq!(points, Some(2), "{events:?}");
        assert!(state.blockship_fired, "once an OpStage");
        let at = hex("C4021");
        let wreck = state.pieces[&pid(WRECK)].clone();
        assert_eq!(
            state.blockship_points(&data, &wreck, &at).unwrap_err().case,
            "30.17"
        );
    }

    #[test]
    fn the_wreck_fires_whoever_holds_its_hex_until_it_is_removed_30_17() {
        let data = graziani();
        let mut state = at_barrage(&data);
        for p in state.pieces.values_mut() {
            if p.side == Side::Axis
                && p.hex() == Some(&hex("C4020"))
                && p.kind != PieceKind::Blockship
            {
                p.location = Location::Eliminated;
            }
        }
        assert!(state.blockship_may_fire(&data));
        let mut fired = state.clone();
        fired.apply(&data, Side::Axis, fire(2)).unwrap();
        assert!(fired.blockship_fired);
        state.remove_blockship(&pid(WRECK), &mut Vec::new());
        assert!(!state.blockship_may_fire(&data));
    }

    #[test]
    fn the_wreck_fires_only_into_an_adjacent_hex_r151() {
        let data = graziani();
        let state = at_barrage(&data);
        let wreck = state.pieces[&pid(WRECK)].clone();
        let far = hex("C4807");
        assert!(!data.map.adjacent(&hex("C4020"), &far));
        assert_eq!(
            state
                .blockship_points(&data, &wreck, &far)
                .unwrap_err()
                .case,
            "30.17"
        );
        let own = hex("C4020");
        assert!(state.blockship_points(&data, &wreck, &own).is_err());
    }

    #[test]
    fn land_fire_may_not_target_the_wreck_nor_assault_it_alone_r151() {
        let data = graziani();
        let mut state = at_sollum(&data);
        state.modules.fleet = true;
        state.place_blockship(&data).unwrap();
        // The wreck alone in a hex beside the Commonwealth stack.
        let beside = data
            .map
            .neighbours(&hex("C4021"))
            .into_iter()
            .find(|n| *n != hex("C4020") && state.pieces_at(n).is_empty())
            .unwrap();
        state.pieces.get_mut(&pid(WRECK)).unwrap().location = Location::Hex(beside.clone());
        let gun = state.pieces[&pid("unit:cw:4-rha")].clone();
        let err = state
            .barrage_target(&data, Side::Cw, &gun, &pid(WRECK))
            .unwrap_err();
        assert_eq!(err.case, "12.2x");
        let err = state
            .assault_target(&data, &gun, &hex("C4021"), &beside)
            .unwrap_err();
        assert_eq!(
            err.case, "15.0",
            "a hex holding only the wreck is not enemy-held"
        );
    }

    #[test]
    fn with_the_fleet_off_the_state_serialises_as_before() {
        let data = graziani();
        let state = GameState::new(&data, 7).unwrap();
        let json = serde_json::to_string(&state).unwrap();
        assert!(!json.contains("blockship") && !json.contains("san-giorgio"));
    }
}
