//! Breakdown (SPI §21) with the `breakdown` module on: every motorised
//! unit collects the breakdown points of each step it takes, in any
//! kind of move, until the OpStage ends (21.2x).

use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::{PieceId, PieceKind};
use crate::state::GameState;
use crate::state::Weather;
use cna_data::cp::Cp;
use cna_data::map::HexId;
use cna_data::oa::{Nation, UnitId};
use cna_data::scenario::Side;
use cna_data::weapons::WeaponClass;
use cna_rules::movement::Step;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Broken-down TOE points of one weapon system in a hex (21.4x): no CPA,
/// no part in combat, until towed or repaired.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Wreck {
    pub side: Side,
    pub nation: Option<Nation>,
    pub weapon: String,
    pub points: u32,
    /// How many of `points` broke down this OpStage: they did not begin
    /// it in the hex, so no facility there repairs them yet (22.31).
    #[serde(default, skip_serializing_if = "crate::breakdown::is_zero")]
    pub this_stage: u32,
    /// How many of `this_stage` were towed in this phase: no repair
    /// touches them until the next (21.6x, 22.13).
    #[serde(default, skip_serializing_if = "crate::breakdown::is_zero")]
    pub towed: u32,
    /// The unit these points broke down with at the start, which repair
    /// returns them to (61.38's `all_tanks`); none for loose points,
    /// which repair turns into replacement points (22.5).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unit: Option<UnitId>,
}

pub(crate) fn is_zero(n: &u32) -> bool {
    *n == 0
}

/// A breakdown check's points: some of a piece's listed models, or a
/// recce unit's unlisted TOE points under its vehicle class (R-125).
enum Group {
    Models(Vec<String>),
    Unlisted(&'static str),
}

/// A recce vehicle class's column shift (21.14); none for camels and
/// motorcycles, which never break down (21.11).
pub(crate) fn recce_shift(data: &Data, vehicle: cna_data::oa::ReconVehicle) -> Option<i32> {
    if vehicle == cna_data::oa::ReconVehicle::Exempt {
        return None;
    }
    data.breakdown.adjustment(vehicle.as_str()).map(|a| a.shift)
}

impl GameState {
    /// The step from `from` to `to` adds its breakdown points to each
    /// motorised piece in `pieces` (21.2x). Supply units' motorisation
    /// points never break down (32.5x). Every kind of move takes its
    /// steps through here, so what stands off the road is noted (9.33).
    pub(crate) fn collect_breakdown(
        &mut self,
        data: &Data,
        pieces: &[PieceId],
        from: &HexId,
        to: &HexId,
        cost: Cp,
    ) {
        self.note_road(data, pieces, from, to);
        if !self.modules.breakdown {
            return;
        }
        let (Some(f), Some(t)) = (data.map.hex(from), data.map.hex(to)) else {
            return;
        };
        let built = self.hexside_round(data, pieces, from, to);
        let hexside = built.as_deref();
        let step = Step {
            from: f,
            to: t,
            hexside,
            climbs: hexside.is_some_and(|hs| hs.climbs(from, to)),
            weather: self.weather_at(data, to),
        };
        let halves = (cna_rules::breakdown::step_points(&data.terrain, &step) * 2.0).round() as u32;
        // The chart's 2 points for an enemy minefield (8.37).
        let mines = |side| if self.minefields.get(to).is_some_and(|f| f.side != side) { 4 } else { 0 };
        let halves = halves + pieces.first().map_or(0, |id| mines(self.pieces[id].side));
        for id in pieces {
            let p = &self.pieces[id];
            if matches!(p.kind, PieceKind::Combat | PieceKind::Hq)
                && self.mobility(data, p).motorised()
            {
                let p = self.pieces.get_mut(id).expect("listed");
                p.breakdown_halves += halves;
                if matches!(self.weather, Weather::Sandstorm { .. }) {
                    p.phase_cp += cost;
                    if step.weather == cna_rules::movement::Weather::Sandstorm {
                        p.storm_cp += cost;
                    }
                }
            }
        }
    }
}

impl GameState {
    /// Whether a move from `start` began within two hexes of an enemy
    /// combat unit bigger than a battalion with nothing between (21.41):
    /// adjacent, or two away through a hex that holds no friendly unit,
    /// lies in no friendly ZOC, and could be entered (not sea).
    fn began_near_the_enemy(&self, data: &Data, start: &HexId, side: Side) -> bool {
        use cna_data::characteristics::Equivalent;
        let big = |h: &HexId| {
            self.pieces.values().any(|p| {
                p.side != side
                    && p.kind == PieceKind::Combat
                    && p.hex() == Some(h)
                    && p.equivalent == Some(Equivalent::Brigade)
            })
        };
        let open = |h: &HexId| {
            self.holder(h) != Some(side)
                && self.zoc_at(data, h, side.other()) == crate::zoc::Zoc::Clear
                && data
                    .map
                    .hex(h)
                    .is_some_and(|x| x.terrain != cna_data::map::Terrain::Sea)
        };
        let first = data.map.neighbours(start);
        first.iter().any(big)
            || first
                .iter()
                .filter(|h| open(h))
                .any(|h| data.map.neighbours(h).iter().any(big))
    }

    /// The first combat unit of battalion size or larger among `pieces`,
    /// with its side: what may capture broken-down vehicles (21.52) and
    /// destroyed tanks (14.52, R-014).
    pub(crate) fn captor(&self, pieces: &[PieceId]) -> Option<(Side, PieceId)> {
        pieces
            .iter()
            .map(|id| &self.pieces[id])
            .find(|p| self.may_capture(p))
            .map(|p| (p.side, p.id.clone()))
    }

    /// A combat unit of battalion size or larger (21.52, 14.52).
    fn may_capture(&self, p: &crate::piece::Piece) -> bool {
        use cna_data::characteristics::Equivalent;
        self.is_combatant(p)
            && matches!(
                p.equivalent,
                Some(Equivalent::Battalion | Equivalent::Brigade)
            )
    }

    /// The first of `pieces` that may capture (`captor`) and could step
    /// from `at` into `to` (21.51: the hexes must join through terrain
    /// the captor can pass, so tanks below an escarpment take nothing
    /// above it).
    fn captor_across(
        &self,
        data: &Data,
        pieces: &[PieceId],
        at: &HexId,
        to: &HexId,
    ) -> Option<PieceId> {
        let (Some(from), Some(into)) = (data.map.hex(at), data.map.hex(to)) else {
            return None;
        };
        let built = self.hexside(data, at, to);
        let hexside = built.as_deref();
        let step = Step {
            from,
            to: into,
            hexside,
            climbs: hexside.is_some_and(|hs| hs.climbs(at, to)),
            weather: self.weather_at(data, to),
        };
        pieces
            .iter()
            .map(|id| &self.pieces[id])
            .filter(|p| self.may_capture(p))
            .find(|p| {
                cna_rules::movement::step_cost(&data.terrain, self.mobility(data, p), &step).is_ok()
            })
            .map(|p| p.id.clone())
    }

    /// A battalion or bigger of `pieces` now at `at` captures the enemy's
    /// broken-down vehicles in `at` and the hexes next to it (21.5x),
    /// unless enemy combat units or HQs stand with them or an enemy ZOC
    /// covers them. With `captured_wrecks` on, a next hex's are taken
    /// only by a unit that could step into it (21.51). They become the
    /// captor's where they stand, and it may place them at once
    /// (`place_wrecks`).
    pub(crate) fn capture_wrecks(
        &mut self,
        data: &Data,
        pieces: &[PieceId],
        at: &HexId,
        events: &mut Vec<Event>,
    ) {
        self.capture_destroyed_tanks(pieces, at, events);
        let Some(captor) = self.captor(pieces) else {
            return;
        };
        let (side, first) = captor;
        let mut hexes = data.map.neighbours(at);
        hexes.push(at.clone());
        for hex in hexes {
            let Some(wrecks) = self.broken_down.get(&hex) else {
                continue;
            };
            if !wrecks.iter().any(|w| w.side != side) {
                continue;
            }
            let by = if hex == *at || !self.modules.captured_wrecks {
                first.clone()
            } else {
                match self.captor_across(data, pieces, at, &hex) {
                    Some(by) => by,
                    None => continue,
                }
            };
            let guarded = self.pieces.values().any(|p| {
                p.side != side
                    && p.hex() == Some(&hex)
                    && matches!(p.kind, PieceKind::Combat | PieceKind::Hq)
            });
            if guarded || self.zoc_at(data, &hex, side) != crate::zoc::Zoc::Clear {
                continue;
            }
            let wrecks = self.broken_down.get_mut(&hex).expect("listed");
            let mut taken = 0;
            for w in wrecks.iter_mut().filter(|w| w.side != side) {
                w.side = side;
                w.unit = None;
                taken += w.points;
                *self
                    .fresh_wrecks
                    .entry(side)
                    .or_default()
                    .entry(hex.clone())
                    .or_default()
                    .entry(w.weapon.clone())
                    .or_default() += w.points;
            }
            events.push(Event::WrecksCaptured {
                by,
                hex: hex.clone(),
                points: taken,
            });
        }
    }

    /// How many `weapon` points in `hex`, broken down or `destroyed`,
    /// `player` has just captured and may still place (21.55, 14.53).
    pub(crate) fn just_captured(
        &self,
        player: Side,
        hex: &HexId,
        weapon: &str,
        destroyed: bool,
    ) -> u32 {
        let fresh = if destroyed {
            &self.fresh_tanks
        } else {
            &self.fresh_wrecks
        };
        fresh
            .get(&player)
            .and_then(|held| held.get(hex))
            .and_then(|kinds| kinds.get(weapon))
            .copied()
            .unwrap_or(0)
    }

    /// `Order::Tow` right after a capture (21.55, 14.53): the captor places
    /// `points` of the vehicles just taken at `hex` up to three hexes
    /// away, free of cost, through no enemy unit, enemy ZOC or terrain
    /// vehicles cannot cross.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn place_wrecks(
        &mut self,
        data: &Data,
        player: Side,
        hex: &HexId,
        weapon: &str,
        points: u32,
        path: &[HexId],
        destroyed: bool,
    ) -> Result<Vec<Event>, Illegal> {
        let case = if destroyed { "14.53" } else { "21.55" };
        let fresh = self.just_captured(player, hex, weapon, destroyed);
        if points == 0 || points > fresh {
            return Err(Illegal::new(
                case,
                format!("{fresh} {weapon} at {hex} have just been captured, not {points}"),
            ));
        }
        if path.len() > 3 {
            return Err(Illegal::new(
                case,
                "captured vehicles go three hexes at most as they are taken",
            ));
        }
        self.tow_way(data, player, hex, path, Cp::whole(1000))?;
        for step in path {
            let held = self
                .pieces
                .values()
                .any(|q| q.side != player && q.kind.holds_ground() && q.hex() == Some(step));
            if held || self.tow_zoc(data, player, step) {
                return Err(Illegal::new(
                    case,
                    format!("{step} is held or controlled by the enemy"),
                ));
            }
        }
        let to = path.last().expect("checked").clone();
        let taken = if destroyed {
            &mut self.fresh_tanks
        } else {
            &mut self.fresh_wrecks
        };
        let kinds = taken.get_mut(&player).expect("checked");
        let left = kinds
            .get_mut(hex)
            .and_then(|k| k.get_mut(weapon))
            .expect("checked");
        *left -= points;
        if *left == 0 {
            kinds.get_mut(hex).expect("checked").remove(weapon);
            kinds.retain(|_, k| !k.is_empty());
            if kinds.is_empty() {
                taken.remove(&player);
            }
        }
        let event = self.tow_points(player, hex, &to, weapon, points, destroyed);
        let markers = if destroyed {
            &mut self.destroyed_tanks
        } else {
            &mut self.broken_down
        };
        for w in markers.get_mut(&to).into_iter().flatten() {
            if w.side == player && w.weapon == weapon {
                w.towed = 0;
            }
        }
        Ok(vec![event])
    }

    /// The pieces of a move that has stopped check for breakdown (21.2x):
    /// those over 3 points in a higher column than their last check roll
    /// together, once per vehicle type and BAR in each column (21.28,
    /// 21.29), the column shifted by the BAR and the weather (21.3x):
    /// hot, or at least half the CP the unit moved in this phase spent
    /// under a sandstorm (21.37); the points lost are removed. Tanks, SP guns and self-propelled anti-tank guns by their models'
    /// BARs; recce units' points by their vehicle class (R-125).
    pub(crate) fn check_breakdown(
        &mut self,
        data: &Data,
        pieces: &[PieceId],
        start: &HexId,
        events: &mut Vec<Event>,
    ) {
        use cna_rules::breakdown::{column_at, losses, must_check, percent, weather_shift};
        if !self.modules.breakdown {
            return;
        }
        let t = &data.breakdown;
        let hot = matches!(self.weather, Weather::Hot);
        // One roll for all the vehicles of the stack of one type and BAR
        // in one column (21.28, 21.29): (recce, BAR, storm, column).
        let mut rolls: BTreeMap<(bool, i32, bool, u8), Vec<(PieceId, Group)>> = BTreeMap::new();
        for id in pieces {
            let p = &self.pieces[id];
            if p.hex().is_none() {
                continue;
            }
            let points = f64::from(p.breakdown_halves) / 2.0;
            let last = p.breakdown_checked.map(usize::from);
            if !must_check(t, points, last) {
                continue;
            }
            let now = t.band_index(points.ceil() as u32).expect("checked") as u8;
            let storm = p.storm_cp > Cp::ZERO && p.storm_cp + p.storm_cp >= p.phase_cp;
            // Tanks and SP guns are one type, by their models' BARs; then
            // a recce unit's unlisted TOE points by its vehicle class
            // (R-125).
            let mut bars: BTreeMap<i32, Vec<String>> = BTreeMap::new();
            for w in p.weapons.iter().filter(|w| w.points > 0) {
                if let Some(bar) = p
                    .nation
                    .and_then(|n| data.weapons.resolve(n, &w.weapon))
                    .and_then(|r| r.bar)
                {
                    bars.entry(bar).or_default().push(w.weapon.clone());
                }
            }
            for (bar, models) in bars {
                rolls
                    .entry((false, bar, storm, now))
                    .or_default()
                    .push((id.clone(), Group::Models(models)));
            }
            if let Some(vehicle) =
                p.id.unit()
                    .and_then(|u| data.oa.unit(&u))
                    .and_then(|u| u.vehicle)
                && let Some(shift) = recce_shift(data, vehicle)
            {
                rolls
                    .entry((true, shift, storm, now))
                    .or_default()
                    .push((id.clone(), Group::Unlisted(vehicle.as_str())));
            }
            self.pieces.get_mut(id).expect("listed").breakdown_checked = Some(now);
        }
        let Some(side) = pieces.first().map(|id| self.pieces[id].side) else {
            return;
        };
        let near = !rolls.is_empty() && self.began_near_the_enemy(data, start, side);
        let mut lost: Vec<(PieceId, u32)> = Vec::new();
        for ((_, bar, storm, now), groups) in rolls {
            let shifted = i32::from(now) + bar + weather_shift(hot, storm);
            let Some(col) = column_at(t, shifted) else {
                continue;
            };
            // What may break down: piece, model (none: unlisted), points.
            let mut lines: Vec<(PieceId, Option<String>, u32)> = Vec::new();
            for (id, group) in &groups {
                let p = &self.pieces[id];
                match group {
                    Group::Models(models) => lines.extend(
                        p.weapons
                            .iter()
                            .filter(|w| models.contains(&w.weapon) && w.points > 0)
                            .map(|w| (id.clone(), Some(w.weapon.clone()), w.points)),
                    ),
                    Group::Unlisted(_) => {
                        let listed = p.weapons.iter().map(|w| w.points).sum::<u32>();
                        lines.push((id.clone(), None, p.toe - listed.min(p.toe)));
                    }
                }
            }
            let count: u32 = lines.iter().map(|(_, _, n)| n).sum();
            let reading = self.rng.d6() * 10 + self.rng.d6();
            let pct = percent(t, col, reading);
            let n = losses(count, pct);
            // Near the enemy, at least half stays where the move began
            // (21.41).
            let mut behind = if near { n.div_ceil(2) } else { 0 };
            let gone = evenly(n, &lines.iter().map(|(_, _, n)| *n).collect::<Vec<_>>());
            for (id, group) in &groups {
                let points = lines
                    .iter()
                    .zip(&gone)
                    .filter(|((piece, ..), _)| piece == id)
                    .map(|(_, n)| n)
                    .sum();
                events.push(Event::BrokeDown {
                    piece: id.clone(),
                    weapon: match group {
                        Group::Models(models) => models.join(", "),
                        Group::Unlisted(class) => (*class).to_string(),
                    },
                    reading,
                    percent: pct,
                    points,
                });
            }
            for ((id, model, _), n) in lines.into_iter().zip(gone) {
                let weapon = match (&model, groups.iter().find(|(piece, _)| *piece == id)) {
                    (Some(model), _) => model.clone(),
                    (None, Some((_, Group::Unlisted(class)))) => (*class).to_string(),
                    _ => continue,
                };
                for _ in 0..n {
                    if !self.take_loss_entry(&id, model.as_deref()) {
                        break;
                    }
                    match lost.iter_mut().find(|(piece, _)| *piece == id) {
                        Some((_, k)) => *k += 1,
                        None => lost.push((id.clone(), 1)),
                    }
                    // They stay where the unit stopped, or where it began
                    // (21.41).
                    let p = &self.pieces[&id];
                    let (side, nation) = (p.side, p.nation);
                    let Some(stop) = p.hex().cloned() else { break };
                    let at = if behind > 0 { start.clone() } else { stop };
                    behind = behind.saturating_sub(1);
                    let wrecks = self.broken_down.entry(at).or_default();
                    match wrecks.iter_mut().find(|w| {
                        w.side == side
                            && w.nation == nation
                            && w.weapon == weapon
                            && w.unit.is_none()
                    }) {
                        Some(w) => {
                            w.points += 1;
                            w.this_stage += 1;
                        }
                        None => wrecks.push(Wreck {
                            side,
                            nation,
                            weapon: weapon.clone(),
                            points: 1,
                            this_stage: 1,
                            towed: 0,
                            unit: None,
                        }),
                    }
                }
            }
        }
        for (id, n) in lost {
            self.note_losses(&id, n, events);
        }
    }
}

/// `n` losses spread over groups of `counts` points in proportion, the
/// odd ones to the largest remainders (21.36).
fn evenly(n: u32, counts: &[u32]) -> Vec<u32> {
    let total: u32 = counts.iter().sum();
    if total == 0 {
        return vec![0; counts.len()];
    }
    let mut out: Vec<u32> = counts.iter().map(|c| n * c / total).collect();
    let mut order: Vec<usize> = (0..counts.len()).collect();
    order.sort_by_key(|i| (std::cmp::Reverse(n * counts[*i] % total), *i));
    let odd = n - out.iter().sum::<u32>();
    for i in order.into_iter().take(odd as usize) {
        out[i] += 1;
    }
    out
}

impl GameState {
    /// The scenario's tanks that start broken down (its sides'
    /// `broken_down` rows), with the `broken_down_starts` and `breakdown`
    /// modules on: each row's points sit loose in its hex, assigned to no
    /// unit, and no repair touches that hex before the row's
    /// `repair_from` (61.38, 62.32, 63.42). A row offering a choice of
    /// hexes takes the first; a place, its hex. Rows naming units
    /// (`all_tanks`) are not placed yet.
    pub(crate) fn place_broken_down_starts(&mut self, data: &Data) {
        use cna_data::scenario::Locator;
        if !(self.modules.broken_down_starts && self.modules.breakdown) {
            return;
        }
        for (side, setup) in &data.scenario.sides {
            for row in &setup.broken_down {
                let (Some(placement), Some(id), Some(points)) =
                    (&row.placement, &row.weapon, row.points)
                else {
                    continue;
                };
                let hex = match placement.locators.first() {
                    Some(Locator::Hexes(h)) => h.first().cloned(),
                    Some(Locator::Place(ids)) => ids
                        .first()
                        .and_then(|p| data.map.place(p))
                        .map(|p| p.hex.clone()),
                    _ => None,
                };
                let (Some(hex), Some(name), Some(weapon)) =
                    (hex, data.weapons.oa_name(id), data.weapons.row(id))
                else {
                    continue;
                };
                let nation = Some(weapon.nation);
                let wrecks = self.broken_down.entry(hex.clone()).or_default();
                match wrecks.iter_mut().find(|w| {
                    w.side == *side && w.nation == nation && w.weapon == name && w.unit.is_none()
                }) {
                    Some(w) => w.points += points,
                    None => wrecks.push(Wreck {
                        side: *side,
                        nation,
                        weapon: name.to_string(),
                        points,
                        this_stage: 0,
                        towed: 0,
                        unit: None,
                    }),
                }
                if let Some(from) = row.repair_from {
                    let held = self.repair_holds.entry(hex).or_insert(from);
                    *held = (*held).max(from);
                }
            }
        }
    }
}

impl GameState {
    /// Rommel's Arrival's `all_tanks` row, with the `tanks_with_units` and
    /// `breakdown` modules on: every tank TOE point of each unit under the
    /// row's units (as set up, assignments included) starts broken down
    /// in the unit's hex, at the unit's OA maximum, held for that unit
    /// (61.38). Run once set-up is done, since the 7th Armoured is placed
    /// by its owner. A battalion left with no TOE is not eliminated: its
    /// tanks are its own, waiting for repair, unless an assault leaves it
    /// alone (`eliminate_bare`).
    pub(crate) fn place_tanks_with_units(&mut self, data: &Data) {
        if !(self.modules.tanks_with_units && self.modules.breakdown) {
            return;
        }
        for (side, setup) in &data.scenario.sides {
            for row in setup.broken_down.iter().filter(|r| r.all_tanks) {
                let ids: Vec<PieceId> = self
                    .pieces
                    .values()
                    .filter(|p| {
                        p.side == *side
                            && matches!(p.kind, PieceKind::Combat | PieceKind::Hq)
                            && p.hex().is_some()
                            && row.units.iter().any(|hq| {
                                p.id.unit().as_ref() == Some(hq)
                                    || self.in_formation(data, &p.id, hq)
                            })
                    })
                    .map(|p| p.id.clone())
                    .collect();
                for id in ids {
                    let p = &self.pieces[&id];
                    let (Some(nation), Some(unit), Some(hex)) =
                        (p.nation, id.unit(), p.hex().cloned())
                    else {
                        continue;
                    };
                    let Some(oa) = data.oa.unit(&unit) else {
                        continue;
                    };
                    let tanks: Vec<(String, u32)> = oa
                        .toe
                        .iter()
                        .filter(|t| {
                            data.weapons
                                .resolve(nation, &t.weapon)
                                .is_some_and(|r| r.class == WeaponClass::Tank)
                        })
                        .map(|t| (t.weapon.clone(), t.points))
                        .filter(|(_, n)| *n > 0)
                        .collect();
                    if tanks.is_empty() {
                        continue;
                    }
                    let p = self.pieces.get_mut(&id).expect("listed");
                    for (weapon, _) in &tanks {
                        if let Some(w) = p.weapons.iter_mut().find(|w| &w.weapon == weapon) {
                            p.toe -= w.points.min(p.toe);
                            w.points = 0;
                        }
                    }
                    let wrecks = self.broken_down.entry(hex.clone()).or_default();
                    for (weapon, max) in tanks {
                        wrecks.push(Wreck {
                            side: *side,
                            nation: Some(nation),
                            weapon,
                            points: max,
                            this_stage: 0,
                            towed: 0,
                            unit: Some(unit.clone()),
                        });
                    }
                    if let Some(from) = row.repair_from {
                        let held = self.repair_holds.entry(hex).or_insert(from);
                        *held = (*held).max(from);
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::data::Data;

    #[test]
    fn crusader_starts_with_its_tanks_broken_down_in_alexandria_62_32() {
        use cna_data::map::HexId;
        use cna_data::oa::Nation;
        let data = Data::load("operation-crusader").unwrap();
        let s = GameState::with_modules(&data, 1, crate::state::Modules::ALL).unwrap();
        let alex = HexId::parse("E3613").unwrap();
        let wrecks = &s.broken_down[&alex];
        assert!(
            wrecks
                .iter()
                .all(|w| w.side == Side::Cw && w.this_stage == 0)
        );
        assert_eq!(
            wrecks.iter().map(|w| w.points).sum::<u32>(),
            3 + 15 + 18 + 7 + 8
        );
        for w in wrecks {
            assert!(
                data.weapons.resolve(Nation::Cw, &w.weapon).is_some(),
                "{} is an OA name",
                w.weapon
            );
        }
        let until = s.repair_holds[&alex];
        assert_eq!((until.game_turn, until.opstage), (58, 1));
        let bar = s.repair_hold_bar(&alex).expect("held in the first OpStage");
        assert_eq!(bar.case, "62.32");
        let mut later = s.clone();
        later.clock.game_turn = 58;
        later.clock.stage = 1;
        assert!(later.repair_hold_bar(&alex).is_none());
    }

    #[test]
    fn the_last_chance_starts_with_axis_tanks_broken_down_in_tobruk_63_42() {
        let data = Data::load("the-last-chance").unwrap();
        let s = GameState::with_modules(&data, 1, crate::state::Modules::ALL).unwrap();
        let tobruk = data.map.place("tobruk").unwrap().hex.clone();
        let mut got: Vec<(String, u32)> = s.broken_down[&tobruk]
            .iter()
            .map(|w| {
                assert_eq!(w.side, Side::Axis);
                (
                    data.weapons
                        .resolve(w.nation.unwrap(), &w.weapon)
                        .unwrap()
                        .id
                        .clone(),
                    w.points,
                )
            })
            .collect();
        got.sort();
        assert_eq!(
            got,
            [
                ("weapon:de:pz-iii-h".to_string(), 3),
                ("weapon:de:pz-iv-d".to_string(), 1)
            ]
        );
        assert!(
            s.repair_hold_bar(&tobruk).is_none(),
            "no date printed: repair at once"
        );
    }

    #[test]
    fn without_the_module_nothing_starts_broken_down() {
        let data = Data::load("operation-crusader").unwrap();
        let mut modules = crate::state::Modules::ALL;
        modules.broken_down_starts = false;
        let s = GameState::with_modules(&data, 1, modules).unwrap();
        assert!(s.broken_down.is_empty() && s.repair_holds.is_empty());
        let graziani = Data::load("grazianis-offensive").unwrap();
        let g = GameState::with_modules(&graziani, 1, crate::state::Modules::ALL).unwrap();
        assert!(g.broken_down.is_empty(), "Graziani's prints none");
    }
    /// Rommel's Arrival with every module on, set up, at the start of play.
    fn rommel(modules: Modules) -> (Data, GameState) {
        let data = Data::load("rommels-arrival").unwrap();
        let mut s = GameState::with_modules(&data, 3, modules).unwrap();
        crate::state::test_support::auto_place(&data, &mut s);
        assert!(s.pending.is_none());
        (data, s)
    }

    /// The 7th Armoured's pieces (its HQs included) whose OA unit
    /// lists tanks, with them.
    fn tank_units(data: &Data, s: &GameState) -> Vec<(crate::piece::PieceId, Vec<(String, u32)>)> {
        use cna_data::weapons::WeaponClass;
        let hq = cna_data::oa::UnitId::parse("unit:cw:7th-armored-div-hq").unwrap();
        s.pieces
            .values()
            .filter(|p| {
                matches!(p.kind, PieceKind::Combat | PieceKind::Hq)
                    && (p.id.unit() == Some(hq.clone()) || s.in_formation(data, &p.id, &hq))
            })
            .filter_map(|p| {
                let oa = data.oa.unit(&p.id.unit()?)?;
                let tanks: Vec<(String, u32)> = oa
                    .toe
                    .iter()
                    .filter(|t| {
                        data.weapons
                            .resolve(p.nation.unwrap(), &t.weapon)
                            .is_some_and(|r| r.class == WeaponClass::Tank)
                            && t.points > 0
                    })
                    .map(|t| (t.weapon.clone(), t.points))
                    .collect();
                (!tanks.is_empty()).then(|| (p.id.clone(), tanks))
            })
            .collect()
    }

    #[test]
    fn the_7th_armoured_s_tanks_start_broken_down_with_their_units_61_38() {
        let (data, s) = rommel(Modules::ALL);
        let units = tank_units(&data, &s);
        assert_eq!(units.len(), 6, "three battalions and three HQs: {units:?}");
        let mut emptied = 0;
        for (id, tanks) in &units {
            let p = &s.pieces[id];
            assert!(
                p.hex().is_some(),
                "{id} is not eliminated: {:?}",
                p.location
            );
            for (weapon, max) in tanks {
                let on: u32 = p
                    .weapons
                    .iter()
                    .filter(|w| &w.weapon == weapon)
                    .map(|w| w.points)
                    .sum();
                assert_eq!(on, 0, "{id}'s {weapon} are all broken down");
                let held: u32 = s.broken_down[p.hex().unwrap()]
                    .iter()
                    .filter(|w| w.unit == id.unit() && &w.weapon == weapon)
                    .map(|w| w.points)
                    .sum();
                assert_eq!(held, *max, "{id}'s {weapon}: its OA maximum, in its hex");
            }
            if p.toe == 0 {
                emptied += 1;
            }
        }
        assert!(emptied > 0, "a tank battalion with no TOE left stands");
        let mut off = Modules::ALL;
        off.tanks_with_units = false;
        let (_, plain) = rommel(off);
        assert!(
            plain
                .broken_down
                .values()
                .flatten()
                .all(|w| w.unit.is_none())
        );
    }

    #[test]
    fn repair_returns_the_tanks_to_their_unit_not_as_replacements_61_38() {
        use crate::clock::{Half, Phase};
        let mut modules = Modules::ALL;
        modules.abstract_supply = false;
        let (data, mut s) = rommel(modules);
        let (id, tanks) = tank_units(&data, &s).remove(0);
        let (weapon, max) = tanks[0].clone();
        let hex = s.pieces[&id].hex().unwrap().clone();
        let toe = s.pieces[&id].toe;
        s.player_a = Some(Side::Cw);
        s.clock.phase = Phase::Repair;
        s.clock.half = Some(Half::A);
        let mut repaired = 0;
        for _ in 0..50 {
            s.field_rolled.clear();
            let order = Order::Repair {
                hex: hex.clone(),
                weapon: weapon.clone(),
                fuel_from: None,
                unit: None,
            };
            let events = s.apply(&data, Side::Cw, order).unwrap();
            let crate::event::Event::FieldRepaired { repaired: n, .. } = events[0] else {
                panic!("{events:?}");
            };
            repaired += n;
            if repaired > 0 {
                break;
            }
        }
        assert!(repaired > 0, "fifty rolls repaired nothing");
        let p = &s.pieces[&id];
        let on: u32 = p
            .weapons
            .iter()
            .filter(|w| w.weapon == weapon)
            .map(|w| w.points)
            .sum();
        assert_eq!(on, repaired, "back in the battalion");
        assert_eq!(p.toe, toe + repaired);
        assert!(
            s.repaired.is_empty(),
            "no replacement points: {:?}",
            s.repaired
        );
        let left: u32 = s.broken_down[&hex]
            .iter()
            .filter(|w| w.unit == id.unit() && w.weapon == weapon)
            .map(|w| w.points)
            .sum();
        assert_eq!(left + repaired, max);
    }

    use crate::order::Order;
    use crate::piece::PieceKind;
    use crate::state::{GameState, Modules};
    use cna_data::scenario::Side;

    /// The Axis's first movement segment of a new module-on game, or
    /// with `modules`.
    fn movement(data: &Data, modules: Modules) -> GameState {
        let mut state = GameState::with_modules(data, 5, modules).unwrap();
        crate::state::test_support::auto_place(data, &mut state);
        state
            .apply(
                data,
                Side::Axis,
                Order::DeclareInitiative {
                    player_a: Side::Axis,
                },
            )
            .unwrap();
        while state.clock.segment != Some(crate::clock::Segment::Movement) {
            let side = state.to_act().unwrap();
            state.apply(data, side, Order::Pass).unwrap();
        }
        state
    }

    #[test]
    fn near_a_big_enemy_unit_half_the_breakdown_stays_where_the_move_began_21_41() {
        use crate::piece::{Location, PieceId};
        use cna_data::characteristics::Equivalent;
        use cna_data::map::HexId;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = movement(&data, Modules::ALL);
        let tanks = PieceId::from(cna_data::oa::UnitId::parse("unit:it:lxl-tank-bn").unwrap());
        state.stand_alone(&tanks);
        state.pieces.get_mut(&tanks).unwrap().breakdown_halves = 200;
        let start = state.pieces[&tanks].hex().unwrap().clone();
        // Graziani's Commonwealth has no brigade-equivalent: make one.
        let brigade = state
            .pieces
            .values()
            .find(|p| p.side == Side::Cw && p.kind == PieceKind::Combat && p.hex().is_some())
            .unwrap()
            .id
            .clone();
        state.pieces.get_mut(&brigade).unwrap().equivalent = Some(Equivalent::Brigade);
        // The brigade next door, the tanks stopped one hex further on
        // (placed directly: a real move from there would first wait on
        // the brigade's ZOC declaration).
        let mut hexes = data
            .map
            .neighbours(&start)
            .into_iter()
            .filter(|h| state.holder(h).is_none());
        let (next, stop) = (hexes.next().unwrap(), hexes.next().unwrap());
        state.put(&brigade, Location::Hex(next));
        assert!(state.began_near_the_enemy(&data, &start, Side::Axis));
        state.put(&tanks, Location::Hex(stop.clone()));
        let mut events = Vec::new();
        state.check_breakdown(
            &data,
            std::slice::from_ref(&tanks),
            &start,
            &mut events,
        );
        let lost = state
            .broken_down
            .values()
            .flatten()
            .map(|w| w.points)
            .sum::<u32>();
        assert!(lost > 0);
        let at = |h: &HexId| {
            state
                .broken_down
                .get(h)
                .map_or(0, |v| v.iter().map(|w| w.points).sum::<u32>())
        };
        assert_eq!(at(&start), lost.div_ceil(2));
        assert_eq!(at(&stop), lost - lost.div_ceil(2));
    }

    /// 21.24: a stack the enemy's answer interrupts has not stopped; it
    /// checks once, when it moves on and stops or does something else.
    #[test]
    fn a_paused_stack_checks_when_it_does_not_move_on_21_24() {
        use crate::order::Order;
        use crate::piece::PieceId;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = movement(&data, Modules::ALL);
        let side = state.to_act().unwrap();
        let tanks = PieceId::from(cna_data::oa::UnitId::parse("unit:it:lxl-tank-bn").unwrap());
        assert_eq!(state.pieces[&tanks].side, side);
        state.stand_alone(&tanks);
        state.pieces.get_mut(&tanks).unwrap().breakdown_halves = 200;
        let start = state.pieces[&tanks].hex().unwrap().clone();
        state.paused = Some(crate::movement::Paused {
            pieces: vec![tanks.clone()],
            start: start.clone(),
        });
        let mut on = state.clone();
        let mut events = Vec::new();
        assert_eq!(
            on.stop_paused(&data, std::slice::from_ref(&tanks), &mut events),
            Some(start)
        );
        assert!(events.is_empty() && on.paused.is_none());
        let events = state.apply(&data, side, Order::EndSegment).unwrap();
        assert!(state.paused.is_none());
        assert!(events.iter().any(
            |e| matches!(e, crate::event::Event::BrokeDown { piece, .. } if *piece == tanks)
        ));
    }

    /// `unit` with `halves` breakdown points checks where it stands.
    fn checked(unit: &str, halves: u32) -> (GameState, Vec<crate::event::Event>) {
        use crate::piece::PieceId;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = movement(&data, Modules::ALL);
        let id = PieceId::from(cna_data::oa::UnitId::parse(unit).unwrap());
        state.pieces.get_mut(&id).unwrap().breakdown_halves = halves;
        let at = state.pieces[&id].hex().unwrap().clone();
        let mut events = Vec::new();
        state.check_breakdown(&data, std::slice::from_ref(&id), &at, &mut events);
        (state, events)
    }

    #[test]
    fn armoured_cars_and_recce_check_by_their_vehicle_class_r_125() {
        use crate::event::Event;
        // 11th Hussars (armoured cars) and 6th Australian Cavalry
        // (armoured recce), 6 and 8 unlisted TOE points: 100 breakdown
        // points is the chart's last column, where every reading loses.
        for (unit, class, toe) in [
            ("unit:cw:11-hus", "armoured-car", 6),
            ("unit:cw:6-auscav", "armoured-recce", 8),
        ] {
            let (state, events) = checked(unit, 200);
            let lost: u32 = events
                .iter()
                .filter_map(|e| match e {
                    Event::BrokeDown { weapon, points, .. } if weapon == class => Some(*points),
                    _ => None,
                })
                .sum();
            assert!(lost > 0, "{unit}: {events:?}");
            let id = crate::piece::PieceId::from(cna_data::oa::UnitId::parse(unit).unwrap());
            let p = &state.pieces[&id];
            assert_eq!(p.toe + lost, toe, "{unit}");
            let wrecked: u32 = state.broken_down[p.hex().unwrap()]
                .iter()
                .filter(|w| w.weapon == class)
                .map(|w| w.points)
                .sum();
            assert_eq!(wrecked, lost, "{unit}");
        }
    }

    #[test]
    fn camels_and_motorcycles_never_break_down_r_125() {
        let (_, events) = checked("unit:it:1-sahariano-camel-bn", 200);
        assert!(events.is_empty(), "{events:?}");
    }

    #[test]
    fn a_class_shifts_by_its_adjustment_21_14() {
        use cna_data::oa::ReconVehicle;
        let data = Data::load("grazianis-offensive").unwrap();
        let shift = |v| super::recce_shift(&data, v);
        assert_eq!(shift(ReconVehicle::Truck), Some(-2));
        assert_eq!(shift(ReconVehicle::ArmouredCar), Some(-1));
        assert_eq!(shift(ReconVehicle::ArmouredRecce), Some(0));
        assert_eq!(shift(ReconVehicle::Exempt), None);
    }

    #[test]
    fn a_battalion_moving_next_to_enemy_wrecks_takes_them_21_5x() {
        use crate::breakdown::Wreck;
        use crate::event::Event;
        use crate::piece::PieceId;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = movement(&data, Modules::ALL);
        let tanks = PieceId::from(cna_data::oa::UnitId::parse("unit:it:lxl-tank-bn").unwrap());
        state.stand_alone(&tanks);
        let at = state.pieces[&tanks].hex().unwrap().clone();
        for n in data.map.neighbours(&at) {
            let mut s = state.clone();
            // Commonwealth wrecks one hex beyond the step, out of any ZOC.
            let Some(beyond) = data.map.neighbours(&n).into_iter().find(|h| {
                *h != at
                    && s.holder(h).is_none()
                    && s.zoc_at(&data, h, Side::Axis) == crate::zoc::Zoc::Clear
            }) else {
                continue;
            };
            s.broken_down.insert(
                beyond.clone(),
                vec![Wreck {
                    side: Side::Cw,
                    nation: None,
                    weapon: "Mark VI Light".into(),
                    points: 2,
                    this_stage: 0,
                    towed: 0,
                    unit: None,
                }],
            );
            let order = Order::Move {
                pieces: vec![tanks.clone()],
                path: vec![n.clone()],
                assault: false,
                fuel_from: None,
            };
            let Ok(events) = s.apply(&data, Side::Axis, order) else {
                continue;
            };
            assert!(events.contains(&Event::WrecksCaptured {
                by: tanks.clone(),
                hex: beyond.clone(),
                points: 2
            }));
            assert_eq!(s.broken_down[&beyond][0].side, Side::Axis);
            // The captor places them up to three hexes away (21.55).
            let tow = |path: Vec<cna_data::map::HexId>| Order::Tow {
                hex: beyond.clone(),
                weapon: "Mark VI Light".into(),
                points: 2,
                path,
                destroyed: false,
            };
            let far = vec![n.clone(), at.clone(), n.clone(), at.clone()];
            assert_eq!(s.clone().apply(&data, Side::Axis, tow(far)).unwrap_err().case, "21.55");
            let mut later = s.clone();
            later.apply(&data, Side::Axis, Order::EndSegment).unwrap();
            assert!(later.fresh_wrecks.is_empty());
            let cp = s.pieces[&tanks].cp_spent;
            s.apply(&data, Side::Axis, tow(vec![n.clone()])).unwrap();
            assert!(s.broken_down[&n].iter().any(|w| w.weapon == "Mark VI Light" && w.points == 2));
            assert!(s.fresh_wrecks.is_empty() && !s.broken_down.contains_key(&beyond));
            assert_eq!(s.pieces[&tanks].cp_spent, cp);
            return;
        }
        panic!("no step with wrecks beyond it");
    }

    #[test]
    fn tanks_below_an_escarpment_take_no_wrecks_above_it_21_51() {
        use crate::breakdown::Wreck;
        use crate::event::Event;
        use crate::piece::{Location, PieceId};
        use cna_data::map::{HexId, HexsideFeature};
        let data = Data::load("grazianis-offensive").unwrap();
        let state = movement(&data, Modules::ALL);
        let tanks = PieceId::from(cna_data::oa::UnitId::parse("unit:it:lxl-tank-bn").unwrap());
        // An escarpment with no road or track over it, both hexes empty
        // and out of any Commonwealth ZOC.
        let clear = |h: &HexId| {
            state.holder(h).is_none()
                && state.zoc_at(&data, h, Side::Axis) == crate::zoc::Zoc::Clear
        };
        let (below, above) = data
            .map
            .hexsides()
            .filter(|(_, _, hs)| hs.has(HexsideFeature::Escarpment) && !hs.road() && !hs.track())
            .map(|(a, b, hs)| {
                if hs.climbs(a, b) {
                    (a.clone(), b.clone())
                } else {
                    (b.clone(), a.clone())
                }
            })
            .find(|(lo, hi)| clear(lo) && clear(hi) && data.map.hex(lo).is_some())
            .expect("an escarpment between two empty hexes");
        let capture = |modules: Modules| {
            let mut s = state.clone();
            s.modules = modules;
            s.stand_alone(&tanks);
            s.put(&tanks, Location::Hex(below.clone()));
            s.broken_down.insert(
                above.clone(),
                vec![Wreck {
                    side: Side::Cw,
                    nation: Some(cna_data::oa::Nation::Cw),
                    weapon: "Mark VI Light".into(),
                    points: 2,
                    this_stage: 0,
                    towed: 0,
                    unit: None,
                }],
            );
            let mut events = Vec::new();
            s.capture_wrecks(&data, std::slice::from_ref(&tanks), &below, &mut events);
            events
                .iter()
                .any(|e| matches!(e, Event::WrecksCaptured { hex, .. } if *hex == above))
        };
        assert!(!capture(Modules::ALL), "{below} up to {above}");
        let mut old = Modules::ALL;
        old.captured_wrecks = false;
        assert!(capture(old), "without the module the old reading stands");
    }

    #[test]
    fn half_the_phase_under_a_sandstorm_shifts_the_check_21_37() {
        use cna_data::cp::Cp;
        use cna_data::map::HexId;
        let data = Data::load("grazianis-offensive").unwrap();
        let tanks = |state: &GameState| {
            state.pieces.values().find(|p| state.mobility(&data, p).motorised() && matches!(p.kind, PieceKind::Combat) && p.hex().is_some()).unwrap().id.clone()
        };
        let hex = |h: &str| HexId::parse(h).unwrap();
        let mut state = movement(&data, Modules::ALL);
        state.weather = crate::state::Weather::Sandstorm { sheets: vec!['C'] };
        let id = tanks(&state);
        let mut go = |to: &str, cost| {
            state.collect_breakdown(&data, std::slice::from_ref(&id), &hex(to), &hex(to), Cp::whole(cost));
            let p = &state.pieces[&id];
            (p.storm_cp, p.phase_cp)
        };
        assert_eq!(go("C3920", 6), (Cp::whole(6), Cp::whole(6)));
        assert_eq!(go("D3714", 2), (Cp::whole(6), Cp::whole(8)), "both moves of the phase count");
    }

    #[test]
    fn a_sandstorm_spares_the_delta_29_41() {
        use cna_data::map::HexId;
        use cna_rules::movement::Weather as Sky;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = movement(&data, Modules::ALL);
        let (delta, desert) = (HexId::parse("E0126").unwrap(), HexId::parse("E3211").unwrap());
        state.weather = crate::state::Weather::Sandstorm { sheets: vec!['E'] };
        assert_eq!((state.weather_at(&data, &delta), state.weather_at(&data, &desert)), (Sky::Normal, Sky::Sandstorm));
        state.weather = crate::state::Weather::Rainstorm { sheets: vec!['E'] };
        assert_eq!(state.weather_at(&data, &delta), Sky::Rainstorm);
    }

    #[test]
    fn the_vehicles_of_a_stack_break_down_on_one_roll_21_28_21_36() {
        use crate::event::Event;
        use crate::piece::{Location, PieceId};
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = movement(&data, Modules::ALL);
        let named = |id: &str| PieceId::from(cna_data::oa::UnitId::parse(id).unwrap());
        let first = named("unit:it:lxl-tank-bn");
        let at = state.pieces[&first].hex().unwrap().clone();
        let stack = vec![first, named("unit:it:lxiil-tank-bn")];
        for id in &stack {
            state.stand_alone(id);
            state.put(id, Location::Hex(at.clone()));
            let p = state.pieces.get_mut(id).unwrap();
            p.breakdown_halves = 200;
            p.breakdown_checked = None;
            p.toe = 3;
            p.weapons.truncate(1);
            p.weapons[0].points = 3;
        }
        let mut events = Vec::new();
        state.check_breakdown(&data, &stack, &at, &mut events);
        let rolls: Vec<(u8, u32, u32)> = events
            .iter()
            .filter_map(|e| match e {
                Event::BrokeDown { reading, percent, points, .. } => Some((*reading, *percent, *points)),
                _ => None,
            })
            .collect();
        assert_eq!(rolls.len(), 2);
        assert_eq!(rolls[0].0, rolls[1].0);
        assert_eq!(rolls[0].2 + rolls[1].2, (6 * rolls[0].1).div_ceil(100));
        assert!(rolls[0].2.abs_diff(rolls[1].2) <= 1);
        assert_eq!(super::evenly(3, &[1, 5, 4]), [0, 2, 1]);
    }

    #[test]
    fn a_tank_battalion_that_stops_past_seventy_points_loses_tanks_21_3x() {
        use crate::event::Event;
        use crate::piece::PieceId;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = movement(&data, Modules::ALL);
        // L3s (BAR 2R) at Bardia, already at 100 points this stage: 71+
        // reads past every escape.
        let tanks = PieceId::from(cna_data::oa::UnitId::parse("unit:it:lxl-tank-bn").unwrap());
        state.stand_alone(&tanks);
        state.pieces.get_mut(&tanks).unwrap().breakdown_halves = 200;
        let at = state.pieces[&tanks].hex().unwrap().clone();
        let toe = state.pieces[&tanks].toe;
        let mut moved = None;
        for n in data.map.neighbours(&at) {
            let mut s = state.clone();
            let order = Order::Move {
                pieces: vec![tanks.clone()],
                path: vec![n],
                assault: false,
                fuel_from: None,
            };
            if let Ok(events) = s.apply(&data, Side::Axis, order) {
                moved = Some((s, events));
                break;
            }
        }
        let (s, events) = moved.expect("the L3s can step somewhere");
        let broke: u32 = events
            .iter()
            .filter_map(|e| match e {
                Event::BrokeDown {
                    piece,
                    percent,
                    points,
                    ..
                } if *piece == tanks => {
                    assert!(*percent > 0);
                    Some(*points)
                }
                _ => None,
            })
            .sum();
        assert!(broke > 0);
        assert_eq!(s.pieces[&tanks].toe, toe - broke);
        // The broken-down tanks stay in the hex the battalion stopped in.
        let stop = s.pieces[&tanks].hex().unwrap();
        assert_eq!(
            s.broken_down[stop].iter().map(|w| w.points).sum::<u32>(),
            broke
        );
        assert_eq!(s.pieces[&tanks].breakdown_checked, Some(8));
    }

    #[test]
    fn a_motorised_unit_collects_the_breakdown_points_of_its_steps_21_2x() {
        let data = Data::load("grazianis-offensive").unwrap();
        let base = movement(&data, Modules::ALL);
        // Some motorised Axis unit's first legal step, priced by the rules
        // core.
        let mut found = false;
        for p in base.pieces.values() {
            let Some(at) = p.hex() else { continue };
            if p.side != Side::Axis
                || p.kind != PieceKind::Combat
                || !base.mobility(&data, p).motorised()
            {
                continue;
            }
            for n in data.map.neighbours(at) {
                let mut s = base.clone();
                let order = Order::Move {
                    pieces: vec![p.id.clone()],
                    path: vec![n.clone()],
                    assault: false,
                    fuel_from: None,
                };
                if s.apply(&data, Side::Axis, order.clone()).is_err() {
                    continue;
                }
                let hexside = data.map.hexside(at, &n);
                let step = cna_rules::movement::Step {
                    from: data.map.hex(at).unwrap(),
                    to: data.map.hex(&n).unwrap(),
                    hexside,
                    climbs: hexside.is_some_and(|hs| hs.climbs(at, &n)),
                    weather: base.weather_at(&data, &n),
                };
                let points = cna_rules::breakdown::step_points(&data.terrain, &step);
                assert!(points > 0.0);
                assert_eq!(f64::from(s.pieces[&p.id].breakdown_halves), points * 2.0);
                // Without the module nothing is collected.
                let mut off = base.clone();
                off.modules.breakdown = false;
                off.apply(&data, Side::Axis, order).unwrap();
                assert_eq!(off.pieces[&p.id].breakdown_halves, 0);
                found = true;
                break;
            }
            if found {
                break;
            }
        }
        assert!(found, "no motorised Axis unit could step anywhere");
    }
}
