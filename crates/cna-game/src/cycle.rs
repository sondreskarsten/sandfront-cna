//! The movement-combat cycle of phase G (SPI 8.2x, 9.14, 18.1x): the
//! phasing player ends a movement segment with `EndSegment`, which
//! enforces the stacking ceiling (9.14), walks the clock through the
//! segments this slice does not model to reserve release, and from there
//! `EndSegment` opens the next cycle while `Pass` ends the phase.

use crate::clock::{Phase, Segment};
use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::{Location, Piece, PieceId, PieceKind};
use crate::state::GameState;
use cna_data::map::HexId;
use cna_data::oa::UnitId;
use cna_data::scenario::Side;
use std::cmp::Reverse;
use std::collections::{BTreeMap, BTreeSet};

/// The printed stacking points of a formation whose sheet and chart row
/// give none (9.4): a division, or a brigade equivalent.
const DIVISION_SP: u32 = 5;
const BRIGADE_SP: u32 = 2;

/// The most units of no stacking points a hex holds beside whatever else
/// is there (9.25).
pub(crate) const ZERO_POINT_UNITS: usize = 5;

/// The stacking points of a size as `GameState::size_rank` numbers them
/// (9.4).
fn size_points(rank: usize) -> u32 {
    [0, 1, 2, 3, 5][rank]
}

fn anti_air(data: &Data, piece: &Piece) -> bool {
    piece
        .nation
        .zip(piece.id_code.as_deref())
        .and_then(|(n, code)| data.chars.row(n, code))
        .is_some_and(|r| r.unit_type.contains("Anti-air"))
}

impl GameState {
    /// The unit this piece is attached to, as a piece, if that piece is
    /// on `hex`.
    pub(crate) fn parent_on<'a>(&'a self, piece: &Piece, hex: &HexId) -> Option<&'a Piece> {
        let parent = piece.attached_to.as_ref()?;
        let p = self.pieces.get(&PieceId::from(parent))?;
        (p.hex() == Some(hex)).then_some(p)
    }

    /// The topmost unit on `hex` that `piece` is attached under, if any:
    /// an HQ, or a combat unit that took on a company (19.5).
    fn top_parent<'a>(&'a self, piece: &'a Piece, hex: &HexId) -> Option<&'a Piece> {
        let mut top = None;
        let mut cur = piece;
        while let Some(parent) = self.parent_on(cur, hex) {
            top = Some(parent);
            cur = parent;
        }
        top
    }

    /// Whether a combat unit is attached to the HQ `piece` in its hex, by
    /// itself or under another HQ: without one it is no combat unit and
    /// takes no room (3.31, 3.33). Engineers are none (23.11).
    pub(crate) fn leads_combat(&self, piece: &Piece) -> bool {
        let (Some(unit), Some(hex)) = (piece.id.unit(), piece.hex()) else {
            return false;
        };
        self.attached_to(&unit).into_iter().any(|q| {
            q.hex() == Some(hex)
                && (q.kind == PieceKind::Combat && !crate::zoc::is_engineer(q)
                    || q.kind == PieceKind::Hq && self.leads_combat(q))
        })
    }

    /// The formation `piece` counts as part of on `hex` (9.2x, 15.55):
    /// the topmost unit there it is attached under, or itself if it is an
    /// HQ with something attached there.
    pub(crate) fn top_formation<'a>(&'a self, piece: &'a Piece, hex: &HexId) -> Option<&'a Piece> {
        self.top_parent(piece, hex).or_else(|| {
            (piece.kind == PieceKind::Hq && piece.hex() == Some(hex) && self.leads_combat(piece))
                .then_some(piece)
        })
    }

    /// Whether any HQ is under this unit (a division has brigades or
    /// regiments under it; a brigade has only battalions, 9.21–9.24).
    pub(crate) fn has_sub_formation(&self, unit: &UnitId) -> bool {
        let mut heads = vec![unit.clone()];
        while let Some(head) = heads.pop() {
            for q in self.pieces.values() {
                if q.parent.as_ref() == Some(&head) {
                    if q.kind == PieceKind::Hq {
                        return true;
                    }
                    if let Some(u) = q.id.unit() {
                        heads.push(u);
                    }
                }
            }
        }
        false
    }

    /// The stacking points printed on a formation's HQ counter, which
    /// decide its size whatever its name (9.22): those of its sheet or its
    /// Formation Organisation Chart row, or by its assigned units.
    pub(crate) fn printed_points(&self, data: &Data, unit: &UnitId) -> u32 {
        let sheet = data.oa.unit(unit);
        sheet
            .and_then(|u| u.sp)
            .or_else(|| {
                let turn = u32::from(self.clock.game_turn);
                let key = sheet?.organisation.as_deref()?;
                Some(data.organisation.row(unit.nation(), key, turn)?.sp)
            })
            .unwrap_or(if self.has_sub_formation(unit) {
                DIVISION_SP
            } else {
                BRIGADE_SP
            })
    }

    /// A unit that takes no stacking space here (9.16): a garrison unit
    /// in the hex it garrisons, or an anti-air unit in a major city.
    fn stacks_free(&self, data: &Data, piece: &Piece, hex: &HexId) -> bool {
        // Raiders have no stacking points (27.12).
        if piece.kind == PieceKind::Raider {
            return true;
        }
        if piece.garrison_of.as_ref() == Some(hex) || self.garrisons_matruh(data, piece, hex) {
            return true;
        }
        let major_city = data
            .map
            .hex(hex)
            .is_some_and(|h| h.terrain == cna_data::map::Terrain::MajorCity);
        major_city
            && anti_air(data, piece)
    }

    /// The unattached anti-aircraft units that the air facility of the hex
    /// takes free of stacking (9.16), the largest first.
    fn flak_of_base(&self, data: &Data, hex: &HexId, in_hex: &[&Piece]) -> BTreeSet<PieceId> {
        let free = self.support.flak_sites.iter().filter(|(at, _)| at == hex).map(|(_, n)| *n).max().unwrap_or(0);
        let mut flak: Vec<&Piece> = in_hex
            .iter()
            .copied()
            .filter(|p| free > 0 && anti_air(data, p) && p.hex().is_none_or(|at| self.top_parent(p, at).is_none()))
            .collect();
        flak.sort_by_key(|p| (Reverse(self.own_points(data, p)), p.id.clone()));
        flak.truncate(free as usize);
        flak.into_iter().map(|p| p.id.clone()).collect()
    }

    /// Stacking points in a hex (9.1x): a unit attached to an HQ in the
    /// hex counts as part of that HQ's formation, at the points printed on
    /// it (9.13, 9.21, 9.4); an HQ alone is 0 (9.25); anything else its
    /// equivalent's value, or nothing by 9.16. A shell counts one level
    /// smaller (9.28): a division 3, a brigade of either size 1, a
    /// battalion 0 (9.4). Five replacement points, or part of them, stack
    /// as a battalion (20.42, 20.45).
    pub(crate) fn stacked(&self, data: &Data, hex: &HexId) -> u32 {
        self.stacked_with(data, hex, &[])
    }

    /// `stacked` once these pieces from elsewhere stand there too.
    pub(crate) fn stacked_with(&self, data: &Data, hex: &HexId, party: &[&Piece]) -> u32 {
        let in_hex: Vec<&Piece> = self
            .pieces
            .values()
            .filter(|p| p.hex() == Some(hex))
            .chain(party.iter().copied())
            .collect();
        let drafts = self.support.drafts.iter().filter(|(_, at, _)| at == hex);
        let repaired = self.repaired.values().filter_map(|by_hex| by_hex.get(hex));
        let points: u32 = drafts.map(|(_, _, n)| n).sum::<u32>()
            + repaired.flat_map(BTreeMap::values).sum::<u32>();
        self.points_of(data, hex, &in_hex) + points.div_ceil(5)
    }

    /// The stacking points of some of the pieces in a hex, as `stacked`
    /// counts them.
    pub(crate) fn points_of(&self, data: &Data, hex: &HexId, in_hex: &[&Piece]) -> u32 {
        let flak = self.flak_of_base(data, hex, in_hex);
        let counted: Vec<&Piece> = in_hex
            .iter()
            .copied()
            .filter(|p| !self.stacks_free(data, p, hex) && !flak.contains(&p.id))
            .collect();
        self.formation_points(data, &counted)
    }

    /// The size of pieces that stand or go together in stacking points: a
    /// formation, a shell or not, by its HQ, every other unit its own (9.1x,
    /// 9.28). What stacks free (9.16) has its size here.
    pub(crate) fn formation_points(&self, data: &Data, pieces: &[&Piece]) -> u32 {
        let mut formations: BTreeSet<PieceId> = BTreeSet::new();
        let mut sp = 0;
        for p in pieces {
            match p.hex().and_then(|hex| self.top_parent(p, hex)) {
                Some(hq) if hq.kind == PieceKind::Hq => {
                    if p.kind == PieceKind::Combat {
                        formations.insert(hq.id.clone());
                    }
                }
                // Part of the combat unit it is attached to.
                Some(_) => {}
                None if p.kind == PieceKind::Hq => {}
                None => sp += self.own_points(data, p),
            }
        }
        for hq in formations {
            sp += self.size_rank(data, &hq).map_or(0, size_points);
        }
        sp
    }

    /// The size of what goes together by rail or between ports, in tenths of
    /// a stacking point: a unit of none takes half a point there, and a
    /// truck point beyond the strength of those it is with a tenth (54.5).
    pub(crate) fn transport_tenths(&self, data: &Data, pieces: &[&Piece]) -> u32 {
        let mut whole: BTreeMap<&PieceId, u32> = BTreeMap::new();
        let mut lorries: BTreeMap<&PieceId, (u32, u32)> = BTreeMap::new();
        for p in pieces {
            let head = p.hex().and_then(|hex| self.top_parent(p, hex)).unwrap_or(p);
            if matches!(head.kind, PieceKind::Combat | PieceKind::Hq) {
                let sp = match head.kind {
                    PieceKind::Combat => self.own_points(data, head),
                    _ => self.formation_points(data, &[p]),
                };
                let size = whole.entry(&head.id).or_default();
                *size = sp.max(*size);
                let with = lorries.entry(&head.id).or_default();
                with.0 += self.support.loads.get(&p.id).copied().unwrap_or(0);
                with.1 += p.toe;
            }
        }
        let over: u32 = lorries.values().map(|(points, toe)| points.saturating_sub(*toe)).sum();
        whole.values().map(|sp| if *sp == 0 { 5 } else { 10 * sp }).sum::<u32>() + over
    }

    /// The stacking points of a unit by itself, one level lower for a shell
    /// (9.28); none for an HQ (9.12).
    pub(crate) fn own_points(&self, data: &Data, p: &Piece) -> u32 {
        self.own_rank(data, p).map_or(0, size_points)
    }

    /// The units of no stacking points in a hex that are neither attached
    /// nor assigned to a parent (9.25): companies, batteries and shells of
    /// battalions (9.28).
    pub(crate) fn small_units(&self, data: &Data, hex: &HexId) -> usize {
        self.pieces
            .values()
            .filter(|p| p.hex() == Some(hex) && self.is_small(data, p, hex))
            .count()
    }

    /// Whether a unit counts, in a hex, against the limit of 9.25.
    pub(crate) fn is_small(&self, data: &Data, p: &Piece, hex: &HexId) -> bool {
        p.kind == PieceKind::Combat
            && p.parent.is_none()
            && self.top_parent(p, hex).is_none()
            && !self.stacks_free(data, p, hex)
            && self.own_rank(data, p) == Some(0)
    }

    /// Whether a hex is over its terrain's ceiling (9.14), or over a
    /// set-up overfill's allowance where that is higher (R-189). With §32 on, no
    /// road or track stacking limit applies (32.9, `road.rs`): the
    /// ceiling binds only where a move ends. Outside a major city it also
    /// holds five units of no stacking points at most (9.25).
    pub(crate) fn over_ceiling_at(&self, data: &Data, hex: &HexId) -> Option<Illegal> {
        let terrain = data.map.hex(hex).expect("pieces stand on hexes").terrain;
        let ceiling = data.terrain.ceiling(terrain.name()).unwrap_or(0);
        let sp = self.stacked(data, hex);
        // A hex the set-up overfilled holds up to its allowance (R-189).
        let allowed = self.stack_allowance.get(hex).copied().unwrap_or(0);
        if sp > ceiling.max(allowed) {
            return Some(Illegal::new(
                "9.14",
                format!(
                    "{hex} holds {sp} SP, over the {} ceiling of {ceiling}",
                    terrain.name()
                ),
            ));
        }
        let small = self.small_units(data, hex);
        (terrain != cna_data::map::Terrain::MajorCity && small > ZERO_POINT_UNITS).then(|| {
            Illegal::new(
                "9.25",
                format!("{hex} holds {small} units of no stacking points, over the limit of {ZERO_POINT_UNITS}"),
            )
        })
    }

    /// The first hex, in id order, that a piece moved this segment now
    /// stands in and that is over its ceiling (9.14). The ceiling never
    /// applies mid-move (9.31), so hexes only passed through are not
    /// looked at. A hex the set-up overfilled holds up to its allowance
    /// with `setup_stacking` on (R-189); past that, or with it off, a hex
    /// over its ceiling binds only once the pieces moved into it raise
    /// its stacking points, so Rommel, an HQ alone or a raider stopping
    /// there is no violation.
    pub(crate) fn over_ceiling(&self, data: &Data) -> Option<Illegal> {
        let mut ends: std::collections::BTreeMap<&HexId, Vec<&PieceId>> = Default::default();
        for id in &self.moved {
            if let Some(hex) = self.pieces.get(id).and_then(Piece::hex) {
                ends.entry(hex).or_default().push(id);
            }
        }
        ends.into_iter().find_map(|(hex, movers)| {
            let over = self.over_ceiling_at(data, hex)?;
            let mut without = self.clone();
            for id in movers {
                without.pieces.get_mut(id).unwrap().location = Location::Eliminated;
            }
            (self.stacked(data, hex) > without.stacked(data, hex)
                || self.small_units(data, hex) > without.small_units(data, hex))
            .then_some(over)
        })
    }

    /// A stack that enters an enemy ZOC stops there for the segment
    /// (10.23) unless a friendly combat unit holds the hex (10.26), so
    /// one over the ceiling by itself would end its movement in
    /// violation (9.31) with no way out.
    pub(crate) fn held_over_ceiling(&self, data: &Data, pieces: &[PieceId], hex: &HexId) -> Option<Illegal> {
        let party: Vec<&Piece> = pieces.iter().map(|id| &self.pieces[id]).collect();
        if self.friendly_combat_in(hex, party.first()?.side, pieces) {
            return None;
        }
        let terrain = data.map.hex(hex)?.terrain.name();
        let ceiling = data.terrain.ceiling(terrain).unwrap_or(0);
        // Points waiting in the hex (19.61) keep their room beside it.
        let sp = self.stacked_with(data, hex, &party);
        (sp > ceiling).then(|| {
            Illegal::new(
                "9.31",
                format!("{sp} SP would stop in an enemy ZOC at {hex}, over the {terrain} ceiling of {ceiling}"),
            )
        })
    }

    /// As play starts, with `setup_stacking` on: each hex the set-up
    /// left over its ceiling may hold what it holds now (R-189).
    pub(crate) fn allow_set_up_overfills(&mut self, data: &Data) {
        if !self.modules.setup_stacking {
            return;
        }
        let hexes: BTreeSet<HexId> = self
            .pieces
            .values()
            .filter_map(Piece::hex)
            .cloned()
            .collect();
        for hex in hexes {
            if self.over_ceiling_at(data, &hex).is_some_and(|over| over.case == "9.14") {
                let sp = self.stacked(data, &hex);
                self.stack_allowance.insert(hex, sp);
            }
        }
    }

    /// As a movement segment opens and closes, each allowance falls to what its
    /// hex holds, and goes once the hex is within its ceiling: a stack
    /// over the ceiling never regains what it lost (R-189).
    pub(crate) fn lower_allowances(&mut self, data: &Data) {
        let allowances = std::mem::take(&mut self.stack_allowance);
        for (hex, allowed) in allowances {
            let terrain = data.map.hex(&hex).expect("pieces stand on hexes").terrain;
            let ceiling = data.terrain.ceiling(terrain.name()).unwrap_or(0);
            let sp = self.stacked(data, &hex);
            if sp > ceiling {
                self.stack_allowance.insert(hex, sp.min(allowed));
            }
        }
    }

    /// With `setup_stacking` on, a group the scenario sets up in a place
    /// of several hexes (Cairo's five) is divided among them within the
    /// ceiling (59.2, R-189), where the scenario's data puts it all in the
    /// place's first hex. Each formation (an HQ with what is attached to
    /// it there) and each other piece moves whole, in id order, to the
    /// first of the place's hexes it fits, the first hex first; one that
    /// fits nowhere stays in the first hex.
    pub(crate) fn spread_places(&mut self, data: &Data) {
        if !self.modules.setup_stacking {
            return;
        }
        for place in data.map.places() {
            if place.hexes.len() < 2 || self.over_ceiling_at(data, &place.hex).is_none() {
                continue;
            }
            let mut bodies: std::collections::BTreeMap<PieceId, Vec<PieceId>> = Default::default();
            for p in self.pieces.values().filter(|p| p.hex() == Some(&place.hex)) {
                let head = self.top_parent(p, &place.hex).unwrap_or(p);
                bodies
                    .entry(head.id.clone())
                    .or_default()
                    .push(p.id.clone());
            }
            for ids in bodies.values() {
                for id in ids {
                    self.pieces.get_mut(id).expect("in the hex").location = Location::Eliminated;
                }
            }
            let order: Vec<&HexId> = std::iter::once(&place.hex)
                .chain(place.hexes.iter().filter(|h| **h != place.hex))
                .collect();
            for ids in bodies.values() {
                let fits = order.iter().find(|hex| {
                    for id in ids {
                        self.pieces.get_mut(id).expect("in the hex").location =
                            Location::Hex((**hex).clone());
                    }
                    self.over_ceiling_at(data, hex).is_none()
                });
                let to = fits.copied().unwrap_or(&place.hex).clone();
                for id in ids {
                    self.pieces.get_mut(id).expect("in the hex").location =
                        Location::Hex(to.clone());
                }
            }
        }
    }

    /// Every hex over its ceiling, for tests.
    #[cfg(test)]
    pub(crate) fn overfilled(&self, data: &Data) -> Vec<HexId> {
        let hexes: BTreeSet<&HexId> = self.pieces.values().filter_map(Piece::hex).collect();
        hexes
            .into_iter()
            .filter(|h| self.over_ceiling_at(data, h).is_some())
            .cloned()
            .collect()
    }

    /// Whether an enemy unit of `side` stands within two hexes of `hex`: a
    /// combat unit or a headquarters (8.23).
    fn enemy_within_two(&self, data: &Data, hex: &HexId, side: Side) -> bool {
        let near = data.map.within(hex, 2);
        self.pieces.values().any(|p| {
            p.side != side
                && matches!(p.kind, PieceKind::Combat | PieceKind::Hq)
                && p.hex().is_some_and(|h| near.contains(h))
        })
    }

    /// What ending a movement segment requires and records: the ceiling
    /// (9.14), and who may move in a later segment (8.2x).
    fn close_movement_segment(&mut self, data: &Data) -> Result<(), Illegal> {
        if let Some(e) = self.over_ceiling(data) {
            return Err(e);
        }
        self.lower_allowances(data);
        let phasing = self.phasing();
        self.continuing = self
            .pieces
            .values()
            .filter(|p| Some(p.side) == phasing)
            .filter(|p| {
                p.hex()
                    .is_some_and(|h| self.enemy_within_two(data, h, p.side))
            })
            .map(|p| p.id.clone())
            .collect();
        self.cycle += 1;
        self.moved.clear();
        self.escorts.clear();
        Ok(())
    }

    /// Whether a piece may move in this movement segment under the
    /// two-hex rule (8.2x): always in the first segment of the phase,
    /// later only if it ended the last one within two hexes of an enemy
    /// unit.
    pub(crate) fn may_continue(&self, id: &PieceId) -> bool {
        self.cycle == 0 || self.continuing.contains(id)
    }

    /// `Order::EndSegment` in phase G.
    pub(crate) fn end_segment(&mut self, data: &Data) -> Result<Vec<Event>, Illegal> {
        let mut events = Vec::new();
        match (self.clock.phase, self.clock.segment) {
            (Phase::MovementCombat, Some(Segment::Movement)) => {
                self.close_movement_segment(data)?;
                self.open_combat(data, &mut events);
            }
            (Phase::MovementCombat, Some(Segment::CloseAssault)) => {
                return self.end_close_assault_step(data);
            }
            (Phase::MovementCombat, Some(Segment::ReserveRelease)) => {
                self.close_release_segment(&mut events);
                self.clock.segment = Some(Segment::Movement);
                events.push(Event::PhaseStarted { clock: self.clock });
                self.open_movement_segment(data, &mut events);
            }
            _ => {
                return Err(Illegal::new(
                    "5.2",
                    format!("no segment to end at {}", self.clock),
                ));
            }
        }
        Ok(events)
    }

    /// What `Pass` must settle before phase G ends: from a movement
    /// segment the same as ending it; from a release segment the flip
    /// to Reserve II (18.2x).
    pub(crate) fn before_leaving_g(
        &mut self,
        data: &Data,
        events: &mut Vec<Event>,
    ) -> Result<(), Illegal> {
        match (self.clock.phase, self.clock.segment) {
            (Phase::MovementCombat, Some(Segment::Movement)) => {
                if let Some(e) = self.over_ceiling(data) {
                    return Err(e);
                }
                if self.sides_adjacent(data) {
                    return Err(Illegal::new(
                        "11.0",
                        "units stand next to the enemy: the combat segment follows (EndSegment)",
                    ));
                }
                self.close_movement_segment(data)?;
            }
            (Phase::MovementCombat, Some(Segment::ReserveRelease)) => {
                self.close_release_segment(events);
            }
            (Phase::MovementCombat, Some(s)) if s != Segment::CloseAssault => {
                return Err(Illegal::new(
                    "11.0",
                    format!("the combat segment is under way at {}", self.clock),
                ));
            }
            _ => {}
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::movement::test_support::{hex, moving, mv, pid};
    use crate::order::Order;
    use crate::piece::Location;
    use cna_data::characteristics::Equivalent;
    use cna_data::scenario::Side;

    fn graziani() -> Data {
        Data::load("grazianis-offensive").unwrap()
    }

    fn snapshot(state: &GameState) -> String {
        serde_json::to_string(state).unwrap()
    }

    #[test]
    fn a_division_with_its_hq_is_five_sp_and_an_hq_alone_is_nothing() {
        let data = graziani();
        let state = moving(&data, 3, Side::Axis);
        // Gruppo Maletti at C3617: a division HQ, three regiment HQs, eight
        // battalions, two artillery battalions: 5 SP as a formation.
        assert_eq!(state.stacked(&data, &hex("C3617")), 5);
        // The 1st CCNN at C4218 with its attached tank battalion: 5.
        assert_eq!(state.stacked(&data, &hex("C4218")), 5);
        // The 16th Infantry Brigade at E1829: 2.
        assert_eq!(state.stacked(&data, &hex("E1829")), 2);
        // Four independent battalions at C3922: 4.
        assert_eq!(state.stacked(&data, &hex("C3922")), 4);
        // Bardia (major city, ceiling 8): the Trivioli regiment, one of
        // its chart row's five tank battalions attached, is a shell and
        // stacks as a battalion (9.28, R-141): 1; its garrison sheet and
        // the AA group take no space there (9.16).
        assert_eq!(state.stacked(&data, &hex("C4321")), 1);
        // The Fort Maddalena garrison battalion is from the minor-garrison
        // sheet, whose note names its hex: no space there (9.16).
        assert_eq!(state.stacked(&data, &hex("C3019")), 0);
        // The set-up overfills Cairo (the 6th Australian Division and four
        // battalions, 9 in a major city's 8) and nothing else; that binds
        // only once a piece ends a move there (9.31).
        assert_eq!(state.overfilled(&data), [hex("E1730")]);
        assert_eq!(state.stacked(&data, &hex("E1730")), 9);
    }

    #[test]
    fn a_hex_over_the_ceiling_blocks_the_end_of_the_segment() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        // The four battalions at C3922 (4 SP) join 1 RNF and 3 RHA at
        // C3721 (2 SP): 6, the clear ceiling. Mid-move nothing is checked.
        let stack = [
            "unit:cw:3-cldgds",
            "unit:cw:1-krrc",
            "unit:cw:4-rha",
            "unit:cw:7-med",
        ];
        state
            .apply(&data, Side::Cw, mv(&stack, &["C3821", "C3721"]))
            .unwrap();
        assert_eq!(state.stacked(&data, &hex("C3721")), 6);
        // 1 RTR (1 SP) from C3520 by track: 7.
        state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-rtr"], &["C3620", "C3721"]))
            .unwrap();
        assert_eq!(state.stacked(&data, &hex("C3721")), 7);
        let before = snapshot(&state);
        let err = state.apply(&data, Side::Cw, Order::EndSegment).unwrap_err();
        assert_eq!(err.case, "9.14");
        assert!(err.reason.contains("C3721"), "{}", err.reason);
        let err = state.apply(&data, Side::Cw, Order::Pass).unwrap_err();
        assert_eq!(err.case, "9.14");
        assert_eq!(snapshot(&state), before);
        // Back out and the segment can end.
        state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-rtr"], &["C3620"]))
            .unwrap();
        crate::state::test_support::through_combat(&data, &mut state);
    }

    #[test]
    fn five_replacement_points_stack_as_a_battalion_20_42_20_45() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        let at = hex("C3721");
        let stack = [
            "unit:cw:3-cldgds",
            "unit:cw:1-krrc",
            "unit:cw:4-rha",
            "unit:cw:7-med",
        ];
        let units = state.stacked(&data, &at);
        state.support.drafts = vec![(Side::Cw, at.clone(), 3)];
        state
            .repaired
            .entry(Side::Cw)
            .or_default()
            .insert(at.clone(), [("A9".to_owned(), 2)].into());
        assert_eq!(state.stacked(&data, &at), units + 1);
        // The points stand where they are; what moves in finds the clear
        // ceiling of 6 passed.
        state
            .apply(&data, Side::Cw, mv(&stack, &["C3821", "C3721"]))
            .unwrap();
        assert_eq!(state.stacked(&data, &at), 7);
        let err = state.apply(&data, Side::Cw, Order::EndSegment).unwrap_err();
        assert_eq!(err.case, "9.14");
    }

    #[test]
    fn the_ceiling_binds_only_where_a_move_ends() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        // Cairo (E1730) starts over its ceiling. 1 KRRC passes through it
        // from E1629 to E1731: never a violation (9.31).
        let krrc = pid("unit:cw:1-krrc");
        state.put(&krrc, Location::Hex(hex("E1629")));
        state
            .apply(
                &data,
                Side::Cw,
                mv(&["unit:cw:1-krrc"], &["E1730", "E1731"]),
            )
            .unwrap();
        assert_eq!(state.stacked(&data, &hex("E1730")), 9);
        state.apply(&data, Side::Cw, Order::EndSegment).unwrap();
    }

    #[test]
    fn a_stop_that_adds_no_stacking_points_to_an_overfilled_hex_is_no_violation() {
        // Desert Fox's set-up overfills Axis hexes; Rommel stacks free
        // (R-135), so his stop adds nothing and the segment ends, where a
        // battalion's stop binds the ceiling (9.31).
        let data = Data::load("desert-fox-campaign").unwrap();
        let mut state = moving(&data, 3, Side::Axis);
        let full = state
            .overfilled(&data)
            .into_iter()
            .find(|h| {
                state
                    .pieces
                    .values()
                    .any(|p| p.side == Side::Axis && p.hex() == Some(h))
            })
            .expect("an overfilled Axis hex");
        let next = data
            .map
            .neighbours(&full)
            .into_iter()
            .find(|h| {
                !state.pieces.values().any(|p| p.hex() == Some(h))
                    && data
                        .map
                        .hex(h)
                        .is_some_and(|x| x.terrain != cna_data::map::Terrain::Sea)
            })
            .expect("an empty neighbour");
        let rommel = pid("unit:de:rommel");
        state.put(&rommel, Location::Hex(next.clone()));
        let mut with_rommel = state.clone();
        with_rommel
            .apply(&data, Side::Axis, mv(&["unit:de:rommel"], &[full.as_str()]))
            .unwrap();
        assert!(with_rommel.over_ceiling_at(&data, &full).is_some());
        with_rommel
            .apply(&data, Side::Axis, Order::EndSegment)
            .unwrap();

        // An HQ arriving with nothing attached to it there stacks as
        // nothing (9.25): the same.
        let hq = state
            .pieces
            .values()
            .find(|p| {
                p.side == Side::Axis
                    && p.kind == crate::piece::PieceKind::Hq
                    && p.attached_to.is_none()
                    && p.hex().is_some_and(|h| h != &full)
                    && !state.pieces.values().any(|q| {
                        q.hex() == Some(&full)
                            && q.attached_to.is_some()
                            && q.attached_to == p.id.unit()
                    })
            })
            .expect("a lone Axis HQ")
            .id
            .clone();
        let mut with_hq = state.clone();
        with_hq.put(&hq, Location::Hex(next.clone()));
        with_hq
            .apply(&data, Side::Axis, mv(&[hq.as_str()], &[full.as_str()]))
            .unwrap();
        assert_eq!(with_hq.stacked(&data, &full), state.stacked(&data, &full));
        with_hq.apply(&data, Side::Axis, Order::EndSegment).unwrap();

        let battalion = state
            .pieces
            .values()
            .find(|p| {
                p.side == Side::Axis
                    && p.kind == crate::piece::PieceKind::Combat
                    && p.attached_to.is_none()
                    && p.equivalent
                        .is_some_and(|e| cna_rules::stacking::points(&data.stacking, Some(e)) > 0)
                    && p.hex().is_some_and(|h| h != &full)
            })
            .unwrap()
            .id
            .clone();
        state.put(&battalion, Location::Hex(next));
        state
            .apply(
                &data,
                Side::Axis,
                mv(&[battalion.as_str()], &[full.as_str()]),
            )
            .unwrap();
        let err = state
            .apply(&data, Side::Axis, Order::EndSegment)
            .unwrap_err();
        assert_eq!(err.case, "9.14");
    }

    #[test]
    fn a_stop_over_the_ceiling_is_cleared_by_moving_on() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        let krrc = pid("unit:cw:1-krrc");
        state.put(&krrc, Location::Hex(hex("E1629")));
        state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["E1730"]))
            .unwrap();
        let err = state.apply(&data, Side::Cw, Order::EndSegment).unwrap_err();
        assert_eq!(err.case, "9.14");
        assert!(err.reason.contains("E1730"), "{}", err.reason);
        state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["E1731"]))
            .unwrap();
        state.apply(&data, Side::Cw, Order::EndSegment).unwrap();
    }

    #[test]
    fn an_enemy_headquarters_alone_lets_a_unit_move_on() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        let hq = state.pieces.values().find(|p| p.side == Side::Axis && p.kind == PieceKind::Hq).unwrap().id.clone();
        let near = hex("C2520");
        assert!(!state.enemy_within_two(&data, &near, Side::Cw));
        state.pieces.get_mut(&hq).unwrap().location = Location::Hex(near.clone());
        assert!(state.enemy_within_two(&data, &near, Side::Cw));
    }

    #[test]
    fn end_segment_walks_to_reserve_release_and_opens_the_next_cycle() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        assert_eq!(state.cycle, 0);
        // 11 Hussars at C3020 stand next to the Fort Maddalena garrison
        // battalion: the combat segment opens. The garrison has barrage
        // points, which makes it gun-class (3.22), so steps 1 and 2
        // wait on both players, the phasing player first; then retreat
        // before assault waits on the Axis.
        let events = state.apply(&data, Side::Cw, Order::EndSegment).unwrap();
        let skipped: Vec<Segment> = events
            .iter()
            .filter_map(|e| match e {
                Event::PhaseSkipped { clock } => clock.segment,
                _ => None,
            })
            .collect();
        assert_eq!(
            skipped,
            [Segment::Breakdown]
        );
        for side in [Side::Cw, Side::Axis] {
            state
                .apply(&data, side, Order::GunPositions { forward: vec![] })
                .unwrap();
        }
        assert_eq!(state.clock.segment, Some(Segment::Barrage));
        assert_eq!(state.to_act(), Some(Side::Cw));
        state
            .apply(&data, Side::Cw, Order::Barrage { fires: vec![] })
            .unwrap();
        state
            .apply(&data, Side::Axis, Order::Barrage { fires: vec![] })
            .unwrap();
        assert_eq!(state.clock.segment, Some(Segment::RetreatBeforeAssault));
        assert_eq!(
            state.pending,
            Some(crate::state::Pending::RetreatBeforeAssault { side: Side::Axis })
        );
        assert_eq!(state.cycle, 1);
        assert_eq!(state.to_act(), Some(Side::Axis));
        // No moving in a combat step.
        let err = state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["C3923"]))
            .unwrap_err();
        assert_eq!(err.case, "5.2");
        state.apply(&data, Side::Axis, Order::Pass).unwrap();
        // Force assignment: the phasing player first, then the Axis; with
        // nothing assigned anti-armour and close assault are passed.
        assert_eq!(state.to_act(), Some(Side::Cw));
        state
            .apply(
                &data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![],
                },
            )
            .unwrap();
        let events = state
            .apply(
                &data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![],
                },
            )
            .unwrap();
        let skipped: Vec<Segment> = events
            .iter()
            .filter_map(|e| match e {
                Event::PhaseSkipped { clock } => clock.segment,
                _ => None,
            })
            .collect();
        assert_eq!(skipped, [Segment::AntiArmour, Segment::CloseAssault]);
        assert_eq!(state.clock.segment, Some(Segment::ReserveRelease));
        assert_eq!(state.to_act(), Some(Side::Cw));
        let err = state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["C3923"]))
            .unwrap_err();
        assert_eq!(err.case, "8.1x");
        // Another cycle.
        let events = state.apply(&data, Side::Cw, Order::EndSegment).unwrap();
        assert_eq!(events, [Event::PhaseStarted { clock: state.clock }]);
        assert_eq!(state.clock.segment, Some(Segment::Movement));
        assert_eq!(state.clock.half, Some(crate::clock::Half::A));
        assert_eq!(state.cycle, 1);
        // Pass from a movement segment is refused while units stand next
        // to the enemy: the combat segment is the enemy's too. From
        // reserve release it ends the phase; Player B's F follows.
        let err = state.apply(&data, Side::Cw, Order::Pass).unwrap_err();
        assert_eq!(err.case, "11.0");
        crate::state::test_support::through_combat(&data, &mut state);
        state.apply(&data, Side::Cw, Order::Pass).unwrap();
        assert_eq!(state.clock.phase, Phase::ReserveDesignation);
        assert_eq!(state.clock.half, Some(crate::clock::Half::B));
        assert_eq!(state.cycle, 0);
        // EndSegment outside G is nothing.
        let err = state
            .apply(&data, Side::Axis, Order::EndSegment)
            .unwrap_err();
        assert_eq!(err.case, "5.2");
        let _ = pid;
    }

    /// Movement, every combat step with something in it, reserve
    /// release, and the next movement segment with the slate clean.
    #[test]
    fn a_full_g_cycle_with_a_fight() {
        use crate::combat::segment::test_support::at_sollum;
        use crate::order::{Allocation, Assignment, Fire};
        use cna_data::cp::Cp;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = at_sollum(&data);
        assert_eq!(state.cycle, 1);
        let rha = pid("unit:cw:4-rha");
        let krrc = pid("unit:cw:1-krrc");
        let c4020 = hex("C4020");
        let orders = [
            (
                Side::Cw,
                Order::GunPositions {
                    forward: vec![rha.clone()],
                },
            ),
            (Side::Axis, Order::GunPositions { forward: vec![] }),
            (
                Side::Cw,
                Order::Barrage {
                    fires: vec![Fire {
                        piece: rha.clone(),
                        points: 6,
                        target: pid("unit:it:viii-libyan-bn"),
                    }],
                },
            ),
            (Side::Axis, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Pass),
            (
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![Assignment {
                        piece: krrc.clone(),
                        anti_armour: vec![],
                        close_assault: vec![Allocation {
                            target: Some(c4020.clone()),
                            points: 6,
                        }],
                    }],
                },
            ),
            (
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![],
                },
            ),
            (
                Side::Cw,
                Order::Assault {
                    target: c4020.clone(),
                },
            ),
        ];
        let mut all = Vec::new();
        for (side, order) in orders {
            all.extend(state.apply(&data, side, order).unwrap());
        }
        assert!(all.iter().any(|e| matches!(e, Event::Barrage { .. })));
        assert!(all.iter().any(|e| matches!(e, Event::Assault { .. })));
        assert!(state.combat.assaults.contains_key(&c4020));
        assert_eq!(state.combat.barraged[&c4020], 5);
        if matches!(
            state.pending,
            Some(crate::state::Pending::ForcedRetreat { .. })
        ) {
            state.apply(&data, Side::Axis, Order::Pass).unwrap();
        }
        // The step ends; reserve release; the next movement segment.
        state.apply(&data, Side::Cw, Order::Pass).unwrap();
        assert_eq!(state.clock.segment, Some(Segment::ReserveRelease));
        assert_eq!(state.combat, crate::combat::CombatSegment::default());
        let events = state.apply(&data, Side::Cw, Order::EndSegment).unwrap();
        assert_eq!(state.clock.segment, Some(Segment::Movement));
        assert_eq!(state.cycle, 1);
        // Both sides paid for the fight; the CP stand into the next cycle.
        assert_eq!(state.pieces[&krrc].cp_spent, Cp::whole(5));
        assert!(state.pieces[&pid("unit:it:ix-libyan-bn")].cp_spent >= Cp::whole(1));
        // The Axis is asked about its ZOC again as the segment opens.
        assert!(
            events
                .iter()
                .any(|e| matches!(e, Event::PhaseStarted { .. }))
        );
        assert!(matches!(
            state.pending,
            Some(crate::state::Pending::DeclareZoc {
                side: Side::Axis,
                ..
            })
        ));
    }

    /// Hexes holding more stacking points than their terrain allows,
    /// allowances aside.
    fn raw_overfilled(state: &GameState, data: &Data) -> BTreeSet<HexId> {
        let hexes: BTreeSet<&HexId> = state.pieces.values().filter_map(Piece::hex).collect();
        hexes
            .into_iter()
            .filter(|h| {
                let terrain = data.map.hex(h).unwrap().terrain;
                state.stacked(data, h) > data.terrain.ceiling(terrain.name()).unwrap_or(0)
            })
            .cloned()
            .collect()
    }

    #[test]
    fn set_up_overfills_only_a_hex_the_scenario_names_alone_r189() {
        let dir = cna_data::repo_root().join("vendor/cna/data/scenarios");
        let mut slugs: Vec<String> = std::fs::read_dir(dir)
            .unwrap()
            .map(|e| {
                let name = e.unwrap().file_name().into_string().unwrap();
                name.strip_suffix(".json").unwrap().to_owned()
            })
            .collect();
        slugs.sort();
        for slug in slugs {
            let data = Data::load(&slug).unwrap();
            let mut state = GameState::with_modules(&data, 1, crate::state::Modules::ALL).unwrap();
            crate::state::test_support::auto_place(&data, &mut state);
            // Whatever is still over its ceiling is the set-up's own doing
            // and carries an allowance of what it holds.
            let over = raw_overfilled(&state, &data);
            let allowed: BTreeSet<HexId> = state.stack_allowance.keys().cloned().collect();
            assert_eq!(over, allowed, "{slug}");
            for (h, sp) in &state.stack_allowance {
                assert_eq!(*sp, state.stacked(&data, h), "{slug} {h}");
            }
            match slug.as_str() {
                // Crusader puts seven Italian artillery units in El Adem,
                // one clear hex of 6 SP: forced, so allowed (59.65 read
                // across).
                "operation-crusader" => {
                    assert_eq!(state.stack_allowance.get(&hex("C4507")), Some(&7));
                }
                // Graziani's Cairo group fills the first Cairo hex and
                // spills into the next (59.2).
                "grazianis-offensive" => {
                    assert!(state.stacked(&data, &hex("E1730")) <= 8);
                    assert!(state.stacked(&data, &hex("E1829")) > 0);
                }
                _ => {}
            }
        }
    }

    /// The state with nothing on the map but `ids`, all on `at`, the
    /// later ones attached to the first.
    fn only(state: &GameState, at: &HexId, ids: &[PieceId]) -> GameState {
        let mut t = state.clone();
        for p in t.pieces.values_mut() {
            p.location = Location::Eliminated;
            p.attached_to = None;
        }
        for id in ids {
            let p = t.pieces.get_mut(id).unwrap();
            p.location = Location::Hex(at.clone());
            p.garrison_of = None;
            if id != &ids[0] {
                p.attached_to = ids[0].unit();
            }
        }
        t
    }

    #[test]
    fn a_formation_stacks_at_its_printed_points_and_a_shell_a_level_lower_9_4_9_22_9_28() {
        let data = graziani();
        let state = moving(&data, 3, Side::Axis);
        let at = hex("C4022");
        let sizes = |head: &str| {
            let head = pid(head);
            let unit = head.unit();
            let mut ids = vec![head.clone()];
            ids.extend(
                state
                    .pieces
                    .values()
                    .filter(|p| p.parent == unit)
                    .map(|p| p.id.clone()),
            );
            let t = only(&state, &at, &ids);
            (
                state.printed_points(&data, &unit.unwrap()),
                t.is_shell(&data, &head),
                t.stacked(&data, &at),
                t.size_rank(&data, &head),
            )
        };
        // One brigade of the three of its chart row: a division shell, a
        // brigade of three points.
        assert_eq!(sizes("unit:cw:2-nz-hq"), (5, true, 3, Some(3)));
        let printed = |id: &str| state.printed_points(&data, &UnitId::parse(id).unwrap());
        // Three points on the counter, whatever the name.
        for id in [
            "unit:it:aresca-1st-regt-hq",
            "unit:it:136th-giovani-fascisti-div-hq",
            "unit:cw:polish-hq",
            "unit:cw:selby-force-the-matruh-garrison",
            "unit:de:ramcke-bde-hq",
        ] {
            assert_eq!(printed(id), 3, "{id}");
        }
        // A battalion under half its strength counts for nothing.
        let battalion = pid("unit:cw:1-krrc");
        let mut t = only(&state, &at, std::slice::from_ref(&battalion));
        assert_eq!(t.stacked(&data, &at), 1);
        t.pieces.get_mut(&battalion).unwrap().toe = 1;
        assert!(t.is_shell(&data, &battalion));
        assert_eq!(t.stacked(&data, &at), 0);
    }

    #[test]
    fn five_units_of_no_points_at_most_share_a_hex_outside_a_major_city_9_25() {
        let data = graziani();
        let state = moving(&data, 3, Side::Axis);
        let at = hex("C4022");
        let small: Vec<PieceId> = state
            .pieces
            .values()
            .filter(|p| {
                p.kind == PieceKind::Combat
                    && p.toe >= 1
                    && state.size_rank(&data, &p.id).is_some_and(|r| r <= 1)
            })
            .map(|p| p.id.clone())
            .take(6)
            .collect();
        let mut t = only(&state, &at, &small);
        for id in &small {
            let p = t.pieces.get_mut(id).unwrap();
            p.attached_to = None;
            p.parent = None;
            p.equivalent = Some(Equivalent::Company);
        }
        t.moved = [small[5].clone()].into();
        assert_eq!(t.stacked(&data, &at), 0);
        assert_eq!(t.over_ceiling(&data).unwrap().case, "9.25");
        // One assigned to a parent does not count.
        let mut assigned = t.clone();
        assigned.pieces.get_mut(&small[0]).unwrap().parent = Some(small[1].unit().unwrap());
        assert!(assigned.over_ceiling(&data).is_none());
        // Nor is there a limit in a major city.
        for id in &small {
            t.pieces.get_mut(id).unwrap().location = Location::Hex(hex("E1730"));
        }
        assert!(t.over_ceiling(&data).is_none());
        // Five are allowed.
        t.pieces.get_mut(&small[5]).unwrap().location = Location::Eliminated;
        for id in &small[..5] {
            t.pieces.get_mut(id).unwrap().location = Location::Hex(at.clone());
        }
        assert!(t.over_ceiling_at(&data, &at).is_none());
    }

    /// Desert Fox set up as before R-189 (A1716 7 SP of 6, Cairo's E1730
    /// 11 of 8, a brigade of three points among them), then under it.
    fn overfilled_desert_fox() -> (Data, GameState) {
        let data = Data::load("desert-fox-campaign").unwrap();
        let mut state = moving(&data, 3, Side::Axis);
        state.modules.setup_stacking = true;
        state.allow_set_up_overfills(&data);
        assert_eq!(state.stack_allowance.get(&hex("A1716")), Some(&7));
        assert_eq!(state.stack_allowance.get(&hex("E1730")), Some(&11));
        (data, state)
    }

    fn one_sp_unit(state: &GameState, data: &Data, at: &HexId) -> PieceId {
        let in_hex: Vec<&Piece> = state
            .pieces
            .values()
            .filter(|p| p.hex() == Some(at))
            .collect();
        let before = state.stacked(data, at);
        in_hex
            .iter()
            .find(|p| {
                p.kind == PieceKind::Combat && {
                    let mut t = state.clone();
                    t.pieces.get_mut(&p.id).unwrap().location = Location::Eliminated;
                    t.stacked(data, at) + 1 == before
                }
            })
            .expect("a 1 SP unit")
            .id
            .clone()
    }

    #[test]
    fn an_overfilled_hex_never_regains_what_it_loses_r189() {
        let (data, mut state) = overfilled_desert_fox();
        let cairo = hex("E1730");
        assert!(state.over_ceiling_at(&data, &cairo).is_none());
        // One unit leaves: 10 SP, still over 8, and 10 is all it may hold.
        let gone = one_sp_unit(&state, &data, &cairo);
        state.pieces.get_mut(&gone).unwrap().location = Location::Eliminated;
        state.lower_allowances(&data);
        assert_eq!(state.stack_allowance.get(&cairo), Some(&10));
        state.pieces.get_mut(&gone).unwrap().location = Location::Hex(cairo.clone());
        assert!(state.over_ceiling_at(&data, &cairo).is_some());

        // A1716 falls to its ceiling: the allowance goes for good.
        let a1716 = hex("A1716");
        let gone = one_sp_unit(&state, &data, &a1716);
        state.pieces.get_mut(&gone).unwrap().location = Location::Eliminated;
        state.lower_allowances(&data);
        assert!(!state.stack_allowance.contains_key(&a1716));
        state.pieces.get_mut(&gone).unwrap().location = Location::Hex(a1716.clone());
        assert!(state.over_ceiling_at(&data, &a1716).is_some());
    }

    #[test]
    fn an_allowance_falls_with_losses_outside_movement_r189() {
        // Everything in Cairo is lost (combat, say): as the next movement
        // segment opens the allowance is gone, and no one, the enemy
        // least of all, may fill the hex past its ceiling.
        let (data, mut state) = overfilled_desert_fox();
        let cairo = hex("E1730");
        for p in state.pieces.values_mut() {
            if p.hex() == Some(&cairo) {
                p.location = Location::Eliminated;
            }
        }
        state.open_movement_segment(&data, &mut Vec::new());
        assert!(!state.stack_allowance.contains_key(&cairo));
        assert_eq!(state.stack_allowance.get(&hex("A1716")), Some(&7));
    }

    #[test]
    fn a_stop_in_an_allowed_hex_binds_only_if_it_adds_stacking_points_r189() {
        let (data, state) = overfilled_desert_fox();
        let full = hex("A1716");
        let next = data
            .map
            .neighbours(&full)
            .into_iter()
            .find(|h| {
                !state.pieces.values().any(|p| p.hex() == Some(h))
                    && data
                        .map
                        .hex(h)
                        .is_some_and(|x| x.terrain != cna_data::map::Terrain::Sea)
            })
            .expect("an empty neighbour");
        let mut with_rommel = state.clone();
        with_rommel.put(&pid("unit:de:rommel"), Location::Hex(next.clone()));
        with_rommel
            .apply(&data, Side::Axis, mv(&["unit:de:rommel"], &[full.as_str()]))
            .unwrap();
        with_rommel
            .apply(&data, Side::Axis, Order::EndSegment)
            .unwrap();
        assert_eq!(with_rommel.stack_allowance.get(&full), Some(&7));

        let mut with_bn = state.clone();
        let bn = with_bn
            .pieces
            .values()
            .find(|p| {
                p.side == Side::Axis
                    && p.kind == PieceKind::Combat
                    && p.attached_to.is_none()
                    && p.equivalent
                        .is_some_and(|e| cna_rules::stacking::points(&data.stacking, Some(e)) > 0)
                    && p.hex().is_some_and(|h| h != &full)
            })
            .unwrap()
            .id
            .clone();
        with_bn.put(&bn, Location::Hex(next));
        with_bn
            .apply(&data, Side::Axis, mv(&[bn.as_str()], &[full.as_str()]))
            .unwrap();
        let err = with_bn
            .apply(&data, Side::Axis, Order::EndSegment)
            .unwrap_err();
        assert_eq!(err.case, "9.14");
    }
}
