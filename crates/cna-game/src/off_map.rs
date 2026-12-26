//! Off-map movement (SPI 8.8x, 8.89): Axis land units move between the
//! Tunis, Tripoli and Tripolitania boxes and the map by whole
//! OpStages, one `MoveOffMap` a stage, spending the whole CPA each time;
//! a journey longer than a stage is in transit between its ends, and may
//! turn round. The map end is Nofilia, the road hex nearest the
//! Tripolitania box; more than 5 SP arriving together, or more than five
//! units of no stacking points (9.25), are strung along the road from it.
//! A unit may leave its box in the stage it lands there (8.86 as the
//! 1979 errata have it). The combined game charges the fuel
//! (8.83, 8.88); no breakdown is checked there (8.83).

use crate::clock::{Phase, Segment};
use crate::cycle::ZERO_POINT_UNITS;
use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::{Location, Piece, PieceId, PieceKind};
use crate::state::GameState;
use cna_data::cp::Cp;
use cna_data::map::{HexId, HexsideFeature, Map};
use cna_data::off_map::OffMapPlace;
use cna_data::scenario::{OffMapBox, Side};
use std::collections::BTreeMap;

/// SP that fit in one hex of an arriving column (8.8x).
const COLUMN_SP: u32 = 5;

/// How far the arriving column may stretch.
const COLUMN_HEXES: usize = 100;

/// Where a journey ends: a box, or the map at Nofilia.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum End {
    Box(OffMapBox),
    Map,
}

/// The end of a journey to `place` (8.81).
fn end_of(place: OffMapPlace) -> End {
    match place {
        OffMapPlace::Tunis => End::Box(OffMapBox::Tunisia),
        OffMapPlace::Gabes => End::Box(OffMapBox::Gabes),
        OffMapPlace::Tripoli => End::Box(OffMapBox::Tripoli),
        OffMapPlace::Tripolitania => End::Box(OffMapBox::Tripolitania),
        OffMapPlace::Nofilia => End::Map,
    }
}

/// The off-map place a box stands for; none for a box no land unit
/// moves through (Malta, Italy, Crete).
fn place_of(b: OffMapBox) -> Option<OffMapPlace> {
    match b {
        OffMapBox::Tunisia => Some(OffMapPlace::Tunis),
        OffMapBox::Gabes => Some(OffMapPlace::Gabes),
        OffMapBox::Tripoli => Some(OffMapPlace::Tripoli),
        OffMapBox::Tripolitania => Some(OffMapPlace::Tripolitania),
        OffMapBox::Malta | OffMapBox::ItalySicily | OffMapBox::Crete => None,
    }
}

/// Where an off-map move starts.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Origin {
    At(OffMapPlace),
    Transit {
        from: OffMapPlace,
        to: OffMapPlace,
        done: u8,
    },
}

/// The road hexes from a hex onward, that hex first.
fn road_from(map: &Map, start: &HexId) -> Vec<HexId> {
    let mut out = vec![start.clone()];
    let mut prev: Option<HexId> = None;
    while out.len() < COLUMN_HEXES {
        let cur = out.last().expect("never empty").clone();
        let next = map.neighbours(&cur).into_iter().find(|n| {
            prev.as_ref() != Some(n)
                && map
                    .hexside(&cur, n)
                    .is_some_and(|hs| hs.has(HexsideFeature::Road))
        });
        match next {
            Some(n) => {
                prev = Some(cur);
                out.push(n);
            }
            None => break,
        }
    }
    out
}

impl GameState {
    /// The coast road leaves map A in the hex west of Nofilia (8.85).
    pub(crate) fn western_exit() -> HexId {
        HexId::parse("A2802").expect("a hex id")
    }

    /// `Order::MoveOffMap`: the stack spends this OpStage moving toward
    /// `to` (8.8x).
    pub(crate) fn move_off_map(
        &mut self,
        data: &Data,
        player: Side,
        pieces: &[PieceId],
        to: OffMapPlace,
    ) -> Result<Vec<Event>, Illegal> {
        // Tank squadrons move in phase K (5.2).
        let squadrons = self.modules.breakdown
            && self.clock.phase == Phase::Repair
            && self.phasing() == Some(player)
            && pieces
                .iter()
                .all(|id| self.pieces.get(id).is_some_and(|p| p.kind == PieceKind::Workshop));
        // Ground support units move with the lorries (35.12).
        let squadrons = squadrons
            || self.clock.phase == Phase::TruckConvoy
                && self.phasing() == Some(player)
                && pieces
                    .iter()
                    .all(|id| self.pieces.get(id).is_some_and(|p| p.kind == PieceKind::GroundSupport));
        if !squadrons
            && (self.clock.phase != Phase::MovementCombat
                || self.clock.segment != Some(Segment::Movement))
        {
            return Err(Illegal::new(
                "8.8x",
                format!(
                    "off-map movement happens in a movement segment, not at {}",
                    self.clock
                ),
            ));
        }
        if player != Side::Axis {
            return Err(Illegal::new(
                "8.8x",
                "no Commonwealth land unit ever enters an off-map box",
            ));
        }
        let pieces = &self.carried(pieces)?;
        let Some(first) = pieces.first() else {
            return Err(Illegal::new("8.8x", "no pieces to move"));
        };
        let end = end_of(to);
        let exit = Self::western_exit();
        let mut origin: Option<Origin> = None;
        let mut cpa = u32::MAX;
        for (i, id) in pieces.iter().enumerate() {
            if pieces[..i].contains(id) {
                return Err(Illegal::new("8.8x", format!("{id} is listed twice")));
            }
            let p = self
                .pieces
                .get(id)
                .ok_or_else(|| Illegal::new("8.8x", format!("{id}: no such piece")))?;
            if p.side != player {
                return Err(Illegal::new("8.8x", format!("{id} is not {player}'s")));
            }
            if !squadrons {
                self.able_to_move(p)?;
            }
            if p.cp_spent != Cp::ZERO {
                return Err(Illegal::new(
                    "8.8x",
                    format!(
                        "{id} has spent CP this OpStage: off-map movement takes the whole stage"
                    ),
                ));
            }
            let here = match &p.location {
                Location::Box(b) => place_of(*b).map(Origin::At),
                Location::Transit { from, to, done } => Some(Origin::Transit {
                    from: *from,
                    to: *to,
                    done: *done,
                }),
                Location::Hex(h) if *h == exit => Some(Origin::At(OffMapPlace::Nofilia)),
                _ => None,
            };
            let Some(here) = here else {
                return Err(Illegal::new(
                    "8.8x",
                    format!("{id} is neither in a land box, in transit, nor in {exit}, where the road leaves the map"),
                ));
            };
            match origin {
                None => origin = Some(here),
                Some(o) if o != here => {
                    return Err(Illegal::new(
                        "8.8x",
                        format!("{id} is not where {first} is"),
                    ));
                }
                Some(_) => {}
            }
            cpa = cpa.min(self.cpa(p).expect("able to move"));
        }
        let origin = origin.expect("at least one piece");
        let stages = |a: OffMapPlace, b: OffMapPlace| {
            data.off_map.stages(a, b, cpa).ok_or_else(|| {
                Illegal::new("8.8x", format!("the chart has no road from {a} to {b}"))
            })
        };
        let (from, done) = match origin {
            Origin::At(a) => {
                if a == to {
                    return Err(Illegal::new("8.8x", format!("the stack is at {a} already")));
                }
                (a, 1)
            }
            Origin::Transit {
                from,
                to: heading,
                done,
            } => {
                if to == heading {
                    (from, done + 1)
                } else if to == from {
                    // Turning round: as far back as it has come.
                    (heading, stages(from, heading)?.saturating_sub(done) + 1)
                } else {
                    return Err(Illegal::new(
                        "8.8x",
                        format!("a stack between {from} and {heading} goes on or turns back"),
                    ));
                }
            }
        };
        let needed = stages(from, to)?;
        let mut events = Vec::new();
        let locations: Vec<Location> = if done >= needed {
            match end {
                End::Box(b) => vec![Location::Box(b); pieces.len()],
                End::Map => self.column_from(data, &exit, pieces)?,
            }
        } else {
            vec![Location::Transit { from, to, done }; pieces.len()]
        };
        for (id, location) in pieces.iter().zip(locations) {
            if matches!(location, Location::Hex(_)) {
                self.moved.insert(id.clone());
            }
            self.pieces.get_mut(id).expect("checked").location = location.clone();
            events.push(Event::MovedOffMap {
                piece: id.clone(),
                location,
            });
            let own = Cp::whole(self.cpa(&self.pieces[id]).expect("able to move"));
            self.charge(id, own, false, &mut events);
        }
        Ok(events)
    }

    /// Where an arriving column stands: 5 SP a hex along the road from
    /// the western exit (8.85), in the order given, with what already
    /// stands in each hex counted (9.31), and short of the enemy. A formation enters as one: what
    /// is attached stands with its parent (19.41).
    fn column_from(&self, data: &Data, exit: &HexId, pieces: &[PieceId]) -> Result<Vec<Location>, Illegal> {
        let mut road = road_from(&data.map, exit);
        let held = road.iter().position(|h| self.friendly_combat_in(h, Side::Cw, &[]));
        road.truncate(held.unwrap_or(road.len()));
        let no_room = || Illegal::new("8.85", format!("the road from {exit} has no room for the column"));
        if road.is_empty() {
            return Err(no_room());
        }
        let mut formations: Vec<(PieceId, Vec<PieceId>)> = Vec::new();
        for id in pieces {
            let mut root = id.clone();
            while let Some(on) = self.pieces[&root].attached_to.as_ref().map(PieceId::from)
                && pieces.contains(&on)
            {
                root = on;
            }
            match formations.iter_mut().find(|(r, _)| *r == root) {
                Some((_, members)) => members.push(id.clone()),
                None => formations.push((root, vec![id.clone()])),
            }
        }
        let mut placed: BTreeMap<PieceId, HexId> = BTreeMap::new();
        let mut i = 0;
        let mut filled = self.stacked(data, &road[0]);
        let mut small = self.small_units(data, &road[0]);
        for (_, members) in &formations {
            let (sp, none) = loop {
                let mut arrived = self.clone();
                for id in members {
                    arrived.pieces.get_mut(id).expect("checked").location = Location::Hex(road[i].clone());
                }
                let party: Vec<&Piece> = members.iter().map(|id| &arrived.pieces[id]).collect();
                let sp = arrived.points_of(data, &road[i], &party);
                let none = party.iter().filter(|p| arrived.is_small(data, p, &road[i])).count();
                let full = filled > 0 && filled + sp > COLUMN_SP || none > 0 && small + none > ZERO_POINT_UNITS;
                if !full {
                    break (sp, none);
                }
                if i + 1 == road.len() {
                    return Err(no_room());
                }
                i += 1;
                filled = self.stacked(data, &road[i]);
                small = self.small_units(data, &road[i]);
            };
            filled += sp;
            small += none;
            placed.extend(members.iter().map(|id| (id.clone(), road[i].clone())));
        }
        Ok(pieces.iter().map(|id| Location::Hex(placed[id].clone())).collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::movement::test_support::{hex, moving, mv, pid};
    use crate::order::Order;
    use crate::state::test_support::pass_stage;

    fn graziani() -> Data {
        Data::load("grazianis-offensive").unwrap()
    }

    fn snapshot(state: &GameState) -> String {
        serde_json::to_string(state).unwrap()
    }

    fn off_map(pieces: &[&str], to: OffMapPlace) -> Order {
        Order::MoveOffMap {
            pieces: pieces.iter().map(|s| pid(s)).collect(),
            to,
        }
    }

    /// On to the next OpStage's Axis movement segment, whoever holds
    /// the initiative by then.
    fn next_axis_movement(data: &Data, state: &mut GameState) {
        pass_stage(data, state);
        let holder = state.to_act().unwrap();
        state
            .apply(
                data,
                holder,
                Order::DeclareInitiative {
                    player_a: Side::Axis,
                },
            )
            .unwrap();
        state.apply(data, Side::Axis, Order::Pass).unwrap();
        assert_eq!(state.clock.segment, Some(Segment::Movement));
    }

    #[test]
    fn the_road_from_nofilia() {
        let data = graziani();
        let road = road_from(&data.map, &hex("A2703"));
        assert_eq!(&road[..3], &[hex("A2703"), hex("A2704"), hex("A2604")]);
    }

    #[test]
    fn a_fast_unit_reaches_the_map_from_tripolitania_in_one_stage() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Axis);
        let tanks = pid("unit:it:lxiil-tank-bn");
        state.put(&tanks, Location::Box(OffMapBox::Tripolitania));
        // Landing this stage does not hold it back (8.86, 1979 errata).
        state.pieces.get_mut(&tanks).unwrap().landed = true;
        state.stand_alone(&pid("unit:it:xvii-libyan-bn"));
        let before = snapshot(&state);
        // Not the Commonwealth's; not from the map except at Nofilia; not
        // to where it is.
        let err = state
            .apply(
                &data,
                Side::Cw,
                off_map(&["unit:cw:1-krrc"], OffMapPlace::Tripoli),
            )
            .unwrap_err();
        assert_eq!(err.case, "5.2");
        let err = state
            .apply(
                &data,
                Side::Axis,
                off_map(&["unit:it:xvii-libyan-bn"], OffMapPlace::Tripoli),
            )
            .unwrap_err();
        assert_eq!(err.case, "8.8x");
        let err = state
            .apply(
                &data,
                Side::Axis,
                off_map(&["unit:it:lxiil-tank-bn"], OffMapPlace::Tripolitania),
            )
            .unwrap_err();
        assert_eq!(err.case, "8.8x");
        assert_eq!(snapshot(&state), before);
        // CPA 25, its CV33s': one stage to Nofilia, the whole CPA spent.
        let events = state
            .apply(
                &data,
                Side::Axis,
                off_map(&["unit:it:lxiil-tank-bn"], OffMapPlace::Nofilia),
            )
            .unwrap();
        assert_eq!(
            events[0],
            Event::MovedOffMap {
                piece: tanks.clone(),
                location: Location::Hex(hex("A2802"))
            }
        );
        assert_eq!(state.pieces[&tanks].cp_spent, Cp::whole(25));
        // Not again this stage; next stage it may leave from Nofilia.
        let err = state
            .apply(
                &data,
                Side::Axis,
                off_map(&["unit:it:lxiil-tank-bn"], OffMapPlace::Tripolitania),
            )
            .unwrap_err();
        assert_eq!(err.case, "8.8x");
        next_axis_movement(&data, &mut state);
        state
            .apply(
                &data,
                Side::Axis,
                off_map(&["unit:it:lxiil-tank-bn"], OffMapPlace::Tripolitania),
            )
            .unwrap();
        assert_eq!(
            state.pieces[&tanks].location,
            Location::Box(OffMapBox::Tripolitania)
        );
        let err = state
            .apply(
                &data,
                Side::Axis,
                mv(&["unit:it:lxiil-tank-bn"], &["A2704"]),
            )
            .unwrap_err();
        assert_eq!(err.case, "8.1x");
    }

    #[test]
    fn a_unit_may_stand_in_gabes_8_81() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Axis);
        let tanks = pid("unit:it:lxiil-tank-bn");
        state.put(&tanks, Location::Box(OffMapBox::Tripoli));
        let mut far = state.clone();
        state
            .apply(
                &data,
                Side::Axis,
                off_map(&["unit:it:lxiil-tank-bn"], OffMapPlace::Gabes),
            )
            .unwrap();
        assert_eq!(state.pieces[&tanks].location, Location::Box(OffMapBox::Gabes));
        // Tunis itself is two stages away at CPA 30 (the tunis/tripoli
        // row), not the one of gabes/tripoli.
        far.apply(
            &data,
            Side::Axis,
            off_map(&["unit:it:lxiil-tank-bn"], OffMapPlace::Tunis),
        )
        .unwrap();
        assert_eq!(
            far.pieces[&tanks].location,
            Location::Transit {
                from: OffMapPlace::Tripoli,
                to: OffMapPlace::Tunis,
                done: 1
            }
        );
    }

    #[test]
    fn a_slow_unit_is_in_transit_and_may_turn_round() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Axis);
        let bn = pid("unit:it:xvii-libyan-bn");
        state.put(&bn, Location::Box(OffMapBox::Tripoli));
        // CPA 10: three stages Tripoli to Tripolitania.
        state
            .apply(
                &data,
                Side::Axis,
                off_map(&["unit:it:xvii-libyan-bn"], OffMapPlace::Tripolitania),
            )
            .unwrap();
        let transit = |done| Location::Transit {
            from: OffMapPlace::Tripoli,
            to: OffMapPlace::Tripolitania,
            done,
        };
        assert_eq!(state.pieces[&bn].location, transit(1));
        assert_eq!(state.pieces[&bn].cp_spent, Cp::whole(10));
        next_axis_movement(&data, &mut state);
        // Only on or back.
        let err = state
            .apply(
                &data,
                Side::Axis,
                off_map(&["unit:it:xvii-libyan-bn"], OffMapPlace::Tunis),
            )
            .unwrap_err();
        assert_eq!(err.case, "8.8x");
        state
            .apply(
                &data,
                Side::Axis,
                off_map(&["unit:it:xvii-libyan-bn"], OffMapPlace::Tripolitania),
            )
            .unwrap();
        assert_eq!(state.pieces[&bn].location, transit(2));
        // Back toward Tripoli: two stages out, two back.
        next_axis_movement(&data, &mut state);
        state
            .apply(
                &data,
                Side::Axis,
                off_map(&["unit:it:xvii-libyan-bn"], OffMapPlace::Tripoli),
            )
            .unwrap();
        assert_eq!(
            state.pieces[&bn].location,
            Location::Transit {
                from: OffMapPlace::Tripolitania,
                to: OffMapPlace::Tripoli,
                done: 2
            }
        );
        next_axis_movement(&data, &mut state);
        state
            .apply(
                &data,
                Side::Axis,
                off_map(&["unit:it:xvii-libyan-bn"], OffMapPlace::Tripoli),
            )
            .unwrap();
        assert_eq!(
            state.pieces[&bn].location,
            Location::Box(OffMapBox::Tripoli)
        );
    }

    #[test]
    fn a_big_column_is_strung_along_the_road() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Axis);
        // Six Libyan battalions (6 SP) at CPA 10 from Tripolitania: three
        // stages, then 5 SP at Nofilia and 1 at A2703.
        let ids = [
            "unit:it:ix-libyan-bn",
            "unit:it:viii-libyan-bn",
            "unit:it:x-libyan-bn",
            "unit:it:xi-libyan-bn",
            "unit:it:xvii-libyan-bn",
            "unit:it:xix-libyan-bn",
        ];
        for id in ids {
            state.put(&pid(id), Location::Box(OffMapBox::Tripolitania));
        }
        for _ in 0..2 {
            state
                .apply(&data, Side::Axis, off_map(&ids, OffMapPlace::Nofilia))
                .unwrap();
            next_axis_movement(&data, &mut state);
        }
        state
            .apply(&data, Side::Axis, off_map(&ids, OffMapPlace::Nofilia))
            .unwrap();
        for id in &ids[..5] {
            assert_eq!(state.pieces[&pid(id)].hex(), Some(&hex("A2802")));
        }
        assert_eq!(state.pieces[&pid(ids[5])].hex(), Some(&hex("A2703")));
        assert!(state.moved.contains(&pid(ids[5])));
    }

    #[test]
    fn later_arrivals_stand_behind_those_on_the_road_9_31() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Axis);
        let ids = [
            "unit:it:ix-libyan-bn",
            "unit:it:viii-libyan-bn",
            "unit:it:x-libyan-bn",
            "unit:it:xi-libyan-bn",
            "unit:it:xvii-libyan-bn",
            "unit:it:xix-libyan-bn",
        ]
        .map(pid);
        for id in &ids[..4] {
            state.put(id, Location::Hex(hex("A2802")));
        }
        for id in &ids[4..] {
            state.put(id, Location::Box(OffMapBox::Tripolitania));
        }
        let column = state.column_from(&data, &hex("A2802"), &ids[4..]).unwrap();
        assert_eq!(column, [Location::Hex(hex("A2802")), Location::Hex(hex("A2703"))]);
        state.put(&ids[4], Location::Hex(hex("A2802")));
        let column = state.column_from(&data, &hex("A2802"), &ids[5..]).unwrap();
        assert_eq!(column, [Location::Hex(hex("A2703"))]);
        let foe = state.pieces.values().find(|p| p.side == Side::Cw && state.is_combatant(p)).unwrap();
        let foe = foe.id.clone();
        state.put(&foe, Location::Hex(hex("A2703")));
        let err = state.column_from(&data, &hex("A2802"), &ids[5..]).unwrap_err();
        assert_eq!(err.case, "8.85");
    }

    #[test]
    fn six_companies_do_not_enter_in_one_hex_9_25() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Axis);
        let ids = [
            "unit:it:ix-libyan-bn",
            "unit:it:viii-libyan-bn",
            "unit:it:x-libyan-bn",
            "unit:it:xi-libyan-bn",
            "unit:it:xvii-libyan-bn",
            "unit:it:xix-libyan-bn",
        ];
        for id in ids {
            let p = state.pieces.get_mut(&pid(id)).unwrap();
            p.parent = None;
            p.attached_to = None;
            p.equivalent = Some(cna_data::characteristics::Equivalent::Company);
            p.location = Location::Box(OffMapBox::Tripolitania);
        }
        let column = state.column_from(&data, &hex("A2703"), &ids.map(pid)).unwrap();
        assert_eq!(column[4], Location::Hex(hex("A2703")));
        assert_eq!(column[5], Location::Hex(hex("A2704")));
    }

    #[test]
    fn a_formation_enters_the_map_in_one_hex() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Axis);
        // The 1st CCNN division (5 SP) behind one Libyan battalion: too
        // much for A2703 together, so the whole division stands at A2704.
        let first = pid("unit:it:ix-libyan-bn");
        state.put(&first, Location::Box(OffMapBox::Tripolitania));
        let hq = state
            .pieces
            .values()
            .find(|p| p.kind == PieceKind::Hq && p.hex() == Some(&hex("C4218")) && p.attached_to.is_none())
            .unwrap()
            .id
            .clone();
        let division = state.carried(std::slice::from_ref(&hq)).unwrap();
        assert!(division.len() > 4);
        let mut ids = vec![first];
        ids.extend(division.iter().cloned());
        let column = state.column_from(&data, &hex("A2703"), &ids).unwrap();
        assert_eq!(column[0], Location::Hex(hex("A2703")));
        assert!(column[1..].iter().all(|at| *at == Location::Hex(hex("A2704"))));
    }

    #[test]
    fn an_off_map_move_carries_what_is_attached() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Axis);
        let (tanks, hq) = (pid("unit:it:iim-tank-bn"), pid("unit:it:maletti-div-hq"));
        let unit = hq.unit();
        let ids: Vec<PieceId> = state.pieces.keys().cloned().collect();
        for id in ids {
            let p = state.pieces.get_mut(&id).unwrap();
            if p.attached_to == unit && id != tanks {
                p.attached_to = None;
            }
        }
        for id in [&tanks, &hq] {
            state.pieces.get_mut(id).unwrap().location = Location::Box(OffMapBox::Tripolitania);
        }
        assert_eq!(state.pieces[&tanks].attached_to, unit);
        state
            .apply(
                &data,
                Side::Axis,
                off_map(&["unit:it:maletti-div-hq"], OffMapPlace::Nofilia),
            )
            .unwrap();
        assert_eq!(state.pieces[&tanks].location, state.pieces[&hq].location);
        assert_ne!(
            state.pieces[&hq].location,
            Location::Box(OffMapBox::Tripolitania)
        );
    }
}
