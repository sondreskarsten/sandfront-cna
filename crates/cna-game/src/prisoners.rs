//! Prisoners (§28): the infantry a surrender or a close assault's
//! capture roll takes become the captor's prisoner points, standing with
//! the captor; the captor marches them in its truck convoy phase to a
//! departure hex, where they leave play, a guard to every five on the
//! march (`guards.rs`).

use crate::clock::Phase;
use crate::combat::strength::Class;
use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::{Location, PieceId, PieceKind};
use crate::state::GameState;
use crate::zoc::Zoc;
use cna_data::cp::Cp;
use cna_data::map::HexId;
use cna_data::off_map::OffMapPlace;
use cna_data::scenario::Side;
use cna_rules::movement::Mobility;
use std::collections::BTreeMap;

/// What prisoner points walk per phase H (28.13).
pub const PRISONER_CPA: u32 = 8;
/// How far prisoners go free of cost as they are taken (28.12).
pub const FREE_HEXES: usize = 3;
/// The most prisoner points in one hex (28.14).
pub const MAX_PER_HEX: u32 = 40;

/// Where `captor`'s prisoners leave play (28.15): Alexandria and Cairo
/// for the Commonwealth; for the Axis, A2802, the hex units leave by for
/// the Tripolitania box, R-132's departure point, which they reach after
/// the off-map chart's stages at their CPA (8.89).
pub fn departure_hexes(data: &Data, captor: Side) -> Vec<HexId> {
    match captor {
        Side::Cw => ["cairo", "alexandria-east", "alexandria-west"]
            .iter()
            .flat_map(|id| {
                data.map
                    .place(id)
                    .expect("places.json has Cairo and Alexandria")
                    .hexes
                    .clone()
            })
            .collect(),
        Side::Axis => vec![GameState::western_exit()],
    }
}

/// Adds `points` to `map[side][hex]`.
pub(crate) fn add(
    map: &mut BTreeMap<Side, BTreeMap<HexId, u32>>,
    side: Side,
    hex: &HexId,
    points: u32,
) {
    if points > 0 {
        *map.entry(side).or_default().entry(hex.clone()).or_default() += points;
    }
}

/// Takes `points` from `map[side][hex]`, dropping empty entries; the
/// caller has checked there are that many.
pub(crate) fn take(
    map: &mut BTreeMap<Side, BTreeMap<HexId, u32>>,
    side: Side,
    hex: &HexId,
    points: u32,
) {
    if points == 0 {
        return;
    }
    let mine = map.get_mut(&side).expect("checked");
    let left = mine.get_mut(hex).expect("checked");
    *left -= points;
    if *left == 0 {
        mine.remove(hex);
    }
    if mine.is_empty() {
        map.remove(&side);
    }
}

/// `map[side][hex]`, or zero.
pub(crate) fn held(map: &BTreeMap<Side, BTreeMap<HexId, u32>>, side: Side, hex: &HexId) -> u32 {
    map.get(&side)
        .and_then(|m| m.get(hex))
        .copied()
        .unwrap_or(0)
}

impl GameState {
    /// The prisoner points `ids` yield on surrendering (28.11): their
    /// infantry TOE points; an HQ with none yields one (3.36). With
    /// captured equipment (R-152) a gun or vehicle unit yields none (its
    /// points are equipment) and any other unit all its points, heavy
    /// weapons included. Read before their losses are taken.
    pub(crate) fn prisoner_points(&self, data: &Data, ids: &[PieceId]) -> u32 {
        ids.iter()
            .map(|id| {
                let p = &self.pieces[id];
                if self.modules.captured_equipment {
                    return match self.spoil_of(data, p) {
                        Some(_) => 0,
                        None if p.toe == 0 && p.kind == PieceKind::Hq => 1,
                        None => p.toe,
                    };
                }
                let infantry: u32 = self
                    .parts(data, p)
                    .iter()
                    .filter(|part| part.class == Class::Infantry)
                    .map(|part| part.points)
                    .sum();
                if infantry == 0 && p.kind == PieceKind::Hq {
                    1
                } else {
                    infantry
                }
            })
            .sum()
    }

    /// `captor` takes `points` prisoners in `hex` (28.11); in a
    /// departure hex they leave play at once (28.15).
    pub(crate) fn capture_prisoners(
        &mut self,
        data: &Data,
        captor: Side,
        hex: &HexId,
        points: u32,
        events: &mut Vec<Event>,
    ) {
        if points == 0 {
            return;
        }
        events.push(Event::PrisonersTaken {
            side: captor,
            hex: hex.clone(),
            points,
        });
        self.add_prisoners(data, captor, hex, points, events);
        let here = held(&self.prisoners, captor, hex);
        if here == 0 {
            return;
        }
        add(&mut self.fresh_prisoners, captor, hex, points);
        self.spread_prisoners(data, captor, hex, here.saturating_sub(MAX_PER_HEX), events);
    }

    /// The points just taken in `hex` past the 40 it holds (28.14) go to
    /// the nearest hexes the captor could place them in (28.12); what
    /// finds no room stays.
    fn spread_prisoners(
        &mut self,
        data: &Data,
        captor: Side,
        hex: &HexId,
        mut over: u32,
        events: &mut Vec<Event>,
    ) {
        let mut paths = std::collections::VecDeque::from([Vec::<HexId>::new()]);
        let mut seen = std::collections::BTreeSet::from([hex.clone()]);
        while over > 0
            && let Some(path) = paths.pop_front()
        {
            let at = path.last().unwrap_or(hex).clone();
            for to in data.map.neighbours(&at) {
                if over == 0 || seen.contains(&to) || self.free_step(data, captor, &at, &to).is_err()
                {
                    continue;
                }
                seen.insert(to.clone());
                let mut path = path.clone();
                path.push(to.clone());
                let room = if departure_hexes(data, captor).contains(&to) {
                    over
                } else {
                    MAX_PER_HEX.saturating_sub(held(&self.prisoners, captor, &to))
                };
                let n = over.min(room).min(held(&self.fresh_prisoners, captor, hex));
                if n > 0 {
                    self.carry_prisoners(data, captor, hex, &path, n, events);
                    over -= n;
                }
                if path.len() < FREE_HEXES && !departure_hexes(data, captor).contains(&to) {
                    paths.push_back(path);
                }
            }
        }
    }

    /// Whether prisoners may go from `at` into `to` as they are taken:
    /// not through what foot cannot cross, nor into a hex an enemy unit
    /// holds or controls (28.12).
    fn free_step(&self, data: &Data, captor: Side, at: &HexId, to: &HexId) -> Result<(), Illegal> {
        if !data.map.adjacent(at, to) {
            return Err(Illegal::new(
                "8.1x",
                format!("{to} is not adjacent to {at}"),
            ));
        }
        if let Some(enemy) = self
            .pieces
            .values()
            .find(|q| q.side != captor && q.kind.holds_ground() && q.hex() == Some(to))
        {
            return Err(Illegal::new(
                "28.12",
                format!("{to} holds the enemy unit {}", enemy.id),
            ));
        }
        if !self.friendly_combat_in(to, captor, &[]) && self.zoc_at(data, to, captor) != Zoc::Clear
        {
            return Err(Illegal::new(
                "28.12",
                format!("{to} is enemy-controlled: prisoners do not enter it"),
            ));
        }
        if self
            .trace_step(data, Mobility::Foot, &Default::default(), at, to)
            .is_none()
        {
            return Err(Illegal::new(
                "8.37",
                format!("prisoners may not walk from {at} into {to}"),
            ));
        }
        Ok(())
    }

    /// Moves `points` just taken in `from` along `path`, free of cost.
    fn carry_prisoners(
        &mut self,
        data: &Data,
        captor: Side,
        from: &HexId,
        path: &[HexId],
        points: u32,
        events: &mut Vec<Event>,
    ) {
        take(&mut self.fresh_prisoners, captor, from, points);
        take(&mut self.prisoners, captor, from, points);
        events.push(Event::PrisonersMarched {
            side: captor,
            path: std::iter::once(from.clone())
                .chain(path.iter().cloned())
                .collect(),
            points,
            cp: Cp::ZERO,
        });
        self.add_prisoners(data, captor, path.last().expect("a path"), points, events);
    }

    /// `Order::MarchPrisoners` right after a surrender (28.12): the
    /// captor places `points` of the prisoners just taken in `from` up
    /// to three hexes away, free of cost and without guards.
    pub(crate) fn place_prisoners(
        &mut self,
        data: &Data,
        player: Side,
        from: &HexId,
        path: &[HexId],
        points: u32,
    ) -> Result<Vec<Event>, Illegal> {
        let fresh = held(&self.fresh_prisoners, player, from).min(held(&self.prisoners, player, from));
        if points == 0 || points > fresh {
            return Err(Illegal::new(
                "28.12",
                format!("{player} has just taken {fresh} prisoner points in {from}, not {points}"),
            ));
        }
        let Some(to) = path.last() else {
            return Err(Illegal::new("28.12", "a placement needs a path"));
        };
        if path.len() > FREE_HEXES {
            return Err(Illegal::new(
                "28.12",
                format!("prisoners go {FREE_HEXES} hexes at most as they are taken"),
            ));
        }
        let mut at = from;
        for step in path {
            self.free_step(data, player, at, step)?;
            at = step;
        }
        let there = held(&self.prisoners, player, to);
        if !departure_hexes(data, player).contains(to) && there + points > MAX_PER_HEX {
            return Err(Illegal::new(
                "28.14",
                format!(
                    "{to} would hold {} prisoner points: at most {MAX_PER_HEX}",
                    there + points
                ),
            ));
        }
        let mut events = Vec::new();
        self.carry_prisoners(data, player, from, path, points, &mut events);
        Ok(events)
    }

    fn add_prisoners(
        &mut self,
        data: &Data,
        captor: Side,
        hex: &HexId,
        points: u32,
        events: &mut Vec<Event>,
    ) {
        if captor == Side::Axis && departure_hexes(data, captor).contains(hex) {
            let stages = data
                .off_map
                .stages(
                    OffMapPlace::Nofilia,
                    OffMapPlace::Tripolitania,
                    PRISONER_CPA,
                )
                .expect("the off-map chart has Nofilia to Tripolitania");
            self.prisoners_off_map
                .entry(captor)
                .or_default()
                .push((points, stages));
            events.push(Event::PrisonersLeftMap {
                side: captor,
                points,
                stages,
            });
        } else if departure_hexes(data, captor).contains(hex) {
            *self.prisoners_out.entry(captor).or_default() += points;
            events.push(Event::PrisonersGone {
                side: captor,
                hex: hex.clone(),
                points,
            });
        } else {
            add(&mut self.prisoners, captor, hex, points);
        }
    }

    /// At the start of `side`'s phase H its prisoners off map go one
    /// stage on; those that reach the Tripolitania box leave play (R-132).
    pub(crate) fn prisoners_off_map_on(
        &mut self,
        data: &Data,
        side: Side,
        events: &mut Vec<Event>,
    ) {
        let Some(going) = self.prisoners_off_map.get_mut(&side) else {
            return;
        };
        let mut arrived = 0;
        going.retain_mut(|(points, stages)| {
            *stages = stages.saturating_sub(1);
            if *stages == 0 {
                arrived += *points;
            }
            *stages > 0
        });
        if going.is_empty() {
            self.prisoners_off_map.remove(&side);
        }
        if arrived > 0 {
            *self.prisoners_out.entry(side).or_default() += arrived;
            events.push(Event::PrisonersGone {
                side,
                hex: departure_hexes(data, side)[0].clone(),
                points: arrived,
            });
        }
    }

    /// Whether the phasing side holds prisoners that may march (28.13),
    /// or guards it may release (28.22).
    pub(crate) fn prisoners_to_handle(&self) -> bool {
        self.phasing().is_some_and(|side| {
            self.pieces.values().any(|p| p.side == side && p.guard.is_some() && p.hex().is_some())
                || self
                    .prisoners
                    .get(&side)
                    .is_some_and(|m| m.keys().any(|h| !self.marched.contains(h)))
        })
    }

    /// `Order::MarchPrisoners` (28.13–28.15): in the captor's truck
    /// convoy phase, `points` of its prisoners in `from` walk `path` for
    /// at most 8 CP as foot infantry, never into an enemy hex nor one an
    /// enemy ZOC reaches without a friendly combat unit, at most 40 to a
    /// hex; at a departure hex they leave play.
    pub(crate) fn march_prisoners(
        &mut self,
        data: &Data,
        player: Side,
        from: &HexId,
        path: &[HexId],
        points: u32,
    ) -> Result<Vec<Event>, Illegal> {
        if self.clock.phase != Phase::TruckConvoy || self.phasing() != Some(player) {
            return Err(Illegal::new(
                "28.13",
                format!(
                    "prisoners march in their captor's truck convoy phase, not at {}",
                    self.clock
                ),
            ));
        }
        let holding = held(&self.prisoners, player, from);
        if points == 0 || points > holding {
            return Err(Illegal::new(
                "28.13",
                format!("{player} holds {holding} prisoner points in {from}, not {points}"),
            ));
        }
        if self.marched.contains(from) {
            return Err(Illegal::new(
                "28.13",
                format!("the prisoners in {from} marched there this phase: no further"),
            ));
        }
        let Some(to) = path.last() else {
            return Err(Illegal::new("28.13", "a march needs a path"));
        };
        let guards = crate::guards::guards_needed(points);
        let guarding = self.guards_at(player, from);
        if guarding < guards {
            return Err(Illegal::new(
                "28.17",
                format!(
                    "{points} prisoner points march with {guards} guards: {from} has {guarding} (E-029)"
                ),
            ));
        }
        let departures = departure_hexes(data, player);
        let none = Default::default();
        let mut cp = Cp::ZERO;
        let mut at = from;
        for (i, step) in path.iter().enumerate() {
            if step == from {
                return Err(Illegal::new(
                    "28.13",
                    format!("the march comes back to {from}, where it started"),
                ));
            }
            self.free_step(data, player, at, step)?;
            let Some(c) = self.trace_step(data, Mobility::Foot, &none, at, step) else {
                return Err(Illegal::new(
                    "8.37",
                    format!("prisoners may not walk from {at} into {step}"),
                ));
            };
            cp += c;
            if cp > Cp::whole(PRISONER_CPA) {
                return Err(Illegal::new(
                    "28.13",
                    format!("the march costs {cp} CP by {step}: prisoners have {PRISONER_CPA}"),
                ));
            }
            if departures.contains(step) && i + 1 < path.len() {
                return Err(Illegal::new(
                    "28.15",
                    format!("prisoners leave play on entering {step}: the path ends there"),
                ));
            }
            at = step;
        }
        let escort: Vec<PieceId> = self
            .guards_in(player, from)
            .into_iter()
            .filter(|id| self.pieces[id].cp_spent + cp <= Cp::whole(crate::guards::GUARD_CPA as u32))
            .take(guards as usize)
            .collect();
        if escort.len() < guards as usize {
            return Err(Illegal::new(
                "28.22",
                format!("only {} of the {guards} guards have {cp} CP left", escort.len()),
            ));
        }
        let there = held(&self.prisoners, player, to);
        if !departures.contains(to) && there + points > MAX_PER_HEX {
            return Err(Illegal::new(
                "28.14",
                format!(
                    "{to} would hold {} prisoner points: at most {MAX_PER_HEX}",
                    there + points
                ),
            ));
        }
        take(&mut self.prisoners, player, from, points);
        for id in escort {
            let guard = self.pieces.get_mut(&id).expect("listed");
            guard.location = Location::Hex(to.clone());
            guard.cp_spent = guard.cp_spent + cp;
        }
        let mut events = vec![Event::PrisonersMarched {
            side: player,
            path: std::iter::once(from.clone())
                .chain(path.iter().cloned())
                .collect(),
            points,
            cp,
        }];
        self.add_prisoners(data, player, to, points, &mut events);
        self.marched.insert(to.clone());
        Ok(events)
    }

    /// 28.18. Trucks carry `points` prisoners and their guards from the hex
    /// of `guard` to `to` for `cp`. The guards ride, so they do not need the
    /// CP of a march on foot.
    pub(crate) fn haul_prisoners(
        &mut self,
        data: &Data,
        guard: &PieceId,
        to: &HexId,
        points: u32,
        cp: Cp,
    ) -> Result<Vec<Event>, Illegal> {
        let side = self.pieces[guard].side;
        let Some(from) = self.pieces[guard].hex().cloned() else {
            return Err(Illegal::new("28.18", "the guard is not on the map"));
        };
        let guards = crate::guards::guards_needed(points);
        let there = held(&self.prisoners, side, to);
        if self.clock.phase != Phase::TruckConvoy
            || self.phasing() != Some(side)
            || points == 0
            || points > held(&self.prisoners, side, &from)
            || self.marched.contains(&from)
            || self.guards_at(side, &from) < guards
            || !departure_hexes(data, side).contains(to) && there + points > MAX_PER_HEX
        {
            return Err(Illegal::new(
                "28.18",
                format!("no trucks may carry {points} prisoner points from {from} to {to} now"),
            ));
        }
        let escort: Vec<PieceId> = self
            .guards_in(side, &from)
            .into_iter()
            .take(guards as usize)
            .collect();
        take(&mut self.prisoners, side, &from, points);
        for id in escort {
            let p = self.pieces.get_mut(&id).expect("listed");
            p.location = Location::Hex(to.clone());
            p.cp_spent += cp.min(Cp::whole(crate::guards::GUARD_CPA as u32));
        }
        let mut events = vec![Event::PrisonersMarched {
            side,
            path: vec![from, to.clone()],
            points,
            cp,
        }];
        self.add_prisoners(data, side, to, points, &mut events);
        self.marched.insert(to.clone());
        Ok(events)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::movement::test_support::{hex, moving, mv, pid};
    use crate::order::Order;
    use crate::state::test_support::{set_up, through_combat};

    fn graziani() -> Data {
        Data::load("grazianis-offensive").unwrap()
    }

    /// A game at the Commonwealth's phase H holding `points` prisoners
    /// in `at`.
    fn marching(data: &Data, at: &str, points: u32) -> GameState {
        let mut state = moving(data, 3, Side::Cw);
        state.clock.phase = Phase::TruckConvoy;
        state.clock.segment = None;
        state
            .prisoners
            .entry(Side::Cw)
            .or_default()
            .insert(hex(at), points);
        let from = pid("unit:cw:1-krrc");
        for _ in 0..crate::guards::guards_needed(points) {
            state.add_guard(&from, &hex(at));
        }
        state
    }

    fn march(from: &str, path: &[&str], points: u32) -> Order {
        Order::MarchPrisoners {
            from: hex(from),
            path: path.iter().map(|h| hex(h)).collect(),
            points,
        }
    }

    /// A hex next to Alexandria's west hex that prisoners may walk from.
    fn by_alexandria(data: &Data, state: &GameState) -> HexId {
        let alex = hex("E3613");
        let departures = departure_hexes(data, Side::Cw);
        data.map
            .neighbours(&alex)
            .into_iter()
            .find(|n| {
                !departures.contains(n)
                    && state
                        .trace_step(data, Mobility::Foot, &Default::default(), n, &alex)
                        .is_some()
            })
            .unwrap()
    }

    #[test]
    fn axis_prisoners_reach_the_tripolitania_box_three_phase_hs_after_a2802_r132() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Axis);
        let mut events = Vec::new();
        state.capture_prisoners(&data, Side::Axis, &hex("A2802"), 4, &mut events);
        assert!(events.contains(&Event::PrisonersLeftMap {
            side: Side::Axis,
            points: 4,
            stages: 3,
        }));
        assert!(state.prisoners.is_empty() && state.prisoners_out.is_empty());
        for _ in 0..2 {
            let mut events = Vec::new();
            state.prisoners_off_map_on(&data, Side::Cw, &mut events);
            state.prisoners_off_map_on(&data, Side::Axis, &mut events);
            assert!(events.is_empty());
        }
        let mut events = Vec::new();
        state.prisoners_off_map_on(&data, Side::Axis, &mut events);
        assert_eq!(state.prisoners_out[&Side::Axis], 4);
        assert!(state.prisoners_off_map.is_empty());
        assert!(matches!(
            events[..],
            [Event::PrisonersGone { points: 4, .. }]
        ));
    }

    #[test]
    fn trucks_carry_prisoners_with_their_guards_28_18() {
        let data = graziani();
        let mut state = marching(&data, "E2020", 12);
        let to = hex("E2030");
        let guard = state.guards_in(Side::Cw, &hex("E2020"))[0].clone();
        let mut early = state.clone();
        early.clock.phase = Phase::Rail;
        assert!(early.haul_prisoners(&data, &guard, &to, 12, Cp::whole(20)).is_err());
        assert!(state.clone().haul_prisoners(&data, &guard, &to, 13, Cp::whole(20)).is_err());
        state.haul_prisoners(&data, &guard, &to, 12, Cp::whole(20)).unwrap();
        assert_eq!(held(&state.prisoners, Side::Cw, &to), 12);
        assert_eq!(held(&state.prisoners, Side::Cw, &hex("E2020")), 0);
        assert_eq!(state.guards_at(Side::Cw, &to), 3);
        let guard = state.guards_in(Side::Cw, &to)[0].clone();
        assert!(state.haul_prisoners(&data, &guard, &hex("E2031"), 12, Cp::whole(2)).is_err());
    }

    #[test]
    fn a_collapsed_unit_surrenders_its_infantry_as_prisoners_28_11() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        let near = data.map.neighbours(&hex("C3924"));
        let spot = near
            .iter()
            .find(|h| {
                !data.map.neighbours(&hex("C3922")).contains(h)
                    && **h != hex("C3922")
                    && **h != hex("C3923")
                    && state.holder(h).is_none()
            })
            .unwrap()
            .clone();
        let bn = pid("unit:it:viii-libyan-bn");
        let p = state.pieces.get_mut(&bn).unwrap();
        p.location = Location::Hex(spot);
        p.cohesion.level = -26;
        let expected = state.prisoner_points(&data, &[bn]);
        // The battalion is beside C3923 too: it gives up at the first step.
        assert!(expected > 0);
        let events = state
            .apply(
                &data,
                Side::Cw,
                mv(&["unit:cw:1-krrc"], &["C3923", "C3924"]),
            )
            .unwrap();
        assert!(
            events.contains(&Event::PrisonersTaken {
                side: Side::Cw,
                hex: hex("C3923"),
                points: expected,
            }),
            "{events:?}"
        );
        assert_eq!(state.prisoners[&Side::Cw][&hex("C3923")], expected);
    }

    #[test]
    fn an_hq_with_no_combat_values_yields_one_point_3_36() {
        let data = graziani();
        let state = set_up(&data, 3);
        let hq = state
            .pieces
            .values()
            .find(|p| p.kind == PieceKind::Hq && state.parts(&data, p).is_empty())
            .expect("an HQ with no rated points")
            .id
            .clone();
        assert_eq!(state.prisoner_points(&data, &[hq]), 1);
    }

    #[test]
    fn prisoners_taken_in_a_departure_hex_leave_play_28_15() {
        let data = graziani();
        let mut state = set_up(&data, 3);
        let mut events = Vec::new();
        state.capture_prisoners(&data, Side::Cw, &hex("E1730"), 5, &mut events);
        assert!(state.prisoners.is_empty());
        assert_eq!(state.prisoners_out[&Side::Cw], 5);
        assert!(events.contains(&Event::PrisonersGone {
            side: Side::Cw,
            hex: hex("E1730"),
            points: 5,
        }));
    }

    #[test]
    fn prisoners_march_to_alexandria_and_leave_play_28_15() {
        let data = graziani();
        let start = by_alexandria(&data, &set_up(&data, 3));
        let mut state = marching(&data, start.as_str(), 12);
        state
            .apply(&data, Side::Cw, march(start.as_str(), &["E3613"], 5))
            .unwrap();
        assert_eq!(state.prisoners_out[&Side::Cw], 5);
        assert_eq!(state.prisoners[&Side::Cw][&start], 7);
    }

    #[test]
    fn prisoners_walk_eight_cp_and_no_more_28_13() {
        let data = graziani();
        let start = hex("E2020");
        let mut state = marching(&data, start.as_str(), 5);
        let departures = departure_hexes(&data, Side::Cw);
        let mut path: Vec<HexId> = Vec::new();
        let mut at = start.clone();
        let mut cp = Cp::ZERO;
        while cp <= Cp::whole(PRISONER_CPA) {
            let (next, c) = data
                .map
                .neighbours(&at)
                .into_iter()
                .filter(|n| *n != start && !path.contains(n) && !departures.contains(n))
                .find_map(|n| {
                    state
                        .trace_step(&data, Mobility::Foot, &Default::default(), &at, &n)
                        .map(|c| (n, c))
                })
                .unwrap();
            cp += c;
            path.push(next.clone());
            at = next;
        }
        let names: Vec<&str> = path.iter().map(HexId::as_str).collect();
        let err = state
            .apply(&data, Side::Cw, march(start.as_str(), &names, 5))
            .unwrap_err();
        assert_eq!(err.case, "28.13");
        let short = &names[..names.len() - 1];
        state
            .apply(&data, Side::Cw, march(start.as_str(), short, 5))
            .unwrap();
        assert_eq!(state.prisoners[&Side::Cw][&path[path.len() - 2]], 5);
    }

    #[test]
    fn prisoners_march_only_in_their_captors_phase_h_28_13() {
        let data = graziani();
        let start = by_alexandria(&data, &set_up(&data, 3));
        let mut state = moving(&data, 3, Side::Cw);
        state
            .prisoners
            .entry(Side::Cw)
            .or_default()
            .insert(start.clone(), 5);
        let err = state
            .apply(&data, Side::Cw, march(start.as_str(), &["E3613"], 5))
            .unwrap_err();
        assert_eq!(err.case, "28.13");
    }

    #[test]
    fn at_most_forty_to_a_hex_and_no_second_march_28_14() {
        let data = graziani();
        let start = by_alexandria(&data, &set_up(&data, 3));
        let next = data
            .map
            .neighbours(&start)
            .into_iter()
            .find(|n| !departure_hexes(&data, Side::Cw).contains(n))
            .unwrap();
        let mut state = marching(&data, start.as_str(), 30);
        state
            .prisoners
            .get_mut(&Side::Cw)
            .unwrap()
            .insert(next.clone(), 15);
        for _ in 0..3 {
            state.add_guard(&pid("unit:cw:1-krrc"), &next);
        }
        let err = state
            .apply(&data, Side::Cw, march(next.as_str(), &[start.as_str()], 15))
            .unwrap_err();
        assert_eq!(err.case, "28.14");
        state
            .apply(&data, Side::Cw, march(next.as_str(), &[start.as_str()], 10))
            .unwrap();
        let err = state
            .apply(&data, Side::Cw, march(start.as_str(), &["E3613"], 5))
            .unwrap_err();
        assert_eq!(err.case, "28.13");
    }

    #[test]
    fn prisoners_just_taken_go_three_hexes_free_of_cost_28_12() {
        let data = graziani();
        let start = hex("E2020");
        let mut state = moving(&data, 3, Side::Cw);
        state.capture_prisoners(&data, Side::Cw, &start, 12, &mut Vec::new());
        let step = |at: &HexId, not: &[HexId]| {
            data.map
                .neighbours(at)
                .into_iter()
                .find(|n| !not.contains(n) && state.free_step(&data, Side::Cw, at, n).is_ok())
                .unwrap()
        };
        let mut path = vec![start.clone()];
        for _ in 0..4 {
            path.push(step(path.last().unwrap(), &path));
        }
        let names: Vec<&str> = path[1..].iter().map(HexId::as_str).collect();
        let err = state
            .clone()
            .apply(&data, Side::Cw, march(start.as_str(), &names, 5))
            .unwrap_err();
        assert_eq!(err.case, "28.12");
        let events = state
            .apply(&data, Side::Cw, march(start.as_str(), &names[..3], 5))
            .unwrap();
        assert!(matches!(
            events[..],
            [Event::PrisonersMarched {
                points: 5,
                cp: Cp::ZERO,
                ..
            }]
        ));
        assert_eq!(state.prisoners[&Side::Cw][&path[3]], 5);
        assert!(state.marched.is_empty(), "28.13 still lets them march");
        // Its next order of another kind ends the placing.
        state.apply(&data, Side::Cw, Order::EndSegment).unwrap();
        assert!(state.fresh_prisoners.is_empty());
    }

    #[test]
    fn prisoners_past_forty_go_to_the_hexes_around_28_14() {
        let data = graziani();
        let start = hex("E2020");
        let mut state = moving(&data, 3, Side::Cw);
        let mut events = Vec::new();
        state.capture_prisoners(&data, Side::Cw, &start, 95, &mut events);
        let held = &state.prisoners[&Side::Cw];
        assert_eq!(held.values().sum::<u32>(), 95);
        assert_eq!(held[&start], MAX_PER_HEX);
        assert!(held.values().all(|n| *n <= MAX_PER_HEX));
        assert!(
            held.keys()
                .all(|h| GameState::distance(&data, &start, h, 9) <= FREE_HEXES as u32)
        );
    }

    #[test]
    fn a_march_does_not_come_back_to_its_start_28_13() {
        let data = graziani();
        let start = by_alexandria(&data, &set_up(&data, 3));
        let next = data
            .map
            .neighbours(&start)
            .into_iter()
            .find(|n| !departure_hexes(&data, Side::Cw).contains(n))
            .unwrap();
        let mut state = marching(&data, start.as_str(), 25);
        let err = state
            .apply(
                &data,
                Side::Cw,
                march(start.as_str(), &[next.as_str(), start.as_str()], 25),
            )
            .unwrap_err();
        assert_eq!(err.case, "28.13");
    }

    #[test]
    fn prisoners_do_not_enter_an_enemy_hex_28_12() {
        let data = graziani();
        let start = by_alexandria(&data, &set_up(&data, 3));
        let mut state = marching(&data, start.as_str(), 5);
        let axis = state
            .pieces
            .values()
            .find(|p| p.side == Side::Axis && p.kind == PieceKind::Combat)
            .unwrap()
            .id
            .clone();
        state.pieces.get_mut(&axis).unwrap().location = Location::Hex(hex("E3613"));
        let err = state
            .apply(&data, Side::Cw, march(start.as_str(), &["E3613"], 5))
            .unwrap_err();
        assert_eq!(err.case, "28.12");
    }

    #[test]
    fn phase_h_opens_for_prisoners_alone_28_13() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        state
            .prisoners
            .entry(Side::Cw)
            .or_default()
            .insert(hex("E2020"), 5);
        through_combat(&data, &mut state);
        while state.clock.phase == Phase::MovementCombat {
            let player = state.to_act().unwrap();
            state.apply(&data, player, Order::Pass).unwrap();
        }
        assert_eq!(state.clock.phase, Phase::TruckConvoy);
        assert_eq!(state.to_act(), Some(Side::Cw));
    }
}
