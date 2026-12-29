//! The naval convoy stage (5.2's stage II) under abstract supply: run by
//! the engine as each Game-Turn's first OpStage opens, since no player
//! acts in it yet. Slice 4 starts with the monthly motorisation losses
//! (32.5x); planning and arrivals follow.

use crate::data::Data;
use crate::event::Event;
use crate::piece::Location;
use crate::state::GameState;
use cna_data::calendar::previous_month;
use cna_data::map::HexId;
use cna_data::scenario::Side;
use serde::{Deserialize, Serialize};

/// The four western boxes (8.81). Overseas staging areas do not
/// contribute to the North African assessment.
fn western_box(key: &str) -> bool {
    matches!(key, "tripoli" | "tripolitania" | "gabes" | "tunisia")
}

/// Only the rear sheet and the Axis western region can pay (32.57).
fn rear_sheet(side: Side, h: &HexId) -> bool {
    h.sheet() == if side == Side::Cw { 'E' } else { 'A' }
}

fn assessable(location: &Location, side: Side, monthly: bool) -> bool {
    match location {
        Location::Hex(_) => true,
        // In-transit boxes are part of the off-map route (8.81, 8.84).
        Location::Transit { .. } => monthly && side == Side::Axis,
        Location::Box(_) => monthly && side == Side::Axis
            && location.key().is_some_and(|k| western_box(&k)),
        _ => false,
    }
}

/// Real supply units planned for `side`, due in Game-Turn `arrives`
/// (32.4x).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Planned {
    pub side: Side,
    pub arrives: u8,
    pub units: u32,
}

impl GameState {
    pub(crate) fn naval_convoy_stage(&mut self, data: &Data, events: &mut Vec<Event>) {
        if !self.modules.abstract_supply {
            return;
        }
        self.plan_before_play(data, events);
        self.plan_supply(data, events);
        self.roll_for_bizerta(data, events);
        self.motorisation_losses(data, events);
    }

    /// With the `pre_play_convoys` module on, a scenario that starts on
    /// Game-Turn 1 has the Axis's convoys for Game-Turns 1 and 2 planned
    /// before play (60.37, R-097): one die each under Game-Turn 1's
    /// tonnage letter, on a stream of their own. The Game-Turn 1 convoy
    /// has run the gauntlet before play starts and is not bombed.
    fn plan_before_play(&mut self, data: &Data, events: &mut Vec<Event>) {
        let turn = self.clock.game_turn;
        if !self.modules.pre_play_convoys || turn != 1 || data.scenario.start.game_turn != 1 {
            return;
        }
        let Some(week) = data.calendar.week(1) else {
            return;
        };
        let month = week.month_key();
        for arrives in [1u8, 2] {
            let salt = 0x5052_4550_0000_u64 | u64::from(arrives);
            let die = crate::rng::GameRng::new(
                self.rng.seed() ^ salt.wrapping_mul(0x9E37_79B9_7F4A_7C15),
            )
            .d6();
            let Some(units) = data
                .simplified_supply
                .axis_units(&month, die)
                .filter(|u| *u > 0)
            else {
                continue;
            };
            self.planned.push(Planned {
                side: Side::Axis,
                arrives,
                units,
            });
            events.push(Event::SupplyPlanned {
                side: Side::Axis,
                die,
                units,
                arrives,
            });
        }
    }

    /// Each turn's planning rolls (32.4x): the Axis one die under the
    /// tonnage letter of the month it plans in, units due two turns on;
    /// the Commonwealth under the supply period of the arrival month,
    /// four turns on. The dice come from a stream of their own, seeded by
    /// the game, the turn and the side, so planning never shifts the
    /// dice of play. A roll that brings nothing, or a month the charts
    /// print as a dash, plans nothing.
    fn plan_supply(&mut self, data: &Data, events: &mut Vec<Event>) {
        let turn = self.clock.game_turn;
        for side in [Side::Axis, Side::Cw] {
            let (later, month_turn) = match side {
                Side::Axis => (
                    data.simplified_supply.axis.arrive_turns_later,
                    u32::from(turn),
                ),
                Side::Cw => {
                    let l = data.simplified_supply.cw.arrive_turns_later;
                    (l, u32::from(turn) + l)
                }
            };
            let Some(week) = data.calendar.week(month_turn) else {
                continue;
            };
            let salt = (u64::from(turn) << 8) | u64::from(side == Side::Cw);
            let die = crate::rng::GameRng::new(
                self.rng.seed() ^ salt.wrapping_mul(0x9E37_79B9_7F4A_7C15),
            )
            .d6();
            let month = week.month_key();
            let units = match side {
                Side::Axis => data.simplified_supply.axis_units(&month, die),
                Side::Cw => data.simplified_supply.cw_units(&month, die),
            };
            let Some(units) = units.filter(|u| *u > 0) else {
                continue;
            };
            let arrives = turn.saturating_add(later as u8);
            self.planned.push(Planned {
                side,
                arrives,
                units,
            });
            events.push(Event::SupplyPlanned {
                side,
                die,
                units,
                arrives,
            });
        }
    }

    /// In a month's first naval convoy stage, each side loses the
    /// previous month's percentage of all its motorisation points, pooled
    /// and attached, boxes included (32.57). The print leaves the choice
    /// of rear stock to the owner. Our automatic allocation uses loose
    /// western stock first, then rear pools and convoys, then attachments.
    /// Keep Land's established round-down convention and the old pool
    /// ordering for saves without the monthly transport module.
    fn motorisation_losses(&mut self, data: &Data, events: &mut Vec<Event>) {
        let turn = u32::from(self.clock.game_turn);
        // With air, 47.51 supersedes this loss. Detailed truck losses
        // without air (58.42) are separate from Land motorisation.
        let monthly = self.modules.monthly_transport;
        if self.combined || !self.modules.abstract_supply || !data.calendar.starts_month(turn) {
            return;
        }
        let Some(week) = data.calendar.week(turn) else {
            return;
        };
        let Some(row) = data.motorisation_losses.month(&previous_month(&week)) else {
            return;
        };
        for side in [Side::Axis, Side::Cw] {
            let percent = match side {
                Side::Axis => row.axis_percent,
                Side::Cw => row.cw_percent,
            };
            let attached: u32 = self
                .pieces
                .values()
                .filter(|p| p.side == side && assessable(&p.location, side, monthly))
                .map(|p| p.motorised)
                .sum();
            let pooled: u32 = self.motorisation.get(&side).into_iter().flatten()
                .filter(|(k, _)| !monthly || HexId::parse(k).is_ok()
                    || (side == Side::Axis && western_box(k)))
                .map(|(_, n)| *n).sum();
            // §§32.57, 59.63: count only actual motorisation points.
            // The points already handed to supplies are in "attached".
            let convoys: u32 = self.supply_convoys.get(&side).into_iter().flatten()
                .map(|c| c.motorisation()).sum();
            let first_line = if monthly {
                self.attached_trucks.get(&side).into_iter().flatten()
                    .filter(|(id, _)| self.pieces.get(*id).is_some_and(|p|
                        p.side == side && assessable(&p.location, side, true)))
                    .map(|(_, t)| t.medium + t.heavy).sum()
            } else {
                self.first_line_points(side)
            };
            let of = attached + pooled + convoys + first_line;
            let mut owed = of * percent / 100;
            if owed == 0 {
                continue;
            }
            let rear = |key: &str| match HexId::parse(key) {
                Ok(h) => rear_sheet(side, &h),
                Err(_) => !monthly && side == Side::Axis,
            };
            let mut lost = 0;
            if let Some(pools) = self.motorisation.get_mut(&side) {
                if monthly && side == Side::Axis {
                    for (_, points) in pools.iter_mut().filter(|(k, _)| western_box(k)) {
                        let n = owed.min(*points);
                        *points -= n;
                        owed -= n;
                        lost += n;
                    }
                }
                for (_, points) in pools.iter_mut().filter(|(k, _)| rear(k)) {
                    let n = owed.min(*points);
                    *points -= n;
                    owed -= n;
                    lost += n;
                }
                pools.retain(|_, p| *p > 0);
            }
            // Existing deployment rows precede optional setup convoys.
            for convoy in self.supply_convoys.get_mut(&side).into_iter().flatten()
                .filter(|c| rear(c.hex.as_str()))
            {
                let n = convoy.lose_monthly(owed);
                owed -= n;
                lost += n;
            }
            if monthly && owed > 0 {
                // First-line stock, then supply assignments, then troop
                // carriers. Losing lift leaves the counter and its cargo
                // in place. Existing mobility checks require a top-up.
                let eligible = |p: &crate::piece::Piece| p.side == side
                    && assessable(&p.location, side, true)
                    && p.hex().is_none_or(|h| rear_sheet(side, h));
                let owners: Vec<_> = self.attached_trucks.get(&side).into_iter().flat_map(|m| m.keys())
                    .filter(|id| self.pieces.get(*id).is_some_and(eligible)).cloned().collect();
                for id in owners {
                    let n = self.destroy_attached(&id, owed);
                    owed -= n;
                    lost += n;
                }
                for supply in [true, false] {
                    for p in self.pieces.values_mut()
                        .filter(|p| p.kind.is_supply() == supply && eligible(p))
                    {
                        let n = owed.min(p.motorised);
                        p.motorised -= n;
                        owed -= n;
                        lost += n;
                        if owed == 0 {
                            break;
                        }
                    }
                }
            }
            events.push(Event::MotorisationLost {
                side,
                percent,
                of,
                points: lost,
            });
        }
    }
}

/// The most supply units one Axis convoy lane carries a convoy stage
/// (32.6x).
const LANE_SUPPLY: u32 = 3;

/// Supply units sunk from `units` by a `percent` convoy result (32.65):
/// under 20 % only motorisation and replacement points are hit, and a
/// convoy carries neither yet (R-127); from 20 % that share, fractions
/// down, at least one.
fn supply_sunk(units: u32, percent: u32) -> u32 {
    if percent < 20 {
        return 0;
    }
    (units * percent / 100).max(1).min(units)
}

impl GameState {
    /// A Commonwealth or Axis HQ whose OA echelon is division: the
    /// engine's reading of a full division (§19) for 32.64.
    pub(crate) fn is_division_hq(&self, data: &Data, p: &crate::piece::Piece) -> bool {
        p.kind == crate::piece::PieceKind::Hq
            && p.id.unit().and_then(|u| data.oa.unit(&u)?.echelon)
                == Some(cna_data::oa::Echelon::Division)
    }

    /// The sheet and column of the westernmost full division, no shell,
    /// that is level with or east of another (32.64).
    pub(crate) fn bombing_division(&self, data: &Data) -> Option<(char, u8)> {
        let mut divisions: Vec<_> = self
            .pieces
            .values()
            .filter(|p| p.side == Side::Cw && self.is_division_hq(data, p))
            .filter_map(|p| p.hex().map(|h| ((h.sheet(), h.col()), self.is_shell(data, &p.id))))
            .collect();
        divisions.sort();
        // In order from the west, every division after the first has another
        // level with it or west of it, and the first only one level with it.
        let level = divisions.len() > 1 && divisions[0].0 == divisions[1].0;
        divisions
            .iter()
            .enumerate()
            .find(|(i, (_, shell))| !shell && (*i > 0 || level))
            .map(|(_, (at, _))| *at)
    }

    /// The Commonwealth attacks the Axis convoy on `lane` carrying
    /// `units` supply units (32.63–32.65): bomb points from the chart's
    /// row for the westernmost full Commonwealth division on the map, no
    /// shell, level with or east of another division (32.64); none reached, no attack (R-126). Two dice, read in order, come from a
    /// stream of their own, seeded by the game and the turn, so bombing
    /// never shifts the dice of play. Returns the units sunk.
    fn bomb_convoy(&mut self, data: &Data, lane: u8, units: u32, events: &mut Vec<Event>) -> u32 {
        let Some((sheet, col)) = self.bombing_division(data) else {
            return 0;
        };
        let Some(band) = data.convoy_bombing.bomb_points(lane, sheet, col) else {
            return 0;
        };
        let salt = (u64::from(self.clock.game_turn) << 8) | 0x80 | u64::from(lane);
        let mut rng =
            crate::rng::GameRng::new(self.rng.seed() ^ salt.wrapping_mul(0x9E37_79B9_7F4A_7C15));
        let reading = rng.d6() * 10 + rng.d6();
        let percent = data
            .convoy_bombardment
            .percent(band.from, reading)
            .unwrap_or(0);
        let sunk = supply_sunk(units, percent);
        events.push(Event::ConvoyBombed {
            lane,
            bomb_points: band.from,
            reading,
            percent,
            units,
            sunk,
        });
        sunk
    }

    /// Phase D of the arrival turn's first OpStage: the planned supply
    /// units appear loaded (40 ammunition, 60 fuel), with a dummy for
    /// every three real ones (32.4x, 32.1x). The Commonwealth's land in
    /// Cairo, one in three in Alexandria (its west hex, E3613, where the
    /// Commonwealth's supply starts). The Axis's sail by its convoy lanes
    /// (`Order::ConvoyLanes`; the Tripoli lane if it named none), at most
    /// three a lane, filled in the order named; what no open lane takes
    /// waits for the next turn's convoy. A lane is open from its first
    /// Game-Turn, Bizerta's once the Axis has rolled for it (55.17), and
    /// not while a Commonwealth combat unit stands in its port (56.15,
    /// the engine's reading of a captured port). Each convoy may be
    /// bombed on the way (32.6x) and lands at its lane's port, with a
    /// dummy for every three that land there (R-128). Arrivals do not
    /// check stacking, as reinforcements do not. True when anything
    /// arrived.
    pub(crate) fn supply_arrivals(&mut self, data: &Data, events: &mut Vec<Event>) -> bool {
        use crate::piece::Location;
        if !self.modules.abstract_supply || self.clock.stage != 1 {
            return false;
        }
        let turn = self.clock.game_turn;
        let hex = |name: &str| {
            Location::Hex(
                data.map
                    .place(name)
                    .unwrap_or_else(|| panic!("places.json has {name}"))
                    .hex
                    .clone(),
            )
        };
        let mut any = false;
        for side in [Side::Axis, Side::Cw] {
            let due: u32 = self
                .planned
                .iter()
                .filter(|p| p.side == side && p.arrives == turn)
                .map(|p| p.units)
                .sum();
            self.planned
                .retain(|p| !(p.side == side && p.arrives == turn));
            if due == 0 {
                continue;
            }
            let mut landings: Vec<(Location, u32, u32)> = Vec::new();
            let sailed = match side {
                Side::Cw => {
                    let second = due / 3;
                    landings.push((hex("alexandria-west"), second, 0));
                    landings.push((hex("cairo"), due - second, due / 3));
                    due
                }
                Side::Axis => {
                    let (mut left, mut held) = (due, 0);
                    let mut lanes = Vec::new();
                    let announced = events.len();
                    for lane in self.convoy_lanes_in_use(data) {
                        if left == 0 {
                            break;
                        }
                        // Bizerta before its 12: the next lane takes its share.
                        let Some(l) = data.convoy_lanes.lanes.iter().find(|l| l.lane == lane)
                        else {
                            continue;
                        };
                        if !self.lane_open(l) {
                            continue;
                        }
                        let sailing = left.min(LANE_SUPPLY);
                        left -= sailing;
                        let Some(at) = self.lane_port(data, lane, events) else {
                            held += sailing;
                            continue;
                        };
                        lanes.push(lane);
                        // R-097: Game-Turn 1's convoy was bombed, if at
                        // all, before play began.
                        let landed = if self.modules.pre_play_convoys && turn == 1 {
                            sailing
                        } else {
                            sailing - self.bomb_convoy(data, lane, sailing, events)
                        };
                        landings.push((at, landed, landed / 3));
                    }
                    if !lanes.is_empty() {
                        events.insert(announced, Event::ConvoysAnnounced { lanes });
                    }
                    due - left - held
                }
            };
            if due > sailed {
                self.planned.push(Planned {
                    side,
                    arrives: turn + 1,
                    units: due - sailed,
                });
            }
            for (at, real, dummies) in landings {
                let pieces = self.land_supply(side, &at, real, dummies);
                if !pieces.is_empty() {
                    events.push(Event::Arrived { pieces, at });
                    any = true;
                }
            }
        }
        any
    }

    /// The lanes the Axis's convoys sail by this turn, in its order.
    fn convoy_lanes_in_use(&self, data: &Data) -> Vec<u8> {
        if self.convoy_lanes.is_empty() {
            let tripoli = data
                .convoy_lanes
                .to_box("tripoli")
                .expect("convoy-lanes.json has a Tripoli lane");
            return vec![tripoli.lane];
        }
        self.convoy_lanes.clone()
    }

    /// Where a convoy on open `lane` lands this turn; none if its port is
    /// in Commonwealth hands (56.15, with an event): the convoy does not
    /// sail, and its share waits for the next turn's.
    fn lane_port(
        &self,
        data: &Data,
        lane: u8,
        events: &mut Vec<Event>,
    ) -> Option<crate::piece::Location> {
        use crate::piece::{Location, PieceKind};
        let l = data.convoy_lanes.lanes.iter().find(|l| l.lane == lane)?;
        if let Some(b) = &l.destination.off_map_box {
            let b = serde_json::from_value(serde_json::Value::String(b.clone())).ok()?;
            return Some(Location::Box(b));
        }
        let h = HexId::parse(l.destination.hex.as_deref()?).ok()?;
        let held = self
            .pieces
            .values()
            .any(|p| p.side == Side::Cw && p.kind == PieceKind::Combat && p.hex() == Some(&h));
        if held {
            events.push(Event::ConvoyCancelled { lane });
            return None;
        }
        Some(Location::Hex(h))
    }

    /// Whether `lane` may be used this Game-Turn (56.14, 55.17).
    fn lane_open(&self, lane: &cna_data::convoy::Lane) -> bool {
        lane.first_game_turn
            .is_none_or(|t| t <= self.clock.game_turn)
            && (!lane.activation_roll || self.bizerta_open)
    }

    /// `real` loaded supply units and `dummies` dummies of `side` at `at`.
    fn land_supply(
        &mut self,
        side: Side,
        at: &crate::piece::Location,
        real: u32,
        dummies: u32,
    ) -> Vec<crate::piece::PieceId> {
        use crate::piece::{Load, MAX_AMMO, MAX_FUEL, PieceId, PieceKind};
        let mut out = Vec::new();
        for i in 0..real + dummies {
            let dummy = i >= real;
            let id = (1..)
                .map(|n| {
                    if dummy {
                        PieceId::dummy_supply(side, n)
                    } else {
                        PieceId::supply(side, n)
                    }
                })
                .find(|id| !self.pieces.contains_key(id))
                .expect("a free number");
            let (kind, load) = if dummy {
                (PieceKind::DummySupplyUnit, None)
            } else {
                (
                    PieceKind::SupplyUnit,
                    Some(Load {
                        ammo: MAX_AMMO,
                        fuel: MAX_FUEL,
                    }),
                )
            };
            let mut p = crate::setup::supply_piece(side, kind, id.clone(), at.clone(), load);
            p.landed = true;
            self.pieces.insert(id.clone(), p);
            out.push(id);
        }
        out
    }

    /// The Axis's roll to open Bizerta (55.17): two dice each Game-Turn
    /// from the lane's first while the Axis names the lane, until a 12;
    /// from a stream of their own. A game that never names it never
    /// rolls, as games before the lanes did not.
    fn roll_for_bizerta(&mut self, data: &Data, events: &mut Vec<Event>) {
        let Some(lane) = data.convoy_lanes.lanes.iter().find(|l| l.activation_roll) else {
            return;
        };
        if self.bizerta_open
            || !self.convoy_lanes.contains(&lane.lane)
            || lane
                .first_game_turn
                .is_some_and(|t| self.clock.game_turn < t)
        {
            return;
        }
        let salt = (u64::from(self.clock.game_turn) << 8) | 0x40;
        let mut rng =
            crate::rng::GameRng::new(self.rng.seed() ^ salt.wrapping_mul(0x9E37_79B9_7F4A_7C15));
        let value = rng.d6() + rng.d6();
        events.push(Event::DieRolled {
            purpose: "Bizerta (55.17)".into(),
            value,
        });
        if value == 12 {
            self.bizerta_open = true;
            events.push(Event::BizertaOpened);
        }
    }

    /// `Order::ConvoyLanes` (32.63): the Axis, in phase C, names the lanes
    /// its convoys sail by, none twice, each past its first Game-Turn
    /// (56.14). Bizerta may be named before its 12 is rolled (55.17):
    /// naming it starts the rolls, and until a 12 its share goes on to
    /// the next lane named.
    pub(crate) fn set_convoy_lanes(
        &mut self,
        data: &Data,
        player: Side,
        lanes: &[u8],
    ) -> Result<Vec<Event>, crate::event::Illegal> {
        use crate::clock::Phase;
        use crate::event::Illegal;
        let refuse = |why: String| Err(Illegal::new("32.63", why));
        if player != Side::Axis {
            return refuse("only the Axis sails convoys".into());
        }
        if self.clock.phase != Phase::Organisation || !self.modules.abstract_supply {
            return refuse(format!(
                "convoy lanes are named in phase C, not at {}",
                self.clock
            ));
        }
        for (i, n) in lanes.iter().enumerate() {
            if lanes[..i].contains(n) {
                return refuse(format!("lane {n} is named twice"));
            }
            let Some(l) = data.convoy_lanes.lanes.iter().find(|l| l.lane == *n) else {
                return refuse(format!("there is no lane {n}"));
            };
            if l.first_game_turn.is_some_and(|t| self.clock.game_turn < t) {
                return refuse(format!("lane {n} ({}) is not open yet (56.14)", l.name));
            }
        }
        self.convoy_lanes = lanes.to_vec();
        Ok(vec![Event::ConvoyLanesSet {
            lanes: lanes.to_vec(),
        }])
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::clock::Clock;
    use crate::state::Modules;
    use std::collections::BTreeMap;

    fn at_turn(data: &Data, game_turn: u8) -> GameState {
        let mut state = GameState::with_modules(data, 5, Modules::ALL).unwrap();
        crate::state::test_support::auto_place(data, &mut state);
        state.clock = Clock::start(game_turn);
        state
    }

    #[test]
    fn two_hundred_axis_points_on_riders_sheet_and_tripoli_32_57() {
        use crate::piece::PieceId;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut s = at_turn(&data, 7);
        s.modules.monthly_transport = true;
        let side = Side::Axis;
        let id = PieceId::from("unit:it:i-libyan-mtr-bn".to_owned());
        for p in s.pieces.values_mut() {
            p.motorised = 0;
        }
        s.pieces.get_mut(&id).unwrap().location = Location::Hex(HexId::parse("A2002").unwrap());
        for (sheet, tripoli, expected) in [
            (20, 20, [160, 20, 16]),
            (20, 1, [179, 17, 0]),
            (1, 1, [196, 0, 0]),
        ] {
            s.motorisation = BTreeMap::from([(side, BTreeMap::from([
                ("A2003".to_owned(), sheet), ("tripoli".to_owned(), tripoli),
            ]))]);
            s.pieces.get_mut(&id).unwrap().motorised = 200 - sheet - tripoli;
            let mut events = Vec::new();
            s.motorisation_losses(&data, &mut events);
            assert_eq!(events, [Event::MotorisationLost { side, percent: 2, of: 200, points: 4 }]);
            let pool = &s.motorisation[&side];
            assert_eq!([s.pieces[&id].motorised, *pool.get("A2003").unwrap_or(&0),
                *pool.get("tripoli").unwrap_or(&0)], expected);
        }
    }

    #[test]
    fn western_pool_before_sheet_before_convoy_before_hq_before_riders_32_57() {
        use crate::piece::PieceId;
        use crate::supply_trucks::SupplyConvoy;
        use cna_data::scenario::{OffMapBox, Trucks};
        let data = Data::load("grazianis-offensive").unwrap();
        let mut s = at_turn(&data, 7);
        let side = Side::Axis;
        let bn = PieceId::from("unit:it:i-libyan-mtr-bn".to_owned());
        let hq = PieceId::from("unit:it:1st-ccnn-div-hq".to_owned());
        let at = HexId::parse("A0101").unwrap();
        s.modules.monthly_transport = true;
        s.modules.attached_trucks = true;
        for p in s.pieces.values_mut() {
            p.motorised = 0;
        }
        s.pieces.get_mut(&bn).unwrap().location = Location::Box(OffMapBox::Tripoli);
        s.pieces.get_mut(&bn).unwrap().motorised = 5;
        s.pieces.get_mut(&hq).unwrap().location = Location::Hex(at.clone());
        let stock = Trucks { light: 30, medium: 1, heavy: 1 };
        s.attached_trucks.insert(side, BTreeMap::from([(hq.clone(), stock)]));
        s.supply_convoys.insert(side, vec![SupplyConvoy {
            pool: 1, hex: at, trucks: stock, eliminated: false,
        }]);
        assert!(crate::organisation::riding(&s.pieces[&bn]).is_some());
        for loss in 1u32..=8 {
            let mut game = s.clone();
            let front = loss * 50 - 11;
            game.motorisation = BTreeMap::from([(side, BTreeMap::from([
                ("C4807".to_owned(), front), ("A0101".to_owned(), 1),
                ("tripoli".to_owned(), 1), ("crete".to_owned(), 500),
            ]))]);
            let mut events = Vec::new();
            game.motorisation_losses(&data, &mut events);
            assert_eq!(events, [Event::MotorisationLost {
                side, percent: 2, of: loss * 50, points: loss,
            }]);
            let pool = &game.motorisation[&side];
            assert_eq!(pool["C4807"], front);
            assert_eq!(pool["crete"], 500);
            assert!(!pool.contains_key("tripoli"));
            assert_eq!(pool.contains_key("A0101"), loss < 2);
            let row = &game.supply_convoys[&side][0];
            assert_eq!(row.motorisation(), 4u32.saturating_sub(loss.max(2)));
            assert_eq!(row.trucks.light, 30);
            assert_eq!(game.attached_points(&hq), 6u32.saturating_sub(loss.max(4)));
            assert_eq!(game.attached_trucks[&side][&hq].light, 30);
            assert_eq!(game.pieces[&bn].motorised, 5 - loss.saturating_sub(6));
            assert_eq!(crate::organisation::riding(&game.pieces[&bn]).is_some(), loss <= 6);
        }
    }

    #[test]
    fn land_supply_loses_lift_only_at_the_rear_32_57() {
        use crate::piece::PieceId;
        let data = Data::load("grazianis-offensive").unwrap();
        let s = at_turn(&data, 7);
        let side = Side::Cw;
        let id = PieceId::supply(side, 1);
        for (monthly, air, abstract_supply, hex, expected) in [
            (true, false, true, "E1730", 29),
            (true, false, true, "D3714", 30),
            (false, false, true, "E1730", 30),
            (true, true, true, "E1730", 30),
            (true, false, false, "E1730", 30),
        ] {
            let mut game = s.clone();
            game.modules.monthly_transport = monthly;
            game.modules.abstract_supply = abstract_supply;
            game.combined = air;
            game.motorisation.clear();
            for p in game.pieces.values_mut() {
                p.motorised = 0;
            }
            let p = game.pieces.get_mut(&id).unwrap();
            p.location = Location::Hex(HexId::parse(hex).unwrap());
            p.motorised = 30;
            let cargo = p.load.clone();
            let mut events = Vec::new();
            game.motorisation_losses(&data, &mut events);
            if abstract_supply && !air {
                assert_eq!(events, [Event::MotorisationLost {
                    side, percent: 6, of: 30, points: 30 - expected,
                }]);
            } else {
                assert!(events.is_empty());
            }
            assert_eq!(game.pieces[&id].motorised, expected);
            assert_eq!(game.pieces[&id].load, cargo);
        }
    }

    #[test]
    fn first_convoy_of_month_debits_once_and_replays_with_its_saved_rules() {
        use crate::state::test_support::{auto_place, pass_stage};
        let mut data = Data::load("grazianis-offensive").unwrap();
        // Put the October/November boundary one turn after deployment.
        for w in &mut data.calendar.rows {
            if w.game_turn <= 2 {
                w.month = if w.game_turn == 1 { 10 } else { 11 };
                w.week = if w.game_turn == 1 { 4 } else { 1 };
            }
        }
        for (monthly_transport, attached_trucks) in [(false, true), (true, false), (true, true)] {
            let mut s = GameState::with_modules(&data, 53, Modules {
                monthly_transport, attached_trucks, ..Modules::UNASKED
            }).unwrap();
            auto_place(&data, &mut s);
            let mut events = Vec::new();
            for _ in 0..4 {
                events.extend(pass_stage(&data, &mut s));
            }
            for side in [Side::Axis, Side::Cw] {
                assert_eq!(events.iter().filter(|e| matches!(e,
                    Event::MotorisationLost { side: who, .. } if *who == side)).count(), 1);
            }
            let save = s.to_json().unwrap();
            let loaded = GameState::from_json(&save, &data).unwrap();
            assert_eq!(loaded.modules.monthly_transport, monthly_transport);
            assert_eq!(crate::log::replay(&data, &loaded.to_log()).unwrap().to_json().unwrap(), save);
        }
    }

    #[test]
    fn november_counts_owner_stock_once_and_ignores_light_trucks() {
        let data = Data::load("campaign-game").unwrap();
        let mut s = GameState::with_modules(&data, 53, Modules {
            attached_trucks: true, ..Modules::ALL
        }).unwrap();
        crate::state::test_support::auto_place(&data, &mut s);
        s.clock = Clock::start(7);
        let expected = s.motorisation[&Side::Axis].values().sum::<u32>()
            + s.attached_trucks[&Side::Axis].values().map(|t| t.medium + t.heavy).sum::<u32>()
            + s.pieces.values().filter(|p| p.side == Side::Axis && p.hex().is_some())
                .map(|p| p.motorised).sum::<u32>();
        let mut events = Vec::new();
        s.motorisation_losses(&data, &mut events);
        assert!(events.iter().any(|e| matches!(e,
            Event::MotorisationLost { side: Side::Axis, of, .. } if *of == expected)));
    }

    #[test]
    fn november_takes_octobers_percentage_from_the_rear_pools_32_5x() {
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = at_turn(&data, 7);
        for p in state.pieces.values_mut() {
            p.motorised = 0;
        }
        state.motorisation = BTreeMap::from([
            (
                Side::Cw,
                BTreeMap::from([("E3613".to_string(), 100), ("D3714".to_string(), 100)]),
            ),
            (Side::Axis, BTreeMap::from([("A0101".to_string(), 50)])),
        ]);
        let mut events = Vec::new();
        state.motorisation_losses(&data, &mut events);
        // October 1940: Commonwealth 6 %, Axis 2 %; fractions down.
        assert!(events.contains(&Event::MotorisationLost {
            side: Side::Cw,
            percent: 6,
            of: 200,
            points: 12
        }));
        assert!(events.contains(&Event::MotorisationLost {
            side: Side::Axis,
            percent: 2,
            of: 50,
            points: 1
        }));
        assert_eq!(state.motorisation[&Side::Cw]["E3613"], 88);
        assert_eq!(state.motorisation[&Side::Cw]["D3714"], 100);
    }

    #[test]
    fn light_trucks_neither_increase_nor_absorb_monthly_motorisation_losses() {
        use crate::supply_trucks::SupplyConvoy;
        use cna_data::scenario::Trucks;
        let data = Data::load("italian-campaign").unwrap();
        let mut state = at_turn(&data, 7);
        state.motorisation.clear();
        for p in state.pieces.values_mut() {
            p.motorised = 0;
        }
        // The Commonwealth's third allocation on map E. 25 motorisation
        // points lose one in October. Counting all 40 would lose two.
        let side = Side::Cw;
        state.supply_convoys.insert(side, vec![SupplyConvoy {
            pool: 3, hex: cna_data::map::HexId::parse("E1730").unwrap(),
            trucks: Trucks { light: 15, medium: 20, heavy: 5 }, eliminated: false,
        }]);
        let mut events = Vec::new();
        state.motorisation_losses(&data, &mut events);
        assert!(events.contains(&Event::MotorisationLost { side, percent: 6, of: 25, points: 1 }));
        assert_eq!(state.supply_convoys[&side][0].trucks, Trucks { light: 15, medium: 19, heavy: 5 });

        // A hundred points at the front leave six owed. The only stock
        // at the rear is light, so no loss can be paid there.
        state.supply_convoys.get_mut(&side).unwrap()[0].trucks = Trucks {
            light: 15, medium: 0, heavy: 0,
        };
        state.motorisation.insert(side, BTreeMap::from([("D3714".to_string(), 100)]));
        events.clear();
        state.motorisation_losses(&data, &mut events);
        assert!(events.contains(&Event::MotorisationLost { side, percent: 6, of: 100, points: 0 }));
        assert_eq!(state.supply_convoys[&side][0].trucks.light, 15);
        assert_eq!(state.motorisation[&side]["D3714"], 100);
    }

    #[test]
    fn group_one_plans_its_first_two_axis_convoys_before_play_r097() {
        use crate::clock::Phase;
        use crate::piece::{Location, PieceKind};
        use cna_data::scenario::OffMapBox;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = at_turn(&data, 1);
        state.planned.clear();
        let mut events = Vec::new();
        state.plan_before_play(&data, &mut events);
        let month = data.calendar.week(1).unwrap().month_key();
        for e in &events {
            let Event::SupplyPlanned {
                side,
                die,
                units,
                arrives,
            } = e
            else {
                panic!("{e:?}");
            };
            assert_eq!(*side, Side::Axis);
            assert!((1..=2).contains(arrives), "{e:?}");
            assert_eq!(
                data.simplified_supply.axis_units(&month, *die),
                Some(*units)
            );
        }
        assert_eq!(state.planned.len(), events.len());
        // Not in a later turn, nor with the module off.
        let mut later = at_turn(&data, 2);
        later.planned.clear();
        later.plan_before_play(&data, &mut Vec::new());
        assert!(later.planned.is_empty());
        let mut off = at_turn(&data, 1);
        off.modules.pre_play_convoys = false;
        off.planned.clear();
        off.plan_before_play(&data, &mut Vec::new());
        assert!(off.planned.is_empty());
        // Game-Turn 1's convoy lands unbombed.
        state.clock.phase = Phase::Arrival;
        state.planned = vec![Planned {
            side: Side::Axis,
            arrives: 1,
            units: 3,
        }];
        let in_tripoli = |s: &GameState| {
            s.pieces
                .values()
                .filter(|p| {
                    p.kind == PieceKind::SupplyUnit
                        && p.location == Location::Box(OffMapBox::Tripoli)
                })
                .count()
        };
        let before = in_tripoli(&state);
        let mut events = Vec::new();
        assert!(state.supply_arrivals(&data, &mut events));
        assert!(
            !events
                .iter()
                .any(|e| matches!(e, Event::ConvoyBombed { .. }))
        );
        assert_eq!(in_tripoli(&state), before + 3);
    }

    #[test]
    fn each_turn_plans_axis_supply_two_turns_on_and_commonwealth_four_32_4x() {
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = at_turn(&data, 3);
        let draws = state.rng.draws();
        let mut events = Vec::new();
        state.plan_supply(&data, &mut events);
        assert_eq!(state.rng.draws(), draws, "planning uses its own dice");
        for e in &events {
            let Event::SupplyPlanned {
                side,
                die,
                units,
                arrives,
            } = e
            else {
                panic!("{e:?}");
            };
            // October 1940: the Axis letter B; the Commonwealth's period I.
            let want = match side {
                Side::Axis => (data.simplified_supply.axis_units("1940-10", *die), 5),
                Side::Cw => (data.simplified_supply.cw_units("1940-11", *die), 7),
            };
            assert_eq!((Some(*units), *arrives), want);
        }
        // The Commonwealth always gets at least one in period I.
        assert!(
            state
                .planned
                .iter()
                .any(|p| p.side == Side::Cw && p.arrives == 7)
        );
        // The same game plans the same way again.
        let mut again = at_turn(&data, 3);
        again.plan_supply(&data, &mut Vec::new());
        assert_eq!(again.planned, state.planned);
    }

    #[test]
    fn commonwealth_supply_arrives_in_cairo_and_alexandria_with_dummies_32_4x() {
        use crate::clock::Phase;
        use crate::piece::PieceKind;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = at_turn(&data, 5);
        state.clock.phase = Phase::Arrival;
        // Set-up ran GT1's planning, which may be due now too.
        state.planned.clear();
        state.planned.push(Planned {
            side: Side::Cw,
            arrives: 5,
            units: 7,
        });
        let count = |s: &GameState, k: PieceKind| {
            s.pieces
                .values()
                .filter(|p| p.side == Side::Cw && p.kind == k)
                .count()
        };
        let (real, dummies) = (
            count(&state, PieceKind::SupplyUnit),
            count(&state, PieceKind::DummySupplyUnit),
        );
        let mut events = Vec::new();
        assert!(state.supply_arrivals(&data, &mut events));
        assert_eq!(count(&state, PieceKind::SupplyUnit), real + 7);
        assert_eq!(count(&state, PieceKind::DummySupplyUnit), dummies + 2);
        let alexandria = data.map.place("alexandria-west").unwrap().hex.clone();
        let Event::Arrived { pieces, at } = &events[0] else {
            panic!("{events:?}");
        };
        assert_eq!(*at, crate::piece::Location::Hex(alexandria));
        assert_eq!(pieces.len(), 2);
        assert!(
            pieces
                .iter()
                .all(|id| state.pieces[id].load.unwrap().fuel == 60)
        );
        assert!(state.planned.is_empty());
        // Nothing more in a later OpStage.
        state.clock.stage = 2;
        assert!(!state.supply_arrivals(&data, &mut Vec::new()));
    }

    #[test]
    fn an_axis_convoy_lands_three_in_tripoli_and_the_rest_sail_next_turn_32_6x() {
        use crate::clock::Phase;
        use crate::piece::{Location, PieceKind};
        use cna_data::scenario::OffMapBox;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = at_turn(&data, 5);
        state.clock.phase = Phase::Arrival;
        state.planned.clear();
        state.planned.push(Planned {
            side: Side::Axis,
            arrives: 5,
            units: 5,
        });
        let in_tripoli = |s: &GameState, k: PieceKind| {
            s.pieces
                .values()
                .filter(|p| p.kind == k && p.location == Location::Box(OffMapBox::Tripoli))
                .count()
        };
        let before = in_tripoli(&state, PieceKind::SupplyUnit);
        assert!(state.supply_arrivals(&data, &mut Vec::new()));
        assert_eq!(in_tripoli(&state, PieceKind::SupplyUnit), before + 3);
        assert_eq!(
            state.planned,
            vec![Planned {
                side: Side::Axis,
                arrives: 6,
                units: 2
            }]
        );
    }

    #[test]
    fn convoys_fill_the_named_lanes_in_order_and_land_at_their_ports_32_63() {
        use crate::piece::{Location, PieceKind};
        use cna_data::scenario::OffMapBox;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = at_turn(&data, 5);
        state.convoy_lanes = vec![6, 2];
        axis_convoy_of(&mut state, 5);
        let tobruk = Location::Hex(HexId::parse("C4807").unwrap());
        let tripoli = Location::Box(OffMapBox::Tripoli);
        let count = |s: &GameState, at: &Location, k: PieceKind| {
            s.pieces
                .values()
                .filter(|p| p.kind == k && p.side == Side::Axis && &p.location == at)
                .count()
        };
        let before = [&tobruk, &tripoli].map(|at| {
            (
                count(&state, at, PieceKind::SupplyUnit),
                count(&state, at, PieceKind::DummySupplyUnit),
            )
        });
        let mut events = Vec::new();
        assert!(state.supply_arrivals(&data, &mut events));
        assert_eq!(events[0], Event::ConvoysAnnounced { lanes: vec![6, 2] });
        let after = [&tobruk, &tripoli].map(|at| {
            (
                count(&state, at, PieceKind::SupplyUnit),
                count(&state, at, PieceKind::DummySupplyUnit),
            )
        });
        // Three by lane 6 to Tobruk with a dummy, two by lane 2 without.
        assert_eq!(after[0], (before[0].0 + 3, before[0].1 + 1));
        assert_eq!(after[1], (before[1].0 + 2, before[1].1));
        assert!(state.planned.iter().all(|p| p.side != Side::Axis));
    }

    #[test]
    fn a_port_in_commonwealth_hands_takes_no_convoy_56_15() {
        use crate::piece::{Location, PieceKind};
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = at_turn(&data, 5);
        let tobruk = HexId::parse("C4807").unwrap();
        let cw = state
            .pieces
            .values()
            .find(|p| p.side == Side::Cw && p.kind == PieceKind::Combat)
            .unwrap()
            .id
            .clone();
        state.pieces.get_mut(&cw).unwrap().location = Location::Hex(tobruk.clone());
        // Lane 6's three wait for the next turn; lane 2 still takes two.
        state.convoy_lanes = vec![6, 2];
        axis_convoy_of(&mut state, 5);
        let mut events = Vec::new();
        assert!(state.supply_arrivals(&data, &mut events));
        assert!(events.contains(&Event::ConvoyCancelled { lane: 6 }));
        let landed: usize = events
            .iter()
            .filter_map(|e| match e {
                Event::Arrived { pieces, .. } => Some(pieces.len()),
                _ => None,
            })
            .sum();
        assert_eq!(landed, 2);
        assert_eq!(
            state.planned,
            vec![Planned {
                side: Side::Axis,
                arrives: 6,
                units: 3
            }]
        );
    }

    #[test]
    fn the_axis_names_only_open_lanes_in_phase_c_32_63() {
        use crate::clock::Phase;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = at_turn(&data, 5);
        state.clock.phase = Phase::Organisation;
        let refused = |s: &mut GameState, side, lanes: &[u8]| {
            s.set_convoy_lanes(&data, side, lanes).unwrap_err().reason
        };
        assert!(refused(&mut state, Side::Cw, &[2]).contains("only the Axis"));
        // Greece's lanes open in GT32 (56.14); Bizerta needs its roll.
        assert!(refused(&mut state, Side::Axis, &[4]).contains("not open"));
        assert!(refused(&mut state, Side::Axis, &[2, 2]).contains("twice"));
        assert!(refused(&mut state, Side::Axis, &[1]).contains("not open"));
        state.clock.game_turn = 40;
        let events = state.set_convoy_lanes(&data, Side::Axis, &[1, 4]).unwrap();
        assert_eq!(events, vec![Event::ConvoyLanesSet { lanes: vec![1, 4] }]);
        assert_eq!(state.convoy_lanes, vec![1, 4]);
        state.clock.phase = Phase::Arrival;
        assert!(refused(&mut state, Side::Axis, &[2]).contains("phase C"));
    }

    #[test]
    fn the_axis_rolls_for_bizerta_from_game_turn_35_until_a_twelve_55_17() {
        let data = Data::load("grazianis-offensive").unwrap();
        let rolls = |turn: u8, open: bool| {
            let mut state = at_turn(&data, turn);
            state.convoy_lanes = vec![1, 2];
            state.bizerta_open = open;
            let mut events = Vec::new();
            state.roll_for_bizerta(&data, &mut events);
            (events, state.bizerta_open)
        };
        assert_eq!(rolls(34, false), (Vec::new(), false));
        assert_eq!(rolls(50, true), (Vec::new(), true));
        let mut opened = false;
        for turn in 35..=111 {
            let (events, open) = rolls(turn, false);
            let Some(Event::DieRolled { value, .. }) = events.first() else {
                panic!("GT{turn}: {events:?}");
            };
            assert_eq!(open, *value == 12, "GT{turn}");
            assert_eq!(events.contains(&Event::BizertaOpened), open);
            opened |= open;
        }
        assert!(opened, "a 12 in 77 turns");
        // Not named, never rolled for.
        let mut state = at_turn(&data, 50);
        let mut events = Vec::new();
        state.roll_for_bizerta(&data, &mut events);
        assert!(events.is_empty());
    }

    #[test]
    fn bizerta_before_its_twelve_passes_its_share_to_the_next_lane_55_17() {
        use crate::piece::Location;
        use cna_data::scenario::OffMapBox;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = at_turn(&data, 40);
        state.convoy_lanes = vec![1, 2];
        axis_convoy_of(&mut state, 3);
        let mut events = Vec::new();
        assert!(state.supply_arrivals(&data, &mut events));
        // Three real and a dummy, all at Tripoli.
        assert!(events.iter().any(|e| matches!(
            e,
            Event::Arrived { at: Location::Box(OffMapBox::Tripoli), pieces } if pieces.len() == 4
        )));
    }

    #[test]
    fn no_loss_mid_month_or_before_the_chart_starts() {
        let data = Data::load("grazianis-offensive").unwrap();
        for turn in [3, 8] {
            let mut state = at_turn(&data, turn);
            let before = state.motorisation.clone();
            let mut events = Vec::new();
            state.motorisation_losses(&data, &mut events);
            assert!(events.is_empty(), "GT{turn}: {events:?}");
            assert_eq!(state.motorisation, before);
        }
    }
    fn axis_convoy_of(state: &mut GameState, units: u32) {
        state.clock.phase = crate::clock::Phase::Arrival;
        state.planned.clear();
        state.planned.push(Planned {
            side: Side::Axis,
            arrives: state.clock.game_turn,
            units,
        });
    }

    fn bombed(events: &[Event]) -> Vec<&Event> {
        events
            .iter()
            .filter(|e| matches!(e, Event::ConvoyBombed { .. }))
            .collect()
    }

    #[test]
    fn a_convoy_no_division_reaches_is_not_attacked_r_126() {
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = at_turn(&data, 5);
        axis_convoy_of(&mut state, 3);
        let mut events = Vec::new();
        assert!(state.supply_arrivals(&data, &mut events));
        assert!(bombed(&events).is_empty());
    }

    #[test]
    fn a_division_far_west_bombs_the_tripoli_convoy_and_dummies_count_survivors_32_6x() {
        use crate::piece::{Location, PieceKind};
        use cna_data::map::HexId;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut sunk_seen = false;
        for seed in 0..40 {
            let mut state = GameState::with_modules(&data, seed, Modules::ALL).unwrap();
            crate::state::test_support::auto_place(&data, &mut state);
            state.clock = Clock::start(5);
            // Two divisions level with each other (32.64).
            let hqs: Vec<_> = state
                .pieces
                .values()
                .filter(|p| p.side == Side::Cw && state.is_division_hq(&data, p))
                .map(|p| p.id.clone())
                .collect();
            for hq in &hqs {
                state.pieces.get_mut(hq).unwrap().location =
                    Location::Hex(HexId::parse("A2010").unwrap());
            }
            // An isolated HQ cannot enable the strike, even at the right longitude.
            assert_eq!(state.bombing_division(&data), None, "HQs alone, seed {seed}");
            // Bring the attached branches to their own HQs, keeping the
            // divisions level in column 20 without piling them in one hex.
            for (index, hq) in hqs.iter().enumerate() {
                let at = HexId::parse(&format!("A20{:02}", 10 + index)).unwrap();
                let mut branch = vec![hq.clone()];
                while let Some(id) = branch.pop() {
                    state.pieces.get_mut(&id).unwrap().location = Location::Hex(at.clone());
                    let Some(unit) = id.unit() else { continue };
                    branch.extend(state.attached_to(&unit).into_iter().map(|p| p.id.clone()));
                }
            }
            assert_eq!(state.bombing_division(&data), Some(('A', 20)), "formed, seed {seed}");
            axis_convoy_of(&mut state, 3);
            let count =
                |s: &GameState, k: PieceKind| s.pieces.values().filter(|p| p.kind == k).count();
            let (real0, dummy0) = (
                count(&state, PieceKind::SupplyUnit),
                count(&state, PieceKind::DummySupplyUnit),
            );
            let mut events = Vec::new();
            state.supply_arrivals(&data, &mut events);
            let hits = bombed(&events);
            assert_eq!(hits.len(), 1, "seed {seed}");
            let Event::ConvoyBombed {
                lane,
                bomb_points,
                percent,
                sunk,
                ..
            } = hits[0]
            else {
                unreachable!()
            };
            assert_eq!((*lane, *bomb_points), (2, 201));
            let expect = if *percent >= 20 {
                (3 * percent / 100).max(1)
            } else {
                0
            };
            assert_eq!(*sunk, expect, "seed {seed}");
            sunk_seen |= *sunk > 0;
            let landed = 3 - *sunk as usize;
            assert_eq!(count(&state, PieceKind::SupplyUnit), real0 + landed);
            assert_eq!(
                count(&state, PieceKind::DummySupplyUnit),
                dummy0 + landed / 3
            );
        }
        assert!(sunk_seen, "some seed sinks a supply unit");
    }

    #[test]
    fn twenty_percent_or_more_sinks_at_least_one_and_less_sinks_nothing_r_127() {
        assert_eq!(supply_sunk(3, 0), 0);
        assert_eq!(supply_sunk(3, 5), 0);
        assert_eq!(supply_sunk(3, 10), 0);
        assert_eq!(supply_sunk(3, 20), 1);
        assert_eq!(supply_sunk(3, 50), 1);
        assert_eq!(supply_sunk(10, 50), 5);
        assert_eq!(supply_sunk(0, 50), 0);
    }
}
