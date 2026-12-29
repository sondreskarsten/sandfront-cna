//! Retreats: before assault (SPI 13.x) and forced (15.82, 10.36).

use super::RetreatReason;
use super::losses::Share;
use super::strength::Kind;
use crate::clock::Segment;
use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::{Location, PieceId, Reserve};
use crate::reach::Purpose;
use crate::state::GameState;
use crate::state::Pending;
use crate::zoc::Zoc;
use cna_data::cp::Cp;
use cna_data::map::HexId;
use cna_data::scenario::Side;
use cna_rules::close_assault::may_buy_out;

/// The DP a must-attack retreat adds (10.36).
const MUST_ATTACK_DP: u32 = 3;

impl GameState {
    /// `Order::RetreatBeforeAssault` (13.2x): ordinary voluntary movement
    /// by an unpinned, uncollapsed non-phasing stack, paid in the enemy
    /// half; a stack not adjacent to an enemy combat unit may spend at
    /// most 4 CP or move one hex (13.24). Any direction (R-010).
    pub(crate) fn retreat_before_assault(
        &mut self,
        data: &Data,
        player: Side,
        pieces: &[PieceId],
        path: &[HexId],
    ) -> Result<Vec<Event>, Illegal> {
        let pieces = &self.carried_for(pieces, true)?;
        let from = self.retreating_stack(player, pieces)?;
        let plan = self.plan_with(data, pieces, &from, path, Purpose::RetreatBeforeAssault)?;
        if let Some((before, _)) = &plan.interrupt {
            return Err(Illegal::new(
                "13.2x",
                format!("{before}: an undeclared enemy ZOC on a retreat path is not supported"),
            ));
        }
        // F113 A may leave the parent behind. Count the branch at its
        // destination before charging any fuel or break-off cost.
        if let Some((end, _)) = plan.steps.last()
            && self.at_retreat_end(pieces, end).over_ceiling_at(data, end).is_some()
        {
            return Err(Illegal::new("9.31", format!("the retreat would overfill {end}")));
        }
        let mut total: Cp = plan.steps.iter().map(|(_, c)| *c).sum();
        self.check_chosen_water(pieces, total)?;
        if plan.break_off {
            total += pieces
                .iter()
                .map(|id| self.departure_cost(id, plan.retreat_zoc))
                .max()
                .unwrap_or(Cp::ZERO);
        }
        // A voluntary move, under the caps of one (13.21, 52.52).
        for id in pieces {
            if let Some((cap, case, why)) = self.voluntary_cap(id)
                && self.cap_spent(id) + total > cap
            {
                return Err(Illegal::new(
                    case,
                    format!(
                        "{id} has spent {} and the path costs {total}, past {cap}: {why}",
                        self.cap_spent(id)
                    ),
                ));
            }
        }
        let adjacent = self.next_to_enemy_combat_unit(data, &from, player);
        if !adjacent && plan.steps.len() > 1 && total > Cp::whole(4) {
            return Err(Illegal::new(
                "13.22",
                format!(
                    "{} is not adjacent to an enemy combat unit: it may spend 4 CP or move one hex, not {total} over {} hexes",
                    pieces[0],
                    plan.steps.len()
                ),
            ));
        }
        // A land move: it pays its fuel, or is not made (32.22, R-120).
        let payments = self.plan_fuel(data, pieces, total, None)?;
        let mut events = Vec::new();
        self.spend_fuel(data, total, payments, &mut events);
        if plan.break_off {
            for id in pieces {
                let cost = self.departure_cost(id, plan.retreat_zoc);
                if cost > Cp::ZERO {
                    events.push(Event::ContactBroken {
                        piece: id.clone(),
                        cost,
                    });
                    self.charge(id, cost, true, &mut events);
                }
                let p = self.pieces.get_mut(id).expect("checked");
                p.contact = false;
                p.engaged = false;
            }
        }
        let mut at = from.clone();
        for (to, cost) in plan.steps {
            for id in pieces {
                self.pieces.get_mut(id).expect("checked").location = Location::Hex(to.clone());
            }
            self.collect_breakdown(data, pieces, &at, &to, cost);
            events.push(Event::Moved {
                pieces: pieces.to_vec(),
                from: at,
                to: to.clone(),
                cost,
            });
            for id in pieces {
                self.charge(id, cost, true, &mut events);
            }
            self.capture_supply_entered(pieces, &to, &mut events);
            at = to;
        }
        // It stops: a breakdown check (21.2x).
        self.check_breakdown(data, pieces, &from, &mut events);
        if at != from {
            self.release_contact_around(data, &from, player);
        }
        self.combat.leaving.retain(|id| !pieces.contains(id));
        self.combat.retreated.extend(pieces.iter().cloned());
        events.push(Event::RetreatedBeforeAssault {
            pieces: pieces.to_vec(),
            to: at,
        });
        Ok(events)
    }

    /// Whether `id` alone could still retreat before assault after
    /// spending `cp` where it stands (54.14).
    pub(crate) fn may_leave(&self, data: &Data, id: &PieceId, cp: Cp) -> bool {
        let Some(p) = self.pieces.get(id) else {
            return false;
        };
        let Some(Pending::RetreatBeforeAssault { side }) = &self.pending else {
            return false;
        };
        if p.side != *side {
            return false;
        }
        let mut state = self.clone();
        state.pieces.get_mut(id).expect("checked").cp_spent += cp;
        let from = p.hex().cloned();
        from.is_some_and(|h| {
            data.map.neighbours(&h).into_iter().any(|to| {
                state
                    .clone()
                    .retreat_before_assault(data, p.side, std::slice::from_ref(id), &[to])
                    .is_ok()
            })
        })
    }

    /// The hex a stack that would retreat before assault stands on,
    /// after the checks of 13.2x that need no path: the player's stack,
    /// able to move, nobody pinned (12.44), retreated already (13.28) or
    /// collapsed (13.1).
    pub(crate) fn retreating_stack(
        &self,
        player: Side,
        pieces: &[PieceId],
    ) -> Result<HexId, Illegal> {
        let from = self.moving_stack(player, pieces, false)?;
        for id in pieces {
            let p = &self.pieces[id];
            if self.combat.pinned.contains(id) {
                return Err(Illegal::new("12.44", format!("{id} is pinned")));
            }
            if p.reserve == Some(Reserve::II) {
                return Err(Illegal::new("18.22", format!("{id} is in Reserve II: it may not move")));
            }
            // A retreat before assault is a voluntary move (13.21).
            if self.support.dry_vehicles.contains(id) {
                return Err(Illegal::new("52.51", format!("{id} needs water to move.")));
            }
            if self.combined && self.support.immobile.contains(id) {
                return Err(Illegal::new("41.92", format!("{id} is out of water or pinned from the air")));
            }
            if self.combat.retreated.contains(id) {
                return Err(Illegal::new(
                    "13.28",
                    format!("{id} has retreated before assault this segment"),
                ));
            }
            if p.cohesion.collapsed(&self.ruleset) || (self.support.pasta.contains(&p.id) && p.cohesion.level <= -10) {
                return Err(Illegal::new(
                    "13.1",
                    format!("{id} has collapsed: it cannot move"),
                ));
            }
        }
        Ok(from)
    }

    /// Whether `hex` is next to an enemy combat unit of `player`'s
    /// (13.22's test).
    pub(crate) fn next_to_enemy_combat_unit(&self, data: &Data, hex: &HexId, player: Side) -> bool {
        data.map.neighbours(hex).iter().any(|n| {
            self.pieces
                .values()
                .any(|q| q.side != player && self.is_combatant(q) && q.hex() == Some(n))
        })
    }

    /// Whether a forced retreat from `start` has a path at all (R-012):
    /// an empty neighbour free of enemy ZOC.
    pub(crate) fn retreat_path_exists(&self, data: &Data, start: &HexId, side: Side) -> bool {
        data.map.neighbours(start).iter().any(|n| {
            !self
                .pieces
                .values()
                .any(|q| q.kind.holds_ground() && q.hex() == Some(n))
                && self.zoc_at(data, n, side) == Zoc::Clear
        })
    }

    /// Hexes from `a` to `b`, up to `limit`; `limit + 1` beyond it.
    pub(crate) fn distance(data: &Data, a: &HexId, b: &HexId, limit: u32) -> u32 {
        data.map.distance(a, b, limit).unwrap_or(limit + 1)
    }

    /// How many hexes of a forced retreat ending on `end` count: the
    /// distance from the nearest hex that forced it, and for a combat
    /// result (15.82, 15.29) or a must-attack retreat (10.36) no more than
    /// the distance from the hex left, since a one-hex retreat moves one hex
    /// (15.73). A stack in a major city, or that ends in one, may ignore a
    /// combat result (15.82): nothing is short.
    pub(crate) fn retreated(
        data: &Data,
        from: &[HexId],
        start: &HexId,
        end: &HexId,
        hexes: u32,
        reason: RetreatReason,
    ) -> u32 {
        let result = matches!(
            reason,
            RetreatReason::AssaultResult | RetreatReason::Withheld
        );
        let city = |h: &HexId| {
            data.map
                .hex(h)
                .is_some_and(|x| x.terrain == cna_data::map::Terrain::MajorCity)
        };
        if result && (city(start) || city(end)) {
            return hexes;
        }
        let left = (result || reason == RetreatReason::MustAttack).then_some(start);
        from.iter()
            .chain(left)
            .map(|h| Self::distance(data, h, end, hexes))
            .min()
            .unwrap_or(hexes)
    }

    /// Count a separate branch in its new hex with its recorded links intact.
    fn at_retreat_end(&self, pieces: &[PieceId], hex: &HexId) -> Self {
        let mut probe = self.clone();
        for id in pieces {
            probe.pieces.get_mut(id).expect("checked").location = Location::Hex(hex.clone());
        }
        probe
    }

    /// Whether the stack fits in `hex` when its forced retreat ends there
    /// (9.35).
    pub(crate) fn room_to_retreat(&self, data: &Data, pieces: &[PieceId], hex: &HexId) -> bool {
        let probe = self.at_retreat_end(pieces, hex);
        probe.over_ceiling_at(data, hex).is_none()
            || probe.stacked(data, hex) == self.stacked(data, hex)
                && probe.small_units(data, hex) == self.small_units(data, hex)
    }

    /// Validate each named unit before treating a selection as the whole
    /// stack (15.82) or dividing the raw points between its parts (9.35).
    pub(crate) fn check_retreat_part(&self, part: &[PieceId]) -> Result<(), Illegal> {
        let Some(Pending::ForcedRetreat { pieces, reason, .. }) = &self.pending else {
            return Err(Illegal::new("15.82", "no retreat is pending"));
        };
        if part.is_empty() {
            return Err(Illegal::new("15.82", "select the units ordered to retreat"));
        }
        for (i, id) in part.iter().enumerate() {
            if !pieces.contains(id) || self.pieces[id].hex().is_none() {
                return Err(Illegal::new(
                    "15.82",
                    format!("{id} is not in the stack ordered to retreat"),
                ));
            }
            if part[..i].contains(id) {
                return Err(Illegal::new("15.82", format!("{id} is listed twice")));
            }
        }
        if *reason == RetreatReason::RommelAlone
            && pieces
                .iter()
                .any(|id| self.pieces[id].hex().is_some() && !part.contains(id))
        {
            return Err(Illegal::new("15.82", "he retreats alone"));
        }
        Ok(())
    }

    /// `Order::Retreat`: the whole stack takes `path`, or the part of it in
    /// `part` does, with its share of the raw points, and the rest is asked
    /// after it (9.35).
    pub(crate) fn retreat_in_parts(
        &mut self,
        data: &Data,
        player: Side,
        path: &[HexId],
        part: &[PieceId],
    ) -> Result<Vec<Event>, Illegal> {
        // Only the order syntax uses an empty list to mean the whole stack.
        if part.is_empty() {
            return self.forced_retreat(data, player, Some(path));
        }
        self.check_retreat_part(part)?;
        let whole = self.pending.clone();
        let Some(Pending::ForcedRetreat { pieces, raw, .. }) = &whole else {
            return Err(Illegal::new("15.82", "no retreat is pending"));
        };
        let rest: Vec<PieceId> = pieces
            .iter()
            .filter(|id| self.pieces[*id].hex().is_some() && !part.contains(id))
            .cloned()
            .collect();
        if rest.is_empty() {
            return self.forced_retreat(data, player, Some(path));
        }
        let defence = |ids: &[PieceId]| -> u32 {
            ids.iter().map(|id| self.raw_of(data, &self.pieces[id], Kind::Defence)).sum()
        };
        let (own, others) = (defence(part), defence(&rest));
        let share = (raw * own).checked_div(own + others).unwrap_or(0);
        let victors = std::mem::take(&mut self.combat.victors);
        let engages = self.combat.engages;
        let asked = |ids: Vec<PieceId>, points: u32| {
            let mut asked = whole.clone();
            if let Some(Pending::ForcedRetreat { pieces, raw, .. }) = &mut asked {
                *pieces = ids;
                *raw = points;
            }
            asked
        };
        let (gone, left) = (asked(part.to_vec(), share), asked(rest, raw - share));
        self.pending = gone;
        self.combat.engages = false;
        self.combat.retreating_in_parts = true;
        let done = self.forced_retreat(data, player, Some(path));
        self.combat.retreating_in_parts = false;
        self.combat.victors = victors;
        self.combat.engages = engages;
        self.pending = if done.is_ok() { left } else { whole };
        done
    }

    /// `Order::Retreat` or `Pass` while a forced retreat is pending
    /// (15.82, 15.29, 10.36): the stack walks `path` as a move that may
    /// leave an enemy ZOC, ending at least the ordered hexes from every
    /// hex that forced it; each hex short costs 10 % of its raw points
    /// where the ruleset lets it stand (R-012). A must-attack retreat
    /// may not stop short; with no path the stack surrenders. It is paid
    /// from the CP the unit has left, the rest is forfeited without DP,
    /// and 3 DP follow (R-118).
    pub(crate) fn forced_retreat(
        &mut self,
        data: &Data,
        player: Side,
        path: Option<&[HexId]>,
    ) -> Result<Vec<Event>, Illegal> {
        let Some(Pending::ForcedRetreat {
            side,
            pieces,
            hexes,
            from,
            reason,
            raw,
            read,
            overrun,
        }) = self.pending.clone()
        else {
            return Err(Illegal::new("15.82", "no retreat is pending"));
        };
        if player != side {
            return Err(Illegal::new(
                "15.82",
                format!("{side} retreats, not {player}"),
            ));
        }
        let pieces: Vec<PieceId> = pieces
            .into_iter()
            .filter(|id| self.pieces[id].hex().is_some())
            .collect();
        let mut events = Vec::new();
        let Some(start) = pieces.first().and_then(|id| self.pieces[id].hex().cloned()) else {
            self.pending = None;
            return Ok(events);
        };
        // 27.77: aboard its ship Layforce has met any required retreat.
        if path == Some(&[crate::commando::home()][..]) && self.may_go_aboard(&pieces) {
            self.return_commandos(&pieces[0]);
            events.push(Event::Moved {
                pieces,
                from: start.clone(),
                to: crate::commando::home(),
                cost: Cp::ZERO,
            });
            self.release_contact_around(data, &start, side);
            self.pending = None;
            let victors = std::mem::take(&mut self.combat.victors);
            if !self.has_assault_defender(data, &start, side) {
                self.reward_victors(victors);
            }
            if reason == RetreatReason::MustAttack
                && !self.combat.retreating_in_parts
                && !self.end_close_assault(data, &mut events)
            {
                self.open_step(data, Segment::ReserveRelease, &mut events);
            }
            return Ok(events);
        }
        // §52.51 bars vehicles from moving at all. Foot units and units
        // short of cooking water may exceed their CPA when forced.
        let water_blocked = pieces.iter().any(|id| self.support.dry_vehicles.contains(id));
        if water_blocked && path.is_some() {
            return Err(Illegal::new("52.51", "Vehicles in this stack need water to retreat."));
        }
        // 10.36: a must-attack stack surrenders only when every route is
        // forced into enemy ZOC, so it may not pass while one is open.
        // A stack without the fuel any full retreat owes has no way out
        // (R-120): none at all, or only the stage's first and not what
        // going past its CPA adds (32.22). `reachable` offers only the
        // retreats it can pay.
        // Asked only of a stack that stands: one given a path pays for
        // that path or is refused.
        // and only where it decides something: a must-attack stack, or
        // abstract supply under an R-012 that forbids standing.
        let asks = reason == RetreatReason::MustAttack
            || (self.modules.abstract_supply && !may_buy_out(&self.ruleset, true));
        let offered = match path {
            None if asks => Some(self.reachable(data, side, &pieces, Purpose::ForcedRetreat)),
            _ => None,
        };
        let unfuelled = self.unfuelled(data, &pieces)
            || (self.modules.abstract_supply
                && offered
                    .as_ref()
                    .and_then(|o| o.as_ref().ok())
                    .is_some_and(|o| o.iter().all(|r| r.short > 0))
                && self.retreat_path_exists(data, &start, side));
        if reason == RetreatReason::MustAttack
            && !unfuelled
            && let Some(offered) = offered
            && !offered?.is_empty()
        {
            return Err(Illegal::new(
                "10.36",
                format!(
                    "a must-attack stack surrenders only with no way out; it can retreat {hexes} hexes"
                ),
            ));
        }
        let phasing = self.phasing() == Some(side);
        let (end, plan) = match path {
            Some(path) => {
                if reason == RetreatReason::MustAttack
                    && (path.len() > hexes as usize
                        || path
                            .iter()
                            .zip(1..)
                            .any(|(h, n)| Self::distance(data, &start, h, hexes) != n))
                {
                    return Err(Illegal::new(
                        "10.36",
                        format!("a must-attack retreat goes {hexes} hexes without doubling back"),
                    ));
                }
                let plan = self.plan_with(data, &pieces, &start, path, Purpose::ForcedRetreat)?;
                if let Some((before, _)) = &plan.interrupt {
                    return Err(match reason {
                        RetreatReason::MustAttack => Illegal::new(
                            "10.36",
                            format!(
                                "{before}: a must-attack retreat may not pass through enemy ZOC"
                            ),
                        ),
                        _ => Illegal::new(
                            "15.82",
                            format!(
                                "{before}: an undeclared enemy ZOC on a retreat path is not supported"
                            ),
                        ),
                    });
                }
                let end = plan.steps.last().map(|(h, _)| h).filter(|end| **end != start);
                if let Some(end) = end
                    && !self.room_to_retreat(data, &pieces, end)
                    && (reason != RetreatReason::MustAttack
                        || self
                            .reachable(data, side, &pieces, Purpose::ForcedRetreat)?
                            .iter()
                            .any(|r| self.room_to_retreat(data, &pieces, &r.hex)))
                {
                    return Err(Illegal::new(
                        "9.35",
                        format!("the stack does not fit in {end}: part of it may retreat elsewhere"),
                    ));
                }
                (
                    plan.steps
                        .last()
                        .map(|(h, _)| h.clone())
                        .unwrap_or(start.clone()),
                    Some(plan),
                )
            }
            None => (start.clone(), None),
        };
        let reached = Self::retreated(data, &from, &start, &end, hexes, reason);
        let short = hexes.saturating_sub(reached);
        if short > 0 {
            match reason {
                RetreatReason::MustAttack => {
                    if path.is_some() {
                        return Err(Illegal::new(
                            "10.36",
                            format!("a must-attack retreat goes the full {hexes} hexes"),
                        ));
                    }
                }
                // Short of safety he is captured below (R-140).
                RetreatReason::RommelAlone => {}
                // One that cannot move for lack of fuel or vehicle water
                // stands and pays, even under a no-buyout option.
                _ if unfuelled || water_blocked => {}
                _ => {
                    let path_exists = self.retreat_path_exists(data, &start, side);
                    if !may_buy_out(&self.ruleset, path_exists) {
                        return Err(Illegal::new(
                            "15.82",
                            format!("the stack must retreat the full {hexes} hexes (R-012)"),
                        ));
                    }
                }
            }
        }
        // A land move: it pays its fuel, or is not made (32.22, R-120).
        let payments = match &plan {
            Some(plan) => {
                let mut total: Cp = plan.steps.iter().map(|(_, c)| *c).sum();
                if plan.break_off {
                    total += pieces
                        .iter()
                        .map(|id| Self::break_off_cost(&self.pieces[id]))
                        .max()
                        .unwrap_or(Cp::ZERO);
                }
                Some((total, self.plan_fuel(data, &pieces, total, None)?))
            }
            None => None,
        };
        if let Some(plan) = plan {
            if let Some((total, payments)) = payments {
                self.spend_fuel(data, total, payments, &mut events);
            }
            if plan.break_off {
                self.pay_break_off(&pieces, !phasing, &mut events);
            }
            for id in &pieces {
                let p = self.pieces.get_mut(id).expect("checked");
                p.contact = false;
                p.engaged = false;
            }
            let mut at = start.clone();
            for (to, cost) in plan.steps {
                for id in &pieces {
                    self.pieces.get_mut(id).expect("checked").location = Location::Hex(to.clone());
                }
                self.collect_breakdown(data, &pieces, &at, &to, cost);
                events.push(Event::Moved {
                    pieces: pieces.clone(),
                    from: at,
                    to: to.clone(),
                    cost,
                });
                for id in &pieces {
                    self.charge(id, cost, !phasing, &mut events);
                }
                self.capture_supply_entered(&pieces, &to, &mut events);
                at = to;
            }
            self.check_breakdown(data, &pieces, &start, &mut events);
            if at != start {
                self.release_contact_around(data, &start, side);
            }
        }
        self.pending = None;
        // The one hex of 15.34 has none of 10.36's penalty.
        if reason == RetreatReason::MustAttack && short == 0 && hexes > 1 {
            self.forfeit_cp_and_disorganise(&pieces, &mut events);
        }
        if short > 0 {
            if reason == RetreatReason::MustAttack {
                let prisoners = self.prisoner_points(data, &pieces);
                let spoils = self.spoils(data, &pieces);
                for id in &pieces {
                    self.surrender(id, &mut events);
                }
                events.push(Event::Surrendered {
                    pieces: pieces.clone(),
                });
                // No captor stands by: they wait where they stood (a
                // must-attack stack short of its retreat never moved).
                self.capture_prisoners(data, side.other(), &start, prisoners, &mut events);
                self.capture_spoils(side.other(), &start, spoils, &mut events);
            } else if reason != RetreatReason::RommelAlone {
                events.push(Event::RetreatBoughtOut {
                    pieces: pieces.clone(),
                    short,
                });
                // The defender's loss rounds down, or up in an overrun
                // (15.83), and the percentages are added first.
                let points = |pct: u32| {
                    if overrun {
                        (raw * pct).div_ceil(100)
                    } else {
                        raw * pct / 100
                    }
                };
                let lost = points(read + 10 * short) - points(read);
                let paren_ok = !self.plain_in_hex(data, &start, Kind::Defence);
                let mut shares: Vec<Share> = pieces
                    .iter()
                    .map(|id| Share {
                        piece: id.clone(),
                        points: self.pieces[id].toe,
                    })
                    .collect();
                self.absorb(
                    data,
                    &mut shares,
                    |p| p.per_point(Kind::Defence, paren_ok),
                    lost,
                    &mut events,
                );
            }
        }
        let victors = std::mem::take(&mut self.combat.victors);
        // 15.81: those that stood are locked with the units that assaulted them.
        if std::mem::take(&mut self.combat.engages) && end == start {
            let locked: Vec<PieceId> = victors
                .iter()
                .chain(&pieces)
                .filter(|id| self.pieces.get(*id).is_some_and(|p| p.hex().is_some()))
                .cloned()
                .collect();
            if pieces.iter().any(|id| locked.contains(id)) {
                for id in &locked {
                    self.pieces.get_mut(id).expect("listed").engaged = true;
                }
                events.push(Event::Engaged { pieces: locked });
            }
        }
        if !self.has_assault_defender(data, &start, side) {
            self.reward_victors(victors);
        }
        // R-140: he goes on until he is safe, or is taken where he stops.
        if reason == RetreatReason::RommelAlone {
            self.capture_lone_rommel(data, &[], &mut events);
        } else if reason == RetreatReason::AssaultResult
            && !self.combat.retreating_in_parts
            && self.rommel_on_map().is_some_and(|r| {
                r.side == side && r.hex() == Some(&start) && !pieces.contains(&r.id)
            })
        {
            // The surviving HQ has answered, even if it stood. Only a
            // commander left out of that order still owes his own escape.
            self.retreat_lone_rommel(&start, hexes, from, &mut events);
        }
        if reason == RetreatReason::MustAttack
            && !self.combat.retreating_in_parts
            && !self.end_close_assault(data, &mut events)
        {
            self.open_step(data, Segment::ReserveRelease, &mut events);
        }
        Ok(events)
    }

    /// 10.36 after the retreat is walked (R-118): all the unit's CP are
    /// played, so what is left under its CPA is forfeited, earning no
    /// DP for the difference; then 3 DP whatever the retreat cost.
    fn forfeit_cp_and_disorganise(&mut self, pieces: &[PieceId], events: &mut Vec<Event>) {
        for id in pieces {
            let cpa = Cp::whole(self.cpa(&self.pieces[id]).unwrap_or(0));
            let p = self.pieces.get_mut(id).expect("checked");
            p.cp_spent = p.cp_spent.max(cpa);
            p.cohesion.earn_dp(MUST_ATTACK_DP);
            events.push(Event::Disorganised {
                piece: id.clone(),
                dp: MUST_ATTACK_DP,
                level: p.cohesion.level,
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::segment::test_support::at_sollum;
    use crate::combat::RetreatReason;
    use crate::data::Data;
    use crate::event::Event;
    use crate::movement::test_support::{hex, pid};
    use crate::order::Order;
    use crate::piece::PieceId;
    use crate::state::{GameState, Pending};
    use cna_data::cp::Cp;
    use cna_data::scenario::Side;

    /// The step open, the Axis to answer.
    fn retreating(data: &Data) -> GameState {
        let mut state = at_sollum(data);
        for (side, order) in [
            (Side::Cw, Order::GunPositions { forward: vec![] }),
            (Side::Axis, Order::GunPositions { forward: vec![] }),
            (Side::Cw, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Barrage { fires: vec![] }),
        ] {
            state.apply(data, side, order).unwrap();
        }
        assert_eq!(
            state.pending,
            Some(Pending::RetreatBeforeAssault { side: Side::Axis })
        );
        state
    }

    fn retreat(pieces: &[&str], path: &[&str]) -> Order {
        Order::RetreatBeforeAssault {
            pieces: pieces.iter().map(|p| pid(p)).collect(),
            path: path.iter().map(|h| hex(h)).collect(),
        }
    }

    #[test]
    fn a_retreat_collects_breakdown_points_and_checks_where_it_stops_21_2x() {
        use crate::event::Event;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = retreating(&data);
        state.modules.breakdown = true;
        // The L3s stand with the Libyans at C4020, already at 100 points.
        let tanks = pid("unit:it:lxl-tank-bn");
        state.stand_alone(&tanks);
        let p = state.pieces.get_mut(&tanks).unwrap();
        p.location = crate::piece::Location::Hex(hex("C4020"));
        p.breakdown_halves = 200;
        let away = data
            .map
            .neighbours(&hex("C4020"))
            .into_iter()
            .find(|n| {
                !data.map.adjacent(n, &hex("C4021"))
                    && !state.pieces.values().any(|p| p.hex() == Some(n))
            })
            .unwrap();
        let events = state
            .apply(
                &data,
                Side::Axis,
                retreat(&["unit:it:lxl-tank-bn"], &[away.as_str()]),
            )
            .unwrap();
        assert!(state.pieces[&tanks].breakdown_halves > 200);
        assert!(
            events
                .iter()
                .any(|e| matches!(e, Event::BrokeDown { piece, .. } if *piece == tanks))
        );
    }

    #[test]
    fn a_unit_that_tried_to_blow_a_dump_must_leave_its_hex_54_14() {
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = retreating(&data);
        let bn = pid("unit:it:viii-libyan-bn");
        state.stand_alone(&bn);
        assert!(state.may_leave(&data, &bn, Cp::ZERO));
        state.combat.leaving.insert(bn.clone());
        let err = state.apply(&data, Side::Axis, Order::Pass).unwrap_err();
        assert_eq!(err.case, "54.14");
        let mut held = state.clone();
        held.combat.pinned.insert(bn.clone());
        held.apply(&data, Side::Axis, Order::Pass).unwrap();
        let away = data
            .map
            .neighbours(&hex("C4020"))
            .into_iter()
            .find(|n| {
                !data.map.adjacent(n, &hex("C4021"))
                    && !state.pieces.values().any(|p| p.hex() == Some(n))
            })
            .unwrap();
        state
            .apply(
                &data,
                Side::Axis,
                retreat(&["unit:it:viii-libyan-bn"], &[away.as_str()]),
            )
            .unwrap();
        assert!(state.combat.leaving.is_empty());
        state.apply(&data, Side::Axis, Order::Pass).unwrap();
    }

    #[test]
    fn an_unpinned_branch_may_retreat_without_detaching_f113_a_v497() {
        use crate::reach::Purpose;
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = retreating(&data);
        let lead = pid("unit:it:1st-libyan-infantry-hq");
        let regt = pid("unit:it:1st-libyan-regt-hq");
        let free = pid("unit:it:viii-libyan-bn");
        let held = pid("unit:it:ix-libyan-bn");
        let one = std::slice::from_ref(&free);
        let exits = |s: &GameState, id: &PieceId| {
            s.reachable(&data, Side::Axis, std::slice::from_ref(id), Purpose::RetreatBeforeAssault)
        };
        assert_eq!(state.pieces[&free].attached_to, regt.unit());
        assert_eq!(state.pieces[&held].attached_to, regt.unit());
        assert_eq!(state.pieces[&regt].attached_to, lead.unit());
        assert_eq!(exits(&state, &free).unwrap_err().case, "19.4x");
        state.combat.pinned.insert(held.clone());
        assert_eq!(state.carried(one).unwrap_err().case, "19.4x");
        for id in [&lead, &regt, &held] {
            assert_eq!(exits(&state, id).unwrap_err().case, "12.44");
        }
        let away = exits(&state, &free).unwrap().into_iter()
            .find(|r| r.path.len() == 1).expect("one open step");
        // Even with the link intact this battalion needs its own point.
        let ceiling = data.terrain.ceiling(data.map.hex(&away.hex).unwrap().terrain.name()).unwrap();
        let space = ceiling - state.stacked(&data, &away.hex);
        assert_eq!(state.own_points(&data, &state.pieces[&free]), 1);
        assert!(space >= 1);
        state.support.drafts.push((Side::Axis, away.hex.clone(), space * 5));
        assert!(!exits(&state, &free).unwrap().iter().any(|r| r.hex == away.hex));
        let full = state.clone();
        let order = Order::RetreatBeforeAssault { pieces: one.to_vec(), path: away.path.clone() };
        assert_eq!(state.apply(&data, Side::Axis, order).unwrap_err().case, "9.31");
        assert_eq!(state, full);
        state.support.drafts.pop();
        if space > 1 {
            state.support.drafts.push((Side::Axis, away.hex.clone(), (space - 1) * 5));
        }
        assert!(exits(&state, &free).unwrap().iter().any(|r| r.hex == away.hex));
        let before = state.pieces[&free].cp_spent;
        let home = state.pieces[&regt].location.clone();
        state.apply(&data, Side::Axis, Order::RetreatBeforeAssault {
            pieces: one.to_vec(), path: away.path,
        }).unwrap();
        assert_eq!(state.pieces[&free].cp_spent, before + away.cp);
        assert_eq!(state.pieces[&free].attached_to, regt.unit());
        assert_ne!(state.pieces[&free].location, home);
        for id in [&lead, &regt, &held] {
            assert_eq!(state.pieces[id].location, home);
            assert_eq!(state.pieces[id].cp_spent, Cp::ZERO);
        }
        assert_eq!(exits(&state, &free).unwrap_err().case, "13.28");
        let mut later = GameState::from_json(&state.to_json().unwrap(), &data).unwrap();
        assert_eq!(state.stacked(&data, &away.hex), ceiling);
        // Drafts are a campaign projection restored separately from the land save.
        assert_eq!(later.stacked(&data, &away.hex), ceiling - (space - 1));
        let hq = std::slice::from_ref(&lead);
        let party = later.carried(hq).unwrap();
        assert!(party.contains(&held));
        assert!(!party.contains(&free));
        assert_eq!(later.carried(one).unwrap(), one);
        // Rejoining restores local carriage without another attach order.
        later.pieces.get_mut(&free).unwrap().location = home;
        assert!(later.carried(hq).unwrap().contains(&free));
        assert_eq!(later.carried(one).unwrap_err().case, "19.4x");
    }

    #[test]
    fn an_adjacent_unit_pulls_back_in_the_enemy_half_unless_pinned() {
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = retreating(&data);
        let bn = pid("unit:it:viii-libyan-bn");
        // A neighbour of C4020 out of reach of C4021, and empty.
        let away = data
            .map
            .neighbours(&hex("C4020"))
            .into_iter()
            .find(|n| {
                !data.map.adjacent(n, &hex("C4021"))
                    && !state.pieces.values().any(|p| p.hex() == Some(n))
            })
            .unwrap();
        state.combat.pinned.insert(bn.clone());
        state.stand_alone(&bn);
        // From the air (41.92) as by artillery (12.44).
        let mut bombed = state.clone();
        bombed.combat.pinned.clear();
        bombed.combined = true;
        bombed.support.immobile.insert(bn.clone());
        let held = bombed.retreating_stack(Side::Axis, std::slice::from_ref(&bn)).unwrap_err();
        assert_eq!(held.case, "41.92");
        let err = state
            .apply(
                &data,
                Side::Axis,
                retreat(&["unit:it:viii-libyan-bn"], &[away.as_str()]),
            )
            .unwrap_err();
        assert_eq!(err.case, "12.44");
        state.combat.pinned.clear();
        let events = state
            .apply(
                &data,
                Side::Axis,
                retreat(&["unit:it:viii-libyan-bn"], &[away.as_str()]),
            )
            .unwrap();
        assert_eq!(state.pieces[&bn].hex(), Some(&away));
        assert!(state.pieces[&bn].cp_enemy_half > Cp::ZERO);
        assert_eq!(state.pieces[&bn].cp_enemy_half, state.pieces[&bn].cp_spent);
        assert!(state.combat.retreated.contains(&bn));
        assert_eq!(
            events.last(),
            Some(&Event::RetreatedBeforeAssault {
                pieces: vec![bn.clone()],
                to: away.clone(),
            })
        );
        // Once a segment; the step stays open for others.
        let err = state
            .apply(
                &data,
                Side::Axis,
                retreat(&["unit:it:viii-libyan-bn"], &[away.as_str()]),
            )
            .unwrap_err();
        assert_eq!(err.case, "13.28");
        assert_eq!(
            state.pending,
            Some(Pending::RetreatBeforeAssault { side: Side::Axis })
        );
        // Not the Commonwealth's turn to move.
        let err = state
            .apply(&data, Side::Cw, retreat(&["unit:cw:1-krrc"], &["C4022"]))
            .unwrap_err();
        assert_ne!(err.case, "");
    }

    #[test]
    fn a_unit_away_from_the_enemy_has_four_cp_or_one_hex() {
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = retreating(&data);
        let bn = pid("unit:it:xvii-libyan-bn");
        state.stand_alone(&bn);
        assert_eq!(state.pieces[&bn].hex(), Some(&hex("C3617")));
        // Walk away from the enemy: three hexes west along row 36, 2 CP each.
        let path3 = ["C3616", "C3615", "C3614"];
        let err = state
            .apply(
                &data,
                Side::Axis,
                retreat(&["unit:it:xvii-libyan-bn"], &path3),
            )
            .unwrap_err();
        assert_eq!(err.case, "13.22");
        state
            .apply(
                &data,
                Side::Axis,
                retreat(&["unit:it:xvii-libyan-bn"], &path3[..1]),
            )
            .unwrap();
        assert_eq!(state.pieces[&bn].hex(), Some(&hex("C3616")));
    }

    /// 15.83: the stand-and-pay loss rounds down like any defender loss,
    /// except in an overrun, where every defender loss rounds up. A
    /// stack that stands is two hexes short of two (15.73's one-hex example),
    /// and 20 % of 42 raw is 8.4: 8 raw, or 9 overrun. The percentage read
    /// first counts too: 4 % is 1.68 and 24 % is 10.08, so 9 more.
    #[test]
    fn a_bought_out_retreat_rounds_up_only_in_an_overrun() {
        let data = Data::load("grazianis-offensive").unwrap();
        for (read, overrun, lost) in [(0, false, 8), (0, true, 9), (15, false, 8), (10, false, 8), (4, false, 9), (15, true, 8)] {
            let mut state = retreating(&data);
            let pieces: Vec<PieceId> = state
                .pieces
                .values()
                .filter(|p| p.hex() == Some(&hex("C4020")))
                .map(|p| p.id.clone())
                .collect();
            let before: u32 = pieces.iter().map(|id| state.pieces[id].toe).sum();
            state.pending = Some(Pending::ForcedRetreat {
                side: Side::Axis,
                pieces: pieces.clone(),
                hexes: 2,
                from: vec![hex("C4021")],
                reason: RetreatReason::AssaultResult,
                raw: 42,
                read,
                overrun,
            });
            let events = state.apply(&data, Side::Axis, Order::Pass).unwrap();
            assert!(events.contains(&Event::RetreatBoughtOut {
                pieces: pieces.clone(),
                short: 2,
            }));
            let after: u32 = pieces.iter().map(|id| state.pieces[id].toe).sum();
            assert_eq!(before - after, lost, "overrun={overrun}");
        }
    }

    /// 15.73, 15.82: a one-hex retreat is one hex moved, though the stack
    /// already stands one hex from the enemy that forced it.
    #[test]
    fn a_one_hex_retreat_moves_one_hex_15_73() {
        let data = Data::load("grazianis-offensive").unwrap();
        let from = [hex("C4021")];
        let (start, away) = (hex("C4020"), hex("C4019"));
        let gone = |end: &cna_data::map::HexId, reason| {
            GameState::retreated(&data, &from, &start, end, 1, reason)
        };
        assert_eq!(gone(&start, RetreatReason::AssaultResult), 0);
        assert_eq!(gone(&start, RetreatReason::Withheld), 0);
        assert_eq!(gone(&away, RetreatReason::AssaultResult), 1);
        // 10.36: the hexes are retreated too, not only counted from the enemy.
        assert_eq!(gone(&start, RetreatReason::MustAttack), 0);
    }

    #[test]
    fn a_stack_in_or_reaching_a_major_city_may_ignore_a_retreat_15_82() {
        let data = Data::load("grazianis-offensive").unwrap();
        let city = hex("C4807");
        let beside = data
            .map
            .neighbours(&city)
            .into_iter()
            .find(|n| {
                data.map
                    .hex(n)
                    .is_some_and(|x| x.terrain != cna_data::map::Terrain::MajorCity)
            })
            .unwrap();
        let from = [beside.clone()];
        let gone = |start, end, reason| GameState::retreated(&data, &from, start, end, 3, reason);
        assert_eq!(gone(&city, &city, RetreatReason::AssaultResult), 3);
        assert_eq!(gone(&beside, &city, RetreatReason::Withheld), 3);
        assert_eq!(gone(&city, &city, RetreatReason::MustAttack), 0);
    }

    /// `retreating` under abstract supply: the L3s alone at C4020 with
    /// one Axis supply unit holding `fuel`, every other one spent, and
    /// an empty hex to pull back to.
    fn tanks_with_supply(data: &Data, fuel: u32) -> (GameState, PieceId, PieceId, String) {
        use crate::piece::{Load, Location, PieceKind};
        let mut state = retreating(data);
        state.modules.abstract_supply = true;
        let tanks = pid("unit:it:lxl-tank-bn");
        state.stand_alone(&tanks);
        state.pieces.get_mut(&tanks).unwrap().location = Location::Hex(hex("C4020"));
        let ids: Vec<PieceId> = state
            .pieces
            .values()
            .filter(|p| p.side == Side::Axis && p.kind == PieceKind::SupplyUnit)
            .map(|p| p.id.clone())
            .collect();
        for id in &ids {
            state.pieces.get_mut(id).unwrap().load = Some(Load { ammo: 0, fuel: 0 });
        }
        let dump = ids[0].clone();
        let p = state.pieces.get_mut(&dump).unwrap();
        p.location = Location::Hex(hex("C4020"));
        p.load = Some(Load { ammo: 10, fuel });
        let away = data
            .map
            .neighbours(&hex("C4020"))
            .into_iter()
            .find(|n| {
                !data.map.adjacent(n, &hex("C4021"))
                    && !state.pieces.values().any(|p| p.hex() == Some(n))
            })
            .unwrap();
        (state, tanks, dump, away.as_str().to_string())
    }

    #[test]
    fn a_retreat_before_assault_pays_its_fuel_32_22() {
        let data = Data::load("grazianis-offensive").unwrap();
        let (mut state, tanks, dump, away) = tanks_with_supply(&data, 5);
        let events = state
            .apply(
                &data,
                Side::Axis,
                retreat(&["unit:it:lxl-tank-bn"], &[&away]),
            )
            .unwrap();
        assert!(events.contains(&Event::FuelSpent {
            piece: tanks.clone(),
            from: dump.clone(),
            fuel: 2,
        }));
        assert_eq!(state.pieces[&dump].load.unwrap().fuel, 3);
    }

    #[test]
    fn a_unit_that_cannot_pay_its_fuel_does_not_retreat_before_assault_r120() {
        let data = Data::load("grazianis-offensive").unwrap();
        let (mut state, _, _, away) = tanks_with_supply(&data, 1);
        let before = state.clone();
        let err = state
            .apply(
                &data,
                Side::Axis,
                retreat(&["unit:it:lxl-tank-bn"], &[&away]),
            )
            .unwrap_err();
        assert_eq!(err.case, "32.22", "{}", err.reason);
        assert_eq!(state, before);
    }

    /// `tanks_with_supply`, the L3s (one hex from C4021) ordered one hex
    /// back from it.
    fn tanks_ordered_back(data: &Data, fuel: u32) -> (GameState, PieceId, PieceId, String) {
        let (mut state, tanks, dump, away) = tanks_with_supply(data, fuel);
        state.pending = Some(Pending::ForcedRetreat {
            side: Side::Axis,
            pieces: vec![tanks.clone()],
            hexes: 1,
            from: vec![hex("C4021")],
            reason: RetreatReason::AssaultResult,
            raw: 10,
            read: 0,
            overrun: false,
        });
        (state, tanks, dump, away)
    }

    fn forced(path: &[&str]) -> Order {
        Order::Retreat {
            pieces: vec![],
            path: path.iter().map(|h| hex(h)).collect(),
        }
    }

    #[test]
    fn a_forced_retreat_pays_its_fuel_32_22() {
        let data = Data::load("grazianis-offensive").unwrap();
        let (mut state, tanks, dump, away) = tanks_ordered_back(&data, 5);
        let events = state.apply(&data, Side::Axis, forced(&[&away])).unwrap();
        assert!(events.contains(&Event::FuelSpent {
            piece: tanks.clone(),
            from: dump.clone(),
            fuel: 2,
        }));
        assert_eq!(state.pieces[&tanks].hex(), Some(&hex(&away)));
    }

    #[test]
    fn a_stack_that_cannot_pay_its_fuel_stands_and_pays_whatever_r012_says_r120() {
        let data = Data::load("grazianis-offensive").unwrap();
        let (mut state, tanks, _, away) = tanks_ordered_back(&data, 1);
        state.ruleset.r012 = cna_rules::ruleset::R012::MustRetreat;
        let before = state.clone();
        let err = state
            .apply(&data, Side::Axis, forced(&[&away]))
            .unwrap_err();
        assert_eq!(err.case, "32.22", "{}", err.reason);
        assert_eq!(state, before);
        assert!(
            state
                .reachable(
                    &data,
                    Side::Axis,
                    std::slice::from_ref(&tanks),
                    crate::reach::Purpose::ForcedRetreat
                )
                .unwrap()
                .is_empty()
        );
        let events = state.apply(&data, Side::Axis, Order::Pass).unwrap();
        assert!(events.contains(&Event::RetreatBoughtOut {
            pieces: vec![tanks],
            short: 1,
        }));
    }

    #[test]
    fn a_stack_with_its_first_fuel_but_not_its_second_stands_and_pays_r120() {
        // The L3s can pay the stage's first fuel (2) but not the second
        // that going past their CPA owes (32.22): no retreat is offered,
        // `apply` refuses one, and under any R-012 they stand and pay.
        let data = Data::load("grazianis-offensive").unwrap();
        let (mut state, tanks, _, away) = tanks_ordered_back(&data, 2);
        state.ruleset.r012 = cna_rules::ruleset::R012::MustRetreat;
        if let Some(Pending::ForcedRetreat { hexes, .. }) = &mut state.pending {
            *hexes = 2;
        }
        let further = data
            .map
            .neighbours(&hex(&away))
            .into_iter()
            .find(|n| {
                data.map.distance(&hex("C4020"), n, 2) == Some(2)
                    && data.map.distance(&hex("C4021"), n, 2) != Some(1)
                    && !state.pieces.values().any(|p| p.hex() == Some(n))
            })
            .unwrap()
            .to_string();
        let cpa = cna_data::cp::Cp::whole(state.cpa(&state.pieces[&tanks]).unwrap());
        state.pieces.get_mut(&tanks).unwrap().cp_spent = cpa;
        let offered = state
            .reachable(
                &data,
                Side::Axis,
                std::slice::from_ref(&tanks),
                crate::reach::Purpose::ForcedRetreat,
            )
            .unwrap();
        assert!(offered.is_empty(), "{offered:?}");
        let err = state
            .clone()
            .apply(&data, Side::Axis, forced(&[&away, &further]))
            .unwrap_err();
        assert_eq!(err.case, "32.22", "{}", err.reason);
        let events = state.apply(&data, Side::Axis, Order::Pass).unwrap();
        assert!(events.iter().any(|e| matches!(
            e,
            Event::RetreatBoughtOut { pieces, .. } if pieces == &vec![tanks.clone()]
        )));
    }
}
