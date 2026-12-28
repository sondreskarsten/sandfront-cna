//! Voluntary surrender (17.5 to 17.56): the owner gives up everything it has
//! in a hex to an enemy combat unit next to it, and may first try to destroy
//! the guns, vehicles and trucks.

use crate::clock::{Phase, Segment};
use crate::data::Data;
use crate::event::Event;
use crate::event::Illegal;
use crate::piece::{PieceId, PieceKind};
use crate::state::GameState;
use cna_data::cp::Cp;
use cna_data::map::HexId;
use cna_data::scenario::Side;
use std::collections::BTreeMap;

/// What the enemy unit pays to accept a surrender (17.54).
const ACCEPTING: Cp = Cp::whole(2);

/// The points a die destroys before a surrender, `each` tenths for every
/// pip over one, rounded down (17.56).
fn wrecked(points: u32, die: u8, each: u32) -> u32 {
    points * u32::from(die - 1) * each / 10
}

impl GameState {
    /// `side`'s pieces in `hex` that surrender together (17.52).
    fn surrendering(&self, side: Side, hex: &HexId) -> Vec<PieceId> {
        self.pieces
            .values()
            .filter(|p| p.side == side && p.hex() == Some(hex) && p.kind.holds_ground())
            .map(|p| p.id.clone())
            .collect()
    }

    /// The enemy combat unit in `to` that can pay for the surrender of
    /// `player`'s units (17.53, 17.54).
    fn takes_surrender(&self, player: Side, to: &HexId) -> Option<PieceId> {
        self.pieces
            .values()
            .filter(|p| p.side != player && p.hex() == Some(to) && self.is_combatant(p))
            .filter(|p| !p.cohesion.collapsed(&self.ruleset) && self.cpa(p).is_some())
            .find(|p| {
                self.spending_cap(&p.id)
                    .is_none_or(|(cap, ..)| p.cp_spent + ACCEPTING <= cap)
            })
            .map(|p| p.id.clone())
    }

    /// The pieces `player` would surrender from `hex` into `to`, and the unit
    /// that accepts them.
    fn surrender_terms(
        &self,
        data: &Data,
        player: Side,
        hex: &HexId,
        to: &HexId,
    ) -> Result<(Vec<PieceId>, PieceId), Illegal> {
        if self.clock.phase == Phase::MovementCombat
            && self
                .clock
                .segment
                .is_some_and(|s| (Segment::Barrage..=Segment::CloseAssault).contains(&s))
        {
            return Err(Illegal::new(
                "17.52",
                "no unit surrenders voluntarily between barrage and close assault",
            ));
        }
        let gone = self.surrendering(player, hex);
        if !gone
            .iter()
            .any(|id| matches!(self.pieces[id].kind, PieceKind::Combat | PieceKind::Hq))
        {
            return Err(Illegal::new(
                "17.52",
                format!("{player} has no unit in {hex} to surrender"),
            ));
        }
        if !data.map.adjacent(hex, to) {
            return Err(Illegal::new("17.52", format!("{to} is not next to {hex}")));
        }
        let none = Default::default();
        if let Some(id) = gone.iter().find(|id| {
            let way = self.mobility(data, &self.pieces[*id]);
            self.trace_step(data, way, &none, hex, to).is_none()
        }) {
            return Err(Illegal::new(
                "17.52",
                format!("{id} could not move from {hex} into {to}"),
            ));
        }
        let by = self.takes_surrender(player, to).ok_or_else(|| {
            Illegal::new(
                "17.54",
                format!("no enemy combat unit in {to} can spend 2 CP on the surrender"),
            )
        })?;
        Ok((gone, by))
    }

    /// `Order::Surrender`.
    pub(crate) fn surrender_hex(
        &mut self,
        data: &Data,
        player: Side,
        hex: &HexId,
        to: &HexId,
        destroy: bool,
    ) -> Result<Vec<Event>, Illegal> {
        let (gone, by) = self.surrender_terms(data, player, hex, to)?;
        let captor = player.other();
        let mut events = Vec::new();
        self.charge(&by, ACCEPTING, self.phasing() == Some(player), &mut events);
        let (units, rest): (Vec<PieceId>, Vec<PieceId>) = gone
            .into_iter()
            .partition(|id| matches!(self.pieces[id].kind, PieceKind::Combat | PieceKind::Hq));
        let dice = destroy.then(|| (self.rng.d6(), self.rng.d6()));
        let mut destroyed = 0;
        let at = events.len();
        if let Some((guns, trucks)) = dice {
            let arms: Vec<(PieceId, u32)> = units
                .iter()
                .filter(|id| self.spoil_of(data, &self.pieces[*id]).is_some())
                .map(|id| (id.clone(), self.pieces[id].toe))
                .collect();
            destroyed = wrecked(arms.iter().map(|a| a.1).sum(), guns, 1);
            let mut left = destroyed;
            for (id, toe) in arms {
                left -= self.take_loss(&id, left.min(toe), &mut events);
            }
            if !self.combined {
                // §17.56: aggregate once, without counting released points again.
                let riding: u32 = units.iter().map(|id| {
                    self.pieces[id].motorised + self.attached_points(id)
                }).sum();
                let mut left = wrecked(riding, trucks, 2);
                for id in &units {
                    let p = self.pieces.get_mut(id).expect("listed");
                    let n = left.min(p.motorised);
                    p.motorised -= n;
                    left -= n;
                    left -= self.destroy_attached(id, left);
                }
            }
        }
        events.insert(
            at,
            Event::SurrenderAccepted {
                side: player,
                hex: hex.clone(),
                to: to.clone(),
                by,
                guns: dice.map(|d| d.0),
                trucks: dice.map(|d| d.1),
                destroyed,
            },
        );
        let prisoners = self.prisoner_points(data, &units);
        let spoils = self.spoils(data, &units);
        self.capture_motorised(&units, captor, to, &mut events);
        for id in &units {
            self.surrender(id, &mut events);
        }
        events.push(Event::Surrendered { pieces: units });
        for id in rest {
            self.capture(&id, captor, hex, &mut events);
        }
        self.capture_prisoners(data, captor, to, prisoners, &mut events);
        self.capture_spoils(captor, to, spoils, &mut events);
        self.release_contact_around(data, hex, player);
        Ok(events)
    }

    /// Motorisation points are captured with their unit (32.56). In the
    /// combined game the trucks stand in the supply records.
    pub(crate) fn capture_motorised(
        &mut self,
        units: &[PieceId],
        captor: Side,
        hex: &HexId,
        events: &mut Vec<Event>,
    ) {
        if self.combined || !self.modules.abstract_supply {
            return;
        }
        let mut points = 0;
        for id in units {
            let p = self.pieces.get_mut(id).expect("listed");
            points += std::mem::take(&mut p.motorised);
            points += self.take_attached_points(id);
        }
        if points == 0 {
            return;
        }
        *self
            .motorisation
            .entry(captor)
            .or_default()
            .entry(hex.to_string())
            .or_default() += points;
        events.push(Event::EquipmentCaptured {
            side: captor,
            hex: hex.clone(),
            weapon: "motorisation".into(),
            points,
        });
    }

    /// The hexes `player` may surrender now, each with the hexes whose enemy
    /// would accept (17.5).
    pub fn surrender_options(&self, data: &Data, player: Side) -> BTreeMap<HexId, Vec<HexId>> {
        if self.to_act() != Some(player) || self.pending_refusal().is_some() {
            return BTreeMap::new();
        }
        let held: std::collections::BTreeSet<&HexId> = self
            .pieces
            .values()
            .filter(|p| p.side == player && matches!(p.kind, PieceKind::Combat | PieceKind::Hq))
            .filter_map(|p| p.hex())
            .collect();
        held.into_iter()
            .map(|hex| {
                let open = data
                    .map
                    .neighbours(hex)
                    .iter()
                    .filter(|to| self.surrender_terms(data, player, hex, to).is_ok())
                    .cloned()
                    .collect::<Vec<HexId>>();
                (hex.clone(), open)
            })
            .filter(|(_, open)| !open.is_empty())
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::movement::test_support::{hex, moving, pid};
    use crate::order::Order;
    use crate::piece::Location;

    const TANKS: &str = "unit:it:iim-tank-bn";
    const RIFLES: &str = "unit:cw:1-krrc";

    /// The Italian tank battalion alone next to the 1st KRRC, with the
    /// Axis to act, and the hexes of both.
    fn parley(data: &Data) -> (GameState, HexId, HexId) {
        let mut state = moving(data, 3, Side::Axis);
        state.modules.captured_equipment = true;
        let to = state.pieces[&pid(RIFLES)].hex().unwrap().clone();
        let spot = data
            .map
            .neighbours(&to)
            .into_iter()
            .find(|h| {
                state.holder(h).is_none()
                    && state
                        .trace_step(data, cna_rules::movement::Mobility::Vehicle, &Default::default(), h, &to)
                        .is_some()
            })
            .unwrap();
        state.pieces.get_mut(&pid(TANKS)).unwrap().location = Location::Hex(spot.clone());
        (state, spot, to)
    }

    fn surrender(hex: &HexId, to: &HexId, destroy: bool) -> Order {
        Order::Surrender {
            hex: hex.clone(),
            to: to.clone(),
            destroy,
        }
    }

    #[test]
    fn a_hex_surrenders_to_a_unit_that_spends_two_cp_17_54() {
        let data = Data::load("grazianis-offensive").unwrap();
        let (mut state, from, to) = parley(&data);
        let tanks = state.pieces[&pid(TANKS)].toe;
        assert!(state.surrender_options(&data, Side::Axis)[&from].contains(&to));
        let events = state
            .apply(&data, Side::Axis, surrender(&from, &to, false))
            .unwrap();
        let by = events
            .iter()
            .find_map(|e| match e {
                Event::SurrenderAccepted { by, destroyed: 0, guns: None, .. } => Some(by.clone()),
                _ => None,
            })
            .unwrap();
        assert_eq!(state.pieces[&by].cp_spent, Cp::whole(2));
        assert_eq!(state.pieces[&by].cp_enemy_half, Cp::whole(2));
        assert_eq!(state.pieces[&pid(TANKS)].location, Location::Eliminated);
        assert!(events.iter().any(|e| matches!(e, Event::EquipmentCaptured { side: Side::Cw, points, .. } if *points == tanks)));
    }

    #[test]
    fn dice_destroy_guns_and_vehicles_before_a_surrender_17_56() {
        assert_eq!([1, 2, 6].map(|d| wrecked(15, d, 1)), [0, 1, 7]);
        assert_eq!([1, 2, 6].map(|d| wrecked(7, d, 2)), [0, 1, 7]);
        let data = Data::load("grazianis-offensive").unwrap();
        let (mut state, from, to) = parley(&data);
        let tanks = state.pieces[&pid(TANKS)].toe;
        let events = state
            .apply(&data, Side::Axis, surrender(&from, &to, true))
            .unwrap();
        let (guns, destroyed) = events
            .iter()
            .find_map(|e| match e {
                Event::SurrenderAccepted { guns: Some(d), trucks: Some(_), destroyed, .. } => Some((*d, *destroyed)),
                _ => None,
            })
            .unwrap();
        assert_eq!(destroyed, wrecked(tanks, guns, 1));
        let taken: u32 = events
            .iter()
            .map(|e| match e {
                Event::EquipmentCaptured { weapon, points, .. } if weapon == "captured tank" => *points,
                _ => 0,
            })
            .sum();
        assert_eq!(taken, tanks - destroyed);
    }

    #[test]
    fn no_surrender_in_combat_nor_to_a_unit_without_cp_nor_far_away_17_52() {
        let data = Data::load("grazianis-offensive").unwrap();
        let (state, from, to) = parley(&data);
        for segment in [Segment::Barrage, Segment::CloseAssault] {
            let mut busy = state.clone();
            busy.clock.segment = Some(segment);
            assert_eq!(busy.surrender_terms(&data, Side::Axis, &from, &to).unwrap_err().case, "17.52");
        }
        let mut tired = state.clone();
        for p in tired.pieces.values_mut().filter(|p| p.side == Side::Cw) {
            p.cohesion.level = -26;
        }
        assert_eq!(tired.surrender_terms(&data, Side::Axis, &from, &to).unwrap_err().case, "17.54");
        assert_eq!(state.surrender_terms(&data, Side::Axis, &from, &hex("E3613")).unwrap_err().case, "17.52");
    }

    #[test]
    fn first_line_transport_shares_the_surrender_roll_with_riders() {
        let data = Data::load("grazianis-offensive").unwrap();
        for destroy in [true, false] {
            let (mut s, from, to) = parley(&data);
            s.modules.abstract_supply = true;
            s.modules.attached_trucks = true;
            let hq = pid("unit:it:1st-ccnn-div-hq");
            s.pieces.get_mut(&hq).unwrap().location = Location::Hex(from.clone());
            s.pieces.get_mut(&pid(TANKS)).unwrap().motorised = 3;
            s.attached_trucks.entry(Side::Axis).or_default().insert(
                hq.clone(), cna_data::scenario::Trucks { light: 10, medium: 2, heavy: 5 });
            let pool = |s: &GameState| s.motorisation.get(&Side::Cw)
                .and_then(|m| m.get(to.as_str())).copied().unwrap_or(0);
            let before = pool(&s);
            let events = s.apply(&data, Side::Axis, surrender(&from, &to, destroy)).unwrap();
            let die = events.iter().find_map(|e| match e {
                Event::SurrenderAccepted { trucks, .. } => *trucks,
                _ => None,
            });
            assert_eq!(die.is_some(), destroy);
            assert_eq!(pool(&s), before + 10 - die.map_or(0, |d| wrecked(10, d, 2)));
            assert_eq!(s.attached_points(&hq), 0);
            assert_eq!(s.pieces[&pid(TANKS)].motorised, 0);
        }
    }

    #[test]
    fn motorisation_points_are_captured_with_their_unit_32_56() {
        let data = Data::load("grazianis-offensive").unwrap();
        let (mut state, from, to) = parley(&data);
        state.modules.abstract_supply = true;
        state.pieces.get_mut(&pid(TANKS)).unwrap().motorised = 3;
        let before = state.motorisation.get(&Side::Cw).and_then(|m| m.get(to.as_str())).copied().unwrap_or(0);
        state.apply(&data, Side::Axis, surrender(&from, &to, false)).unwrap();
        assert_eq!(state.motorisation[&Side::Cw][to.as_str()], before + 3);
    }
}
