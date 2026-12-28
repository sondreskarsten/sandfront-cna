//! Set-up orders: a `Place` puts a pending piece on a hex its placement
//! allows (59.2), under the stacking ceiling (9.14) and clear of enemy
//! units where the placement says so.

use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::{Location, Piece, PieceId, PieceKind};
use crate::state::{GameState, Pending};
use cna_data::map::HexId;
use cna_data::oa::{Nation, UnitId};
use cna_data::scenario::{Locator, Placement, Share, Side, StackedWith};
use std::collections::{BTreeMap, BTreeSet};

/// 59.66, 32.31: one full supply unit rides on thirty motorisation points.
const STARTING_COST: u32 = 30;

impl GameState {
    /// The hexes `place` would accept for `piece` now, in id order: its
    /// placement area, less the hexes stacking or `not_within` refuse.
    /// Empty for a piece that is not waiting to be placed, or whose side
    /// is not the one setting up. The placement's `constraint` prose is
    /// not applied: the owner honours it (59.2; spec, *Placements*).
    pub fn placements(&self, data: &Data, piece: &PieceId) -> Vec<HexId> {
        let Some(p) = self.pieces.get(piece) else {
            return Vec::new();
        };
        let Location::Pending(placement) = &p.location else {
            return Vec::new();
        };
        if self.pending != Some(Pending::SetUp { side: p.side }) || self.to_act() != Some(p.side) {
            return Vec::new();
        }
        // An area can span several thousand hexes. Find the vacant ones
        // once for this immutable query instead of scanning both armies
        // for each candidate. Include everything counted by stacked_with.
        let occupied: BTreeSet<&HexId> = self.pieces.values().filter_map(Piece::hex)
            .chain(self.support.drafts.iter().map(|(_, at, _)| at))
            .chain(self.repaired.values().flat_map(|by_hex| by_hex.keys()))
            .collect();
        let mut v: Vec<HexId> = area(data, placement)
            .into_iter()
            .filter(|hex| self.check_place(data, p.side, piece, hex, Some(&occupied)).is_ok())
            .collect();
        v.sort();
        v
    }

    /// Only the on-map §60.33 and §60.43 general allocations apply.
    /// Air-facility trucks and transport on deployment rows are separate.
    pub(crate) fn starting_pool(&self, data: &Data, player: Side, pool: u32)
        -> Option<(u32, u32, &'static str)>
    {
        if self.pending != Some(Pending::SetUp { side: player }) {
            return None;
        }
        self.general_truck_pool(data, player, pool)
    }

    pub(crate) fn general_truck_pool(&self, data: &Data, player: Side, pool: u32)
        -> Option<(u32, u32, &'static str)>
    {
        // §64.4 and §64.6 use the opening scenario's setup. The full
        // campaign inherits Graziani's pools, the shorter one Rommel's.
        let graziani = data.scenario.group == 1
            || data.scenario.extends.as_deref() == Some("scenario:grazianis-offensive");
        if !graziani || self.combined || !self.modules.abstract_supply {
            return None;
        }
        let row = data.scenario.side(player).trucks.get(pool.checked_sub(1)? as usize)?;
        if row.usage != "any" || row.placement.constraint.is_some() {
            return None;
        }
        let area = match row.placement.locators.as_slice() {
            [Locator::Sheets(s)] if s.as_slice() == ['A', 'B', 'C', 'D', 'E'] => "Maps A–E",
            [Locator::Region(cna_data::map::Country::Libya)] => "Libya",
            [Locator::Place(p)] if p.len() == 1 && p[0] == "cairo" => "Cairo",
            [Locator::Hexes(_)] => "Alexandria",
            _ => return None,
        };
        // Only medium points count for this scenario's land-only rule.
        let initial = row.trucks.medium;
        let remaining = self.starting_pool_left.get(&player)
            .and_then(|pools| pools.get(&pool)).copied().unwrap_or(initial);
        Some((initial, remaining, area))
    }

    pub(crate) fn starting_truck_site(&self, data: &Data, player: Side, pool: u32, hex: &HexId)
        -> Result<u32, Illegal>
    {
        use cna_data::map::{Settlement, Terrain};
        let (_, remaining, _) = self.starting_pool(data, player, pool)
            .ok_or_else(|| Illegal::new("59.66", "requires an on-map group 1 truck pool at abstract setup"))?;
        let row = &data.scenario.side(player).trucks[(pool - 1) as usize];
        let case = if player == Side::Axis { "60.33" } else { "60.43" };
        let at = data.map.hex(hex)
            .filter(|h| h.terrain != Terrain::Sea && data.terrain.ceiling(h.terrain.name()).is_some())
            .filter(|_| allowed(data, &row.placement, hex))
            .ok_or_else(|| Illegal::new(case, "outside the on-map truck allocation area"))?;
        let mut supported = matches!(at.settlement,
            Some(Settlement::MajorCity | Settlement::Village | Settlement::Oasis));
        for p in self.pieces.values().filter(|p| p.hex() == Some(hex)) {
            if p.side != player {
                return Err(Illegal::new("8.13", "an enemy holds the site"));
            }
            supported |= matches!(p.kind, PieceKind::Combat | PieceKind::SupplyUnit);
        }
        if !supported {
            return Err(Illegal::new("59.44", "requires a friendly combat unit, dump, city, village or oasis"));
        }
        Ok(remaining)
    }

    fn starting_supply_left(&self, data: &Data, player: Side, pool: u32, hex: &HexId)
        -> Result<u32, Illegal>
    {
        let remaining = self.starting_truck_site(data, player, pool, hex)?;
        let left = remaining.checked_sub(STARTING_COST).ok_or_else(|| {
            Illegal::new("59.66", format!("pool {pool} has {remaining} medium points, needs {STARTING_COST}"))
        })?;
        if let Some(why) = self.supply_stack_refusal(data, PieceKind::SupplyUnit, hex, 1) {
            return Err(why);
        }
        Ok(left)
    }

    /// One example per pool from friendly combat positions. The player
    /// can also request another eligible site through the same validator.
    pub(crate) fn starting_supply_options(&self, data: &Data, player: Side) -> Vec<serde_json::Value> {
        use crate::piece::{MAX_AMMO, MAX_FUEL};
        if self.pending != Some(Pending::SetUp { side: player }) {
            return Vec::new();
        }
        let mut sites = BTreeMap::<HexId, usize>::new();
        for p in self.pieces.values().filter(|p| p.side == player && p.kind == PieceKind::Combat) {
            if let Some(h) = p.hex() {
                *sites.entry(h.clone()).or_default() += 1;
            }
        }
        let mut ranked: Vec<_> = sites.into_iter().collect();
        ranked.sort_by_key(|(_, n)| std::cmp::Reverse(*n));
        (1..=data.scenario.side(player).trucks.len() as u32).filter_map(|pool| {
            let (initial, remaining, area) = self.starting_pool(data, player, pool)?;
            if initial < STARTING_COST {
                return None;
            }
            let capacity = remaining / STARTING_COST;
            let example = ranked.iter().find(|(h, _)| {
                capacity > 0 && self.starting_supply_left(data, player, pool, h).is_ok()
            }).map(|(h, _)| h);
            Some(serde_json::json!({
                "pool": pool, "area": area, "initial": initial, "remaining": remaining,
                "cost": STARTING_COST, "capacity": capacity, "ammo": MAX_AMMO, "fuel": MAX_FUEL,
                "example": example
            }))
        }).collect()
    }

    pub(crate) fn create_starting_supply(
        &mut self, data: &Data, player: Side, pool: u32, hex: &HexId,
    ) -> Result<Vec<Event>, Illegal> {
        use crate::piece::{Load, MAX_AMMO, MAX_FUEL};
        let left = self.starting_supply_left(data, player, pool, hex)?;
        let id = (1..).map(|n| PieceId::supply(player, n))
            .find(|id| !self.pieces.contains_key(id)).expect("a free supply number");
        let mut piece = crate::setup::supply_piece(
            player, PieceKind::SupplyUnit, id.clone(), Location::Hex(hex.clone()),
            Some(Load { ammo: MAX_AMMO, fuel: MAX_FUEL }),
        );
        piece.motorised = STARTING_COST;
        self.starting_pool_left.entry(player).or_default().insert(pool, left);
        self.pieces.insert(id.clone(), piece);
        Ok(vec![
            Event::Placed { piece: id.clone(), hex: hex.clone() },
            Event::MotorisationAttached { piece: id, points: STARTING_COST },
        ])
    }

    pub(crate) fn place(
        &mut self,
        data: &Data,
        player: Side,
        piece: &PieceId,
        hex: &HexId,
    ) -> Result<Vec<Event>, Illegal> {
        self.check_place(data, player, piece, hex, None)?;
        let division = matches!(&self.pieces[piece].location, Location::Pending(p)
            if p.locators.contains(&Locator::StackedWith(StackedWith::ItalianInfantryDivision)))
        .then(|| self.italian_division_at(data, player, hex, None))
        .flatten();
        let p = self.pieces.get_mut(piece).expect("checked");
        p.location = Location::Hex(hex.clone());
        if division.is_some() {
            p.host = division;
        }
        // Placed with its parent, or its own units with it, it starts
        // attached (4.25).
        self.attach_where_stacked(Some(std::slice::from_ref(piece)));
        if let Some(points) = self.pending_motorisation.remove(piece) {
            *self
                .motorisation
                .entry(player)
                .or_default()
                .entry(hex.to_string())
                .or_default() += points;
        }
        let mut events = vec![Event::Placed {
            piece: piece.clone(),
            hex: hex.clone(),
        }];
        events.extend(self.advance_set_up(data));
        Ok(events)
    }

    /// `Order::Unplace`: the side setting up takes back a piece it placed
    /// (59.2), which waits again with its placement, its motorisation
    /// points and nothing attached to it.
    pub(crate) fn unplace(
        &mut self,
        data: &Data,
        player: Side,
        piece: &PieceId,
    ) -> Result<Vec<Event>, Illegal> {
        // The set-up as the scenario gives it: what the piece waited with.
        let fresh = GameState::with_modules(data, 0, self.modules)
            .map_err(|e| Illegal::new("59.2", format!("the set-up does not build: {e:#}")))?;
        let refuse = |why: &str| Err(Illegal::new("59.2", format!("{piece}: {why}")));
        let (Some(p), Some(f)) = (self.pieces.get(piece), fresh.pieces.get(piece)) else {
            return refuse("no such piece");
        };
        if p.side != player {
            return refuse("not this side's");
        }
        let (Some(hex), Location::Pending(_)) = (p.hex().cloned(), &f.location) else {
            return refuse("not placed at set-up");
        };
        // A placed counter cannot take back points already committed
        // to a carrier. Do this check before cutting any attachments.
        if p.motorised > 0 || fresh.pending_motorisation.get(piece).is_some_and(|n| {
            self.motorisation.get(&player).and_then(|m| m.get(hex.as_str())).copied().unwrap_or(0) < *n
        }) {
            return refuse("motorisation points already committed at setup");
        }
        let unit = piece.unit();
        // 62.41 still applies after taking back a division. A tank may
        // stay with another eligible HQ here, or go back to setup first.
        // Legacy logs retain their original unplace behavior.
        let dated = self.modules.dated_division_assignments;
        let needs_host = |q: &Piece| {
            dated && unit.is_some()
                && q.host == unit && q.hex() == Some(&hex)
                && matches!(fresh.pieces.get(&q.id).map(|p| &p.location),
                    Some(Location::Pending(a)) if a.locators.contains(
                        &Locator::StackedWith(StackedWith::ItalianInfantryDivision)))
        };
        let alternate = if let Some(tank) = self.pieces.values().find(|q| needs_host(q)) {
            let Some(other) = self.italian_division_at(data, player, &hex, Some(piece)) else {
                return Err(Illegal::new("62.41", format!(
                    "Return {} to setup before removing its last Italian infantry division at {hex}",
                    tank.id
                )));
            };
            Some(other)
        } else {
            None
        };
        for q in self.pieces.values_mut() {
            if alternate.is_some() && needs_host(q) {
                q.host = alternate.clone();
                q.attached_to = alternate.clone();
            } else if unit.is_some() && q.attached_to == unit {
                q.attached_to = None;
            }
        }
        let p = self.pieces.get_mut(piece).expect("checked");
        p.location = f.location.clone();
        p.host = f.host.clone();
        p.attached_to = None;
        if let Some(&points) = fresh.pending_motorisation.get(piece) {
            if let Some(m) = self
                .motorisation
                .get_mut(&player)
                .and_then(|m| m.get_mut(hex.as_str()))
            {
                *m = m.saturating_sub(points);
            }
            self.pending_motorisation.insert(piece.clone(), points);
        }
        Ok(vec![Event::Unplaced {
            piece: piece.clone(),
        }])
    }

    /// The HQ of an Italian infantry division on `hex` (62.41).
    fn italian_division_at(
        &self, data: &Data, player: Side, hex: &HexId, except: Option<&PieceId>,
    ) -> Option<UnitId> {
        self.pieces
            .values()
            .filter(|q| Some(&q.id) != except)
            .filter(|q| q.side == player && q.kind == PieceKind::Hq && q.hex() == Some(hex))
            .filter_map(|q| q.id.unit())
            .find(|u| {
                u.nation() == Nation::It
                    && data.oa.unit(u).is_some_and(|x| {
                        x.echelon == Some(cna_data::oa::Echelon::Division)
                            && x.attachment_parent.iter().any(|k| k == "infantry-division")
                    })
            })
    }

    /// What the group of `share` still allows `p` on `hex` (62.62, 63.82).
    fn share_refusal(&self, p: &Piece, share: &Share, open: bool, hex: &HexId) -> Option<Illegal> {
        let block = p.entry?.block;
        let group: Vec<(&Piece, &HexId)> = self
            .pieces
            .values()
            .filter(|q| q.id != p.id && q.side == p.side && q.entry.is_some_and(|e| e.block == block))
            .filter_map(|q| Some((q, q.hex()?)))
            .collect();
        let refuse = |why: String| Some(Illegal::new("59.2", format!("{}: {why}", p.id)));
        if share.one_regular
            && p.kind == PieceKind::SupplyUnit
            && group.iter().any(|(q, at)| *at == hex && q.kind == PieceKind::SupplyUnit)
        {
            return refuse(format!("{hex} holds one regular supply unit already"));
        }
        if let Some(most) = share.hexes.filter(|_| !open) {
            let used: BTreeSet<&HexId> = group
                .iter()
                .map(|(_, at)| *at)
                .filter(|at| share.also.contains(&at.sheet()))
                .collect();
            if !used.contains(hex) && used.len() >= most as usize {
                return refuse(format!("the group stands in {most} free hexes already"));
            }
        }
        if let Some(most) = &share.most
            && most.sheets.contains(&hex.sheet())
            && group.iter().filter(|(_, at)| most.sheets.contains(&at.sheet())).count() >= most.units as usize
        {
            return refuse(format!("{} units of the group stand on those sheets already", most.units));
        }
        None
    }

    /// Everything `place` checks, and nothing it changes: the one owner
    /// of 59.2 for `apply` and `placements` alike.
    fn check_place(
        &self,
        data: &Data,
        player: Side,
        piece: &PieceId,
        hex: &HexId,
        occupied: Option<&BTreeSet<&HexId>>,
    ) -> Result<(), Illegal> {
        let p = self
            .pieces
            .get(piece)
            .ok_or_else(|| Illegal::new("59.2", format!("{piece}: no such piece")))?;
        if p.side != player {
            return Err(Illegal::new("59.2", format!("{piece} is not {player}'s")));
        }
        let Location::Pending(placement) = &p.location else {
            return Err(Illegal::new(
                "59.2",
                format!("{piece} is not waiting to be placed"),
            ));
        };
        let Some(h) = data.map.hex(hex) else {
            return Err(Illegal::new("59.2", format!("{hex}: not on the map")));
        };
        if !allowed(data, placement, hex) {
            return Err(Illegal::new(
                "59.2",
                format!("{hex} is outside {piece}'s placement area"),
            ));
        }
        let vacant = occupied.is_some_and(|sites| !sites.contains(hex));
        if !vacant && self.pieces.values().any(|q| {
            q.side != player
                && matches!(q.kind, PieceKind::Combat | PieceKind::Hq)
                && q.hex() == Some(hex)
        }) {
            return Err(Illegal::new("8.13", format!("{hex} holds an enemy unit")));
        }
        if placement
            .locators
            .contains(&Locator::StackedWith(StackedWith::GermanUnit))
            && !self.pieces.values().any(|q| {
                q.side == player
                    && q.nation == Some(Nation::De)
                    && matches!(q.kind, PieceKind::Combat | PieceKind::Hq)
                    && q.hex() == Some(hex)
            })
        {
            return Err(Illegal::new(
                "R-135",
                format!("{piece} starts with a German unit; {hex} holds none"),
            ));
        }
        if placement
            .locators
            .contains(&Locator::StackedWith(StackedWith::ItalianInfantryDivision))
            && self.italian_division_at(data, player, hex, None).is_none()
        {
            return Err(Illegal::new(
                "62.41",
                format!("{piece} starts attached to an Italian infantry division; {hex} holds none"),
            ));
        }
        if let Some(share) = &placement.share
            && let Some(e) = self.share_refusal(p, share, listed(data, placement, hex, &mut Near::new()), hex)
        {
            return Err(e);
        }
        // `together`: the first of the block placed chooses the hex.
        if let Some(g) = p.group
            && let Some(mate) = self
                .pieces
                .values()
                .find(|q| q.group == Some(g) && q.id != p.id && q.hex().is_some())
            && mate.hex() != Some(hex)
        {
            return Err(Illegal::new(
                "59.2",
                format!(
                    "{piece}'s block goes into one hex: {} is at {}",
                    mate.id,
                    mate.hex().expect("placed")
                ),
            ));
        }
        if let Some(nw) = &placement.not_within {
            let area = data.map.within(hex, nw.hexes);
            if let Some(enemy) = self
                .pieces
                .values()
                .find(|e| e.side != player && e.hex().is_some_and(|eh| area.contains(eh)))
            {
                return Err(Illegal::new(
                    "59.2",
                    format!(
                        "{hex} is within {} hexes of the enemy unit {} at {}",
                        nw.hexes,
                        enemy.id,
                        enemy.hex().expect("on a hex")
                    ),
                ));
            }
        }
        if let (Some(n), Some(entry)) = (placement.apart, p.entry) {
            let near = data.map.within(hex, n.saturating_sub(1));
            if let Some(other) = self.pieces.values().find(|q| {
                q.entry
                    .is_some_and(|e| e.block == entry.block && e.index != entry.index)
                    && q.hex().is_some_and(|qh| near.contains(qh))
            }) {
                return Err(Illegal::new(
                    "R-136",
                    format!(
                        "{piece}'s block goes {n} hexes apart: {} is at {}",
                        other.id,
                        other.hex().expect("on a hex")
                    ),
                ));
            }
        }
        let terrain = h.terrain.name();
        let Some(ceiling) = data.terrain.ceiling(terrain) else {
            return Err(Illegal::new(
                "8.37",
                format!("{hex} is {terrain}: no unit may be there"),
            ));
        };
        if !vacant && let Some(e) = self.supply_stack_refusal(data, p.kind, hex, 1) {
            return Err(e);
        }
        let stacked = if vacant { 0 } else { self.stacked(data, hex) };
        let sp = self.own_points(data, p);
        // Joining its own side in a hex, a piece may complete a formation
        // (9.2x): an HQ placed on its battalions makes them a division of
        // 5 SP. With `setup_stacking` on the hex is counted as it would
        // stand (R-189).
        if !vacant && self.modules.setup_stacking
            && self
                .pieces
                .values()
                .any(|q| q.side == player && q.hex() == Some(hex))
        {
            let mut trial = self.clone();
            trial.pieces.get_mut(piece).expect("checked").location = Location::Hex(hex.clone());
            trial.attach_where_stacked(Some(std::slice::from_ref(piece)));
            let after = trial.stacked(data, hex);
            if after > ceiling {
                return Err(Illegal::new(
                    "9.14",
                    format!("{hex} would hold {after} SP of a ceiling of {ceiling} with {piece}"),
                ));
            }
        } else if stacked + sp > ceiling {
            return Err(Illegal::new(
                "9.14",
                format!(
                    "{hex} holds {stacked} SP of a ceiling of {ceiling}; {piece} would add {sp}"
                ),
            ));
        }
        Ok(())
    }

    /// 32.1x: with the abstract supply module on, at most five supply
    /// units (dummies look real, 3.61) stand in a major city hex and three
    /// anywhere else; `adding` more of kind `kind` would break it. The
    /// off-map boxes take any number.
    pub(crate) fn supply_stack_refusal(
        &self,
        data: &Data,
        kind: PieceKind,
        hex: &HexId,
        adding: usize,
    ) -> Option<Illegal> {
        if !self.modules.abstract_supply || !kind.is_supply() {
            return None;
        }
        let n = adding + self.supply_units_at(hex);
        let terrain = data.map.hex(hex)?.terrain;
        let cap = Self::supply_ceiling(terrain.name());
        (n > cap).then(|| {
            Illegal::new(
                "32.1x",
                format!(
                    "{hex} ({}) would hold {n} supply units, over {cap}",
                    terrain.name()
                ),
            )
        })
    }

    pub(crate) fn supply_ceiling(terrain: &str) -> usize {
        if terrain == "major-city" { 5 } else { 3 }
    }

    /// The supply units, real or dummy, on a hex.
    pub(crate) fn supply_units_at(&self, hex: &HexId) -> usize {
        self.pieces
            .values()
            .filter(|p| p.kind.is_supply() && p.hex() == Some(hex))
            .count()
    }

    /// The first side, Axis then Commonwealth, with a piece still to
    /// place or set-up works still open (`placed_works`).
    pub(crate) fn next_set_up_with(&self, data: &Data) -> Option<Pending> {
        [Side::Axis, Side::Cw]
            .into_iter()
            .find(|&side| {
                self.pieces
                    .values()
                    .any(|p| p.side == side && p.is_pending())
                    || self.works_open(data, side)
                    || self.motorisation_to_place.contains_key(&side)
            })
            .map(|side| Pending::SetUp { side })
    }
}

/// Whether `hex` is in the placement's area (59.2): inside every one of
/// its locators.
pub(crate) fn allowed(data: &Data, placement: &Placement, hex: &HexId) -> bool {
    allowed_near(data, placement, hex, &mut Near::new())
}

/// `Map::within` results by centre and radius, kept across one query so
/// a placement judged hex by hex walks each circle once.
pub(crate) type Near = BTreeMap<(HexId, u32), BTreeSet<HexId>>;

/// `allowed`, reusing the circles in `near`.
pub(crate) fn allowed_near(
    data: &Data,
    placement: &Placement,
    hex: &HexId,
    near: &mut Near,
) -> bool {
    listed(data, placement, hex, near)
        || placement
            .share
            .as_ref()
            .is_some_and(|s| s.also.contains(&hex.sheet()) && !s.except.contains(hex))
}

/// Whether the locators themselves hold the hex.
fn listed(data: &Data, placement: &Placement, hex: &HexId, near: &mut Near) -> bool {
    placement
        .locators
        .iter()
        .all(|l| in_locator(data, l, hex, near))
}

fn in_locator(data: &Data, locator: &Locator, hex: &HexId, near: &mut Near) -> bool {
    match locator {
        Locator::Hexes(list) => list.contains(hex),
        Locator::Within { of, hexes } => near
            .entry((of.clone(), *hexes))
            .or_insert_with(|| data.map.within(of, *hexes))
            .contains(hex),
        Locator::Region(c) => data.map.country(hex) == Some(*c),
        Locator::Sheets(s) => s.contains(&hex.sheet()),
        Locator::Place(ids) => ids
            .iter()
            .any(|id| data.map.place(id).is_some_and(|p| p.hexes.contains(hex))),
        // Sheets run A to E west to east; within a sheet the last two
        // digits (cna's RRCC column, `HexId::col`) grow eastward.
        Locator::WestOf(bound) => {
            hex.sheet() < bound.sheet() || (hex.sheet() == bound.sheet() && hex.col() < bound.col())
        }
        // Needs the state: `check_place` looks at the hex's units.
        Locator::StackedWith(_) => true,
        // Resolved at expansion; never pending.
        Locator::Box(_) | Locator::AirFacility => false,
    }
}

/// The placement's whole area (59.2): every hex `allowed` says yes to,
/// in map order, before stacking, `not_within` and `together`.
pub(crate) fn area(data: &Data, placement: &Placement) -> Vec<HexId> {
    let map = &data.map;
    // A short list to filter where a locator gives one; else the map.
    let seed: Option<Vec<HexId>> = placement.locators.iter().find_map(|l| match l {
        Locator::Hexes(h) => Some(h.clone()),
        Locator::Within { of, hexes } => Some(map.within(of, *hexes).into_iter().collect()),
        Locator::Place(ids) => Some(
            ids.iter()
                .filter_map(|id| map.place(id))
                .flat_map(|p| p.hexes.iter().cloned())
                .collect(),
        ),
        _ => None,
    });
    let seed = seed.filter(|_| placement.share.as_ref().is_none_or(|s| s.also.is_empty()));
    if placement
        .locators
        .iter()
        .any(|l| matches!(l, Locator::Box(_) | Locator::AirFacility))
    {
        return Vec::new();
    }
    let mut near = Near::new();
    match seed {
        Some(hexes) => hexes
            .into_iter()
            .filter(|h| allowed_near(data, placement, h, &mut near))
            .collect(),
        None => map
            .hexes()
            .filter(|h| allowed_near(data, placement, &h.id, &mut near))
            .map(|h| h.id.clone())
            .collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::log::Log;
    use crate::order::Order;
    use crate::piece::Piece;

    fn data() -> Data {
        Data::load("grazianis-offensive").unwrap()
    }

    /// "West of Mersa Matruh (D3714)" is a column bound (RRCC): Sidi
    /// Barrani's column 31 on sheet C is west of it, as is a hex of sheet
    /// D's column 13 far inland, while the coast road east of Matruh
    /// (column 15 and up) and Matruh's own column are not.
    #[test]
    fn west_of_is_by_column_cc() {
        let data = data();
        let bound = Locator::WestOf(HexId::parse("D3714").unwrap());
        let west = |h: &str| in_locator(&data, &bound, &HexId::parse(h).unwrap(), &mut Near::new());
        assert!(west("C4131"));
        assert!(west("D0113"));
        assert!(west("D3713"));
        assert!(!west("D3714"));
        assert!(!west("D0114"));
        assert!(!west("D3715"));
        assert!(!west("D3615"));
        assert!(!west("E3212"));
    }

    /// The golden game's first `n` orders applied: `n = 36` is the Axis
    /// set-up done, the Commonwealth to place.
    fn after(data: &Data, n: usize) -> GameState {
        let path = cna_data::repo_root().join("tests/games/graziani-short.json");
        let log: Log = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
        let mut state = GameState::new(data, log.seed).unwrap();
        for o in &log.orders[..n] {
            state.apply(data, o.player, o.order.clone()).unwrap();
        }
        state
    }

    /// `placements` is exactly the hexes `apply` accepts: every returned
    /// hex places the piece on a clone, every other hex of its area is
    /// refused; the other side's pending pieces, which may not act yet,
    /// get none.
    fn placements_match_apply(data: &Data, state: &GameState) {
        let side = state.to_act().unwrap();
        let pending: Vec<&Piece> = state.pieces.values().filter(|p| p.is_pending()).collect();
        assert!(pending.iter().any(|p| p.side == side));
        for p in pending {
            if p.side != side {
                assert!(state.placements(data, &p.id).is_empty(), "{}", p.id);
                continue;
            }
            let Location::Pending(placement) = &p.location else {
                unreachable!()
            };
            let offered = state.placements(data, &p.id);
            assert!(!offered.is_empty(), "{} has nowhere to go", p.id);
            assert!(
                offered.windows(2).all(|w| w[0] < w[1]),
                "sorted, no duplicates"
            );
            for hex in area(data, placement) {
                let mut clone = state.clone();
                let r = clone.apply(
                    data,
                    p.side,
                    Order::Place {
                        piece: p.id.clone(),
                        hex: hex.clone(),
                    },
                );
                assert_eq!(
                    r.is_ok(),
                    offered.binary_search(&hex).is_ok(),
                    "{} at {hex}: apply {r:?}",
                    p.id
                );
            }
        }
    }

    // 60.92 via cna's `together`: a block's supply units share one hex,
    // the first one placed choosing it.
    #[test]
    fn a_together_block_goes_into_one_hex() {
        let data = data();
        let mut state = supply_game(&data);
        let g = state
            .pieces
            .values()
            .find(|p| p.side == Side::Axis && p.group.is_some())
            .and_then(|p| p.group)
            .expect("an Axis group");
        let group: Vec<PieceId> = state
            .pieces
            .values()
            .filter(|p| p.group == Some(g))
            .map(|p| p.id.clone())
            .collect();
        assert_eq!(group.len(), 3);
        let offered = state.placements(&data, &group[0]);
        let (first, other) = (offered[0].clone(), offered[1].clone());
        state
            .apply(
                &data,
                Side::Axis,
                Order::Place {
                    piece: group[0].clone(),
                    hex: first.clone(),
                },
            )
            .unwrap();
        assert_eq!(state.placements(&data, &group[1]), vec![first.clone()]);
        let err = state
            .apply(
                &data,
                Side::Axis,
                Order::Place {
                    piece: group[1].clone(),
                    hex: other,
                },
            )
            .unwrap_err();
        assert_eq!(err.case, "59.2");
        assert!(err.reason.contains("one hex"), "{}", err.reason);
        state
            .apply(
                &data,
                Side::Axis,
                Order::Place {
                    piece: group[1].clone(),
                    hex: first,
                },
            )
            .unwrap();
    }

    /// 8.13: a unit is not set up in a hex that holds an enemy unit.
    #[test]
    fn a_hex_with_an_enemy_unit_is_no_place_to_set_up() {
        let data = data();
        let mut state = after(&data, 36);
        let piece = state
            .pieces
            .values()
            .find(|p| p.is_pending() && state.placements(&data, &p.id).len() > 1)
            .map(|p| p.id.clone())
            .expect("a Commonwealth piece with a choice");
        let hex = state.placements(&data, &piece)[0].clone();
        let enemy = state
            .pieces
            .values_mut()
            .find(|p| p.side == Side::Axis && p.kind == PieceKind::Combat && p.hex().is_some())
            .expect("an Axis unit on the map");
        enemy.location = Location::Hex(hex.clone());
        assert!(!state.placements(&data, &piece).contains(&hex));
        let err = state
            .apply(&data, Side::Cw, Order::Place { piece, hex })
            .unwrap_err();
        assert_eq!(err.case, "8.13");
    }

    #[test]
    fn initial_convoys_debit_only_the_printed_truck_row_and_keep_cp() {
        let data = data();
        let mut state = GameState::with_modules(&data, 1, crate::state::Modules::ALL).unwrap();
        let pool = state.motorisation.clone();
        let create = || Order::CreateStartingSupply {
            pool: 2,
            hex: HexId::parse("C3617").unwrap(),
        };
        for left in [70, 40, 10] {
            let before = state.pieces.len();
            state.apply(&data, Side::Axis, create()).unwrap();
            assert_eq!(state.starting_pool_left[&Side::Axis][&2], left);
            assert_eq!(state.pieces.len(), before + 1);
            assert_eq!(state.motorisation, pool);
        }
        let before = state.pieces.clone();
        assert_eq!(state.apply(&data, Side::Axis, create()).unwrap_err().case, "59.66");
        assert_eq!(state.pieces, before);
        let id = PieceId::supply(Side::Axis, 23);
        assert_eq!(state.pieces[&id].motorised, 30);
        assert_eq!(state.pieces[&id].cp_spent, cna_data::cp::Cp::ZERO);
        assert_eq!(state.cpa(&state.pieces[&id]), Some(15));
    }

    #[test]
    fn campaign_starting_trucks_follow_the_opening_scenario_64_6() {
        let parent = data();
        let full = Data::load("campaign-game").unwrap();
        let mut state = supply_game(&full);
        for side in [Side::Axis, Side::Cw] {
            assert_eq!(full.scenario.side(side).trucks, parent.scenario.side(side).trucks);
        }
        assert_eq!(state.starting_pool(&full, Side::Axis, 2), Some((100, 100, "Libya")));
        let pools = state.motorisation.clone();
        let order = || Order::CreateStartingSupply {
            pool: 2,
            hex: HexId::parse("C3617").unwrap(),
        };
        state.apply(&full, Side::Axis, order()).unwrap();
        let first = &state.pieces[&PieceId::supply(Side::Axis, 23)];
        assert_eq!(first.load, Some(crate::piece::Load { ammo: 40, fuel: 60 }));
        assert_eq!(first.motorised, 30);
        assert_eq!(state.motorisation, pools);
        assert_eq!(state.starting_pool(&full, Side::Axis, 2), Some((100, 70, "Libya")));

        let short = Data::load("short-campaign-game").unwrap();
        let mut later = supply_game(&short);
        assert!(later.starting_supply_options(&short, Side::Axis).is_empty());
        assert_eq!(later.apply(&short, Side::Axis, order()).unwrap_err().case, "59.66");
        assert!(later.starting_pool_left.is_empty());
    }

    fn supply_game(data: &Data) -> GameState {
        GameState::with_modules(data, 1, crate::state::Modules::ALL).unwrap()
    }

    /// Places `ids` in `at` in turn, returning the first refusal.
    fn place_all(
        data: &Data,
        state: &mut GameState,
        ids: &[PieceId],
        at: &HexId,
    ) -> Option<Illegal> {
        ids.iter().find_map(|id| {
            let order = Order::Place {
                piece: id.clone(),
                hex: at.clone(),
            };
            state.apply(data, Side::Axis, order).err()
        })
    }

    // 32.1x: no more than three supply units, dummies included, in a hex
    // that is not a major city.
    #[test]
    fn a_fourth_supply_unit_in_an_ordinary_hex_is_refused() {
        let data = data();
        let mut state = supply_game(&data);
        let first = PieceId::supply(Side::Axis, 16);
        let at = state
            .placements(&data, &first)
            .into_iter()
            .find(|h| {
                data.map.hex(h).unwrap().terrain.name() != "major-city"
                    && state.stacked(&data, h) == 0
            })
            .unwrap();
        let ids = [
            first,
            PieceId::supply(Side::Axis, 17),
            PieceId::dummy_supply(Side::Axis, 1),
            PieceId::dummy_supply(Side::Axis, 2),
        ];
        let err = place_all(&data, &mut state, &ids, &at).expect("the fourth is refused");
        assert_eq!(err.case, "32.1x");
        assert!(state.pieces[&ids[3]].is_pending());
        // Without the module the stack is free.
        let mut free = GameState::new(&data, 1).unwrap();
        assert!(place_all(&data, &mut free, &ids, &at).is_none());
    }

    // 32.1x: a major city takes five.
    #[test]
    fn a_sixth_supply_unit_in_a_major_city_is_refused() {
        let data = data();
        let mut state = supply_game(&data);
        let tobruk = HexId::parse("C4807").unwrap();
        assert_eq!(data.map.hex(&tobruk).unwrap().terrain.name(), "major-city");
        // Three real ones already stand there.
        let ids = [
            PieceId::supply(Side::Axis, 16),
            PieceId::supply(Side::Axis, 17),
            PieceId::supply(Side::Axis, 18),
        ];
        let err = place_all(&data, &mut state, &ids, &tobruk).expect("the sixth is refused");
        assert_eq!(err.case, "32.1x");
        assert_eq!(state.pieces[&ids[0]].hex(), Some(&tobruk));
        assert_eq!(state.pieces[&ids[1]].hex(), Some(&tobruk));
        assert!(state.pieces[&ids[2]].is_pending());
        // `placements` agrees with `apply`.
        assert!(!state.placements(&data, &ids[2]).contains(&tobruk));
    }

    // 32.1x binds what is added, not 60.92's own set-up: it stacks five
    // supply units at Mersa Matruh, a village, so the cap is no load error.
    #[test]
    fn the_scenarios_own_stack_at_a_village_stands_but_takes_no_more() {
        let data = data();
        let state = supply_game(&data);
        let matruh = HexId::parse("D3714").unwrap();
        assert_eq!(state.supply_units_at(&matruh), 5);
        state.check_invariants(&data).unwrap();
        let err = state
            .supply_stack_refusal(&data, PieceKind::SupplyUnit, &matruh, 1)
            .unwrap();
        assert_eq!(err.case, "32.1x");
    }

    #[test]
    fn a_new_games_placements_are_what_apply_accepts() {
        let data = data();
        let state = GameState::new(&data, 7).unwrap();
        placements_match_apply(&data, &state);
    }

    #[test]
    fn the_commonwealths_placements_after_the_axis_set_up_are_what_apply_accepts() {
        let data = data();
        let state = after(&data, 36);
        assert_eq!(state.pending, Some(Pending::SetUp { side: Side::Cw }));
        placements_match_apply(&data, &state);
    }

    #[test]
    fn placements_are_the_area_less_what_the_engine_refuses() {
        let data = data();
        let state = after(&data, 36);
        // supply:cw:7 may go anywhere on sheet D but the sea (8.37).
        let supply = PieceId::supply(Side::Cw, 7);
        let offered = state.placements(&data, &supply);
        assert!(offered.iter().all(|h| h.sheet() == 'D'), "{offered:?}");
        assert!(offered.contains(&HexId::parse("D3613").unwrap()));
        let Location::Pending(placement) = &state.pieces[&supply].location else {
            unreachable!()
        };
        let sea = area(&data, placement)
            .iter()
            .filter(|h| {
                data.terrain
                    .ceiling(data.map.hex(h).unwrap().terrain.name())
                    .is_none()
            })
            .count();
        assert!(sea > 0);
        assert_eq!(area(&data, placement).len(), offered.len() + sea);
    }

    #[test]
    fn vacant_setup_sites_include_loose_drafts_and_repaired_equipment_in_stacking() {
        let data = data();
        let mut state = after(&data, 36);
        let piece = PieceId::supply(Side::Cw, 7);
        let original = state.placements(&data, &piece);
        let sites: Vec<_> = original.iter()
            .filter(|h| state.pieces_at(h).is_empty())
            .take(2).cloned().collect();
        assert_eq!(sites.len(), 2);
        state.support.drafts.push((Side::Cw, sites[0].clone(), 1000));
        state.repaired.entry(Side::Cw).or_default().entry(sites[1].clone())
            .or_default().insert("test".into(), 1000);
        let remaining = state.placements(&data, &piece);
        for hex in original {
            let accepted = state.check_place(&data, Side::Cw, &piece, &hex, None).is_ok();
            assert_eq!(accepted, !sites.contains(&hex), "{hex}");
            assert_eq!(remaining.contains(&hex), accepted, "{hex}");
        }
        state.support.drafts.clear();
        state.repaired.clear();
        for hex in &sites {
            assert!(state.placements(&data, &piece).contains(hex));
        }
    }

    #[test]
    fn a_piece_that_is_not_pending_has_no_placements() {
        let data = data();
        let state = GameState::new(&data, 7).unwrap();
        let placed = state.pieces.values().find(|p| p.hex().is_some()).unwrap();
        assert!(state.placements(&data, &placed.id).is_empty());
        assert!(
            state
                .placements(
                    &data,
                    &serde_json::from_value(serde_json::json!("unit:it:no-such-unit")).unwrap()
                )
                .is_empty()
        );
    }

    /// R-135: Rommel starts on a hex holding a German unit, and only
    /// there; his counter is a commander, not a combat unit.
    #[test]
    fn rommel_sets_up_with_a_german_unit() {
        let data = Data::load("operation-crusader").unwrap();
        let mut state = GameState::new(&data, 7).unwrap();
        let rommel = PieceId::from(cna_data::oa::UnitId::parse("unit:de:rommel").unwrap());
        assert_eq!(state.pieces[&rommel].kind, PieceKind::Commander);
        assert!(state.pieces[&rommel].is_pending());
        let german = |s: &GameState, h: &HexId| {
            s.pieces.values().any(|q| {
                q.nation == Some(cna_data::oa::Nation::De)
                    && q.kind != PieceKind::Commander
                    && q.hex() == Some(h)
            })
        };
        let offered = state.placements(&data, &rommel);
        assert!(!offered.is_empty());
        assert!(offered.iter().all(|h| german(&state, h)), "{offered:?}");
        let italian_only = state
            .pieces
            .values()
            .filter_map(|q| q.hex().cloned())
            .find(|h| !german(&state, h))
            .expect("a hex without Germans");
        let refused = state
            .apply(
                &data,
                Side::Axis,
                Order::Place {
                    piece: rommel.clone(),
                    hex: italian_only,
                },
            )
            .unwrap_err();
        assert_eq!(refused.case, "R-135");
        let hex = offered[0].clone();
        state
            .apply(
                &data,
                Side::Axis,
                Order::Place {
                    piece: rommel.clone(),
                    hex: hex.clone(),
                },
            )
            .unwrap();
        assert_eq!(state.pieces[&rommel].hex(), Some(&hex));
    }

    /// R-136 (61.41): no Italian division within two hexes of another;
    /// a division's own units may stand together.
    #[test]
    fn the_italian_divisions_set_up_two_hexes_apart() {
        let data = Data::load("rommels-arrival").unwrap();
        let mut state = GameState::new(&data, 7).unwrap();
        let unit = |s: &str| PieceId::from(cna_data::oa::UnitId::parse(s).unwrap());
        let (pavia, bologna) = (
            unit("unit:it:17th-pavia-div-hq"),
            unit("unit:it:25th-bologna-div-hq"),
        );
        let at = HexId::parse("A2307").unwrap();
        let place = |state: &mut GameState, piece: &PieceId, hex: &HexId| {
            state.apply(
                &data,
                Side::Axis,
                Order::Place {
                    piece: piece.clone(),
                    hex: hex.clone(),
                },
            )
        };
        let area = state.placements(&data, &bologna);
        place(&mut state, &pavia, &at).unwrap();
        let next = data.map.neighbours(&at);
        let two = data
            .map
            .within(&at, 2)
            .into_iter()
            .find(|h| {
                !next.contains(h) && h != &at && state.placements(&data, &bologna).contains(h)
            })
            .expect("a hex two away in the area");
        let offered = state.placements(&data, &bologna);
        assert!(
            offered.iter().all(|h| h != &at && !next.contains(h)),
            "{offered:?}"
        );
        let touching = next.iter().find(|h| area.contains(h)).unwrap();
        let refused = place(&mut state, &bologna, touching).unwrap_err();
        assert_eq!(refused.case, "R-136");
        // Pavia's own units may join or touch its HQ.
        let own = state
            .pieces
            .values()
            .find(|q| q.is_pending() && q.id != pavia && q.entry == state.pieces[&pavia].entry)
            .map(|q| q.id.clone())
            .expect("a Pavia unit");
        assert!(state.placements(&data, &own).contains(&at));
        place(&mut state, &bologna, &two).unwrap();
    }

    #[test]
    fn crusader_tanks_keep_an_infantry_host_when_undoing_setup() {
        use crate::state::Modules;
        let data = Data::load("operation-crusader").unwrap();
        let id = |s: &str| PieceId::from(s.to_owned());
        let trieste = id("unit:it:101st-trieste-div-hq");
        let pavia = id("unit:it:17th-pavia-div-hq");
        let tank = id("unit:it:iiim-tank-bn");
        let other = id("unit:it:liim-tank-bn");
        let place = |p: &PieceId, h: &str| Order::Place {
            piece: p.clone(), hex: HexId::parse(h).unwrap(),
        };
        let undo = |p: &PieceId| Order::Unplace { piece: p.clone() };
        for abstract_supply in [true, false] {
            let modules = Modules { abstract_supply, ..Modules::ALL };
            let mut s = GameState::with_modules(&data, 7, modules).unwrap();
            for p in [&tank, &other] {
                let err = s.apply(&data, Side::Axis, place(p, "C4108")).unwrap_err();
                assert_eq!(err.case, "62.41");
            }
            for p in [&trieste, &tank, &other] {
                s.apply(&data, Side::Axis, place(p, "B4432")).unwrap();
            }
            let mut legacy = s.clone();
            legacy.modules.dated_division_assignments = false;
            legacy.apply(&data, Side::Axis, undo(&trieste)).unwrap();
            assert!(legacy.pieces[&tank].attached_to.is_none());

            // Controlled co-location checks the alternate-host branch.
            let mut two = s.clone();
            two.put(&pavia, Location::Hex(HexId::parse("B4432").unwrap()));
            two.apply(&data, Side::Axis, undo(&trieste)).unwrap();
            for p in [&tank, &other] {
                assert_eq!(two.pieces[p].attached_to, pavia.unit());
                assert_eq!(two.pieces[p].host, pavia.unit());
                assert!(two.pieces[p].parent.is_none());
                let before = s.to_json().unwrap();
                let err = s.apply(&data, Side::Axis, undo(&trieste)).unwrap_err();
                assert_eq!(err.case, "62.41");
                assert_eq!(s.to_json().unwrap(), before);
                s.apply(&data, Side::Axis, undo(p)).unwrap();
            }
            s.apply(&data, Side::Axis, undo(&trieste)).unwrap();
            s.apply(&data, Side::Axis, place(&trieste, "C4303")).unwrap();
            s.apply(&data, Side::Axis, place(&tank, "C4303")).unwrap();
            assert_eq!(s.pieces[&tank].attached_to, trieste.unit());
        }
    }

    /// 59.2: a side setting up may take back a piece it placed, which
    /// waits again with its placement, so a crowded `apart` band (R-136)
    /// never strands the set-up.
    #[test]
    fn a_placed_piece_can_be_taken_back_during_set_up() {
        let data = Data::load("rommels-arrival").unwrap();
        let mut state = GameState::new(&data, 7).unwrap();
        let unit = |s: &str| PieceId::from(cna_data::oa::UnitId::parse(s).unwrap());
        let (pavia, bologna) = (
            unit("unit:it:17th-pavia-div-hq"),
            unit("unit:it:25th-bologna-div-hq"),
        );
        let fresh = state.clone();
        let at = HexId::parse("A2307").unwrap();
        let next = data.map.neighbours(&at);
        let area = state.placements(&data, &bologna);
        let touching = next.iter().find(|h| area.contains(h)).unwrap().clone();
        state
            .apply(
                &data,
                Side::Axis,
                Order::Place {
                    piece: pavia.clone(),
                    hex: at.clone(),
                },
            )
            .unwrap();
        assert!(!state.placements(&data, &bologna).contains(&touching));
        state
            .apply(
                &data,
                Side::Axis,
                Order::Unplace {
                    piece: pavia.clone(),
                },
            )
            .unwrap();
        assert_eq!(state.pieces[&pavia], fresh.pieces[&pavia]);
        assert_eq!(state.placements(&data, &bologna), area);
        // Only a piece placed at set-up, and only one's own.
        let refused = state
            .apply(
                &data,
                Side::Axis,
                Order::Unplace {
                    piece: pavia.clone(),
                },
            )
            .unwrap_err();
        assert_eq!(refused.case, "59.2");
        let cw = state
            .pieces
            .values()
            .find(|p| p.side == Side::Cw && p.hex().is_some())
            .unwrap()
            .id
            .clone();
        assert_eq!(
            state
                .apply(&data, Side::Axis, Order::Unplace { piece: cw })
                .unwrap_err()
                .case,
            "59.2"
        );
    }
}
