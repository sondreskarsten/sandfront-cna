//! Fire at ships from the shore (30.35, 30.39): guns with a vulnerability
//! of 6 or more, and emplaced guns, at an enemy ship in their own hex, and
//! the *San Giorgio* at one in its hex or across a sea hexside. The points
//! are read as bomb points on the Air Bombardment Table (41.5). A gun that
//! fires at a ship fires at nothing on land that OpStage.

use crate::combat::strength::Kind;
use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::fleet::ship_row;
use crate::order::Fire;
use crate::piece::{Location, Piece, PieceId, PieceKind};
use crate::state::GameState;
use cna_data::map::{HexId, Map, Terrain};
use cna_data::scenario::Side;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

/// The least vulnerability a gun that is not emplaced needs (30.35).
const HEAVY: u32 = 6;

/// This OpStage's fire by the units that may fire at ships: which fired at
/// a ship, and which at the land. Kept only with the fleet in play.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct CoastFire {
    #[serde(default, skip_serializing_if = "BTreeSet::is_empty")]
    pub at_ships: BTreeSet<PieceId>,
    #[serde(default, skip_serializing_if = "BTreeSet::is_empty")]
    pub at_land: BTreeSet<PieceId>,
}

impl CoastFire {
    pub(crate) fn is_empty(&self) -> bool {
        self.at_ships.is_empty() && self.at_land.is_empty()
    }
}

/// Whether the hexside between two adjacent hexes touches the sea: one of
/// them is a sea hex, or a sea hex borders both.
fn sea_between(map: &Map, a: &HexId, b: &HexId) -> bool {
    let sea = |h: &HexId| map.hex(h).is_some_and(|x| x.terrain == Terrain::Sea);
    sea(a)
        || sea(b)
        || map
            .neighbours(a)
            .iter()
            .any(|n| sea(n) && map.adjacent(n, b))
}

impl GameState {
    pub(crate) fn is_ship(&self, id: &PieceId) -> bool {
        self.pieces
            .get(id)
            .is_some_and(|p| p.kind == PieceKind::Ship)
    }

    /// Whether every barrage point of `p` may be fired at a ship (30.35).
    fn coastal_gun(&self, data: &Data, p: &Piece) -> bool {
        matches!(p.kind, PieceKind::Combat | PieceKind::Hq)
            && (emplaced(p)
                || self
                    .parts(data, p)
                    .iter()
                    .filter(|part| part.barrage.is_some() && part.points > 0)
                    .all(|part| part.vulnerability >= HEAVY))
    }

    /// Whether `firer` may fire at the ship `target` (30.35).
    pub(crate) fn coastal_target(
        &self,
        data: &Data,
        player: Side,
        firer: &Piece,
        target: &PieceId,
    ) -> Result<(), Illegal> {
        let ship = &self.pieces[target];
        if ship.side == player || !self.fleet.contains_key(target) {
            return Err(Illegal::new(
                "30.35",
                format!("{target} is not an enemy ship in play"),
            ));
        }
        if ship.hex().is_none() || ship.hex() != firer.hex() {
            return Err(Illegal::new(
                "30.35",
                format!("{target} is not in {}'s hex", firer.id),
            ));
        }
        if !self.coastal_gun(data, firer) {
            return Err(Illegal::new(
                "30.35",
                format!(
                    "{} has guns neither emplaced nor of vulnerability {HEAVY} or more",
                    firer.id
                ),
            ));
        }
        if self.coast_fire.at_ships.contains(&firer.id)
            || self.coast_fire.at_land.contains(&firer.id)
        {
            return Err(Illegal::new(
                "30.35",
                format!("{} has fired this OpStage", firer.id),
            ));
        }
        Ok(())
    }

    /// The bomb points the *San Giorgio* fires at the ship `target`
    /// (30.17, 30.39): its gun rating, in its hex or across a sea hexside.
    pub(crate) fn blockship_sea_points(
        &self,
        data: &Data,
        wreck: &Piece,
        target: &PieceId,
    ) -> Result<u32, Illegal> {
        let points = self.blockship_ready(data, wreck)?;
        let ship = &self.pieces[target];
        if ship.side == wreck.side || !self.fleet.contains_key(target) {
            return Err(Illegal::new(
                "30.39",
                format!("{target} is not an enemy ship in play"),
            ));
        }
        let from = wreck.hex().expect("in play");
        let reached = ship.hex().is_some_and(|at| {
            at == from || (data.map.adjacent(from, at) && sea_between(&data.map, from, at))
        });
        if !reached {
            return Err(Illegal::new(
                "30.17",
                format!(
                    "{target} is neither in {from} nor across a sea hexside of it from {}",
                    wreck.id
                ),
            ));
        }
        Ok(points)
    }

    /// The enemy ships `firer` may fire at now.
    pub(crate) fn coastal_targets(&self, data: &Data, player: Side, firer: &Piece) -> Vec<PieceId> {
        self.fleet
            .keys()
            .filter(|id| self.coastal_target(data, player, firer, id).is_ok())
            .cloned()
            .collect()
    }

    /// Whether fire from the shore opens a barrage step: an enemy ship by
    /// the *San Giorgio* or in a hex with a land unit, read from what both
    /// sides see (3.61).
    pub(crate) fn coast_may_fire(&self, data: &Data) -> bool {
        self.fleet.keys().any(|id| {
            let Some(at) = self.pieces[id].hex() else {
                return false;
            };
            self.pieces.values().any(|p| {
                p.side != self.pieces[id].side
                    && match p.kind {
                        PieceKind::Blockship => self.blockship_sea_points(data, p, id).is_ok(),
                        PieceKind::Combat | PieceKind::Hq => p.hex() == Some(at),
                        _ => false,
                    }
            })
        })
    }

    /// 30.35: a gun fires at one ship, or at the land, never both in an
    /// OpStage.
    pub(crate) fn check_coast_fire(&self, fires: &[Fire]) -> Result<(), Illegal> {
        for f in fires {
            if self.pieces[&f.piece].kind.is_vessel() {
                continue;
            }
            let at_ship = self.is_ship(&f.target);
            if !at_ship && self.coast_fire.at_ships.contains(&f.piece) {
                return Err(Illegal::new(
                    "30.35",
                    format!("{} fired at a ship this OpStage", f.piece),
                ));
            }
            if at_ship
                && fires
                    .iter()
                    .any(|o| o.piece == f.piece && o.target != f.target)
            {
                return Err(Illegal::new(
                    "30.35",
                    format!("{} fires at one ship and nothing else", f.piece),
                ));
            }
        }
        Ok(())
    }

    /// Notes who fired at what, for the rest of the OpStage (30.35).
    pub(crate) fn note_coast_fire(&mut self, fires: &[Fire]) {
        if !self.modules.fleet {
            return;
        }
        for f in fires {
            if self.pieces[&f.piece].kind.is_vessel() {
                continue;
            }
            if self.is_ship(&f.target) {
                self.coast_fire.at_ships.insert(f.piece.clone());
            } else {
                self.coast_fire.at_land.insert(f.piece.clone());
            }
        }
    }

    /// Rolls the fire at each ship among `fires` (30.35, 30.39), the guns
    /// against a ship pooled and the *San Giorgio* on its own, and gives
    /// the gun points each ship loses.
    pub(crate) fn fire_at_ships(
        &mut self,
        data: &Data,
        side: Side,
        fires: &[Fire],
        events: &mut Vec<Event>,
    ) -> Vec<(PieceId, u32)> {
        // Twice the points, so that the halves add up before rounding.
        let mut pools: BTreeMap<(PieceId, bool), (Vec<PieceId>, u32)> = BTreeMap::new();
        for f in fires.iter().filter(|f| self.is_ship(&f.target)) {
            let p = &self.pieces[&f.piece];
            let wreck = p.kind == PieceKind::Blockship;
            let doubled = if wreck {
                2 * f.points
            } else {
                let raw = self.raw_points(data, p, Kind::Barrage, f.points);
                if emplaced(p) { 2 * raw } else { raw }
            };
            let pool = pools.entry((f.target.clone(), wreck)).or_default();
            pool.0.push(f.piece.clone());
            pool.1 += doubled;
        }
        let mut hits = Vec::new();
        for ((target, _), (firers, doubled)) in pools {
            let points = doubled.div_ceil(2);
            let reading = self.rng.two_dice_sequential();
            events.push(Event::DieRolled {
                purpose: format!("fire at {target}"),
                value: reading,
            });
            let damage = data
                .fleet_bombardment
                .percent(points, reading)
                .unwrap_or(0);
            hits.push((target.clone(), damage));
            events.push(Event::ShipShelled {
                side,
                firers,
                target,
                points,
                reading,
                damage,
            });
        }
        hits
    }

    /// `amount` gun points off a ship (30.3x); one left with none is sunk.
    /// Whether it sank.
    pub(crate) fn damage_ship(&mut self, data: &Data, id: &PieceId, amount: u32) -> bool {
        let (Some(row), Some(record)) = (ship_row(data, id), self.fleet.get_mut(id)) else {
            return false;
        };
        record.damage = record.damage.saturating_add(amount).min(row.gun_rating);
        record.crippled |= crate::fleet::below_half(row, record.damage);
        if record.damage < row.gun_rating {
            return false;
        }
        self.fleet.remove(id);
        self.pieces.get_mut(id).expect("a ship's piece").location = Location::Eliminated;
        // Commandos aboard are lost with it (addendum to 30.36).
        for unit in self.commandos_aboard(id) {
            self.theatre.aboard.remove(&unit);
            self.pieces.get_mut(&unit).expect("a commando unit").location = Location::Eliminated;
        }
        true
    }
}

/// An emplaced gun: a printed CPA of 0 (30.35).
fn emplaced(p: &Piece) -> bool {
    p.cpa.as_ref().and_then(|c| c.value) == Some(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::combat::options::{Firer, SealedOptions};
    use crate::combat::segment::test_support::at_sollum;
    use crate::fleet::ship_id;
    use crate::movement::test_support::{hex, pid};
    use crate::order::Order;
    use crate::raiders::tests::graziani;

    const GUNS: &str = "unit:it:viii-libyan-bn";
    const WRECK: &str = "unit:it:the-san-giorgio";
    const TARGET: &str = "unit:cw:1-krrc";

    /// Sollum with the fleet in play, the Axis unit armed with `weapon`,
    /// and *Valiant* in `at`, at the Axis's barrage.
    fn at_barrage(data: &Data, weapon: &str, at: &str) -> GameState {
        let mut state = at_sollum(data);
        state.modules.fleet = true;
        state.place_blockship(data).unwrap();
        state.pieces.get_mut(&pid(WRECK)).unwrap().location = Location::Hex(hex("C4020"));
        let guns = state.pieces.get_mut(&pid(GUNS)).unwrap();
        guns.toe = 4;
        guns.weapons = vec![cna_data::oa::ToeEntry {
            points: 4,
            weapon: weapon.into(),
        }];
        let mut ship = crate::setup::supply_piece(
            Side::Cw,
            PieceKind::Ship,
            ship_id("valiant"),
            Location::Hex(hex(at)),
            None,
        );
        ship.nation = Some(cna_data::oa::Nation::Cw);
        state.fleet.insert(ship.id.clone(), Default::default());
        state.pieces.insert(ship.id.clone(), ship);
        for side in [Side::Cw, Side::Axis] {
            state
                .apply(data, side, Order::GunPositions { forward: vec![] })
                .unwrap();
        }
        state
            .apply(data, Side::Cw, Order::Barrage { fires: vec![] })
            .unwrap();
        state
    }

    fn fire(piece: &str, points: u32, target: PieceId) -> Fire {
        Fire {
            piece: pid(piece),
            points,
            target,
        }
    }

    fn firer(state: &GameState, data: &Data, id: &str) -> Option<Firer> {
        let SealedOptions::Barrage { firers } = state.sealed_options(data, Side::Axis).unwrap()
        else {
            panic!("a barrage step");
        };
        firers.into_iter().find(|f| f.piece == pid(id))
    }

    #[test]
    fn a_heavy_gun_shells_a_ship_in_its_hex_at_half_its_points_30_35() {
        let data = graziani();
        let mut state = at_barrage(&data, "105/28 Gun", "C4020");
        let ship = ship_id("valiant");
        assert!(
            firer(&state, &data, GUNS)
                .unwrap()
                .targets
                .contains(&ship)
        );
        let both = vec![fire(GUNS, 2, ship.clone()), fire(GUNS, 2, pid(TARGET))];
        let err = state
            .clone()
            .apply(&data, Side::Axis, Order::Barrage { fires: both })
            .unwrap_err();
        assert_eq!(err.case, "30.35");
        let events = state
            .apply(
                &data,
                Side::Axis,
                Order::Barrage {
                    fires: vec![fire(GUNS, 4, ship.clone())],
                },
            )
            .unwrap();
        let (points, reading, damage) = events
            .iter()
            .find_map(|e| match e {
                Event::ShipShelled {
                    points,
                    reading,
                    damage,
                    ..
                } => Some((*points, *reading, *damage)),
                _ => None,
            })
            .expect("shelled");
        assert_eq!(points, 18, "4 points of 9, halved");
        assert_eq!(
            damage,
            data.fleet_bombardment.percent(18, reading).unwrap_or(0)
        );
        assert_eq!(state.fleet[&ship].damage, damage);
        assert!(state.coast_fire.at_ships.contains(&pid(GUNS)));
        let refused = [fire(GUNS, 4, pid(TARGET))];
        assert_eq!(state.check_coast_fire(&refused).unwrap_err().case, "30.35");
        let guns = state.pieces[&pid(GUNS)].clone();
        assert!(state.coastal_targets(&data, Side::Axis, &guns).is_empty());
    }

    #[test]
    fn an_emplaced_gun_is_not_halved_30_35() {
        let data = graziani();
        let mut state = at_barrage(&data, "75/27 Gun", "C4020");
        let guns = state.pieces.get_mut(&pid(GUNS)).unwrap();
        guns.cpa = Some(cna_data::characteristics::Rating {
            value: Some(0),
            mark: None,
            raw: "0".into(),
        });
        let mut events = Vec::new();
        let plot = [fire(GUNS, 4, ship_id("valiant"))];
        state.check_barrage(&data, Side::Axis, &plot).unwrap();
        state.fire_at_ships(&data, Side::Axis, &plot, &mut events);
        assert!(
            events
                .iter()
                .any(|e| matches!(e, Event::ShipShelled { points: 24, .. }))
        );
    }

    #[test]
    fn a_light_gun_or_one_in_another_hex_fires_at_no_ship_30_35() {
        let data = graziani();
        for (weapon, at) in [
            ("75/27 Gun", "C4020"),
            ("105/28 Gun", "C4120"),
        ] {
            let mut state = at_barrage(&data, weapon, at);
            let err = state
                .apply(
                    &data,
                    Side::Axis,
                    Order::Barrage {
                        fires: vec![fire(GUNS, 4, ship_id("valiant"))],
                    },
                )
                .unwrap_err();
            assert_eq!(err.case, "30.35", "{weapon} {at}");
        }
    }

    #[test]
    fn the_wreck_shells_a_ship_with_its_gun_rating_30_39() {
        let data = graziani();
        let mut state = at_barrage(&data, "75/27 Gun", "C4020");
        let ship = ship_id("valiant");
        let wreck = firer(&state, &data, WRECK).unwrap();
        assert_eq!(wreck.ship_points.get(&ship), Some(&2));
        let events = state
            .apply(
                &data,
                Side::Axis,
                Order::Barrage {
                    fires: vec![fire(WRECK, 2, ship)],
                },
            )
            .unwrap();
        assert!(
            events
                .iter()
                .any(|e| matches!(e, Event::ShipShelled { points: 2, .. }))
        );
        assert!(state.blockship_fired);
    }

    #[test]
    fn a_sea_hexside_borders_the_sea_30_17() {
        let map = &graziani().map;
        assert!(!sea_between(map, &hex("C4807"), &hex("C4707")));
        let sea = map
            .neighbours(&hex("C4807"))
            .into_iter()
            .filter(|n| sea_between(map, &hex("C4807"), n))
            .count();
        assert!(sea > 0);
    }

    #[test]
    fn a_ship_shot_to_nothing_is_sunk_30_36() {
        let data = graziani();
        let mut state = at_barrage(&data, "105/28 Gun", "C4020");
        let ship = ship_id("valiant");
        assert!(!state.damage_ship(&data, &ship, 5));
        assert!(state.damage_ship(&data, &ship, 3));
        assert_eq!(state.pieces[&ship].location, Location::Eliminated);
        assert!(!state.fleet.contains_key(&ship));
    }
}
