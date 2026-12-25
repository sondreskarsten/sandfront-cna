//! Guards and escape (28.2x): a captor turns infantry TOE points into
//! guard points standing with its prisoners; prisoners short of guards at
//! the end of their captor's truck convoy phase escape, rejoining their
//! side if friends are near and otherwise waiting as escapees until an
//! enemy recaptures them. Each guard point is a combat unit of its own
//! (28.22): one infantry TOE point, assault ratings 0/1, CPA 10, that
//! moves, reacts, retreats and fights as any other. Prisoners stay where
//! they are when it leaves; an enemy combat unit entering a hex with no
//! captor's combat unit in it frees them.

use crate::clock::Phase;
use crate::combat::strength::Class;
use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::{Location, Piece, PieceId, PieceKind};
use crate::prisoners::{PRISONER_CPA, add, held, take};
use crate::state::GameState;
use cna_data::characteristics::Rating;
use cna_data::cp::Cp;
use cna_data::map::{HexId, Settlement};
use cna_data::scenario::Side;
use cna_rules::movement::Mobility;
use std::cmp::Reverse;
use std::collections::{BTreeMap, BTreeSet, BinaryHeap};

/// Prisoners one guard keeps on the move (28.17, E-029).
pub const PER_GUARD: u32 = 5;

/// A guard's CPA (28.22).
pub(crate) const GUARD_CPA: i32 = 10;

/// The guards `points` marching prisoners need (28.17, E-029).
pub fn guards_needed(points: u32) -> u32 {
    points.div_ceil(PER_GUARD)
}

impl GameState {
    /// `side`'s guard counters in `hex`, the ones with most CP left first.
    pub(crate) fn guards_in(&self, side: Side, hex: &HexId) -> Vec<PieceId> {
        let mut out: Vec<&Piece> = self
            .pieces_at(hex)
            .into_iter()
            .filter(|p| p.side == side && p.guard.is_some() && p.toe > 0)
            .collect();
        out.sort_by_key(|p| (p.cp_spent, p.id.clone()));
        out.into_iter().map(|p| p.id.clone()).collect()
    }

    /// `side`'s guard points in `hex`.
    pub(crate) fn guards_at(&self, side: Side, hex: &HexId) -> u32 {
        self.guards_in(side, hex).len() as u32
    }

    /// The guard points on the map, by side and hex.
    pub(crate) fn guard_points(&self) -> BTreeMap<Side, BTreeMap<HexId, u32>> {
        let mut out: BTreeMap<Side, BTreeMap<HexId, u32>> = BTreeMap::new();
        for p in self.pieces.values().filter(|p| p.guard.is_some()) {
            if let Some(h) = p.hex() {
                *out.entry(p.side).or_default().entry(h.clone()).or_default() += p.toe;
            }
        }
        out
    }

    /// Puts a guard counter taken from `from` into `hex`, with its morale,
    /// cohesion and the CP it has spent (28.22).
    pub(crate) fn add_guard(&mut self, from: &PieceId, hex: &HexId) {
        let unit = self.pieces[from].clone();
        let nation = unit.nation.expect("a combat unit has a nation");
        let id = (1..)
            .map(|n| PieceId::from(format!("unit:{nation}:guard-{n}")))
            .find(|id| !self.pieces.contains_key(id))
            .expect("numbers do not run out");
        let mut guard = crate::setup::supply_piece(
            unit.side,
            PieceKind::Combat,
            id.clone(),
            Location::Hex(hex.clone()),
            None,
        );
        guard.nation = Some(nation);
        guard.toe = 1;
        guard.cpa = Some(Rating {
            value: Some(GUARD_CPA),
            mark: None,
            raw: GUARD_CPA.to_string(),
        });
        guard.morale = unit.morale;
        guard.cohesion = unit.cohesion;
        guard.cp_spent = unit.cp_spent;
        guard.cp_enemy_half = unit.cp_enemy_half;
        guard.cp_barraged = unit.cp_barraged;
        guard.guard = Some(from.clone());
        self.pieces.insert(id, guard);
    }

    /// The 10 Italian prisoner points in a camp at Benghazi and their one
    /// Commonwealth guard, printed at the start of Rommel's Arrival and the
    /// campaigns that begin with it.
    pub(crate) fn start_prisoners(&mut self, data: &Data) {
        if !["rommels-arrival", "short-campaign-game", "desert-fox-campaign"].contains(&data.slug()) {
            return;
        }
        let Some(hex) = data.map.place("benghazi").map(|p| p.hex.clone()) else { return };
        let from = self
            .pieces
            .values()
            .filter(|p| p.side == Side::Cw && p.kind == PieceKind::Combat && p.toe > 0)
            .min_by_key(|p| (p.hex().and_then(|h| data.map.distance(h, &hex, 40)).unwrap_or(u32::MAX), p.id.clone()))
            .map(|p| p.id.clone());
        if let Some(from) = from {
            *self.prisoners.entry(Side::Cw).or_default().entry(hex.clone()).or_default() += 10;
            self.add_guard(&from, &hex);
        }
    }

    /// Turns the guard points of a game saved before guards were counters
    /// into counters, from a combat unit of their side.
    pub(crate) fn guards_from_points(&mut self) {
        for (side, hexes) in std::mem::take(&mut self.guards) {
            for (hex, points) in hexes {
                let from = self
                    .pieces
                    .values()
                    .filter(|p| p.side == side && p.kind == PieceKind::Combat && p.guard.is_none())
                    .max_by_key(|p| (p.hex() == Some(&hex), std::cmp::Reverse(&p.id)))
                    .map(|p| p.id.clone());
                if let Some(from) = from {
                    (0..points).for_each(|_| self.add_guard(&from, &hex));
                }
            }
        }
    }

    /// Guards are detailed and released in phase C or in their owner's
    /// truck convoy phase, where its prisoners march (28.21).
    fn guard_phase(&self, player: Side) -> Result<(), Illegal> {
        let ok = self.clock.phase == Phase::Organisation
            || (self.clock.phase == Phase::TruckConvoy && self.phasing() == Some(player));
        if ok {
            Ok(())
        } else {
            Err(Illegal::new(
                "28.21",
                format!(
                    "guards are detailed in phase C or their side's phase H, not at {}",
                    self.clock
                ),
            ))
        }
    }

    /// `player`'s combat unit `piece` on the map, and its hex.
    fn guard_unit(&self, player: Side, piece: &PieceId) -> Result<HexId, Illegal> {
        let p = self
            .pieces
            .get(piece)
            .filter(|p| p.side == player && p.kind == PieceKind::Combat && p.guard.is_none())
            .ok_or_else(|| {
                Illegal::new(
                    "28.21",
                    format!("{piece} is not one of {player}'s combat units"),
                )
            })?;
        p.hex()
            .cloned()
            .ok_or_else(|| Illegal::new("28.21", format!("{piece} is not on the map")))
    }

    /// `Order::DetailGuards` (28.21): `points` of `piece`'s infantry TOE
    /// points become guard points in its hex. A unit keeps at least one
    /// TOE point.
    pub(crate) fn detail_guards(
        &mut self,
        data: &Data,
        player: Side,
        piece: &PieceId,
        points: u32,
    ) -> Result<Vec<Event>, Illegal> {
        self.guard_phase(player)?;
        let hex = self.guard_unit(player, piece)?;
        let p = &self.pieces[piece];
        let infantry: Vec<(Option<String>, u32)> = self
            .parts(data, p)
            .into_iter()
            .filter(|part| part.class == Class::Infantry)
            .map(|part| (part.weapon, part.points))
            .collect();
        let have: u32 = infantry.iter().map(|(_, n)| n).sum();
        if points == 0 || points > have {
            return Err(Illegal::new(
                "28.21",
                format!("{piece} has {have} infantry TOE points, not {points}"),
            ));
        }
        if points >= p.toe {
            return Err(Illegal::new(
                "28.21",
                format!("{piece} would have no TOE points left"),
            ));
        }
        let mut left = points;
        for (weapon, n) in infantry {
            for _ in 0..n.min(left) {
                let took = self.take_loss_entry(piece, weapon.as_deref());
                debug_assert!(took, "an infantry part has its points");
                left -= 1;
            }
        }
        (0..points).for_each(|_| self.add_guard(piece, &hex));
        Ok(vec![Event::GuardsDetailed {
            piece: piece.clone(),
            hex,
            points,
        }])
    }

    /// `Order::ReleaseGuards` (28.22): `points` of the guards taken from
    /// `piece` and standing in its hex rejoin it as infantry TOE points, never above its
    /// printed strength (19.61).
    pub(crate) fn release_guards(
        &mut self,
        data: &Data,
        player: Side,
        piece: &PieceId,
        points: u32,
    ) -> Result<Vec<Event>, Illegal> {
        self.guard_phase(player)?;
        let hex = self.guard_unit(player, piece)?;
        let there: Vec<PieceId> = self
            .guards_in(player, &hex)
            .into_iter()
            .filter(|id| self.pieces[id].guard.as_ref() == Some(piece))
            .collect();
        if points == 0 || points as usize > there.len() {
            return Err(Illegal::new(
                "28.22",
                format!("{} guard points of {piece} stand in {hex}, not {points}", there.len()),
            ));
        }
        let p = &self.pieces[piece];
        let Some(part) = self
            .parts(data, p)
            .into_iter()
            .find(|part| part.class == Class::Infantry)
        else {
            return Err(Illegal::new(
                "28.22",
                format!("{piece} has no infantry for guards to rejoin"),
            ));
        };
        let ceiling = self.toe_ceiling(data, p);
        if p.toe + points > ceiling {
            return Err(Illegal::new(
                "19.61",
                format!(
                    "{piece} would hold {} TOE points: at most {ceiling}",
                    p.toe + points
                ),
            ));
        }
        let unit = self.pieces.get_mut(piece).expect("checked");
        unit.toe += points;
        if let Some(name) = part.weapon {
            unit.weapons
                .iter_mut()
                .find(|w| w.weapon == name)
                .expect("a listed part is a weapon entry")
                .points += points;
        }
        for id in &there[..points as usize] {
            let guard = self.pieces.get_mut(id).expect("listed");
            guard.toe = 0;
            guard.location = Location::Eliminated;
        }
        Ok(vec![Event::GuardsReleased {
            piece: piece.clone(),
            hex,
            points,
        }])
    }

    /// At the end of the phasing side's truck convoy phase its prisoners
    /// short of guards escape (28.23): a hex marched into this phase keeps
    /// five a guard (28.17), one standing still keeps all with a guard.
    /// Escapees within 8 CP of a friendly combat unit rejoin their side
    /// (28.24); the rest wait in the hex (28.25).
    pub(crate) fn escape_unguarded(&mut self, data: &Data, events: &mut Vec<Event>) {
        let Some(captor) = self.phasing() else {
            return;
        };
        let own = captor.other();
        let held_here: Vec<(HexId, u32)> = self
            .prisoners
            .get(&captor)
            .map(|m| m.iter().map(|(h, n)| (h.clone(), *n)).collect())
            .unwrap_or_default();
        for (hex, points) in held_here {
            let guards = self.guards_at(captor, &hex);
            let kept = if self.marched.contains(&hex) {
                points.min(guards * PER_GUARD)
            } else if guards > 0 {
                points
            } else {
                0
            };
            let gone = points - kept;
            if gone == 0 {
                continue;
            }
            take(&mut self.prisoners, captor, &hex, gone);
            let near = self.friends_within(data, own, &hex, Cp::whole(PRISONER_CPA));
            let (rejoined, escapees) = if near { (gone, 0) } else { (0, gone) };
            if rejoined > 0 {
                *self.escaped.entry(own).or_default() += rejoined;
            }
            add(&mut self.escapees, own, &hex, escapees);
            events.push(Event::PrisonersEscaped {
                side: own,
                hex,
                rejoined,
                escapees,
            });
        }
    }

    /// A unit that escaped prisoners may reach: any friendly one, an HQ too
    /// (28.24).
    fn takes_escapees(p: &Piece, side: Side) -> bool {
        p.side == side && matches!(p.kind, PieceKind::Combat | PieceKind::Hq)
    }

    /// Whether a unit of `side` stands within `cpa` of `from` on foot,
    /// enemy units and ZOC ignored (28.24).
    fn friends_within(&self, data: &Data, side: Side, from: &HexId, cpa: Cp) -> bool {
        let friends: BTreeSet<&HexId> = self
            .pieces
            .values()
            .filter(|p| Self::takes_escapees(p, side))
            .filter_map(|p| p.hex())
            .collect();
        if friends.is_empty() {
            return false;
        }
        let blocked = BTreeSet::new();
        let mut best: BTreeMap<HexId, Cp> = BTreeMap::from([(from.clone(), Cp::ZERO)]);
        let mut queue = BinaryHeap::from([Reverse((Cp::ZERO, from.clone()))]);
        while let Some(Reverse((cp, at))) = queue.pop() {
            if friends.contains(&at) {
                return true;
            }
            if best.get(&at).is_some_and(|b| *b < cp) {
                continue;
            }
            for n in data.map.neighbours(&at) {
                let Some(c) = self.trace_step(data, Mobility::Foot, &blocked, &at, &n) else {
                    continue;
                };
                let next = cp + c;
                if next > cpa || best.get(&n).is_some_and(|b| *b <= next) {
                    continue;
                }
                best.insert(n.clone(), next);
                queue.push(Reverse((next, n)));
            }
        }
        false
    }

    /// In their side's truck convoy phase escapees walk up to 8 CP
    /// towards the nearest friendly unit or major city they can
    /// reach clear of the enemy, and rejoin on arrival (28.24). A group
    /// that passes no settlement goes without water and loses 10 %,
    /// rounded up.
    pub(crate) fn walk_escapees(&mut self, data: &Data, side: Side, events: &mut Vec<Event>) {
        let groups: Vec<(HexId, u32)> = self
            .escapees
            .get(&side)
            .map(|m| m.iter().map(|(h, n)| (h.clone(), *n)).collect())
            .unwrap_or_default();
        if groups.is_empty() {
            return;
        }
        let blocked = self.trace_blocked(data, side);
        for (from, points) in groups {
            let (path, rejoined) = self.way_home(data, side, &from, &blocked);
            let watered = path
                .iter()
                .any(|h| data.map.hex(h).is_some_and(|h| h.settlement.is_some()));
            let lost = if watered { 0 } else { points.div_ceil(10) };
            let left = points - lost;
            let to = path.last().expect("the start is on it").clone();
            take(&mut self.escapees, side, &from, points);
            if rejoined {
                *self.escaped.entry(side).or_default() += left;
            } else {
                add(&mut self.escapees, side, &to, left);
            }
            events.push(Event::EscapeesWalked {
                side,
                from,
                to,
                points: left,
                lost,
                rejoined,
            });
        }
    }

    /// The hexes escapees walk this phase, from `from`, and whether they
    /// end with friends.
    fn way_home(
        &self,
        data: &Data,
        side: Side,
        from: &HexId,
        blocked: &BTreeSet<HexId>,
    ) -> (Vec<HexId>, bool) {
        let home = |h: &HexId| {
            self.pieces_at(h)
                .into_iter()
                .any(|p| Self::takes_escapees(p, side))
                || data
                    .map
                    .hex(h)
                    .is_some_and(|x| x.settlement == Some(Settlement::MajorCity))
                    && self.holder(h) != Some(side.other())
        };
        let mut best: BTreeMap<HexId, (Cp, Option<HexId>)> =
            BTreeMap::from([(from.clone(), (Cp::ZERO, None))]);
        let mut queue = BinaryHeap::from([Reverse((Cp::ZERO, from.clone()))]);
        while let Some(Reverse((cp, at))) = queue.pop() {
            if best[&at].0 < cp {
                continue;
            }
            if home(&at) {
                let mut path = vec![at.clone()];
                while let Some(back) = &best[path.last().expect("not empty")].1 {
                    path.push(back.clone());
                }
                path.reverse();
                let reach = path
                    .iter()
                    .take_while(|h| best[*h].0 <= Cp::whole(PRISONER_CPA))
                    .count();
                let arrives = reach == path.len();
                path.truncate(reach);
                return (path, arrives);
            }
            for n in data.map.neighbours(&at) {
                let Some(c) = self.trace_step(data, Mobility::Foot, blocked, &at, &n) else {
                    continue;
                };
                let next = cp + c;
                if best.get(&n).is_some_and(|b| b.0 <= next) {
                    continue;
                }
                best.insert(n.clone(), (next, Some(at.clone())));
                queue.push(Reverse((next, n)));
            }
        }
        (vec![from.clone()], false)
    }

    /// `pieces` entered `at`: where the enemy holds prisoners there with
    /// no combat unit of its own, the prisoners go free (28.24); enemy escapees there are
    /// recaptured (28.26). Only a combat unit's arrival counts.
    pub(crate) fn free_prisoners(
        &mut self,
        data: &Data,
        pieces: &[PieceId],
        at: &HexId,
        events: &mut Vec<Event>,
    ) {
        let Some(side) = pieces
            .iter()
            .map(|id| &self.pieces[id])
            .find(|p| p.kind == PieceKind::Combat)
            .map(|p| p.side)
        else {
            return;
        };
        let enemy = side.other();
        let theirs = held(&self.prisoners, enemy, at);
        if theirs > 0 && !self.friendly_combat_in(at, enemy, &[]) {
            take(&mut self.prisoners, enemy, at, theirs);
            *self.escaped.entry(side).or_default() += theirs;
            events.push(Event::PrisonersFreed {
                side,
                hex: at.clone(),
                points: theirs,
            });
        }
        let escapees = held(&self.escapees, enemy, at);
        if escapees > 0 {
            take(&mut self.escapees, enemy, at, escapees);
            self.capture_prisoners(data, side, at, escapees, events);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::movement::test_support::{hex, moving, mv, pid};
    use crate::order::Order;

    const KRRC: &str = "unit:cw:1-krrc";

    fn graziani() -> Data {
        Data::load("grazianis-offensive").unwrap()
    }

    /// The Commonwealth's phase H of GT1 OpStage 1.
    fn convoy_phase(data: &Data) -> GameState {
        let mut state = moving(data, 3, Side::Cw);
        state.clock.phase = Phase::TruckConvoy;
        state.clock.segment = None;
        state
    }

    /// `n` guards of `side` in `at`, taken from any of its units.
    fn guards(state: &mut GameState, side: Side, at: &HexId, n: u32) {
        let from = state
            .pieces
            .values()
            .find(|p| p.side == side && p.kind == PieceKind::Combat && p.guard.is_none())
            .unwrap()
            .id
            .clone();
        (0..n).for_each(|_| state.add_guard(&from, at));
    }

    fn detail(piece: &str, points: u32) -> Order {
        Order::DetailGuards {
            piece: pid(piece),
            points,
        }
    }

    fn infantry(data: &Data, state: &GameState, piece: &str) -> u32 {
        state
            .parts(data, &state.pieces[&pid(piece)])
            .iter()
            .filter(|p| p.class == Class::Infantry)
            .map(|p| p.points)
            .sum()
    }

    #[test]
    fn infantry_points_become_guards_and_rejoin_28_21_28_22() {
        let data = graziani();
        let mut state = convoy_phase(&data);
        let at = state.pieces[&pid(KRRC)].hex().unwrap().clone();
        let (toe, inf) = (state.pieces[&pid(KRRC)].toe, infantry(&data, &state, KRRC));
        let events = state.apply(&data, Side::Cw, detail(KRRC, 2)).unwrap();
        assert_eq!(
            events,
            vec![Event::GuardsDetailed {
                piece: pid(KRRC),
                hex: at.clone(),
                points: 2,
            }]
        );
        assert_eq!(state.pieces[&pid(KRRC)].toe, toe - 2);
        assert_eq!(infantry(&data, &state, KRRC), inf - 2);
        assert_eq!(state.guards_at(Side::Cw, &at), 2);
        let release = Order::ReleaseGuards {
            piece: pid(KRRC),
            points: 2,
        };
        state.apply(&data, Side::Cw, release.clone()).unwrap();
        assert_eq!(state.pieces[&pid(KRRC)].toe, toe);
        assert_eq!(infantry(&data, &state, KRRC), inf);
        assert_eq!(state.guards_at(Side::Cw, &at), 0);
        let err = state.apply(&data, Side::Cw, release).unwrap_err();
        assert_eq!(err.case, "28.22");
    }

    #[test]
    fn guards_are_detailed_only_in_phase_c_or_their_sides_phase_h() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        let err = state.apply(&data, Side::Cw, detail(KRRC, 1)).unwrap_err();
        assert_eq!(err.case, "28.21");
        let toe = state.pieces[&pid(KRRC)].toe;
        let err = convoy_phase(&data)
            .apply(&data, Side::Cw, detail(KRRC, toe))
            .unwrap_err();
        assert_eq!(err.case, "28.21");
    }

    #[test]
    fn a_march_takes_a_guard_to_every_five_prisoners_28_17() {
        let data = graziani();
        let mut state = convoy_phase(&data);
        let (from, to) = (hex("E2020"), hex("E2021"));
        add(&mut state.prisoners, Side::Cw, &from, 12);
        guards(&mut state, Side::Cw, &from, 2);
        let march = Order::MarchPrisoners {
            from: from.clone(),
            path: vec![to.clone()],
            points: 12,
        };
        let err = state.apply(&data, Side::Cw, march.clone()).unwrap_err();
        assert_eq!(err.case, "28.17");
        guards(&mut state, Side::Cw, &from, 2);
        state.apply(&data, Side::Cw, march).unwrap();
        assert_eq!(state.guards_at(Side::Cw, &from), 1);
        assert_eq!(state.guards_at(Side::Cw, &to), 3);
    }

    /// A hex next to an Axis combat unit with nothing in it.
    fn by_the_axis(state: &GameState, data: &Data) -> HexId {
        state
            .pieces
            .values()
            .filter(|p| p.side == Side::Axis && p.kind == PieceKind::Combat)
            .filter_map(|p| p.hex())
            .flat_map(|h| data.map.neighbours(h))
            .find(|n| state.holder(n).is_none())
            .unwrap()
    }

    #[test]
    fn unguarded_prisoners_escape_at_the_end_of_phase_h_28_23_28_25() {
        let data = graziani();
        let mut state = convoy_phase(&data);
        let (far, near, camp) = (hex("E2020"), by_the_axis(&state, &data), hex("E2220"));
        add(&mut state.prisoners, Side::Cw, &far, 6);
        add(&mut state.prisoners, Side::Cw, &near, 4);
        add(&mut state.prisoners, Side::Cw, &camp, 12);
        guards(&mut state, Side::Cw, &camp, 1);
        let events = state.apply(&data, Side::Cw, Order::Pass).unwrap();
        assert!(events.contains(&Event::PrisonersEscaped {
            side: Side::Axis,
            hex: far.clone(),
            rejoined: 0,
            escapees: 6,
        }));
        assert!(events.contains(&Event::PrisonersEscaped {
            side: Side::Axis,
            hex: near.clone(),
            rejoined: 4,
            escapees: 0,
        }));
        // One guard keeps a camp standing still (28.17).
        assert_eq!(state.prisoners[&Side::Cw], [(camp, 12)].into());
        assert_eq!(state.escapees[&Side::Axis], [(far, 6)].into());
        assert_eq!(state.escaped[&Side::Axis], 4);
    }

    #[test]
    fn escapees_walk_to_friends_and_lose_a_tenth_without_water_28_24() {
        let data = graziani();
        let mut state = convoy_phase(&data);
        let from = hex("E2020");
        add(&mut state.escapees, Side::Axis, &from, 40);
        let mut left = 40;
        let mut at = from;
        for _ in 0..200 {
            let mut events = vec![];
            state.walk_escapees(&data, Side::Axis, &mut events);
            let [
                Event::EscapeesWalked {
                    from,
                    to,
                    points,
                    lost,
                    rejoined,
                    ..
                },
            ] = &events[..]
            else {
                panic!("{events:?}")
            };
            assert_eq!(*from, at);
            assert_eq!(points + lost, left);
            assert!([0, left.div_ceil(10)].contains(lost));
            left = *points;
            if *rejoined {
                assert_eq!(state.escaped.get(&Side::Axis), Some(&left));
                assert!(state.escapees.is_empty());
                return;
            }
            assert_ne!(to, from, "still on the way");
            assert_eq!(held(&state.escapees, Side::Axis, to), left);
            at = to.clone();
            if left == 0 {
                return;
            }
        }
        panic!("never home");
    }

    #[test]
    fn a_headquarters_is_a_friendly_unit_to_escapees_28_24() {
        let data = graziani();
        let mut state = convoy_phase(&data);
        let (from, near) = (hex("E2020"), hex("E2021"));
        let hq = state
            .pieces
            .values()
            .find(|p| p.side == Side::Axis && p.kind == PieceKind::Hq)
            .unwrap()
            .id
            .clone();
        assert!(!state.friends_within(&data, Side::Axis, &from, Cp::whole(PRISONER_CPA)));
        state.put(&hq, crate::piece::Location::Hex(near));
        assert!(state.friends_within(&data, Side::Axis, &from, Cp::whole(PRISONER_CPA)));
        add(&mut state.escapees, Side::Axis, &from, 10);
        state.walk_escapees(&data, Side::Axis, &mut vec![]);
        assert!(state.escapees.is_empty() && state.escaped[&Side::Axis] >= 9);
    }

    #[test]
    fn prisoners_marched_this_phase_keep_five_a_guard_28_17() {
        let data = graziani();
        let mut state = convoy_phase(&data);
        let at = hex("E2020");
        add(&mut state.prisoners, Side::Cw, &at, 12);
        guards(&mut state, Side::Cw, &at, 2);
        state.marched.insert(at.clone());
        state.apply(&data, Side::Cw, Order::Pass).unwrap();
        assert_eq!(held(&state.prisoners, Side::Cw, &at), 10);
        assert_eq!(held(&state.escapees, Side::Axis, &at), 2);
    }

    #[test]
    fn an_enemy_entering_frees_unprotected_prisoners_and_recaptures_escapees_28_26() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        let (first, second) = (hex("C3923"), hex("C3924"));
        add(&mut state.prisoners, Side::Axis, &first, 5);
        add(&mut state.escapees, Side::Axis, &second, 4);
        let events = state
            .apply(&data, Side::Cw, mv(&[KRRC], &["C3923", "C3924"]))
            .unwrap();
        assert!(events.contains(&Event::PrisonersFreed {
            side: Side::Cw,
            hex: first.clone(),
            points: 5,
        }));
        assert_eq!(state.escaped[&Side::Cw], 5);
        assert!(state.escapees.is_empty());
        assert_eq!(state.prisoners[&Side::Cw], [(second, 4)].into());
    }

    #[test]
    fn a_guard_is_an_infantry_unit_of_one_point_that_fights_and_blocks_28_22() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        let first = hex("C3923");
        guards(&mut state, Side::Axis, &first, 2);
        add(&mut state.prisoners, Side::Axis, &first, 5);
        let ids = state.guards_in(Side::Axis, &first);
        assert_eq!(ids.len(), 2);
        let guard = state.pieces[&ids[0]].clone();
        assert_eq!((guard.toe, guard.kind), (1, PieceKind::Combat));
        assert_eq!(state.cpa(&guard), Some(10));
        use crate::combat::strength::Kind;
        assert_eq!(state.raw_of(&data, &guard, Kind::Offence), 0);
        assert_eq!(state.raw_of(&data, &guard, Kind::Defence), 1);
        let err = state.apply(&data, Side::Cw, mv(&[KRRC], &["C3923"])).unwrap_err();
        assert_ne!(err.case, "28.24", "{err:?}");
        for id in &ids {
            state.put(id, Location::Hex(hex("C3724")));
        }
        assert_eq!(held(&state.prisoners, Side::Axis, &first), 5, "prisoners stay");
        let events = state.apply(&data, Side::Cw, mv(&[KRRC], &["C3923"])).unwrap();
        assert!(events.iter().any(|e| matches!(e, Event::PrisonersFreed { points: 5, .. })));
    }

    #[test]
    fn a_game_saved_with_guard_points_gets_counters_28_22() {
        let data = graziani();
        let mut state = convoy_phase(&data);
        let at = hex("E2020");
        add(&mut state.guards, Side::Cw, &at, 3);
        let back = GameState::from_json(&state.to_json().unwrap(), &data).unwrap();
        assert!(back.guards.is_empty());
        assert_eq!(back.guards_at(Side::Cw, &at), 3);
    }
}
