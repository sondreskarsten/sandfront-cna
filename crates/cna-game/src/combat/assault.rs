//! Steps 5 and 6 (SPI §14, §15): anti-armour fire, then the close
//! assaults in the phasing player's order; the must-attack rule (10.3x)
//! as the step ends.

use super::cp::{BAD_ATTACK_REFUND, NON_PHASING_CEILING, PHASING_CEILING, PROBE_CP};
use super::losses::Share;
use super::strength::{Class, Kind, Part};
use super::terrain::{all_crossing_shift, down_escarpment, hexside_shift};
use super::{AssaultRecord, RetreatReason};
use crate::clock::Segment;
use crate::data::Data;
use crate::event::{AssaultRoll, Event, Illegal};
use crate::order::{Allocation, Assignment};
use crate::piece::{Piece, PieceId, PieceKind};
use crate::state::{GameState, Pending};
use cna_data::characteristics::Equivalent;
use cna_data::close_assault::Side as CrtSide;
use cna_data::cp::Cp;
use cna_data::map::HexId;
use cna_data::scenario::Side;
use cna_rules::anti_armour::damage_for;
use cna_rules::close_assault::{column_for, loss_base_factor, resolve_side, shift};
use cna_rules::morale::{MoraleLookup, lookup};
use cna_rules::strength::assault_actual;

/// Halftrack points a side may lose to anti-armour fire in a segment
/// (E-004).
const HALFTRACK_CAP: u32 = 2;
use cna_rules::supply::Role;
use std::collections::{BTreeMap, BTreeSet};

/// A unit's points committed to one attack or defence, and where from.
#[derive(Debug, Clone)]
struct Commit {
    piece: PieceId,
    hex: HexId,
    points: u32,
}

/// One anti-armour attack as rolled: whose, from where, at which hex,
/// at what strength, and the points that absorb its damage.
struct AntiArmourAttack {
    side: Side,
    from: BTreeSet<HexId>,
    target: HexId,
    points: u32,
    shift: i32,
    shares: Vec<Share>,
}

/// Surrender when assaulted at this cohesion or worse (15.88, E-009).
const SURRENDER_LEVEL: i32 = -17;
/// Losing this share of committed TOE points costs 3 DP (15.86).
const DISORGANISING_PCT: u32 = 30;
const DISORGANISING_DP: u32 = 3;
/// The loss at which defenders with parenthesised ratings alone, swept
/// by three times their raw points, are captured to the last (15.18).
const SWEPT_PCT: u8 = 20;

/// `lost` shared over the hexes in proportion to the points each
/// `sent`, the odd points to the largest remainders (15.83e).
fn in_proportion(lost: u32, sent: &BTreeMap<HexId, u32>) -> Vec<(HexId, u32)> {
    let total: u32 = sent.values().sum();
    if total == 0 {
        return Vec::new();
    }
    let mut shares: Vec<(HexId, u32, u32)> = sent
        .iter()
        .map(|(h, n)| (h.clone(), lost * n / total, lost * n % total))
        .collect();
    let mut odd = lost - shares.iter().map(|(_, n, _)| n).sum::<u32>();
    shares.sort_by(|a, b| b.2.cmp(&a.2).then_with(|| a.0.cmp(&b.0)));
    for share in &mut shares {
        if odd == 0 {
            break;
        }
        share.1 += 1;
        odd -= 1;
    }
    shares.into_iter().map(|(h, n, _)| (h, n)).collect()
}

/// The parts `points` of a piece's TOE draw on, in order.
fn allocated(parts: &[Part], points: u32) -> Vec<(Part, u32)> {
    let mut left = points;
    let mut out = Vec::new();
    for p in parts {
        if left == 0 {
            break;
        }
        let n = p.points.min(left);
        if n > 0 {
            out.push((p.clone(), n));
            left -= n;
        }
    }
    out
}

impl GameState {
    /// Hexes assigned a close assault by a unit still on the map and not
    /// yet assaulted: what keeps the step open. An assault whose
    /// attackers were all eliminated in step 5 or an earlier assault is
    /// nobody's to make.
    pub(super) fn unresolved_assaults(&self, phasing: Side) -> Vec<HexId> {
        self.phasing_commits(phasing, true)
            .into_iter()
            .map(|(_, h)| h)
            .filter(|h| !self.combat.assaults.contains_key(h))
            .collect()
    }

    /// The hexes the phasing player still has to assault in the close
    /// assault step (`unresolved_assaults`, each once); empty at any
    /// other moment or while something is pending. What a client
    /// highlights.
    pub fn assaults_to_resolve(&self) -> Vec<HexId> {
        if self.clock.segment != Some(Segment::CloseAssault) || self.pending.is_some() {
            return Vec::new();
        }
        let mut hexes = self
            .phasing()
            .map(|p| self.unresolved_assaults(p))
            .unwrap_or_default();
        hexes.sort();
        hexes.dedup();
        hexes
    }

    /// Whether any assignment, by a unit still on the map or not, names
    /// `target` for close assault.
    fn assault_assigned(&self, phasing: Side, target: &HexId) -> bool {
        self.combat
            .assignments
            .get(&phasing)
            .into_iter()
            .flatten()
            .flat_map(|a| a.close_assault.iter())
            .any(|al| al.target.as_ref() == Some(target))
    }

    /// The phasing player's assignments, flattened to commits of `kind`
    /// by the units still on the map.
    fn phasing_commits(&self, phasing: Side, close_assault: bool) -> Vec<(Commit, HexId)> {
        let mut out = Vec::new();
        for a in self.combat.assignments.get(&phasing).into_iter().flatten() {
            let Some(hex) = self.pieces[&a.piece].hex().cloned() else {
                continue;
            };
            let allocs = if close_assault {
                &a.close_assault
            } else {
                &a.anti_armour
            };
            for al in allocs {
                if let Some(t) = &al.target {
                    out.push((
                        Commit {
                            piece: a.piece.clone(),
                            hex: hex.clone(),
                            points: al.points,
                        },
                        t.clone(),
                    ));
                }
            }
        }
        out
    }

    /// The defender's loss base (15.83, R-011, R-122) as shares: each
    /// committed unit at its whole TOE, since the points it holds back
    /// count; pinned and retreated-in units; infantry, which may not be
    /// withheld; and in an overrun every wholly withheld unit. Also
    /// returns the held-back points, which are not committed (15.86).
    fn defender_loss_shares(
        &self,
        data: &Data,
        defenders: &[Commit],
        in_hex: &[PieceId],
        overrun: bool,
    ) -> (Vec<Share>, u32) {
        let held_back: u32 = defenders
            .iter()
            .map(|c| self.pieces[&c.piece].toe.saturating_sub(c.points))
            .sum();
        let mut shares: Vec<Share> = defenders
            .iter()
            .map(|c| Share {
                piece: c.piece.clone(),
                points: c.points.max(self.pieces[&c.piece].toe),
            })
            .collect();
        for id in in_hex {
            let p = &self.pieces[id];
            if shares.iter().any(|s| s.piece == *id) || !self.can_fight(p) {
                continue;
            }
            let counted = self.combat.pinned.contains(id)
                || self.combat.retreated.contains(id)
                || overrun
                || self.class_of(data, p) == Class::Infantry;
            if counted {
                shares.push(Share {
                    piece: id.clone(),
                    points: p.toe,
                });
            }
        }
        (shares, held_back)
    }

    /// The non-phasing player's commits of `kind` in `hex`: what it
    /// assigned, plus — for close assault — every unlisted infantry
    /// unit in full, since only armour and guns may be withheld (14.14,
    /// 15.1x; the engine's reading).
    fn defending_commits(
        &self,
        data: &Data,
        side: Side,
        hex: &HexId,
        close_assault: bool,
    ) -> Vec<Commit> {
        let mut out = Vec::new();
        let assigned: BTreeSet<&PieceId> = self
            .combat
            .assignments
            .get(&side)
            .into_iter()
            .flatten()
            .map(|a| &a.piece)
            .collect();
        for a in self.combat.assignments.get(&side).into_iter().flatten() {
            if self.pieces[&a.piece].hex() != Some(hex) {
                continue;
            }
            let allocs = if close_assault {
                &a.close_assault
            } else {
                &a.anti_armour
            };
            let points: u32 = allocs.iter().map(|al| al.points).sum();
            if points > 0 {
                out.push(Commit {
                    piece: a.piece.clone(),
                    hex: hex.clone(),
                    points,
                });
            }
        }
        if close_assault {
            for p in self.pieces.values() {
                if p.side != side
                    || p.hex() != Some(hex)
                    || assigned.contains(&p.id)
                    || !self.can_fight(p)
                    || self.combat.pinned.contains(&p.id)
                    || self.combat.retreated.contains(&p.id)
                    || self.class_of(data, p) != Class::Infantry
                {
                    continue;
                }
                out.push(Commit {
                    piece: p.id.clone(),
                    hex: hex.clone(),
                    points: p.toe,
                });
            }
        }
        out
    }

    /// A unit that may add strength: a combat unit or HQ with points and
    /// not collapsed.
    fn can_fight(&self, p: &Piece) -> bool {
        matches!(p.kind, PieceKind::Combat | PieceKind::Hq)
            && p.toe > 0
            && !(p.cohesion.collapsed(&self.ruleset) || (self.support.pasta.contains(&p.id) && p.cohesion.level <= -10))
    }

    fn raw_sum(&self, data: &Data, commits: &[Commit], kind: Kind) -> u32 {
        commits
            .iter()
            .map(|c| self.raw_points(data, &self.pieces[&c.piece], kind, c.points))
            .sum()
    }

    /// Step 5: every anti-armour attack rolled at the strength each side
    /// has as the step opens, the damage landed after the last roll
    /// (14.0: all fire is simultaneous). Phasing fire pools by target
    /// hex and is shifted by the hex and the hexside crossed; non-phasing
    /// fire from a defended hex goes at every armoured unit assigned
    /// against it in either role (14.11, R-015). Damage is absorbed by
    /// armour protection, the best-protected points first (14.4x).
    pub(crate) fn resolve_anti_armour(&mut self, data: &Data, events: &mut Vec<Event>) {
        let Some(phasing) = self.phasing() else {
            return;
        };
        let other = phasing.other();
        let mut attacks: Vec<AntiArmourAttack> = Vec::new();
        // Phasing fire, by target hex.
        let mut by_target: BTreeMap<HexId, Vec<Commit>> = BTreeMap::new();
        for (c, t) in self.phasing_commits(phasing, false) {
            by_target.entry(t).or_default().push(c);
        }
        for (target, firers) in by_target {
            let raw = self.raw_sum(data, &firers, Kind::AntiArmour);
            // A hexside 14.34 bans was refused at assignment. The hexside
            // shifts only where all the attackers cross one (chart 14.6).
            let hexside = all_crossing_shift(data, firers.iter().map(|c| &c.hex), &target);
            let shift = cna_rules::anti_armour::terrain_shift(
                &self.ruleset,
                true,
                self.in_hex_shift(data, &target, Kind::AntiArmour, true)
                    .unwrap_or(0)
                    + self.minefield_shift(
                        &target,
                        other,
                        &firers.iter().map(|c| c.hex.clone()).collect::<Vec<_>>(),
                        Kind::AntiArmour,
                    ),
                hexside,
            );
            // Committed defenders, and units that retreated in (14.13).
            let mut shares: Vec<Share> = self
                .defending_commits(data, other, &target, false)
                .into_iter()
                .chain(self.defending_commits(data, other, &target, true))
                .map(|c| Share {
                    piece: c.piece,
                    points: c.points,
                })
                .collect();
            for p in self.pieces.values() {
                if p.side == other
                    && p.hex() == Some(&target)
                    && self.combat.retreated.contains(&p.id)
                    && !shares.iter().any(|s| s.piece == p.id)
                {
                    shares.push(Share {
                        piece: p.id.clone(),
                        points: p.toe,
                    });
                }
            }
            // 14.23: a hex that turns out to hold no armour frees half
            // the points aimed at it, rounded down, for close assault;
            // not where the only armour was a dummy (16.45).
            if self.modules.no_armour_release
                && !self.has_dummy_tank(other, &target)
                && !self.pieces.values().any(|p| {
                    p.side == other
                        && p.hex() == Some(&target)
                        && p.toe > 0
                        && self.parts(data, p).iter().any(Part::armoured)
                })
            {
                let aimed: u32 = firers.iter().map(|c| c.points).sum();
                if aimed / 2 > 0 {
                    self.combat.no_armour.insert(target.clone(), aimed / 2);
                }
            }
            attacks.push(AntiArmourAttack {
                side: phasing,
                from: firers.iter().map(|c| c.hex.clone()).collect(),
                target,
                points: cna_rules::strength::actual(raw),
                shift,
                shares,
            });
        }
        // Non-phasing fire from each defended hex at the armour assigned
        // against it, whichever role.
        let defended: BTreeSet<HexId> = self
            .combat
            .assignments
            .get(&other)
            .into_iter()
            .flatten()
            .filter(|a| !a.anti_armour.is_empty())
            .filter_map(|a| self.pieces[&a.piece].hex().cloned())
            .collect();
        let against: Vec<(Commit, HexId)> = self
            .phasing_commits(phasing, false)
            .into_iter()
            .chain(self.phasing_commits(phasing, true))
            .collect();
        for hex in defended {
            let firers = self.defending_commits(data, other, &hex, false);
            let raw = self.raw_sum(data, &firers, Kind::AntiArmour);
            // Armour assaulting across a hexside 14.34 bans is out of
            // reach of return fire too, and so is armour assaulting down
            // an escarpment (note to chart 14.6).
            let armour: Vec<&Commit> = against
                .iter()
                .filter(|(c, t)| {
                    *t == hex
                        && self
                            .parts(data, &self.pieces[&c.piece])
                            .iter()
                            .any(Part::armoured)
                        && hexside_shift(data, &c.hex, &hex, Kind::AntiArmour).is_some()
                        && !down_escarpment(data, &c.hex, &hex)
                })
                .map(|(c, _)| c)
                .collect();
            if armour.is_empty() {
                continue;
            }
            self.defenders_fire(&firers, true, events);
            let hex_of_armour = armour
                .iter()
                .map(|c| {
                    self.in_hex_shift(data, &c.hex, Kind::AntiArmour, true)
                        .unwrap_or(0)
                })
                .min()
                .unwrap_or(0);
            let hexside = all_crossing_shift(data, armour.iter().map(|c| &c.hex), &hex);
            let shift =
                cna_rules::anti_armour::terrain_shift(&self.ruleset, false, hex_of_armour, hexside);
            attacks.push(AntiArmourAttack {
                side: other,
                from: BTreeSet::from([hex.clone()]),
                target: hex,
                points: cna_rules::strength::actual(raw),
                shift,
                shares: armour
                    .iter()
                    .map(|c| Share {
                        piece: c.piece.clone(),
                        points: c.points,
                    })
                    .collect(),
            });
        }
        // Every roll, then every loss.
        let mut rolled: Vec<(AntiArmourAttack, u32)> = Vec::new();
        for a in attacks {
            let reading = self.rng.two_dice_sequential();
            let purpose = if a.side == phasing {
                format!("anti-armour fire at {}", a.target)
            } else {
                format!("anti-armour fire from {}", a.target)
            };
            events.push(Event::DieRolled {
                purpose,
                value: reading,
            });
            let damage = damage_for(
                &data.anti_armour,
                a.points,
                a.shift,
                a.side == phasing,
                reading,
            );
            events.push(Event::AntiArmour {
                side: a.side,
                target: a.target.clone(),
                points: a.points,
                shift: a.shift,
                reading,
                damage,
            });
            rolled.push((a, damage));
        }
        let mut halftracks_lost = BTreeMap::new();
        for (mut a, damage) in rolled {
            // The hexes of the armour return fire shoots at, before any
            // of it is eliminated.
            let shot_at: BTreeSet<HexId> = if a.side == phasing {
                BTreeSet::new()
            } else {
                a.shares
                    .iter()
                    .filter_map(|s| self.pieces[&s.piece].hex().cloned())
                    .collect()
            };
            // §50.12 (1979 correction). A barrage alone never causes surrender.
            if a.side == phasing && !self.support.unarmed.is_empty() {
                let surrendering: Vec<_> = self.pieces.values().filter(|p|
                    p.side==other && p.hex()==Some(&a.target) && p.toe>0
                    && self.support.unarmed.contains(&p.id)
                    && self.parts(data,p).iter().any(Part::armoured)
                ).map(|p|p.id.clone()).collect();
                if !surrendering.is_empty() {
                    let captor=a.from.iter().next().unwrap_or(&a.target);
                    let prisoners=self.prisoner_points(data,&surrendering);
                    let spoils=self.spoils(data,&surrendering);
                    for id in &surrendering {self.take_loss(id,self.pieces[id].toe,events);}
                    a.shares.retain(|s|!surrendering.contains(&s.piece));
                    events.push(Event::Surrendered{pieces:surrendering});
                    self.capture_prisoners(data,phasing,captor,prisoners,events);
                    self.capture_spoils(phasing,captor,spoils,events);
                }
            }
            self.anti_armour_losses(data, &mut a.shares, damage, &mut halftracks_lost, events);
            if a.side == phasing {
                for h in &a.from {
                    self.charge_combat_hex(h, PHASING_CEILING, events);
                }
                // 16.45: a dummy dies under anti-armour fire once its hex
                // holds no real armour.
                if !self.holds_real_armour(data, other, &a.target) {
                    self.expose_dummy_tank(other, &a.target, events);
                }
            } else {
                // 16.45 for the phasing player's dummies: return fire
                // that leaves a formation's hex with no real armour.
                for h in &shot_at {
                    if !self.holds_real_armour(data, phasing, h) {
                        self.expose_dummy_tank(phasing, h, events);
                    }
                }
            }
            self.charge_combat_hex(&a.target, NON_PHASING_CEILING, events);
        }
    }

    /// One anti-armour attack's damage absorbed by armour protection,
    /// the best-protected points first (14.4x). With `halftracks` on
    /// (14.48, E-004, R-177): halftracks that are the only armour the
    /// fire can touch have their protection doubled, and no side loses
    /// more than two halftrack points a segment (`lost` counts them),
    /// each taking a motorisation point with it. Returns (absorbed, TOE
    /// points removed).
    pub(crate) fn anti_armour_losses(
        &mut self,
        data: &Data,
        shares: &mut [Share],
        damage: u32,
        lost: &mut BTreeMap<Side, u32>,
        events: &mut Vec<Event>,
    ) -> (u32, u32) {
        if !self.modules.halftracks {
            return self.absorb(data, shares, |p| p.protection, damage, events);
        }
        let Some(side) = shares.first().map(|s| self.pieces[&s.piece].side) else {
            return (0, 0);
        };
        // 14.48 judges each hex the fire touches: the target hex, or for
        // return fire each hex the armour attacks from.
        let mut only_halftracks: BTreeMap<HexId, bool> = BTreeMap::new();
        for s in shares.iter().filter(|s| s.points > 0) {
            let piece = &self.pieces[&s.piece];
            let Some(hex) = piece.hex() else { continue };
            for part in self.parts(data, piece).iter().filter(|p| p.armoured()) {
                let all = only_halftracks.entry(hex.clone()).or_insert(true);
                *all &= part.halftrack;
            }
        }
        let doubled: BTreeSet<PieceId> = shares
            .iter()
            .filter(|s| {
                self.pieces[&s.piece]
                    .hex()
                    .is_some_and(|h| only_halftracks.get(h) == Some(&true))
            })
            .map(|s| s.piece.clone())
            .collect();
        let mut left = HALFTRACK_CAP.saturating_sub(lost.get(&side).copied().unwrap_or(0));
        let before = left;
        let out = self.absorb_capped(
            data,
            shares,
            |id, p| {
                if p.halftrack && doubled.contains(id) {
                    2 * p.protection
                } else {
                    p.protection
                }
            },
            damage,
            Some(&mut left),
            events,
        );
        *lost.entry(side).or_default() += before - left;
        out
    }

    /// The side's largest unit equivalent, as the size table names it
    /// (15.5x): a piece under an HQ on its hex counts as that HQ's
    /// formation, as in stacking (9.2x), so a brigade is part of a
    /// division only through its attached HQ (15.55); a shell counts one
    /// size smaller (9.28).
    fn largest(&self, data: &Data, ids: impl Iterator<Item = PieceId>) -> Option<&'static str> {
        const NAMES: [&str; 5] = ["company", "battalion", "brigade-2", "brigade-3", "division"];
        let mut best: Option<usize> = None;
        for id in ids {
            let Some(rank) = self.size_rank(data, &id) else {
                continue;
            };
            best = Some(best.map_or(rank, |b| b.max(rank)));
        }
        best.map(|b| NAMES[b])
    }

    /// The largest unit that fights (note to 15.53): a formation of what
    /// it commits, not of all that stands in the hex, and one unit of a
    /// formation as itself. Where nothing is committed all of `ids` count.
    fn fighting_size(
        &self,
        data: &Data,
        commits: &[Commit],
        ids: &[PieceId],
    ) -> Option<&'static str> {
        if commits.is_empty() {
            return self.largest(data, ids.iter().cloned());
        }
        let points: BTreeMap<&PieceId, u32> =
            commits.iter().map(|c| (&c.piece, c.points)).collect();
        // What commits, and every HQ on its hex that it fights under.
        let mut fighting: BTreeSet<PieceId> = BTreeSet::new();
        for c in commits {
            let mut p = &self.pieces[&c.piece];
            fighting.insert(p.id.clone());
            while let Some(parent) = self.parent_on(p, &c.hex) {
                fighting.insert(parent.id.clone());
                p = parent;
            }
        }
        let hexes: BTreeSet<&HexId> = commits.iter().map(|c| &c.hex).collect();
        let mut fight = self.clone();
        for p in self.pieces.values() {
            if !p.hex().is_some_and(|h| hexes.contains(h)) {
                continue;
            }
            let q = fight.pieces.get_mut(&p.id).expect("the same pieces");
            if let Some(n) = points.get(&p.id) {
                q.toe = q.toe.min(*n);
            }
            let company = p.attached_to.as_ref().map_or(0, |unit| {
                self.pieces
                    .values()
                    .filter(|o| o.attached_to.as_ref() == Some(unit) && o.hex() == p.hex())
                    .filter(|o| fighting.contains(&o.id))
                    .count()
            });
            let lead_fires = p.hex().is_some_and(|h| {
                self.parent_on(p, h)
                    .is_some_and(|parent| points.contains_key(&parent.id))
            });
            if !fighting.contains(&p.id) || (company == 1 && !lead_fires) {
                q.attached_to = None;
            }
        }
        fight.largest(data, commits.iter().map(|c| c.piece.clone()))
    }

    /// `id`'s size as an index into `largest`'s names, or None for a
    /// piece of no size.
    pub(crate) fn size_rank(&self, data: &Data, id: &PieceId) -> Option<usize> {
        let p = &self.pieces[id];
        if let Some(hq) = p.hex().and_then(|h| self.top_formation(p, h)) {
            if hq.kind != PieceKind::Hq {
                return self.size_rank(data, &hq.id);
            }
            let unit = hq.id.unit().expect("an HQ comes from a sheet");
            let printed = match self.printed_points(data, &unit) {
                5.. => 4,
                rank => rank as usize,
            };
            return Some(match printed {
                4 if self.is_shell(data, &hq.id) => 3,
                3 | 2 if self.is_shell(data, &hq.id) => 1,
                rank => rank,
            });
        }
        self.own_rank(data, p)
    }

    /// A unit's size by itself, whatever it is attached to.
    pub(crate) fn own_rank(&self, data: &Data, p: &Piece) -> Option<usize> {
        let rank = match p.equivalent {
            Some(Equivalent::Brigade)
                if cna_rules::stacking::points(&data.stacking, p.equivalent) >= 3 =>
            {
                3
            }
            Some(Equivalent::Brigade) => 2,
            Some(Equivalent::Battalion) => 1,
            Some(Equivalent::Company) => 0,
            _ => return None,
        };
        Some(match rank {
            3 | 2 if self.is_shell(data, &p.id) => 1,
            1 if self.is_shell(data, &p.id) => 0,
            r => r,
        })
    }

    /// The units whose morale and cohesion stand for a side: the largest
    /// (15.63, 6.27), a formation by its HQ.
    fn largest_units(&self, data: &Data, ids: &[PieceId]) -> Vec<PieceId> {
        let sizes: Vec<(usize, PieceId)> = ids
            .iter()
            .filter_map(|id| {
                let p = &self.pieces[id];
                let lead = p.hex().and_then(|h| self.top_formation(p, h));
                Some((self.size_rank(data, id)?, lead.unwrap_or(p).id.clone()))
            })
            .collect();
        let most = sizes.iter().map(|(rank, _)| *rank).max();
        let mut lead: Vec<PieceId> = Vec::new();
        for (rank, id) in sizes {
            if Some(rank) == most && !lead.contains(&id) {
                lead.push(id);
            }
        }
        lead
    }

    /// Adjusted morale for a side (15.6x), or none where the Morale
    /// Modifier Table has it surrender (17.25): the basic morale of the
    /// largest unit, or the average of several (15.64), plus the roll at
    /// their cohesion (6.27), between -3 and +3 (17.23), and Rommel's
    /// bonus where he shares the hex (17.28). A side of basic morale +1
    /// or better reads a surrender as -4, unless its cohesion is -11 or
    /// worse or the enemy has three times its `own` raw points (17.26).
    fn adjusted_morale(
        &mut self,
        data: &Data,
        ids: &[PieceId],
        own: u32,
        enemy: u32,
        events: &mut Vec<Event>,
    ) -> Option<i32> {
        let leads = self.largest_units(data, ids);
        let Some(lead) = leads.first() else {
            return Some(0);
        };
        let average = |of: &dyn Fn(&Piece) -> i32| {
            let n = leads.len() as i32;
            let sum: i32 = leads.iter().map(|id| of(&self.pieces[id])).sum();
            (2 * sum + n).div_euclid(2 * n)
        };
        let basic = average(&|p| p.morale.unwrap_or(0));
        let level = average(&|p| p.cohesion.level);
        let reading = self.rng.two_dice_sequential();
        events.push(Event::DieRolled {
            purpose: format!("morale of {lead}"),
            value: reading,
        });
        let modifier = match lookup(&data.morale, level, reading) {
            MoraleLookup::Modifier(m) => match m.parse::<i32>() {
                Ok(m) => m,
                Err(_) if basic >= 1 && level > -11 && enemy < 3 * own => -4,
                Err(_) => return None,
            },
            // The printed gap at −4, reading 56, is −2 (R-024).
            MoraleLookup::Gap if level.clamp(-17, 8) == -4 && reading == 56 => -2,
            MoraleLookup::Gap | MoraleLookup::Overlap(_) => 0,
        };
        Some((basic + modifier).clamp(-3, 3) + self.rommel_morale_bonus(data, ids))
    }

    /// Units surrender to `captor`, whose stack in `hex` takes the
    /// prisoners and the equipment (15.88, 17.25, 28.12).
    fn surrender_all(
        &mut self,
        data: &Data,
        pieces: Vec<PieceId>,
        captor: Side,
        hex: &HexId,
        events: &mut Vec<Event>,
    ) {
        let prisoners = self.prisoner_points(data, &pieces);
        let spoils = self.spoils(data, &pieces);
        self.capture_motorised(&pieces, captor, hex, events);
        for id in &pieces {
            self.surrender(id, events);
        }
        events.push(Event::Surrendered { pieces });
        self.capture_prisoners(data, captor, hex, prisoners, events);
        self.capture_spoils(captor, hex, spoils, events);
    }

    /// `side`'s combat units and HQs in a hex: what surrenders there.
    fn garrison(&self, hex: &HexId, side: Side) -> Vec<PieceId> {
        self.pieces
            .values()
            .filter(|p| {
                p.side == side
                    && p.hex() == Some(hex)
                    && matches!(p.kind, PieceKind::Combat | PieceKind::Hq)
            })
            .map(|p| p.id.clone())
            .collect()
    }

    /// Nothing in the hex is left to fight: it is taken without a roll.
    fn take_without_roll(
        &mut self,
        data: &Data,
        target: &HexId,
        attackers: &[Commit],
        probe: bool,
        events: &mut Vec<Event>,
    ) {
        let side = self.pieces[&attackers[0].piece].side;
        self.eliminate_bare(target, side.other(), events);
        self.combat.assaults.insert(
            target.clone(),
            AssaultRecord {
                probe,
                basic: 0,
                column: column_for(&data.close_assault, 0).to_owned(),
            },
        );
        self.reward_victors(attackers.iter().map(|c| c.piece.clone()).collect());
        self.charge_assault_cp(attackers, target, probe, events);
        let from = attackers.iter().map(|c| c.hex.clone()).collect();
        self.retreat_lone_rommel(target, 0, from, events);
    }

    /// The hexes `assignments` probe (15.25): the units that assault a
    /// hex commit under half of their TOE points, whichever hexes the
    /// points go to and to anti-armour fire as well: an assault is both
    /// (3.1).
    pub(crate) fn probed(&self, assignments: &[Assignment]) -> BTreeSet<HexId> {
        let mut strength: BTreeMap<&HexId, (u32, u32)> = BTreeMap::new();
        for a in assignments {
            let Some(p) = self.pieces.get(&a.piece) else {
                continue;
            };
            let committed = a
                .close_assault
                .iter()
                .chain(&a.anti_armour)
                .fold(0u32, |n, al| n.saturating_add(al.points));
            for h in a
                .close_assault
                .iter()
                .filter_map(|al| al.target.as_ref())
                .collect::<BTreeSet<_>>()
            {
                let e = strength.entry(h).or_default();
                e.0 = e.0.saturating_add(committed);
                e.1 += p.toe;
            }
        }
        strength
            .into_iter()
            .filter(|(_, (committed, toe))| committed.saturating_mul(2) < *toe)
            .map(|(h, _)| h.clone())
            .collect()
    }

    /// The 50 % rule (15.25, 15.9x), applied as the assignments are
    /// revealed and before anti-armour fire.
    pub(super) fn record_probes(&mut self, phasing: Side) {
        let assignments = self
            .combat
            .assignments
            .get(&phasing)
            .cloned()
            .unwrap_or_default();
        self.combat.probed = self.probed(&assignments);
        self.record_probing(phasing);
    }

    /// The phasing units whose assaults are all probes.
    fn record_probing(&mut self, phasing: Side) {
        self.combat.probing = self
            .combat
            .assignments
            .get(&phasing)
            .into_iter()
            .flatten()
            .filter(|a| {
                !a.close_assault.is_empty()
                    && a.close_assault.iter().all(|al| {
                        al.target
                            .as_ref()
                            .is_some_and(|h| self.combat.probed.contains(h))
                    })
            })
            .map(|a| a.piece.clone())
            .collect();
    }

    /// What the phasing player may still release under 14.23, as
    /// (piece, hex, most points): each unit's anti-armour points aimed
    /// at a hex that held no armour and is not yet assaulted, capped by
    /// what that hex has left to free. Empty outside the close assault
    /// step. What a client offers.
    pub fn anti_armour_releases(&self, data: &Data) -> Vec<(PieceId, HexId, u32)> {
        if self.clock.segment != Some(Segment::CloseAssault) || self.pending.is_some() {
            return Vec::new();
        }
        let Some(phasing) = self.phasing() else {
            return Vec::new();
        };
        let mut out = Vec::new();
        for (c, t) in self.phasing_commits(phasing, false) {
            let Some(&left) = self.combat.no_armour.get(&t) else {
                continue;
            };
            if self.combat.assaults.contains_key(&t) {
                continue;
            }
            let Ok(p) = self.may_commit_release(data, &c.piece, &t) else {
                continue;
            };
            if self
                .assault_target(data, &self.pieces[&c.piece], &c.hex, &t)
                .is_err()
                || self.release_unpaid(data, phasing, &c.piece, &t).is_err()
            {
                continue;
            }
            let n = c.points.min(left).min(p);
            if n > 0 {
                out.push((c.piece, t, n));
            }
        }
        out
    }

    /// The most points `id` may still move to assault `target` (14.23),
    /// or why it may not, judged on the rules an assignment of them
    /// would meet (15.21, 15.36, 18.2x).
    fn may_commit_release(
        &self,
        data: &Data,
        id: &PieceId,
        target: &HexId,
    ) -> Result<u32, Illegal> {
        let p = &self.pieces[id];
        if p.hex().is_none() {
            return Err(Illegal::new("14.23", format!("{id} is not on the map")));
        }
        let a = self
            .combat
            .assignments
            .get(&p.side)
            .into_iter()
            .flatten()
            .find(|a| a.piece == *id)
            .ok_or_else(|| Illegal::new("14.23", format!("{id} fired no anti-armour")))?;
        let aimed: u32 = a
            .anti_armour
            .iter()
            .filter(|al| al.target.as_ref() == Some(target))
            .map(|al| al.points)
            .sum();
        if aimed == 0 {
            return Err(Illegal::new(
                "14.23",
                format!("{id} fired no anti-armour at {target}"),
            ));
        }
        if (p.cohesion.collapsed(&self.ruleset) || (self.support.pasta.contains(&p.id) && p.cohesion.level <= -10)) || p.toe == 0 {
            return Err(Illegal::new("6.26", format!("{id} cannot attack now")));
        }
        let mut targets: BTreeSet<&HexId> = a
            .close_assault
            .iter()
            .filter_map(|al| al.target.as_ref())
            .collect();
        targets.insert(target);
        let already = a
            .close_assault
            .iter()
            .any(|al| al.target.as_ref() == Some(target));
        if let Some(released) = p.released
            && (targets.len() > 1 || (p.released_assaulted && !already))
        {
            return Err(Illegal::new(
                "18.2x",
                format!("{id} was released from Reserve {released}: one close assault at most"),
            ));
        }
        if let Some(other) = targets
            .iter()
            .find(|h| **h != target && !data.map.adjacent(h, target))
        {
            return Err(Illegal::new(
                "15.21",
                format!("{id} assaults {other}, which is not adjacent to {target}"),
            ));
        }
        // Past its allowance a unit may add no more than a probe takes
        // (8.17, 15.25, 18.23, 18.24).
        if self.may_spend_fighting(id, PHASING_CEILING).is_ok() {
            return Ok(aimed.min(p.toe));
        }
        self.may_spend_fighting(id, PROBE_CP)?;
        let still_a_probe = |points: u32| {
            let mut assignments = self.combat.assignments[&p.side].clone();
            let a = assignments
                .iter_mut()
                .find(|a| a.piece == *id)
                .expect("found above");
            let mut moved = points;
            for al in a
                .anti_armour
                .iter_mut()
                .filter(|al| al.target.as_ref() == Some(target))
            {
                let n = al.points.min(moved);
                al.points -= n;
                moved -= n;
            }
            a.close_assault.push(Allocation {
                target: Some(target.clone()),
                points,
            });
            let probed = self.probed(&assignments);
            targets.iter().all(|h| probed.contains(*h))
        };
        Ok((1..=aimed.min(p.toe))
            .rev()
            .find(|n| still_a_probe(*n))
            .unwrap_or(0))
    }

    /// As at assignment, the attackers must be able to pay for the
    /// assault (32.21): a release may not leave one they cannot.
    fn release_unpaid(
        &self,
        data: &Data,
        player: Side,
        piece: &PieceId,
        target: &HexId,
    ) -> Result<(), Illegal> {
        let mut attackers: BTreeSet<PieceId> = self
            .phasing_commits(player, true)
            .into_iter()
            .filter(|(_, t)| t == target)
            .map(|(c, _)| c.piece)
            .collect();
        attackers.insert(piece.clone());
        self.plan_ammo(
            data,
            &attackers.into_iter().collect::<Vec<_>>(),
            Role::Assault,
            true,
        )
        .refuse()
    }

    /// `Order::ReleaseAntiArmour` (14.23): `points` of `piece`'s
    /// anti-armour points aimed at `target`, which held no armour, move
    /// to the close assault on it, from what the hex has left to free.
    pub(crate) fn release_anti_armour(
        &mut self,
        data: &Data,
        player: Side,
        piece: &PieceId,
        target: &HexId,
        points: u32,
    ) -> Result<Vec<Event>, Illegal> {
        if self.clock.segment != Some(Segment::CloseAssault) || self.phasing() != Some(player) {
            return Err(Illegal::new(
                "14.23",
                format!(
                    "{player} releases anti-armour points in its close assault step, not at {}",
                    self.clock
                ),
            ));
        }
        if self.pieces.get(piece).map(|p| p.side) != Some(player) {
            return Err(Illegal::new("14.23", format!("{piece} is not {player}'s")));
        }
        let Some(&left) = self.combat.no_armour.get(target) else {
            return Err(Illegal::new(
                "14.23",
                format!("{target} held armour or drew no anti-armour fire: nothing to release"),
            ));
        };
        if self.combat.assaults.contains_key(target) {
            return Err(Illegal::new(
                "15.21",
                format!("{target} has been assaulted this segment"),
            ));
        }
        let most = self.may_commit_release(data, piece, target)?;
        if points == 0 || points > most.min(left) {
            return Err(Illegal::new(
                "14.23",
                format!(
                    "{piece} may release 1 to {} points against {target}, not {points}",
                    most.min(left)
                ),
            ));
        }
        let from = self.pieces[piece].hex().cloned().expect("checked");
        self.assault_target(data, &self.pieces[piece], &from, target)?;
        self.release_unpaid(data, player, piece, target)?;
        let a = self
            .combat
            .assignments
            .get_mut(&player)
            .and_then(|v| v.iter_mut().find(|a| a.piece == *piece))
            .expect("checked");
        let mut owed = points;
        for al in a
            .anti_armour
            .iter_mut()
            .filter(|al| al.target.as_ref() == Some(target))
        {
            let n = al.points.min(owed);
            al.points -= n;
            owed -= n;
        }
        // An allocation released in full stays at 0: the unit fired
        // anti-armour this segment all the same (14.14's vulnerability).
        match a
            .close_assault
            .iter_mut()
            .find(|al| al.target.as_ref() == Some(target))
        {
            Some(al) => al.points += points,
            None => a.close_assault.push(Allocation {
                target: Some(target.clone()),
                points,
            }),
        }
        if left == points {
            self.combat.no_armour.remove(target);
        } else {
            self.combat.no_armour.insert(target.clone(), left - points);
        }
        // The 50 % rule (15.25) on the unit's assaults as they now stand,
        // judged on the TOE now (the assignment's TOE is not kept).
        let hexes: BTreeSet<HexId> = a
            .close_assault
            .iter()
            .filter_map(|al| al.target.clone())
            .collect();
        let probed = self.probed(&self.combat.assignments[&player]);
        for h in hexes {
            if probed.contains(&h) {
                self.combat.probed.insert(h);
            } else {
                self.combat.probed.remove(&h);
            }
        }
        self.record_probing(player);
        let p = self.pieces.get_mut(piece).expect("checked");
        if p.released.is_some() {
            p.released_assaulted = true;
        }
        Ok(vec![Event::AntiArmourReleased {
            side: player,
            piece: piece.clone(),
            target: target.clone(),
            points,
        }])
    }

    /// `Order::Assault`: the assault assigned against `target` (15.2x),
    /// resolved on the spot; a retreat result leaves a forced retreat
    /// pending for the defender.
    pub(crate) fn assault(
        &mut self,
        data: &Data,
        player: Side,
        target: &HexId,
    ) -> Result<Vec<Event>, Illegal> {
        let phasing = self.phasing();
        if self.clock.segment != Some(Segment::CloseAssault) || phasing != Some(player) {
            return Err(Illegal::new(
                "15.0",
                format!(
                    "{player} assaults in its close assault step, not at {}",
                    self.clock
                ),
            ));
        }
        let phasing = player;
        let other = phasing.other();
        if self.combat.assaults.contains_key(target) {
            return Err(Illegal::new(
                "15.21",
                format!("{target} has been assaulted this segment"),
            ));
        }
        let attackers: Vec<Commit> = self
            .phasing_commits(phasing, true)
            .into_iter()
            .filter(|(_, t)| t == target)
            .map(|(c, _)| c)
            .collect();
        if attackers.is_empty() {
            let reason = if self.assault_assigned(phasing, target) {
                format!("every unit assigned to assault {target} has been eliminated")
            } else {
                format!("no close assault was assigned against {target}")
            };
            return Err(Illegal::new("15.2x", reason));
        }
        // A previous save or losses since assignment can leave only
        // unrated points. Drop this target without paying ammunition,
        // capturing the defence or satisfying the duty to attack (15.29).
        if !attackers.iter().any(|c| {
            c.points > 0 && self.has_assault_points(data, &self.pieces[&c.piece])
        }) {
            for a in self.combat.assignments.get_mut(&phasing).into_iter().flatten() {
                a.close_assault.retain(|al| al.target.as_ref() != Some(target));
            }
            self.combat.probed.remove(target);
            self.record_probing(phasing);
            return Ok(Vec::new());
        }
        let mut events = Vec::new();
        let attacker_ids: Vec<PieceId> = attackers.iter().map(|c| c.piece.clone()).collect();
        // Ammunition (32.21): each attacker pays double as phasing; an
        // assault the attacker cannot pay for is refused unchanged
        // (R-120: a unit out of ammunition cannot assault).
        let payers: Vec<PieceId> = attacker_ids
            .iter()
            .cloned()
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect();
        let plan = self.plan_ammo(data, &payers, Role::Assault, true);
        plan.refuse()?;
        self.spend_ammo(plan.payments, &mut events);
        // 16.44: a dummy dies as soon as its formation is close-assaulted.
        self.expose_dummy_tank(other, target, &mut events);
        // 12.24: units that met in a close assault are identified to
        // each other's barrages from now on (R-182).
        let in_hex: Vec<PieceId> = self
            .pieces
            .values()
            .filter(|p| p.side == other && p.hex() == Some(target))
            .map(|p| p.id.clone())
            .collect();
        if self.matruh_garrison() {
            let garrison = in_hex.iter().filter(|id| id.as_str() == crate::sheet_notes::MATRUH);
            self.sheet_notes.assaulted.extend(garrison.cloned());
        }
        self.identify(phasing, in_hex);
        self.identify(other, attacker_ids.clone());
        let probe = self.combat.probed.contains(target);

        // Surrender when assaulted (15.88, E-009).
        let surrendering: Vec<PieceId> = self
            .pieces
            .values()
            .filter(|p| {
                p.side == other
                    && p.hex() == Some(target)
                    && matches!(p.kind, PieceKind::Combat | PieceKind::Hq)
                    && (p.cohesion.level <= SURRENDER_LEVEL || self.support.unarmed.contains(&p.id) || (self.support.pasta.contains(&p.id) && p.cohesion.level <= -10))
            })
            .map(|p| p.id.clone())
            .collect();
        // Prisoners stand with the assaulting stack (28.12).
        let captor_hex = attacker_ids
            .iter()
            .filter_map(|id| self.pieces[id].hex())
            .min()
            .cloned()
            .unwrap_or_else(|| target.clone());
        if !surrendering.is_empty() {
            self.surrender_all(data, surrendering, phasing, &captor_hex, &mut events);
        }

        let mut defenders = self.defending_commits(data, other, target, true);
        // Committed defenders pay one each if they can (32.21). One that
        // cannot is out of ammunition and does not defend; when every
        // committed defender that owes any is out, the hex surrenders,
        // HQs and all (R-120: an HQ owes none, so is never out itself).
        let payers: Vec<PieceId> = defenders.iter().map(|c| c.piece.clone()).collect();
        let plan = self.plan_ammo(data, &payers, Role::Assault, false);
        let paid_any = !plan.payments.is_empty();
        self.spend_ammo(plan.payments, &mut events);
        let out: BTreeSet<PieceId> = plan.short.iter().map(|(p, _)| p.clone()).collect();
        for (piece, _) in plan.short {
            events.push(Event::AmmunitionShort { piece });
        }
        if !out.is_empty() && !paid_any {
            let all = self.garrison(target, other);
            self.surrender_all(data, all, phasing, &captor_hex, &mut events);
            defenders.clear();
        } else {
            defenders.retain(|c| !out.contains(&c.piece));
        }
        let in_hex: Vec<PieceId> = self
            .pieces
            .values()
            .filter(|p| p.side == other && p.hex() == Some(target) && self.in_assault_stack(p))
            .map(|p| p.id.clone())
            .collect();
        let fighters: Vec<&Piece> = in_hex
            .iter()
            .map(|id| &self.pieces[id])
            .filter(|p| self.can_fight(p))
            .collect();
        if fighters.is_empty() {
            self.take_without_roll(data, target, &attackers, probe, &mut events);
            return Ok(events);
        }
        let all_pinned =
            !fighters.is_empty() && fighters.iter().all(|p| self.combat.pinned.contains(&p.id));
        let attacker_raw = self.raw_sum(data, &attackers, Kind::Offence);
        let base_defender_raw = self.raw_sum(data, &defenders, Kind::Defence);
        let basic_column_raw = if all_pinned { 0 } else { base_defender_raw };

        // Nothing committed, nothing pinned: the hex retreats three and
        // takes 3 DP (15.29, R-012).
        if defenders.is_empty() && !all_pinned && !fighters.is_empty() {
            let raw: u32 = in_hex
                .iter()
                .map(|id| self.raw_of(data, &self.pieces[id], Kind::Defence))
                .sum();
            let basic = assault_actual(attacker_raw, 0).0 as i32;
            self.combat.assaults.insert(
                target.clone(),
                AssaultRecord {
                    probe,
                    basic,
                    column: column_for(&data.close_assault, basic).to_owned(),
                },
            );
            for id in &in_hex {
                let p = self.pieces.get_mut(id).expect("in hex");
                p.cohesion.earn_dp(DISORGANISING_DP);
                events.push(Event::Disorganised {
                    piece: id.clone(),
                    dp: DISORGANISING_DP,
                    level: p.cohesion.level,
                });
            }
            self.charge_assault_cp(&attackers, target, probe, &mut events);
            self.order_retreat(
                other,
                in_hex,
                3,
                attackers.iter().map(|c| c.hex.clone()).collect(),
                RetreatReason::Withheld,
                raw,
                0,
                false,
                &mut events,
            );
            self.combat.victors = attacker_ids;
            return Ok(events);
        }

        // Strengths (15.2x, 15.5x) and combined arms (15.4).
        let (a_act, d_act) = assault_actual(attacker_raw, basic_column_raw);
        let a_act = a_act.saturating_sub(self.unsupported_tanks(data, &attackers));
        let d_act = d_act.saturating_sub(self.unsupported_tanks(data, &defenders));
        let basic = a_act as i32 - d_act as i32;
        let mut shifts = if defenders.iter().any(|c|self.support.no_fuel.contains(&c.piece)) {2} else {0};
        // Terrain: the hex, and the hexsides crossed (15.3x).
        shifts += self
            .in_hex_shift(data, target, Kind::Defence, false)
            .unwrap_or(0);
        let from: Vec<HexId> = attackers.iter().map(|c| c.hex.clone()).collect();
        shifts += self.minefield_shift(target, phasing.other(), &from, Kind::Defence);
        let hexsides: Vec<i32> = attackers
            .iter()
            .map(|c| c.hex.clone())
            .collect::<BTreeSet<_>>()
            .iter()
            .map(|h| hexside_shift(data, h, target, Kind::Offence).unwrap_or(0))
            .collect();
        shifts += hexsides.iter().copied().min().unwrap_or(0).min(0);
        shifts += hexsides.iter().copied().max().unwrap_or(0).max(0);
        // Size (15.5x).
        let no_defence = !fighters.is_empty()
            && fighters.iter().all(|p| {
                self.parts(data, p)
                    .iter()
                    .all(|part| part.per_point(Kind::Defence, true) == 0)
            });
        if all_pinned {
            shifts += 2;
        } else if no_defence {
            shifts += 3;
        } else if base_defender_raw > 0 && attacker_raw >= 2 * base_defender_raw {
            shifts += 2;
        } else if attacker_raw > 0 && base_defender_raw >= 2 * attacker_raw {
            shifts -= 2;
        }
        let a_size = self.fighting_size(data, &attackers, &attacker_ids);
        let d_size = self.fighting_size(data, &defenders, &in_hex);
        if let (Some(a), Some(d)) = (a_size, d_size)
            && a != d
        {
            if let Some(s) = data.size_shifts.shift(a, d) {
                shifts += s;
            } else if let Some(s) = data.size_shifts.shift(d, a) {
                shifts -= s;
            }
        }
        // The CP of the fight, and what they cost in cohesion, come before
        // the assault is resolved: the new level counts for morale (6.22).
        self.charge_assault_cp(&attackers, target, probe, &mut events);
        // Morale (15.6x).
        // 17.26b sets the enemy's raw offensive points against a side's
        // own raw defensive ones, the attacker's too.
        let a_defence = self.raw_sum(data, &attackers, Kind::Defence);
        let d_offence = self.raw_sum(data, &defenders, Kind::Offence);
        let a_morale = self.adjusted_morale(
            data,
            &attacker_ids,
            a_defence,
            d_offence,
            &mut events,
        );
        let d_morale = self.adjusted_morale(
            data,
            &in_hex,
            base_defender_raw,
            attacker_raw,
            &mut events,
        );
        let (Some(a_morale), Some(d_morale)) = (a_morale, d_morale) else {
            // A side whose morale breaks surrenders at once; when both
            // do, no assault occurs and all are engaged (17.25).
            if a_morale.is_none() == d_morale.is_none() {
                self.combat.assaults.insert(
                    target.clone(),
                    AssaultRecord {
                        probe,
                        basic,
                        column: column_for(&data.close_assault, basic).to_owned(),
                    },
                );
                let mut pieces = attacker_ids;
                pieces.extend(self.garrison(target, other));
                for id in &pieces {
                    self.pieces.get_mut(id).expect("listed").engaged = true;
                }
                events.push(Event::Engaged { pieces });
            } else if d_morale.is_none() {
                let all = self.garrison(target, other);
                self.surrender_all(data, all, phasing, &captor_hex, &mut events);
                self.take_without_roll(data, target, &attackers, probe, &mut events);
            } else {
                self.combat.assaults.insert(
                    target.clone(),
                    AssaultRecord {
                        probe,
                        basic,
                        column: column_for(&data.close_assault, basic).to_owned(),
                    },
                );
                let all: BTreeSet<PieceId> = attacker_ids.into_iter().collect();
                self.surrender_all(data, all.into_iter().collect(), other, target, &mut events);
            }
            return Ok(events);
        };
        shifts += a_morale - d_morale;
        let column = shift(
            &data.close_assault,
            column_for(&data.close_assault, basic),
            shifts,
        );
        let adjusted = basic + shifts;
        let overrun = data
            .close_assault
            .column_index(&column)
            .is_some_and(|i| i >= data.close_assault.column_index("+11").unwrap_or(usize::MAX));

        self.defenders_fire(&defenders, false, &mut events);
        // Only the two forces that actually met, with their attached
        // units. A bystander in the same hex gains no free exit (15.93).
        if probe || !self.probe_exit.is_empty() {
            let met: Vec<_> = attackers.iter().chain(&defenders)
                .map(|c| c.piece.clone()).collect();
            for id in self.with_local_attachments(&met) {
                if probe {
                    let p = self.pieces.get_mut(&id).expect("participant");
                    if let Some(h) = p.hex().cloned() {
                        self.probe_exit.insert(id, h);
                        p.contact = false;
                    }
                } else {
                    self.probe_exit.remove(&id);
                }
            }
        }
        // The rolls (15.7x).
        let a_reading = self.rng.two_dice_sequential();
        events.push(Event::DieRolled {
            purpose: format!("close assault at {target}: attacker"),
            value: a_reading,
        });
        let d_reading = self.rng.two_dice_sequential();
        events.push(Event::DieRolled {
            purpose: format!("close assault at {target}: defender"),
            value: d_reading,
        });
        let a_roll = resolve_side(&data.close_assault, CrtSide::Attacker, &column, a_reading);
        let d_roll = resolve_side(&data.close_assault, CrtSide::Defender, &column, d_reading);

        // Loss bases (15.83, R-011, R-122).
        let (mut defender_shares, held_back) =
            self.defender_loss_shares(data, &defenders, &in_hex, overrun);
        let defender_base: u32 = defender_shares
            .iter()
            .map(|s| self.raw_points(data, &self.pieces[&s.piece], Kind::Defence, s.points))
            .sum();
        let factor = |side| {
            loss_base_factor(
                &self.ruleset,
                side,
                attacker_raw as f64,
                defender_base as f64,
            )
        };
        // Parenthesised ratings alone against three times their points
        // (15.18), and a probe by recce units only (15.95): the attacker
        // is spared 20 and 10 percentage points.
        let swept = base_defender_raw > 0
            && attacker_raw >= 3 * base_defender_raw
            && !self.plain_in_hex(data, target, Kind::Defence);
        let scouts = probe
            && attacker_ids
                .iter()
                .all(|id| self.is_recce(data, &self.pieces[id]));
        let spared = if swept { 20 } else { 0 } + if scouts { 10 } else { 0 };
        let a_pct = a_roll.pct.saturating_sub(spared);
        let a_lost = if no_defence {
            0
        } else {
            (a_pct as f64 * attacker_raw as f64 * factor(CrtSide::Attacker) / 100.0).ceil()
                as u32
        };
        let d_exact = d_roll.pct as f64 * defender_base as f64 * factor(CrtSide::Defender) / 100.0;
        let d_lost = if overrun {
            d_exact.ceil()
        } else {
            d_exact.floor()
        } as u32;

        let a_committed: u32 = attackers.iter().map(|c| c.points).sum();
        let d_committed: u32 = defender_shares.iter().map(|s| s.points).sum::<u32>() - held_back;
        let paren_a = !attackers
            .iter()
            .any(|c| self.plain_in_hex(data, &c.hex, Kind::Offence));
        let paren_d = !self.plain_in_hex(data, target, Kind::Defence);
        // F118 B deducts the gun share before dividing ordinary losses across
        // attacking hexes. Exposure is determined before any losses.
        let exposed_before = (self.ruleset.f118 == cna_rules::ruleset::F118::Included)
            .then(|| self.exposed_guns(data, phasing, &attacker_ids));
        let ordinary_a = exposed_before.as_ref().map_or(a_lost, |ids| {
            self.ordinary_assault_loss(data, ids, a_lost, false)
        });
        let ordinary_d = self.ordinary_assault_loss(data, &in_hex, d_lost, overrun);
        // The attacker's loss is shared over the hexes it came from by
        // the raw points each sent (15.83e).
        let mut sent: BTreeMap<HexId, u32> = BTreeMap::new();
        for c in &attackers {
            *sent.entry(c.hex.clone()).or_default() +=
                self.raw_points(data, &self.pieces[&c.piece], Kind::Offence, c.points);
        }
        let mut a_taken = Vec::new();
        for (hex, lost) in in_proportion(ordinary_a, &sent) {
            let mut shares: Vec<Share> = attackers
                .iter()
                .filter(|c| c.hex == hex)
                .map(|c| Share {
                    piece: c.piece.clone(),
                    points: c.points,
                })
                .collect();
            a_taken.extend(self.absorb_listed(
                data,
                &mut shares,
                |_, p| p.per_point(Kind::Offence, paren_a),
                lost,
                None,
                &mut events,
            ));
        }
        let a_toe = a_taken.len() as u32;
        let d_taken = self.absorb_listed(
            data,
            &mut defender_shares,
            |_, p| p.per_point(Kind::Defence, paren_d),
            ordinary_d,
            None,
            &mut events,
        );
        let d_toe = d_taken.len() as u32;
        // Gun losses (15.84): forward guns pay vulnerability for half the
        // raw points lost, the attacker's in the assaulting hexes whether
        // or not they joined; in an overrun the defender's back guns too.
        let joined: BTreeSet<PieceId> = attacker_ids.iter().cloned().collect();
        let a_exposed = exposed_before.unwrap_or_else(|| self.exposed_guns(data, phasing, &attacker_ids));
        let a_gun = self.gun_losses(data, &a_exposed, a_lost, &joined, false, &mut events);
        let d_gun = self.gun_losses(
            data,
            &in_hex,
            d_lost,
            &BTreeSet::new(),
            overrun,
            &mut events,
        );
        let a_toe = a_toe + a_gun.len() as u32;
        let d_toe = d_toe + d_gun.len() as u32;

        // Keep ordinary and gun payments separate until the prisoner roll.
        // F118 B has already reduced ordinary_a and ordinary_d. The second
        // obligation is still measured from the original raw loss (§15.84).
        // Roll exactly once for a captured result with any points removed.
        for (side, hit, ordinary, paid, raw, guns, held_in) in [
            (phasing, a_roll.captured, ordinary_a, a_taken, a_lost, a_gun, target.clone()),
            (other, d_roll.captured, ordinary_d, d_taken, d_lost, d_gun, captor_hex.clone()),
        ] {
            if hit && (!paid.is_empty() || !guns.is_empty()) {
                let die = self.rng.d6();
                events.push(Event::DieRolled {
                    purpose: format!("prisoners from {side}"),
                    value: die,
                });
                let pct = data.prisoners.percent(die).unwrap_or(0);
                let (points, taken) = self.captured_share(
                    data, pct, ordinary, &paid, raw.div_ceil(2), &guns,
                );
                events.push(Event::Prisoners { side, points });
                self.capture_prisoners(data, side.other(), &held_in, points, &mut events);
                let tanks = taken
                    .get(crate::captured::Spoil::Tank.key())
                    .copied()
                    .unwrap_or(0);
                self.capture_spoils(side.other(), &held_in, taken, &mut events);
                self.unmark_captured_tanks(side, tanks, &mut events);
            }
        }
        // Disorganisation (15.86).
        for (ids, lost, committed) in [
            (&attacker_ids, a_toe, a_committed),
            (&in_hex, d_toe, d_committed),
        ] {
            if committed > 0 && lost * 100 >= DISORGANISING_PCT * committed {
                for id in ids {
                    let p = self.pieces.get_mut(id).expect("listed");
                    p.cohesion.earn_dp(DISORGANISING_DP);
                    events.push(Event::Disorganised {
                        piece: id.clone(),
                        dp: DISORGANISING_DP,
                        level: p.cohesion.level,
                    });
                }
            }
        }
        events.push(Event::Assault {
            target: target.clone(),
            attackers: attacker_ids.clone(),
            probe,
            attacker_raw,
            defender_raw: base_defender_raw,
            basic,
            shifts,
            column: column.clone(),
            attacker: AssaultRoll {
                reading: a_reading,
                pct: a_roll.pct,
                raw_lost: a_lost,
                toe_lost: a_toe,
                engaged: a_roll.engaged,
                retreat: 0,
                captured: a_roll.captured,
            },
            defender: AssaultRoll {
                reading: d_reading,
                pct: d_roll.pct,
                raw_lost: d_lost,
                toe_lost: d_toe,
                engaged: false,
                retreat: d_roll.retreat,
                captured: d_roll.captured,
            },
        });
        self.combat.assaults.insert(
            target.clone(),
            AssaultRecord {
                probe,
                basic,
                column: column.clone(),
            },
        );
        // A defender at -4 or worse gets 2 CP back (11.27, chart 6.3).
        if adjusted <= -4 {
            self.refund_combat_hex(target, BAD_ATTACK_REFUND, &mut events);
        }

        // What is left in the hex decides the rest.
        self.eliminate_bare(target, other, &mut events);
        if swept
            && d_roll.pct >= SWEPT_PCT
            && attacker_ids.iter().any(|id| self.pieces[id].hex().is_some())
        {
            let rest = self.garrison(target, other);
            if !rest.is_empty() {
                self.surrender_all(data, rest, phasing, &captor_hex, &mut events);
            }
        }
        if !self.has_assault_defender(data, target, other) {
            self.reward_victors(attacker_ids);
            self.retreat_lone_rommel(target, d_roll.retreat, from, &mut events);
            return Ok(events);
        }
        let mut survivors: Vec<PieceId> = in_hex
            .iter()
            .filter(|id| self.pieces[*id].hex() == Some(target))
            .cloned()
            .collect();
        // An HQ can hold the hex but cannot escort Rommel (R-138, R-140).
        // He escapes separately. If the HQ owes a retreat, forced_retreat
        // orders his escape as soon as the last part answers.
        if !survivors.iter().any(|id| self.is_combatant(&self.pieces[id])) {
            survivors.retain(|id| self.pieces[id].kind != PieceKind::Commander);
            if d_roll.retreat == 0 {
                self.retreat_lone_rommel(target, 0, from, &mut events);
            }
        }
        if d_roll.retreat > 0 {
            self.order_retreat(
                other,
                survivors,
                d_roll.retreat,
                attackers.iter().map(|c| c.hex.clone()).collect(),
                RetreatReason::AssaultResult,
                defender_base,
                u32::from(d_roll.pct),
                overrun,
                &mut events,
            );
            self.combat.victors = attacker_ids;
            self.combat.engages = a_roll.engaged && !probe;
        } else if !probe {
            let engaged = a_roll.engaged;
            let mut locked = Vec::new();
            for id in attacker_ids.iter().chain(survivors.iter()) {
                let Some(p) = self.pieces.get_mut(id) else {
                    continue;
                };
                if p.hex().is_none() {
                    continue;
                }
                if engaged {
                    p.engaged = true;
                    locked.push(id.clone());
                } else {
                    p.contact = true;
                }
            }
            if engaged {
                events.push(Event::Engaged { pieces: locked });
            }
        }
        Ok(events)
    }

    /// Tells the supply game what the defenders use (50.14, 50.15).
    fn defenders_fire(&self, commits: &[Commit], anti_armour: bool, events: &mut Vec<Event>) {
        if self.combined {
            events.extend(commits.iter().map(|c| Event::DefenderFired {
                piece: c.piece.clone(),
                points: c.points,
                anti_armour,
            }));
        }
    }

    /// Actual points lost to unsupported tanks (15.4): per hex, tank
    /// points beyond the infantry points beside them, one per 1–3; at
    /// most four for the assault as a whole. The 1–3 bands are taken
    /// hex by hex, as the support must be: one unsupported point in each
    /// of two hexes costs 2, not the 1 a pooled count would give.
    fn unsupported_tanks(&self, data: &Data, commits: &[Commit]) -> u32 {
        let mut by_hex: BTreeMap<&HexId, (u32, u32)> = BTreeMap::new();
        for c in commits {
            let parts = self.parts(data, &self.pieces[&c.piece]);
            for (part, n) in allocated(&parts, c.points) {
                let e = by_hex.entry(&c.hex).or_default();
                if part.tank {
                    e.0 += n;
                } else if part.class == Class::Infantry {
                    e.1 += n;
                }
            }
        }
        by_hex
            .values()
            .map(|(tanks, infantry)| tanks.saturating_sub(*infantry).div_ceil(3))
            .sum::<u32>()
            .min(4)
    }

    /// The attacker's guns an assault exposes (15.84): those that joined
    /// it and every forward gun unit of `side` in a hex it came from.
    pub(crate) fn exposed_guns(
        &self,
        data: &Data,
        side: Side,
        attacker_ids: &[PieceId],
    ) -> Vec<PieceId> {
        let hexes: BTreeSet<&HexId> = attacker_ids
            .iter()
            .filter_map(|id| self.pieces[id].hex())
            .collect();
        let mut ids: BTreeSet<PieceId> = attacker_ids.iter().cloned().collect();
        ids.extend(
            self.combat
                .forward
                .iter()
                .filter(|id| {
                    let p = &self.pieces[*id];
                    p.side == side
                        && p.hex().is_some_and(|h| hexes.contains(h))
                        && self.is_gun_unit(data, p)
                })
                .cloned(),
        );
        ids.into_iter().collect()
    }

    /// A gun point's vulnerability in close-assault losses (11.x, 14.14,
    /// 15.84): artillery that fired in the anti-armour role this segment
    /// has 2; artillery that `joined` an offensive assault has half,
    /// rounded up; flak and non-gun points none.
    pub(crate) fn gun_vulnerability(
        &self,
        id: &PieceId,
        part: &Part,
        joined: &BTreeSet<PieceId>,
    ) -> u32 {
        if part.flak || !part.gun() {
            return 0;
        }
        let artillery = part.barrage.is_some();
        if artillery && crate::sheet_notes::coastal(&self.pieces[id]) {
            return 0;
        }
        let fired_aa = self
            .combat
            .assignments
            .values()
            .flatten()
            .any(|a| a.piece == *id && !a.anti_armour.is_empty());
        let mut v = part.vulnerability;
        if artillery && joined.contains(id) {
            v = v.div_ceil(2);
        }
        if artillery && fired_aa {
            v = v.min(2);
        }
        v
    }

    fn vulnerable_gun(&self, data: &Data, id: &PieceId, overrun: bool) -> bool {
        let p = &self.pieces[id];
        p.hex().is_some() && self.is_gun_unit(data, p)
            && (overrun || self.combat.forward.contains(id))
    }

    fn ordinary_assault_loss(&self, data: &Data, ids: &[PieceId], raw: u32, overrun: bool) -> u32 {
        if self.ruleset.f118 == cna_rules::ruleset::F118::Included
            && ids.iter().any(|id| self.vulnerable_gun(data, id, overrun))
        {
            raw - raw.div_ceil(2)
        } else {
            raw
        }
    }

    /// Vulnerability losses on forward guns (15.84): enough gun points
    /// to absorb half the raw points lost, at least one when any was.
    fn gun_losses(
        &mut self,
        data: &Data,
        ids: &[PieceId],
        raw_lost: u32,
        joined: &BTreeSet<PieceId>,
        overrun: bool,
        events: &mut Vec<Event>,
    ) -> Vec<(PieceId, u32)> {
        if raw_lost == 0 {
            return Vec::new();
        }
        let needed = raw_lost.div_ceil(2).max(1);
        let mut shares: Vec<Share> = ids
            .iter()
            .filter(|id| self.vulnerable_gun(data, id, overrun))
            .map(|id| Share {
                piece: id.clone(),
                points: self.pieces[id].toe,
            })
            .collect();
        if shares.is_empty() {
            return Vec::new();
        }
        let rates: BTreeMap<PieceId, BTreeMap<Option<String>, u32>> = shares
            .iter()
            .map(|sh| {
                let by_weapon = self
                    .parts(data, &self.pieces[&sh.piece])
                    .iter()
                    .map(|part| {
                        (
                            part.weapon.clone(),
                            self.gun_vulnerability(&sh.piece, part, joined),
                        )
                    })
                    .collect();
                (sh.piece.clone(), by_weapon)
            })
            .collect();
        self.absorb_listed(
            data,
            &mut shares,
            |id, p| rates[id].get(&p.weapon).copied().unwrap_or(0),
            needed,
            None,
            events,
        )
    }

    /// The CP of one assault (6.3): the attacking hexes pay 5 (2 for a
    /// probe); the defended hex 3 (2 when probed), and for a final
    /// differential of −4 or worse every defender gets 2 back of all it
    /// was charged this segment, step 5 included. Read as the CP table's
    /// "2 back", so a probed hex that took anti-armour fire keeps 1,
    /// though 15.9x's "no CP at all" could be read as 0.
    fn charge_assault_cp(
        &mut self,
        attackers: &[Commit],
        target: &HexId,
        probe: bool,
        events: &mut Vec<Event>,
    ) {
        let hexes: BTreeSet<HexId> = attackers.iter().map(|c| c.hex.clone()).collect();
        let attack = if probe { Cp::whole(2) } else { PHASING_CEILING };
        for h in hexes {
            self.charge_combat_hex(&h, attack, events);
        }
        let defend = if probe {
            Cp::whole(2)
        } else {
            NON_PHASING_CEILING
        };
        self.charge_combat_hex(target, defend, events);
    }

    /// Ships are offshore (30.1x). A recalled commander's hex only
    /// marks where he will return (31.0).
    fn in_assault_stack(&self, p: &Piece) -> bool {
        !(p.kind.is_vessel() || (p.kind == PieceKind::Commander && self.rommel_recalled))
    }

    /// A surviving HQ with a defence rating still owes a retreat (15.82)
    /// and prevents a victory (6.24). Its parenthesised rating counts here
    /// even if a combat unit masked it before losses (3.36 erratum, 15.17).
    pub(super) fn has_assault_defender(&self, data: &Data, hex: &HexId, side: Side) -> bool {
        self.pieces_at(hex).into_iter().filter(|p| p.side == side).any(|p| {
            self.is_combatant(p)
                || (p.kind == PieceKind::Hq
                    && p.toe > 0
                    && self.parts(data, p).iter().any(|part| {
                        part.points > 0 && part.per_point(Kind::Defence, true) > 0
                    }))
        })
    }

    /// The attackers of a hex the defender has left completely, dead or
    /// in retreat, each earn three reorganisation points (6.24).
    pub(crate) fn reward_victors(&mut self, victors: Vec<PieceId>) {
        for id in &victors {
            if let Some(p) = self.pieces.get_mut(id).filter(|p| p.hex().is_some()) {
                p.cohesion.victory();
            }
        }
    }

    /// Leaves a forced retreat pending for `side`.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn order_retreat(
        &mut self,
        side: Side,
        pieces: Vec<PieceId>,
        hexes: u32,
        from: Vec<HexId>,
        reason: RetreatReason,
        raw: u32,
        read: u32,
        overrun: bool,
        events: &mut Vec<Event>,
    ) {
        events.push(Event::RetreatOrdered {
            pieces: pieces.clone(),
            hexes,
            reason,
        });
        self.pending = Some(Pending::ForcedRetreat {
            side,
            pieces,
            hexes,
            from,
            reason,
            raw,
            read,
            overrun,
        });
    }

    /// Whether the enemy hex `e` was attacked this segment as 10.3x
    /// requires: close-assaulted, probed at a basic differential of −4
    /// or better, or barraged with actual points at least the non-gun
    /// battalion equivalents in it.
    fn held_off(&self, data: &Data, e: &HexId) -> bool {
        if let Some(a) = self.combat.assaults.get(e)
            && (!a.probe || a.basic >= -4)
        {
            return true;
        }
        // Battalion equivalents by the stacking chart: a brigade is two,
        // a company or a shell of a battalion nothing (10.34, 9.28).
        let equivalents: u32 = self
            .pieces
            .values()
            .filter(|p| p.hex() == Some(e) && self.is_combatant(p))
            .filter(|p| !self.is_gun_unit(data, p))
            .map(|p| self.own_points(data, p))
            .sum();
        self.combat.barraged.get(e).copied().unwrap_or(0) >= equivalents
    }

    /// Whether a phasing hex owes an attack (10.32): it holds a combat
    /// unit that is not a gun and not pinned.
    fn owes_attack(&self, data: &Data, h: &HexId, phasing: Side) -> bool {
        self.pieces.values().any(|p| {
            p.side == phasing
                && p.hex() == Some(h)
                && p.kind == PieceKind::Combat
                && p.toe > 0
                && !self.is_gun_unit(data, p)
                && !self.combat.pinned.contains(&p.id)
        })
    }

    /// The close assault step is over: the must-attack rule (10.3x).
    /// The first phasing stack under a declared enemy ZOC whose source
    /// was neither assaulted nor held off retreats three hexes; the
    /// retreat itself takes its CP and the 3 DP (R-118, `forced_retreat`).
    /// True when that retreat is now pending and the clock waits. Called
    /// again as each retreat resolves.
    pub(crate) fn end_close_assault(&mut self, data: &Data, events: &mut Vec<Event>) -> bool {
        let Some(phasing) = self.phasing() else {
            return false;
        };
        let hexes: BTreeSet<HexId> = self
            .pieces
            .values()
            .filter(|p| p.side == phasing)
            .filter_map(|p| p.hex().cloned())
            .collect();
        for h in hexes {
            if !self.owes_attack(data, &h, phasing) {
                continue;
            }
            let sources: Vec<HexId> = self
                .zoc_sources(data, &h, phasing)
                .into_iter()
                .filter(|e| !self.held_off(data, e))
                .collect();
            if sources.is_empty() {
                continue;
            }
            let pieces: Vec<PieceId> = self
                .pieces
                .values()
                .filter(|p| {
                    p.side == phasing && p.hex() == Some(&h) && self.in_assault_stack(p)
                })
                .map(|p| p.id.clone())
                .collect();
            // Terrain alone kept it from the enemy: one hex (15.34).
            let barred = sources.iter().all(|e| {
                self.pieces
                    .values()
                    .filter(|p| {
                        p.side == phasing
                            && p.hex() == Some(&h)
                            && p.kind == PieceKind::Combat
                            && p.toe > 0
                            && !self.is_gun_unit(data, p)
                            && !self.combat.pinned.contains(&p.id)
                    })
                    .all(|p| self.check_assault_hexside(data, p, &h, e).is_err())
            });
            self.order_retreat(
                phasing,
                pieces,
                if barred { 1 } else { 3 },
                sources,
                RetreatReason::MustAttack,
                0,
                0,
                false,
                events,
            );
            return true;
        }
        false
    }
}

#[cfg(test)]
mod tests {
    use super::super::segment::test_support::at_sollum;
    use super::*;
    use crate::movement::test_support::{hex, pid};
    use crate::order::{Allocation, Assignment, Order};
    use crate::piece::Location;
    use crate::reach::Purpose;

    fn graziani() -> Data {
        Data::load("grazianis-offensive").unwrap()
    }

    fn alloc(target: Option<&str>, points: u32) -> Allocation {
        Allocation {
            target: target.map(hex),
            points,
        }
    }

    fn assign(piece: &str, aa: Vec<Allocation>, ca: Vec<Allocation>) -> Assignment {
        Assignment {
            piece: pid(piece),
            anti_armour: aa,
            close_assault: ca,
        }
    }

    /// Steps 1–3 passed with nothing done; the Commonwealth to assign.
    fn assigning(data: &Data) -> GameState {
        let mut state = at_sollum(data);
        for (side, order) in [
            (Side::Cw, Order::GunPositions { forward: vec![] }),
            (Side::Axis, Order::GunPositions { forward: vec![] }),
            (Side::Cw, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Pass),
        ] {
            state.apply(data, side, order).unwrap();
        }
        assert_eq!(state.clock.segment, Some(Segment::ForceAssignment));
        state
    }

    /// 1 RTR (seven A9 cruisers) brought to C4021 beside 1 KRRC.
    fn with_tanks(data: &Data) -> GameState {
        let mut state = at_sollum(data);
        state
            .pieces
            .get_mut(&pid("unit:cw:1-rtr"))
            .unwrap()
            .location = Location::Hex(hex("C4021"));
        state
    }

    /// 4 RHA (18/25-pounders, vulnerability 5) in 1 KRRC's hex.
    fn rha_beside_krrc(data: &Data) -> (GameState, PieceId, PieceId) {
        let mut state = assigning(data);
        let krrc = pid("unit:cw:1-krrc");
        let rha = pid("unit:cw:4-rha");
        let at = state.pieces[&krrc].hex().unwrap().clone();
        state.pieces.get_mut(&rha).unwrap().location = Location::Hex(at);
        (state, krrc, rha)
    }

    #[test]
    fn f118_only_reserves_a_share_when_guns_are_exposed() {
        let data = graziani();
        let (mut state, krrc, rha) = rha_beside_krrc(&data);
        let gun = std::slice::from_ref(&rha);
        assert_eq!(state.ordinary_assault_loss(&data, gun, 5, true), 5);
        state.ruleset.set("F118", 2).unwrap();
        assert_eq!(state.ordinary_assault_loss(&data, gun, 5, false), 5);
        assert_eq!(state.ordinary_assault_loss(&data, gun, 5, true), 2);
        assert_eq!(state.ordinary_assault_loss(&data, &[krrc], 5, true), 5);
        state.combat.forward.insert(rha.clone());
        for (raw, ordinary) in [(0, 0), (1, 0), (4, 2), (5, 2)] {
            assert_eq!(state.ordinary_assault_loss(&data, gun, raw, false), ordinary);
        }
    }

    #[test]
    fn the_attackers_forward_guns_are_exposed_though_they_did_not_fight_15_84() {
        let data = graziani();
        let (mut state, krrc, rha) = rha_beside_krrc(&data);
        assert!(
            !state
                .exposed_guns(&data, Side::Cw, std::slice::from_ref(&krrc))
                .contains(&rha)
        );
        state.combat.forward.insert(rha.clone());
        assert!(state.exposed_guns(&data, Side::Cw, &[krrc]).contains(&rha));
    }

    #[test]
    fn artillery_vulnerability_halves_in_an_assault_and_is_two_after_anti_armour_fire_14_14() {
        let data = graziani();
        let (mut state, _, rha) = rha_beside_krrc(&data);
        let part = state.parts(&data, &state.pieces[&rha])[0].clone();
        let none = BTreeSet::new();
        assert_eq!(state.gun_vulnerability(&rha, &part, &none), 5);
        let joined = BTreeSet::from([rha.clone()]);
        assert_eq!(state.gun_vulnerability(&rha, &part, &joined), 3);
        state.combat.assignments.insert(
            Side::Cw,
            vec![assign(
                "unit:cw:4-rha",
                vec![alloc(Some("C4020"), 2)],
                vec![],
            )],
        );
        assert_eq!(state.gun_vulnerability(&rha, &part, &none), 2);
        assert_eq!(state.gun_vulnerability(&rha, &part, &joined), 2);
    }

    #[test]
    fn a_shell_battalion_counts_as_a_company_for_size_9_28() {
        let data = graziani();
        let mut state = assigning(&data);
        let krrc = pid("unit:cw:1-krrc");
        assert_eq!(
            state.largest(&data, [krrc.clone()].into_iter()),
            Some("battalion")
        );
        // 1 KRRC prints 6 TOE points: at 2 it is under half, a shell.
        state.pieces.get_mut(&krrc).unwrap().toe = 2;
        assert_eq!(state.largest(&data, [krrc].into_iter()), Some("company"));
    }

    #[test]
    fn a_battalion_under_a_whole_division_on_its_hex_counts_as_a_division_15_55() {
        let data = graziani();
        let mut state = assigning(&data);
        let division = state
            .pieces
            .values()
            .find(|p| {
                p.side == Side::Cw
                    && p.kind == PieceKind::Hq
                    && p.id.unit().and_then(|u| data.oa.unit(&u)?.echelon)
                        == Some(cna_data::oa::Echelon::Division)
                    && p.hex().is_some()
                    // Two of the chart's three brigades assigned, so all
                    // of them attached make it whole (R-141).
                    && state
                        .pieces
                        .values()
                        .filter(|q| q.parent == p.id.unit() && q.kind == PieceKind::Hq)
                        .count()
                        >= 2
            })
            .unwrap()
            .id
            .clone();
        let div_unit = division.unit().unwrap();
        let at = state.pieces[&division].hex().unwrap().clone();
        let brigades: Vec<PieceId> = state
            .pieces
            .values()
            .filter(|p| p.parent.as_ref() == Some(&div_unit) && p.kind == PieceKind::Hq)
            .map(|p| p.id.clone())
            .collect();
        assert!(!brigades.is_empty());
        let bde_unit = brigades[0].unit().unwrap();
        let battalion = state
            .pieces
            .values()
            .find(|p| {
                p.parent.as_ref() == Some(&bde_unit)
                    && p.kind == PieceKind::Combat
                    && p.equivalent == Some(Equivalent::Battalion)
            })
            .unwrap()
            .id
            .clone();
        // Set-up stacks HQs with their formations; detached, the
        // battalion is only itself.
        state.pieces.get_mut(&battalion).unwrap().attached_to = None;
        assert_eq!(
            state.largest(&data, [battalion.clone()].into_iter()),
            Some("battalion")
        );
        for b in &brigades {
            let p = state.pieces.get_mut(b).unwrap();
            p.location = Location::Hex(at.clone());
            p.attached_to = Some(div_unit.clone());
        }
        let p = state.pieces.get_mut(&battalion).unwrap();
        p.location = Location::Hex(at.clone());
        p.attached_to = Some(bde_unit.clone());
        assert!(!state.is_shell(&data, &division));
        assert_eq!(
            state.largest(&data, [battalion.clone()].into_iter()),
            Some("division")
        );
        // The size is that of what fights (note to 15.53): one battalion of
        // the division fights as itself, and at 2 of 6 points as a shell.
        let fights = |points| {
            let commits = [Commit {
                piece: battalion.clone(),
                hex: at.clone(),
                points,
            }];
            state.fighting_size(&data, &commits, std::slice::from_ref(&battalion))
        };
        assert_eq!(fights(state.pieces[&battalion].toe), Some("battalion"));
        assert_eq!(fights(1), Some("company"));
        assert_eq!(
            state.fighting_size(&data, &[], std::slice::from_ref(&battalion)),
            Some("division")
        );
        // Without its brigade HQs the division is a shell: a brigade (9.28)
        // of three stacking points (9.4).
        for b in &brigades {
            state.pieces.get_mut(b).unwrap().attached_to = None;
        }
        state.pieces.get_mut(&battalion).unwrap().attached_to = Some(div_unit);
        assert_eq!(
            state.largest(&data, [battalion].into_iter()),
            Some("brigade-3")
        );
    }

    #[test]
    fn return_fire_is_banned_across_the_hexside_the_assault_crosses() {
        // 14.34 bans anti-armour fire by either side across the hexside
        // the phasing points assault over. Both stacks move up to
        // C4121|C4220, a slope with no road or track, C4220 above: the
        // cruisers assault down it, so their own anti-armour fire is
        // refused and the anti-tank company at C4121 cannot fire back.
        let data = graziani();
        let mut state = with_tanks(&data);
        for p in state.pieces.values_mut() {
            match p.hex().cloned() {
                Some(h) if h == hex("C4020") => p.location = Location::Hex(hex("C4121")),
                Some(h) if h == hex("C4021") => p.location = Location::Hex(hex("C4220")),
                _ => {}
            }
        }
        for (side, order) in [
            (Side::Cw, Order::GunPositions { forward: vec![] }),
            (
                Side::Axis,
                Order::GunPositions {
                    forward: vec![pid("unit:it:1st-libyan-anti-tank-coy")],
                },
            ),
            (Side::Cw, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Pass),
        ] {
            state.apply(&data, side, order).unwrap();
        }
        let err = state
            .apply(
                &data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:cw:1-rtr",
                        vec![alloc(Some("C4121"), 7)],
                        vec![],
                    )],
                },
            )
            .unwrap_err();
        assert_eq!(err.case, "14.34");
        state
            .apply(
                &data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:cw:1-rtr",
                        vec![],
                        vec![alloc(Some("C4121"), 7)],
                    )],
                },
            )
            .unwrap();
        let events = state
            .apply(
                &data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:it:1st-libyan-anti-tank-coy",
                        vec![alloc(None, 2)],
                        vec![],
                    )],
                },
            )
            .unwrap();
        assert!(
            !events.iter().any(|e| matches!(e, Event::AntiArmour { .. })),
            "{events:?}"
        );
        assert_eq!(state.pieces[&pid("unit:cw:1-rtr")].toe, 7);
        assert_eq!(state.clock.segment, Some(Segment::CloseAssault));
    }

    fn c4020_ids(state: &GameState) -> Vec<PieceId> {
        state
            .pieces
            .values()
            .filter(|p| p.hex() == Some(&hex("C4020")))
            .map(|p| p.id.clone())
            .collect()
    }

    // R-122: a committed defender's held-back points count in the loss
    // base; a wholly withheld gun counts only in an overrun.
    #[test]
    fn held_back_points_of_a_committed_defender_count_in_the_loss_base_r122() {
        let data = graziani();
        let state = at_sollum(&data);
        let coy = pid("unit:it:1st-libyan-anti-tank-coy");
        let toe = state.pieces[&coy].toe;
        assert!(toe > 1, "{toe}");
        let in_hex = vec![coy.clone()];
        let commit = Commit {
            piece: coy.clone(),
            hex: state.pieces[&coy].hex().unwrap().clone(),
            points: 1,
        };
        let (shares, held) =
            state.defender_loss_shares(&data, std::slice::from_ref(&commit), &in_hex, false);
        assert_eq!(shares.len(), 1);
        assert_eq!((shares[0].points, held), (toe, toe - 1));
        let (shares, _) = state.defender_loss_shares(&data, &[], &in_hex, false);
        assert!(shares.is_empty(), "withheld whole: not in the base");
        let (shares, _) = state.defender_loss_shares(&data, &[], &in_hex, true);
        assert_eq!(shares[0].points, toe, "an overrun counts it");
    }

    fn find_assault(events: &[Event]) -> Option<Event> {
        events
            .iter()
            .find(|e| matches!(e, Event::Assault { .. }))
            .cloned()
    }

    /// The KRRC and RTR sent at the Libyan anti-tank company at C4020, on
    /// `seed`'s dice, with captured equipment on or off.
    fn at_the_anti_tank_coy(data: &Data, seed: u64, captured: bool) -> GameState {
        let mut state = with_tanks(data);
        state.modules.captured_equipment = captured;
        state.rng = crate::rng::GameRng::new(seed);
        let c4020 = Some("C4020");
        for (side, order) in [
            (Side::Cw, Order::GunPositions { forward: vec![] }),
            (
                Side::Axis,
                Order::GunPositions {
                    forward: vec![pid("unit:it:1st-libyan-anti-tank-coy")],
                },
            ),
            (Side::Cw, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Pass),
            (
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![
                        assign("unit:cw:1-krrc", vec![], vec![alloc(c4020, 6)]),
                        assign("unit:cw:1-rtr", vec![], vec![alloc(c4020, 7)]),
                    ],
                },
            ),
        ] {
            state.apply(data, side, order).unwrap();
        }
        state
            .apply(
                data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:it:1st-libyan-anti-tank-coy",
                        vec![alloc(None, 2)],
                        vec![],
                    )],
                },
            )
            .unwrap();
        state
    }

    fn assault_the_anti_tank_coy(data: &Data, seed: u64, captured: bool) -> Vec<Event> {
        at_the_anti_tank_coy(data, seed, captured)
            .apply(
                data,
                Side::Cw,
                Order::Assault {
                    target: hex("C4020"),
                },
            )
            .unwrap()
    }

    #[test]
    fn the_loser_picks_its_losses_once_the_dice_are_read_15_83() {
        use crate::combat::choice::Take;
        let data = graziani();
        let order = Order::Assault { target: hex("C4020") };
        let mut picked = 0;
        for seed in 0..40 {
            let mut plain = at_the_anti_tank_coy(&data, seed, false);
            let mut asked = plain.clone();
            asked.modules.loss_choices = true;
            let usual = plain.apply(&data, Side::Cw, order.clone()).unwrap();
            let before = asked.clone();
            let mut events = asked.apply(&data, Side::Cw, order.clone()).unwrap();
            while let Some(Pending::Losses { ask, .. }) = asked.pending.clone() {
                assert_eq!(events, [Event::LossesDue { side: ask.side, points: ask.needed }]);
                assert_eq!((&asked.pieces, &asked.rng), (&before.pieces, &before.rng));
                let aliases = crate::view::Aliases::new([1; 32]);
                let see = |side| crate::view::view_for(&asked, &data, &aliases, Some(side), false).unwrap()["pending"]["losses"].clone();
                assert!(see(ask.side)["ask"]["options"].is_array() && see(ask.side).get("held").is_none());
                assert!(see(ask.side.other())["ask"].get("options").is_none());
                let saved = GameState::from_json(&asked.to_json().unwrap(), &data).unwrap();
                assert_eq!(saved.pending, asked.pending);
                if ask.side == Side::Cw
                    && let Some(o) = ask.options.iter().find(|o| o.piece == pid("unit:cw:1-krrc") && o.points * o.rate >= ask.needed)
                {
                    let mut own = asked.clone();
                    let toe = |s: &GameState, id: &str| s.pieces[&pid(id)].toe;
                    let was = (toe(&own, "unit:cw:1-krrc"), toe(&own, "unit:cw:1-rtr"));
                    let points = ask.needed.div_ceil(o.rate);
                    let few = vec![Take { points: points - 1, ..o.clone() }];
                    assert_eq!(own.apply(&data, Side::Cw, Order::TakeLosses { losses: few }).unwrap_err().case, "15.83");
                    let wrong = own.apply(&data, Side::Cw, order.clone()).unwrap_err();
                    assert_eq!(wrong.case, "15.83");
                    let got = own.apply(&data, Side::Cw, Order::TakeLosses { losses: vec![Take { points, ..o.clone() }] }).unwrap();
                    if own.pending.is_none() {
                        assert_eq!((toe(&own, "unit:cw:1-krrc"), toe(&own, "unit:cw:1-rtr")), (was.0 - points, was.1));
                        let dice = |events: &[Event]| match find_assault(events) {
                            Some(Event::Assault { attacker, defender, .. }) => (attacker.reading, defender.reading),
                            _ => unreachable!(),
                        };
                        assert_eq!(dice(&got), dice(&usual));
                        picked += 1;
                    }
                }
                events = asked.apply(&data, ask.side, Order::Pass).unwrap();
            }
            assert_eq!(events, usual, "a pass takes the engine's pick");
            asked.log.clone_from(&plain.log);
            asked.modules = plain.modules;
            assert!(asked == plain, "seed {seed}");
        }
        assert!(picked > 0);
    }

    #[test]
    fn the_captured_share_of_lost_tanks_is_the_captor_s_replacements_r152() {
        let data = graziani();
        let taken = |events: &[Event], side: Side| -> Option<u32> {
            events.iter().find_map(|e| match e {
                Event::Prisoners { side: s, points } if *s == side => Some(*points),
                _ => None,
            })
        };
        let mut seen = false;
        for seed in 0..20 {
            let on = assault_the_anti_tank_coy(&data, seed, true);
            let off = assault_the_anti_tank_coy(&data, seed, false);
            assert!(
                !off.iter()
                    .any(|e| matches!(e, Event::EquipmentCaptured { .. }))
            );
            for side in [Side::Cw, Side::Axis] {
                let Some(prisoners) = taken(&on, side) else {
                    continue;
                };
                let kit: u32 = on
                    .iter()
                    .filter_map(|e| match e {
                        Event::EquipmentCaptured {
                            side: captor,
                            points,
                            ..
                        } if *captor == side.other() => Some(*points),
                        _ => None,
                    })
                    .sum();
                // Off, the same dice made every captured point a prisoner;
                // on, the RTR's tanks go to the Axis as tanks (one point
                // either way for rounding each class up).
                let all = taken(&off, side).unwrap();
                assert!(
                    prisoners + kit >= all && prisoners + kit <= all + 1,
                    "seed {seed}, {side}: {prisoners} + {kit} vs {all}"
                );
                seen |= kit > 0;
            }
        }
        assert!(seen, "no seed captured equipment");
    }

    #[test]
    fn anti_armour_then_a_full_assault_on_the_crt() {
        let data = graziani();
        let mut state = with_tanks(&data);
        let c4020 = Some("C4020");
        // Steps 1–3: nothing.
        for (side, order) in [
            (Side::Cw, Order::GunPositions { forward: vec![] }),
            (
                Side::Axis,
                Order::GunPositions {
                    forward: vec![pid("unit:it:1st-libyan-anti-tank-coy")],
                },
            ),
            (Side::Cw, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Pass),
        ] {
            state.apply(&data, side, order).unwrap();
        }
        state
            .apply(
                &data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![
                        assign("unit:cw:1-krrc", vec![], vec![alloc(c4020, 6)]),
                        assign("unit:cw:1-rtr", vec![], vec![alloc(c4020, 7)]),
                    ],
                },
            )
            .unwrap();
        let events = state
            .apply(
                &data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:it:1st-libyan-anti-tank-coy",
                        vec![alloc(None, 2)],
                        vec![],
                    )],
                },
            )
            .unwrap();
        // Step 5: the anti-tank company fires at the assaulting cruisers
        // (8 raw → 1 actual), unshifted (R-015).
        let aa = events
            .iter()
            .find(|e| matches!(e, Event::AntiArmour { .. }))
            .cloned()
            .expect("non-phasing anti-armour fire");
        let Event::AntiArmour {
            side,
            target,
            points,
            shift: aa_shift,
            reading,
            damage,
        } = aa
        else {
            unreachable!()
        };
        assert_eq!(
            (side, target, points, aa_shift),
            (Side::Axis, hex("C4020"), 1, 0)
        );
        assert_eq!(damage, damage_for(&data.anti_armour, 1, 0, false, reading));
        let rtr = pid("unit:cw:1-rtr");
        assert_eq!(state.pieces[&rtr].toe, 7 - damage.min(7));
        assert_eq!(state.clock.segment, Some(Segment::CloseAssault));
        assert_eq!(state.to_act(), Some(Side::Cw));
        // Step 6: the one assault assigned.
        let err = state
            .apply(
                &data,
                Side::Cw,
                Order::Assault {
                    target: hex("C4121"),
                },
            )
            .unwrap_err();
        assert_eq!(err.case, "15.2x");
        let rtr_toe = state.pieces[&rtr].toe;
        let events = state
            .apply(
                &data,
                Side::Cw,
                Order::Assault {
                    target: hex("C4020"),
                },
            )
            .unwrap();
        let Some(Event::Assault {
            target,
            attackers,
            probe,
            attacker_raw,
            defender_raw,
            basic,
            shifts,
            column,
            attacker,
            defender,
        }) = find_assault(&events)
        else {
            panic!("no assault event in {events:?}");
        };
        assert_eq!(target, hex("C4020"));
        assert_eq!(attackers, vec![pid("unit:cw:1-krrc"), rtr.clone()]);
        assert!(!probe);
        // KRRC 6 × 1 plus the surviving cruisers × 3; every Libyan
        // battalion defends in full at 1 a point; the guns and HQs,
        // unassigned, are withheld.
        assert_eq!(attacker_raw, 6 + 3 * rtr_toe);
        assert_eq!(defender_raw, 30);
        let a_act = cna_rules::strength::actual(attacker_raw) as i32 - i32::from(rtr_toe > 6);
        assert_eq!(basic, a_act - 3);
        assert_eq!(
            column,
            shift(
                &data.close_assault,
                column_for(&data.close_assault, basic),
                shifts
            )
        );
        assert_eq!(
            attacker.pct,
            resolve_side(
                &data.close_assault,
                CrtSide::Attacker,
                &column,
                attacker.reading
            )
            .pct
        );
        assert_eq!(
            defender.pct,
            resolve_side(
                &data.close_assault,
                CrtSide::Defender,
                &column,
                defender.reading
            )
            .pct
        );
        assert_eq!(
            attacker.raw_lost,
            (attacker.pct as u32 * attacker_raw).div_ceil(100)
        );
        assert_eq!(
            state.combat.assaults[&hex("C4020")],
            AssaultRecord {
                probe: false,
                basic,
                column: column.clone(),
            }
        );
        // Pinned to seed 3 so the fixture stays honest.
        assert_eq!((attacker.reading, defender.reading), (43, 36));
        // The Libyan battalions defend under their whole division on its
        // hex, against battalions: four columns their way (15.53, 15.55).
        // Adjusted -3 under this seed: no refund, no retreat. CP: the
        // attacking hex 5; the defended hex 3 (the bad-attack refund has
        // its own test below).
        assert_eq!(basic + shifts, -3);
        assert_eq!(defender.retreat, 0);
        assert_eq!(state.pending, None);
        for id in ["unit:cw:1-krrc", "unit:cw:1-rtr", "unit:cw:7-med"] {
            assert_eq!(state.pieces[&pid(id)].cp_spent, Cp::whole(5), "{id}");
        }
        assert_eq!(
            state.pieces[&pid("unit:it:viii-libyan-bn")].cp_spent,
            Cp::whole(3)
        );
        // Once per segment.
        let err = state
            .apply(
                &data,
                Side::Cw,
                Order::Assault {
                    target: hex("C4020"),
                },
            )
            .unwrap_err();
        assert_eq!(err.case, "15.21");
        state.apply(&data, Side::Cw, Order::Pass).unwrap();
        assert_eq!(state.clock.segment, Some(Segment::ReserveRelease));
    }

    /// 1 RTR attacks VIII Libyan Battalion beside its division HQ. The
    /// battalion's plain rating masks the HQ's parenthesised one (15.17).
    fn libyan_rearguard(data: &Data, toe: u32) -> GameState {
        let mut state = assigning(data);
        let hq = pid("unit:it:1st-libyan-infantry-hq");
        let bn = pid("unit:it:viii-libyan-bn");
        for id in c4020_ids(&state) {
            if id != hq && id != bn {
                state.put(&id, Location::Hex(hex("C4220")));
            }
        }
        state.put(&pid("unit:cw:1-rtr"), Location::Hex(hex("C3921")));
        state.pieces.get_mut(&bn).unwrap().toe = toe;
        assert_eq!(state.raw_of(data, &state.pieces[&hq], Kind::Defence), 0);
        for (side, assignment) in [
            (Side::Cw, assign("unit:cw:1-rtr", vec![], vec![alloc(Some("C4020"), 7)])),
            (Side::Axis, assign(bn.as_str(), vec![], vec![alloc(None, toe)])),
        ] {
            let order = Order::AssignForces { assignments: vec![assignment] };
            state.apply(data, side, order).unwrap();
        }
        state.rng = crate::rng::GameRng::new(6);
        state
    }

    #[test]
    fn a_defending_hq_left_after_losses_owes_the_retreat_15_82() {
        let data = graziani();
        let mut state = libyan_rearguard(&data, 1);
        let hq = pid("unit:it:1st-libyan-infantry-hq");
        let rtr = pid("unit:cw:1-rtr");
        let target = hex("C4020");
        let order = Order::Assault { target: target.clone() };
        let events = state.apply(&data, Side::Cw, order).unwrap();
        let Some(Event::Assault { column, defender_raw, defender, .. }) = find_assault(&events) else {
            panic!("no assault in {events:?}");
        };
        assert_eq!((column.as_str(), defender_raw, defender.reading), ("+11", 1, 34));
        assert_eq!((defender.pct, defender.raw_lost, defender.toe_lost), (20, 1, 1));
        assert_eq!((defender.retreat, defender.captured), (1, false));
        assert_eq!(c4020_ids(&state), vec![hq.clone()]);
        assert!(state.raw_of(&data, &state.pieces[&hq], Kind::Defence) > 0);
        assert!(!state.friendly_combat_in(&target, Side::Axis, &[]));
        assert!(events.contains(&Event::RetreatOrdered {
            pieces: vec![hq.clone()],
            hexes: 1,
            reason: RetreatReason::AssaultResult,
        }));
        assert_eq!(state.pieces[&rtr].cohesion.level, 0);

        // R-012: 30% and 20% of one both round up to one. The HQ stands.
        let mut stands = state.clone();
        let events = stands.apply(&data, Side::Axis, Order::Pass).unwrap();
        assert!(events.contains(&Event::RetreatBoughtOut { pieces: vec![hq.clone()], short: 1 }));
        assert_eq!(stands.pieces[&hq].hex(), Some(&target));
        assert_eq!(stands.pieces[&rtr].cohesion.level, 0);
        assert_eq!(stands.pending, None);

        let retreat = Order::Retreat { pieces: vec![], path: vec![hex("C4019")] };
        state.apply(&data, Side::Axis, retreat).unwrap();
        assert_eq!(state.pieces[&hq].hex(), Some(&hex("C4019")));
        assert_eq!(state.pieces[&rtr].hex(), Some(&hex("C3921")));
        assert_eq!(state.pieces[&rtr].cohesion.level, 3);
        assert_eq!(state.pending, None);
    }

    #[test]
    fn a_defending_hq_standing_after_a_split_retreat_denies_victory_6_24() {
        let data = graziani();
        let mut state = libyan_rearguard(&data, 2);
        let rtr = pid("unit:cw:1-rtr");
        let hq = pid("unit:it:1st-libyan-infantry-hq");
        let order = Order::Assault { target: hex("C4020") };
        state.apply(&data, Side::Cw, order).unwrap();
        let retreat = Order::Retreat {
            pieces: vec![pid("unit:it:viii-libyan-bn")],
            path: vec![hex("C4019")],
        };
        state.apply(&data, Side::Axis, retreat).unwrap();
        assert_eq!(state.pieces[&rtr].cohesion.level, 0);
        assert_eq!(c4020_ids(&state), vec![hq]);
        state.apply(&data, Side::Axis, Order::Pass).unwrap();
        assert_eq!(state.pieces[&rtr].cohesion.level, 0);
        assert_eq!(state.pending, None);
    }

    #[test]
    fn an_hq_without_strength_does_not_hold_the_assaulted_hex_3_34() {
        let data = graziani();
        let mut state = libyan_rearguard(&data, 1);
        let hq = pid("unit:it:1st-libyan-infantry-hq");
        state.take_loss(&hq, 1, &mut Vec::new());
        let order = Order::Assault { target: hex("C4020") };
        let events = state.apply(&data, Side::Cw, order).unwrap();
        assert!(matches!(find_assault(&events), Some(Event::Assault { defender, .. }) if defender.retreat == 1));
        assert_eq!(state.pieces[&hq].toe, 0);
        assert_eq!(state.pieces[&pid("unit:cw:1-rtr")].cohesion.level, 3);
        assert_eq!(state.pending, None);
    }

    /// Borrow the actual commander from Crusader for the September fixture.
    fn rommel_with_the_rearguard(data: &Data, toe: u32, seed: u64) -> GameState {
        let mut state = libyan_rearguard(data, toe);
        let crusader = Data::load("operation-crusader").unwrap();
        let rommel = pid("unit:de:rommel");
        let mut piece = GameState::new(&crusader, 7).unwrap().pieces.remove(&rommel).unwrap();
        piece.location = Location::Hex(hex("C4020"));
        state.pieces.insert(rommel, piece);
        state.rng = crate::rng::GameRng::new(seed);
        state
    }

    #[test]
    fn rommel_escapes_separately_when_the_defending_hq_stands_or_leaves_r140() {
        let data = graziani();
        let mut state = rommel_with_the_rearguard(&data, 1, 13);
        let hq = pid("unit:it:1st-libyan-infantry-hq");
        let rommel = pid("unit:de:rommel");
        let tank = pid("unit:cw:1-rtr");
        let order = Order::Assault { target: hex("C4020") };
        let events = state.apply(&data, Side::Cw, order).unwrap();
        assert!(events.contains(&Event::RetreatOrdered {
            pieces: vec![hq.clone()],
            hexes: 1,
            reason: RetreatReason::AssaultResult,
        }));
        let leave = || Order::Retreat { pieces: vec![], path: vec![hex("C4019")] };
        for (answer, end, rp) in [(Order::Pass, "C4020", 0), (leave(), "C4019", 3)] {
            let mut branch = state.clone();
            let events = branch.apply(&data, Side::Axis, answer).unwrap();
            assert_eq!(branch.pieces[&hq].hex(), Some(&hex(end)));
            assert_eq!(branch.pieces[&tank].cohesion.level, rp);
            assert!(events.contains(&Event::RetreatOrdered {
                pieces: vec![rommel.clone()],
                hexes: 1,
                reason: RetreatReason::RommelAlone,
            }));
            assert_eq!(branch.to_act(), Some(Side::Axis));
            branch.apply(&data, Side::Axis, leave()).unwrap();
            assert_eq!(branch.pieces[&rommel].hex(), Some(&hex("C4019")));
            assert_eq!(branch.pieces[&tank].cohesion.level, rp);
            assert_eq!(branch.pending, None);
        }
    }

    #[test]
    fn rommel_waits_for_the_last_part_of_the_defending_hq_retreat_r140() {
        let data = graziani();
        let mut state = rommel_with_the_rearguard(&data, 1, 13);
        // A regimental HQ which has lost its gun (3.34) goes with the
        // division HQ but neither adds strength nor escorts Rommel.
        let regt = pid("unit:it:1st-libyan-regt-hq");
        state.put(&regt, Location::Hex(hex("C4020")));
        state.take_loss(&regt, 1, &mut Vec::new());
        let order = Order::Assault { target: hex("C4020") };
        state.apply(&data, Side::Cw, order).unwrap();
        let first = Order::Retreat {
            pieces: vec![pid("unit:it:1st-libyan-infantry-hq")],
            path: vec![hex("C4019")],
        };
        let events = state.apply(&data, Side::Axis, first).unwrap();
        assert!(!events.iter().any(|e| matches!(e, Event::RetreatOrdered { .. })));
        let tank = pid("unit:cw:1-rtr");
        assert_eq!(state.pieces[&tank].cohesion.level, 0);
        let events = state.apply(&data, Side::Axis, Order::Pass).unwrap();
        assert_eq!(state.pieces[&tank].cohesion.level, 3);
        assert!(events.contains(&Event::RetreatOrdered {
            pieces: vec![pid("unit:de:rommel")],
            hexes: 1,
            reason: RetreatReason::RommelAlone,
        }));
    }

    #[test]
    fn rommel_escapes_even_on_a_zero_retreat_with_a_defending_hq_r140() {
        let data = graziani();
        let mut state = rommel_with_the_rearguard(&data, 1, 28);
        let order = Order::Assault { target: hex("C4020") };
        let events = state.apply(&data, Side::Cw, order).unwrap();
        assert!(matches!(find_assault(&events), Some(Event::Assault { defender, .. })
            if (defender.reading, defender.retreat, defender.toe_lost) == (11, 0, 1)));
        assert_eq!(state.pieces[&pid("unit:cw:1-rtr")].cohesion.level, 0);
        assert_eq!(state.pieces[&pid("unit:it:1st-libyan-infantry-hq")].hex(), Some(&hex("C4020")));
        assert_eq!(state.pending, Some(Pending::ForcedRetreat {
            side: Side::Axis,
            pieces: vec![pid("unit:de:rommel")],
            hexes: 1,
            from: vec![hex("C3921")],
            reason: RetreatReason::RommelAlone,
            raw: 0,
            read: 0,
            overrun: false,
        }));
    }

    #[test]
    fn rommel_only_joins_a_surviving_combat_escort_when_present_r138() {
        let data = graziani();
        let rommel = pid("unit:de:rommel");
        let base = rommel_with_the_rearguard(&data, 2, 13);
        for recalled in [false, true] {
            let mut state = base.clone();
            state.rommel_recalled = recalled;
            if recalled {
                state.rng = crate::rng::GameRng::new(6);
            }
            let order = Order::Assault { target: hex("C4020") };
            state.apply(&data, Side::Cw, order).unwrap();
            let Some(Pending::ForcedRetreat { pieces, reason, .. }) = &state.pending else {
                panic!("the survivors owe a retreat");
            };
            assert_eq!(*reason, RetreatReason::AssaultResult);
            assert!(pieces.contains(&pid("unit:it:viii-libyan-bn")));
            assert_eq!(pieces.contains(&rommel), !recalled);
            let leave = Order::Retreat { pieces: vec![], path: vec![hex("C4019")] };
            state.apply(&data, Side::Axis, leave).unwrap();
            let end = if recalled { "C4020" } else { "C4019" };
            assert_eq!(state.pieces[&rommel].hex(), Some(&hex(end)));
            assert_eq!(state.pending, None);
        }
    }

    #[test]
    fn a_defender_who_commits_nothing_retreats_three_or_pays() {
        let data = graziani();
        let mut state = assigning(&data);
        state
            .apply(
                &data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:cw:1-krrc",
                        vec![],
                        vec![alloc(Some("C4020"), 6)],
                    )],
                },
            )
            .unwrap();
        // The Axis withholds everything: the infantry would defend
        // regardless, so pin it all to make the hex commit nothing.
        for id in c4020_ids(&state) {
            state.combat.pinned.insert(id);
        }
        state
            .apply(
                &data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![],
                },
            )
            .unwrap();
        assert_eq!(state.clock.segment, Some(Segment::CloseAssault));
        // Unpin the guns: the hex then has fighters who commit nothing
        // (an all-pinned hex would instead defend at zero, +2).
        let guns: Vec<PieceId> = c4020_ids(&state)
            .into_iter()
            .filter(|id| state.class_of(&data, &state.pieces[id]) == Class::Gun)
            .collect();
        for id in &guns {
            state.combat.pinned.remove(id);
        }
        let events = state
            .apply(
                &data,
                Side::Cw,
                Order::Assault {
                    target: hex("C4020"),
                },
            )
            .unwrap();
        assert!(find_assault(&events).is_none());
        let all = c4020_ids(&state);
        assert_eq!(
            state.pending,
            Some(Pending::ForcedRetreat {
                side: Side::Axis,
                pieces: all.clone(),
                hexes: 3,
                from: vec![hex("C4021")],
                reason: RetreatReason::Withheld,
                raw: 40,
                read: 0,
                overrun: false,
            })
        );
        for id in &all {
            assert_eq!(state.pieces[id].cohesion.level, -3, "{id}");
        }
        assert_eq!(state.pieces[&all[0]].cp_spent, Cp::whole(3));
        // The attacker still pays for an assault.
        assert_eq!(state.pieces[&pid("unit:cw:1-krrc")].cp_spent, Cp::whole(5));
        // One hex moved of three: two short, 20 % of 40 raw = 8 raw of
        // defence (eight TOE points at 1 a point), the R-012 buy-out.
        let away = data
            .map
            .neighbours(&hex("C4020"))
            .into_iter()
            .find(|n| {
                !data.map.adjacent(n, &hex("C4021"))
                    && !state.pieces.values().any(|p| p.hex() == Some(n))
            })
            .unwrap();
        let before: u32 = all.iter().map(|id| state.pieces[id].toe).sum();
        let krrc = pid("unit:cw:1-krrc");
        let level = state.pieces[&krrc].cohesion.level;
        // Standing in the hex earns the attacker nothing (6.24).
        let mut stands = state.clone();
        stands.apply(&data, Side::Axis, Order::Pass).unwrap();
        assert_eq!(stands.pieces[&krrc].cohesion.level, level);
        let events = state
            .apply(
                &data,
                Side::Axis,
                Order::Retreat {
                    pieces: vec![],
                    path: vec![away.clone()],
                },
            )
            .unwrap();
        assert!(events.contains(&Event::RetreatBoughtOut {
            pieces: all.clone(),
            short: 2,
        }));
        let after: u32 = all.iter().map(|id| state.pieces[id].toe).sum();
        assert_eq!(before - after, 8);
        // Leaving it does, whatever the retreat is short.
        assert_eq!(state.pieces[&krrc].cohesion.level, level + 3);
        assert!(
            all.iter()
                .filter(|id| state.pieces[*id].toe > 0)
                .all(|id| state.pieces[id].hex() == Some(&away))
        );
        assert_eq!(state.pending, None);
        // The step is still the Commonwealth's to end.
        state.apply(&data, Side::Cw, Order::Pass).unwrap();
        assert_eq!(state.clock.segment, Some(Segment::ReserveRelease));
    }

    const WRECK: &str = "unit:it:the-san-giorgio";

    /// Puts the *San Giorgio* in `at` with the fleet on.
    fn wreck_in(data: &Data, state: &mut GameState, at: &str) {
        state.modules.fleet = true;
        state.place_blockship(data).unwrap();
        state.pieces.get_mut(&pid(WRECK)).unwrap().location = Location::Hex(hex(at));
    }

    #[test]
    fn the_wreck_stays_when_its_hex_retreats_after_an_assault_r151() {
        let data = graziani();
        let mut state = assigning(&data);
        wreck_in(&data, &mut state, "C4020");
        state
            .apply(
                &data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:cw:1-krrc",
                        vec![],
                        vec![alloc(Some("C4020"), 6)],
                    )],
                },
            )
            .unwrap();
        for id in c4020_ids(&state) {
            state.combat.pinned.insert(id);
        }
        state
            .apply(
                &data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![],
                },
            )
            .unwrap();
        let guns: Vec<PieceId> = c4020_ids(&state)
            .into_iter()
            .filter(|id| state.class_of(&data, &state.pieces[id]) == Class::Gun)
            .collect();
        for id in &guns {
            state.combat.pinned.remove(id);
        }
        state
            .apply(
                &data,
                Side::Cw,
                Order::Assault {
                    target: hex("C4020"),
                },
            )
            .unwrap();
        let Some(Pending::ForcedRetreat { side, pieces, .. }) = state.pending.clone() else {
            panic!("a forced retreat: {:?}", state.pending);
        };
        assert_eq!(side, Side::Axis);
        assert!(!pieces.is_empty());
        assert!(!pieces.contains(&pid(WRECK)), "{pieces:?}");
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
                Order::Retreat {
                    pieces: vec![],
                    path: vec![away.clone()],
                },
            )
            .unwrap();
        assert!(
            pieces
                .iter()
                .filter(|id| state.pieces[*id].toe > 0)
                .all(|id| state.pieces[id].hex() == Some(&away))
        );
        assert_eq!(
            state.pieces[&pid(WRECK)].location,
            Location::Hex(hex("C4020"))
        );
    }

    #[test]
    fn the_wreck_stays_when_its_hex_must_retreat_for_attacking_nothing_10_36_r151() {
        // 10.36 binds the phasing side, and the wreck is Axis: it is put
        // on the Commonwealth's side here only to sit in the stack that
        // must retreat. The whole-hex list skips it by kind, not side.
        let data = graziani();
        let (mut state, before) = under_a_declared_zoc(&data);
        wreck_in(&data, &mut state, "C4021");
        state.pieces.get_mut(&pid(WRECK)).unwrap().side = Side::Cw;
        assign_nothing(&data, &mut state);
        let Some(Pending::ForcedRetreat { pieces, reason, .. }) = state.pending.clone() else {
            panic!("a forced retreat: {:?}", state.pending);
        };
        assert_eq!(reason, RetreatReason::MustAttack);
        assert_eq!(pieces, before, "the wreck is not in the retreat");
        let path = way_out(&data, &state, &before);
        let at = path.last().unwrap().clone();
        state
            .apply(&data, Side::Cw, Order::Retreat { path, pieces: vec![] })
            .unwrap();
        assert!(before.iter().all(|id| state.pieces[id].hex() == Some(&at)));
        assert_eq!(
            state.pieces[&pid(WRECK)].location,
            Location::Hex(hex("C4021"))
        );
    }

    /// 1 KRRC assaults C4020, whose units are all pinned.
    fn assault_on_the_pinned(data: &Data) -> GameState {
        let mut state = assigning(data);
        state
            .apply(
                data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:cw:1-krrc",
                        vec![],
                        vec![alloc(Some("C4020"), 6)],
                    )],
                },
            )
            .unwrap();
        for id in c4020_ids(&state) {
            state.combat.pinned.insert(id);
        }
        state
            .apply(
                data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![],
                },
            )
            .unwrap();
        state
    }

    fn set_mood(state: &mut GameState, ids: &[PieceId], morale: i32, level: i32) {
        for id in ids {
            let p = state.pieces.get_mut(id).unwrap();
            p.morale = Some(morale);
            p.cohesion.level = level;
        }
    }

    #[test]
    fn a_side_whose_morale_breaks_surrenders_at_once_17_25() {
        let data = graziani();
        let base = assault_on_the_pinned(&data);
        let krrc = pid("unit:cw:1-krrc");
        let theirs = c4020_ids(&base);
        let play = |ours: i32, level: i32, seed: u64| {
            let mut state = base.clone();
            set_mood(&mut state, std::slice::from_ref(&krrc), 0, ours);
            set_mood(&mut state, &theirs, 0, level);
            state.rng = crate::rng::GameRng::new(seed);
            let events = state
                .apply(
                    &data,
                    Side::Cw,
                    Order::Assault {
                        target: hex("C4020"),
                    },
                )
                .unwrap();
            (state, events)
        };
        let gave_up = |events: &[Event]| {
            events.iter().find_map(|e| match e {
                Event::Surrendered { pieces } => Some(pieces.clone()),
                _ => None,
            })
        };
        // A steady side against a broken one: the hex is taken.
        let taken = (0..20)
            .map(|seed| play(0, -16, seed))
            .filter(|(_, e)| gave_up(e).is_some())
            .collect::<Vec<_>>();
        assert!(!taken.is_empty());
        for (state, events) in &taken {
            assert!(find_assault(events).is_none());
            assert!(!gave_up(events).unwrap().contains(&krrc));
            assert!(theirs.iter().all(|id| state.pieces[id].hex().is_none()));
            assert_eq!(state.pieces[&krrc].cohesion.level, 3);
        }
        // The other way round the attacker is the one to go.
        let lost = (0..20)
            .map(|seed| play(-16, 0, seed))
            .filter(|(_, e)| gave_up(e).is_some())
            .collect::<Vec<_>>();
        assert!(!lost.is_empty());
        for (state, events) in &lost {
            assert!(find_assault(events).is_none());
            assert_eq!(gave_up(events).unwrap(), vec![krrc.clone()]);
            assert!(state.prisoners[&Side::Axis][&hex("C4020")] > 0);
        }
        // The CP of the fight come first (6.22): spent out, the attacker
        // rolls its morale at the level those points leave it at.
        let mut spent = base.clone();
        set_mood(&mut spent, std::slice::from_ref(&krrc), 0, 0);
        let cpa = spent.cpa(&spent.pieces[&krrc]).unwrap();
        spent.pieces.get_mut(&krrc).unwrap().cp_spent = Cp::whole(cpa);
        let order = Order::Assault { target: hex("C4020") };
        let events = spent.apply(&data, Side::Cw, order).unwrap();
        let at = |f: &dyn Fn(&Event) -> bool| events.iter().position(f).unwrap();
        assert!(
            at(&|e| matches!(e, Event::CombatCp { piece, .. } if *piece == krrc))
                < at(&|e| matches!(e, Event::DieRolled { purpose, .. } if purpose.contains("morale")))
        );
        // Both at once: no assault, and all are engaged.
        let both = (0..40)
            .map(|seed| play(-16, -16, seed))
            .find(|(_, e)| gave_up(e).is_none() && find_assault(e).is_none())
            .expect("both sides break");
        assert!(both.0.pieces[&krrc].engaged);
        assert!(theirs.iter().any(|id| both.0.pieces[id].engaged));
    }

    #[test]
    fn parenthesised_defenders_are_swept_by_three_times_their_points_15_18() {
        let data = graziani();
        let mut base = assigning(&data);
        let krrc = pid("unit:cw:1-krrc");
        // Alone in C4020: an Italian unit with a parenthesised rating.
        for id in c4020_ids(&base) {
            base.pieces.get_mut(&id).unwrap().location = Location::Eliminated;
        }
        let soft = base
            .pieces
            .values()
            .find(|p| {
                let parts = base.parts(&data, p);
                p.side == Side::Axis
                    && p.kind == PieceKind::Combat
                    && p.toe > 0
                    && p.hex().is_some()
                    && parts.iter().all(|part| !part.plain(Kind::Defence))
                    && parts.iter().any(|part| part.per_point(Kind::Defence, true) > 0)
            })
            .expect("a unit with a parenthesised rating")
            .id
            .clone();
        base.stand_alone(&soft);
        let p = base.pieces.get_mut(&soft).unwrap();
        p.location = Location::Hex(hex("C4020"));
        p.cohesion.level = 0;
        let points = p.toe;
        base.apply(
            &data,
            Side::Cw,
            Order::AssignForces {
                assignments: vec![assign(
                    "unit:cw:1-krrc",
                    vec![],
                    vec![alloc(Some("C4020"), 6)],
                )],
            },
        )
        .unwrap();
        base.apply(
            &data,
            Side::Axis,
            Order::AssignForces {
                assignments: vec![assign(
                    soft.as_str(),
                    vec![],
                    vec![alloc(None, points)],
                )],
            },
        )
        .unwrap();
        let mut taken = 0;
        for seed in 0..30 {
            let mut state = base.clone();
            state.rng = crate::rng::GameRng::new(seed);
            let events = state
                .apply(
                    &data,
                    Side::Cw,
                    Order::Assault {
                        target: hex("C4020"),
                    },
                )
                .unwrap();
            let Some(Event::Assault {
                attacker,
                defender,
                attacker_raw,
                defender_raw,
                ..
            }) = find_assault(&events)
            else {
                continue;
            };
            assert!(attacker_raw >= 3 * defender_raw, "{attacker_raw} {defender_raw}");
            if attacker.pct <= 20 {
                assert_eq!(attacker.raw_lost, 0);
            }
            if defender.pct >= 20 && state.pieces[&krrc].hex().is_some() {
                assert_eq!(state.pieces[&soft].hex(), None);
                taken += 1;
            }
        }
        assert!(taken > 0);
    }

    #[test]
    fn a_steady_side_reads_a_surrender_as_minus_four_17_26() {
        let data = graziani();
        let base = assault_on_the_pinned(&data);
        let krrc = pid("unit:cw:1-krrc");
        let rolls = |morale: i32, level: i32, own: u32, enemy: u32| {
            let mut state = base.clone();
            set_mood(&mut state, std::slice::from_ref(&krrc), morale, level);
            (0..300)
                .map(|_| {
                    let ids = [krrc.clone()];
                    state.adjusted_morale(&data, &ids, own, enemy, &mut Vec::new())
                })
                .collect::<BTreeSet<_>>()
        };
        assert!(rolls(0, -10, 10, 10).contains(&None));
        assert!(!rolls(1, -10, 10, 29).contains(&None));
        assert!(rolls(1, -10, 10, 30).contains(&None));
        assert!(rolls(1, -11, 10, 10).contains(&None));
        // Never above +3 or below -3 (17.23).
        assert_eq!(rolls(3, 8, 10, 10), BTreeSet::from([Some(3)]));
        assert_eq!(rolls(-3, -5, 10, 10), BTreeSet::from([Some(-3)]));
    }

    #[test]
    fn units_of_the_same_size_share_their_morale_and_cohesion_15_64_6_27() {
        let data = graziani();
        let mut state = assault_on_the_pinned(&data);
        let bns: Vec<PieceId> = state
            .pieces
            .values()
            .filter(|p| {
                p.side == Side::Cw
                    && p.equivalent == Some(Equivalent::Battalion)
                    && p.kind == PieceKind::Combat
                    && p.hex().is_some()
            })
            .map(|p| p.id.clone())
            .take(3)
            .collect();
        for id in &bns {
            state.stand_alone(id);
        }
        // -4, -1 and +3 make -1, as 6.27 has it: 0, -1 or -2 on a morale
        // of +3, +1 and +2 together, which is 2.
        for (id, (morale, level)) in bns.iter().zip([(3, -4), (1, -1), (2, 3)]) {
            set_mood(&mut state, std::slice::from_ref(id), morale, level);
        }
        assert_eq!(state.largest_units(&data, &bns), bns);
        let seen: BTreeSet<_> = (0..300)
            .map(|_| state.adjusted_morale(&data, &bns, 10, 10, &mut Vec::new()))
            .collect();
        assert_eq!(seen, BTreeSet::from([Some(0), Some(1), Some(2)]));
    }

    #[test]
    fn a_hex_at_minus_17_surrenders_when_assaulted() {
        let data = graziani();
        let mut state = assigning(&data);
        state
            .apply(
                &data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:cw:1-krrc",
                        vec![],
                        vec![alloc(Some("C4020"), 6)],
                    )],
                },
            )
            .unwrap();
        state
            .apply(
                &data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![],
                },
            )
            .unwrap();
        for id in c4020_ids(&state) {
            state.pieces.get_mut(&id).unwrap().cohesion.level = -17;
        }
        let events = state
            .apply(
                &data,
                Side::Cw,
                Order::Assault {
                    target: hex("C4020"),
                },
            )
            .unwrap();
        let surrendered = events
            .iter()
            .find_map(|e| match e {
                Event::Surrendered { pieces } => Some(pieces.len()),
                _ => None,
            })
            .expect("a surrender");
        // Eight combat units and three HQs.
        assert_eq!(surrendered, 11);
        assert!(find_assault(&events).is_none());
        assert!(
            state
                .pieces
                .values()
                .filter(|p| p.kind == PieceKind::Combat)
                .all(|p| p.hex() != Some(&hex("C4020")))
        );
        // A hex cleared is a victory: 3 RP.
        assert_eq!(state.pieces[&pid("unit:cw:1-krrc")].cohesion.level, 3);
        assert_eq!(state.pending, None);
    }

    /// The -17 surrender at C4020 with one of its HQs standing in for
    /// Rommel (Graziani's Offensive has no Rommel piece): the surrender
    /// takes every combat unit and HQ, leaving him alone.
    fn rommel_left_by_a_surrender(data: &Data) -> (GameState, PieceId, Vec<Event>) {
        let mut state = assigning(data);
        state
            .apply(
                data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:cw:1-krrc",
                        vec![],
                        vec![alloc(Some("C4020"), 6)],
                    )],
                },
            )
            .unwrap();
        state
            .apply(
                data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![],
                },
            )
            .unwrap();
        for id in c4020_ids(&state) {
            state.pieces.get_mut(&id).unwrap().cohesion.level = -17;
        }
        let rommel = c4020_ids(&state)
            .into_iter()
            .find(|id| state.pieces[id].kind == PieceKind::Hq)
            .unwrap();
        state.pieces.get_mut(&rommel).unwrap().kind = PieceKind::Commander;
        let events = state
            .apply(
                data,
                Side::Cw,
                Order::Assault {
                    target: hex("C4020"),
                },
            )
            .unwrap();
        (state, rommel, events)
    }

    // R-140: his stack destroyed, Rommel at once retreats alone, at least
    // one hex, before the next assault.
    #[test]
    fn rommel_whose_stack_is_destroyed_retreats_alone() {
        let data = graziani();
        let (mut state, rommel, events) = rommel_left_by_a_surrender(&data);
        assert!(
            events.contains(&Event::RetreatOrdered {
                pieces: vec![rommel.clone()],
                hexes: 1,
                reason: RetreatReason::RommelAlone,
            }),
            "{events:?}"
        );
        assert_eq!(state.to_act(), Some(Side::Axis));
        // West along the coast road, out of 1 KRRC's reach at C4021.
        let events = state
            .apply(
                &data,
                Side::Axis,
                Order::Retreat {
                    pieces: vec![],
                    path: vec![hex("C3920"), hex("C3819")],
                },
            )
            .unwrap();
        assert!(
            !events.iter().any(|e| matches!(e, Event::Captured { .. })),
            "{events:?}"
        );
        assert_eq!(state.pieces[&rommel].hex(), Some(&hex("C3819")));
        assert_eq!(state.pending, None);
    }

    // R-140: standing, or stopping where an enemy ZOC still reaches him,
    // he is captured.
    #[test]
    fn rommel_who_cannot_reach_safety_is_captured() {
        let data = graziani();
        let (mut state, rommel, _) = rommel_left_by_a_surrender(&data);
        let events = state.apply(&data, Side::Axis, Order::Pass).unwrap();
        assert!(
            events.contains(&Event::Captured {
                piece: rommel.clone(),
                hex: hex("C4020"),
            }),
            "{events:?}"
        );
        assert_eq!(state.pieces[&rommel].location, Location::Eliminated);
        assert_eq!(state.pending, None);
    }

    #[test]
    fn a_probe_is_judged_on_all_the_points_the_attackers_commit_15_25() {
        let data = graziani();
        let mut state = assigning(&data);
        let krrc = pid("unit:cw:1-krrc");
        state.pieces.get_mut(&krrc).unwrap().toe = 6;
        let both = |a: u32, b: u32| {
            vec![assign(
                "unit:cw:1-krrc",
                vec![],
                vec![alloc(Some("C4020"), a), alloc(Some("C4019"), b)],
            )]
        };
        // Two of six against one hex alone is a probe; two and one more
        // elsewhere are half of the unit, so neither hex is probed.
        assert_eq!(state.probed(&both(2, 0)).len(), 2);
        assert!(state.probed(&both(2, 1)).is_empty());
        // A second unit's points count for the hex it attacks.
        let rtr = pid("unit:cw:1-rtr");
        state.pieces.get_mut(&rtr).unwrap().toe = 4;
        let mut two = vec![assign(
            "unit:cw:1-krrc",
            vec![],
            vec![alloc(Some("C4020"), 2)],
        )];
        assert_eq!(state.probed(&two), BTreeSet::from([hex("C4020")]));
        // So do points that fire at armour, which are in the assault too.
        let mut fires = two.clone();
        fires[0].anti_armour = vec![alloc(Some("C4020"), 1)];
        assert!(state.probed(&fires).is_empty());
        two.push(assign(
            "unit:cw:1-rtr",
            vec![],
            vec![alloc(Some("C4020"), 3)],
        ));
        assert!(state.probed(&two).is_empty());
    }

    #[test]
    fn the_attackers_loss_is_shared_over_its_hexes_15_83() {
        let sent = BTreeMap::from([(hex("C4021"), 10), (hex("C3921"), 5)]);
        assert_eq!(
            in_proportion(4, &sent),
            [(hex("C4021"), 3), (hex("C3921"), 1)]
        );
        assert_eq!(in_proportion(0, &sent).iter().map(|(_, n)| n).sum::<u32>(), 0);
    }

    #[test]
    fn a_probe_is_half_or_less_and_costs_two() {
        let data = graziani();
        let mut state = assigning(&data);
        state
            .apply(
                &data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:cw:1-krrc",
                        vec![],
                        vec![alloc(Some("C4020"), 2)],
                    )],
                },
            )
            .unwrap();
        state
            .apply(
                &data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![],
                },
            )
            .unwrap();
        let events = state
            .apply(
                &data,
                Side::Cw,
                Order::Assault {
                    target: hex("C4020"),
                },
            )
            .unwrap();
        let Some(Event::Assault {
            probe,
            attacker_raw,
            basic,
            ..
        }) = find_assault(&events)
        else {
            panic!("no assault");
        };
        assert!(probe);
        assert_eq!(attacker_raw, 2);
        // 2 raw is under the floor: zero against 3 actual.
        assert_eq!(basic, -3);
        assert_eq!(state.pieces[&pid("unit:cw:1-krrc")].cp_spent, Cp::whole(2));
        assert!(!state.pieces[&pid("unit:cw:1-krrc")].engaged);
    }

    /// The assign step with C4020 declaring over C4021 and no other Axis
    /// hex nearby exerting; returns the state and the stack at C4021.
    fn under_a_declared_zoc(data: &Data) -> (GameState, Vec<PieceId>) {
        let mut state = assigning(data);
        // C4020 exerts over C4021 and says so; every other Axis hex
        // nearby was asked earlier and declined.
        let nearby: Vec<HexId> = state
            .pieces
            .values()
            .filter(|p| p.side == Side::Axis)
            .filter_map(|p| p.hex().cloned())
            .filter(|h| data.map.within(&hex("C4021"), 5).contains(h))
            .collect();
        for h in nearby {
            state.zoc.insert(h, false);
        }
        state.zoc.insert(hex("C4020"), true);
        let stack: Vec<PieceId> = state
            .pieces
            .values()
            .filter(|p| p.hex() == Some(&hex("C4021")))
            .map(|p| p.id.clone())
            .collect();
        (state, stack)
    }

    /// Both sides assign nothing: the step is skipped and the must-attack
    /// rule bites at once.
    fn assign_nothing(data: &Data, state: &mut GameState) -> Vec<Event> {
        state
            .apply(
                data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![],
                },
            )
            .unwrap();
        state
            .apply(
                data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![],
                },
            )
            .unwrap()
    }

    /// A legal three-step path for `stack` from C4021 ending three hexes
    /// from C4020, over empty land: a breadth-first search.
    fn way_out(data: &Data, state: &GameState, stack: &[PieceId]) -> Vec<HexId> {
        let legal = |from: &HexId, to: &HexId| {
            data.map
                .hex(to)
                .is_some_and(|h| h.terrain != cna_data::map::Terrain::Sea)
                && !state.pieces.values().any(|p| p.hex() == Some(to))
                && state
                    .plan_with(
                        data,
                        stack,
                        from,
                        std::slice::from_ref(to),
                        crate::reach::Purpose::ForcedRetreat,
                    )
                    .is_ok_and(|p| p.interrupt.is_none())
        };
        let mut frontier: Vec<Vec<HexId>> = vec![vec![hex("C4021")]];
        loop {
            let mut next = Vec::new();
            for p in &frontier {
                let at = p.last().unwrap();
                for n in data.map.neighbours(at) {
                    if p.contains(&n) || !legal(at, &n) {
                        continue;
                    }
                    let mut q = p.clone();
                    q.push(n.clone());
                    if q.len() == 4 && !data.map.within(&hex("C4020"), 2).contains(&n) {
                        return q[1..].to_vec();
                    }
                    next.push(q);
                }
            }
            assert!(!next.is_empty(), "a way out");
            frontier = next;
        }
    }

    #[test]
    fn a_unit_under_a_declared_zoc_that_attacks_nothing_must_retreat() {
        let data = graziani();
        let (mut state, before) = under_a_declared_zoc(&data);
        let krrc = pid("unit:cw:1-krrc");
        let spent = state.pieces[&krrc].cp_spent;
        let level = state.pieces[&krrc].cohesion.level;
        let events = assign_nothing(&data, &mut state);
        // Three hexes, no stopping short; the CP and the 3 DP come with
        // the retreat itself (R-118), not with the order.
        assert!(events.contains(&Event::RetreatOrdered {
            pieces: before.clone(),
            hexes: 3,
            reason: RetreatReason::MustAttack,
        }));
        assert_eq!(
            state.pending,
            Some(Pending::ForcedRetreat {
                side: Side::Cw,
                pieces: before.clone(),
                hexes: 3,
                from: vec![hex("C4020")],
                reason: RetreatReason::MustAttack,
                raw: 0,
                read: 0,
                overrun: false,
            })
        );
        assert_eq!(state.pieces[&krrc].cp_spent, spent);
        assert_eq!(state.pieces[&krrc].cohesion.level, level);
        // No stopping short.
        let err = state
            .apply(
                &data,
                Side::Cw,
                Order::Retreat {
                    pieces: vec![],
                    path: vec![hex("C3922")],
                },
            )
            .unwrap_err();
        assert_eq!(err.case, "10.36");
        let path = way_out(&data, &state, &before);
        let at = path.last().unwrap().clone();
        let events = state
            .apply(&data, Side::Cw, Order::Retreat { path: path.clone(), pieces: vec![] })
            .unwrap();
        assert!(before.iter().all(|id| state.pieces[id].hex() == Some(&at)));
        // The retreat was paid from the CP left and cost less than that,
        // so the unit ends at its CPA with the rest forfeited: 3 DP, no
        // more (R-118).
        let cpa = Cp::whole(state.cpa(&state.pieces[&krrc]).unwrap());
        let cost: Cp = events
            .iter()
            .filter_map(|e| match e {
                Event::Moved { cost, .. } => Some(*cost),
                _ => None,
            })
            .sum();
        assert!(
            cost > Cp::ZERO && spent + cost < cpa,
            "{spent} + {cost} < {cpa}"
        );
        assert_eq!(state.pieces[&krrc].cp_spent, cpa);
        assert_eq!(state.pieces[&krrc].cohesion.level, level - 3);
        assert!(events.contains(&Event::Disorganised {
            piece: krrc.clone(),
            dp: 3,
            level: level - 3,
        }));
        assert!(events.iter().any(|e| matches!(
            e,
            Event::PhaseStarted { clock } if clock.segment == Some(Segment::ReserveRelease)
        )));
        assert_eq!(state.pending, None);
    }

    #[test]
    fn a_must_attack_retreat_goes_three_hexes_without_doubling_back_10_36() {
        let data = graziani();
        let (mut state, before) = under_a_declared_zoc(&data);
        assign_nothing(&data, &mut state);
        let start = hex("C4021");
        let ways = state
            .reachable(&data, Side::Cw, &before, Purpose::ForcedRetreat)
            .unwrap();
        assert!(!ways.is_empty());
        for w in &ways {
            assert_eq!(w.path.len(), 3, "{:?}", w.path);
            for (h, n) in w.path.iter().zip(1..) {
                assert_eq!(GameState::distance(&data, &start, h, 3), n);
            }
        }
        let mut back = way_out(&data, &state, &before);
        back.insert(1, start.clone());
        back.insert(2, back[0].clone());
        let err = state
            .apply(&data, Side::Cw, Order::Retreat { path: back, pieces: vec![] })
            .unwrap_err();
        assert_eq!(err.case, "10.36");
        assert!(err.reason.contains("doubling back"), "{}", err.reason);
    }

    #[test]
    fn a_must_attack_stack_with_a_way_out_may_not_pass_and_surrender() {
        // 10.36: the whole unit surrenders only when the route is forced
        // into enemy ZOC; while a full retreat exists, Pass is refused
        // and nothing changes.
        let data = graziani();
        let (mut state, before) = under_a_declared_zoc(&data);
        assign_nothing(&data, &mut state);
        assert!(
            !state
                .reachable(&data, Side::Cw, &before, Purpose::ForcedRetreat)
                .unwrap()
                .is_empty()
        );
        let saved = state.clone();
        let err = state.apply(&data, Side::Cw, Order::Pass).unwrap_err();
        assert_eq!(err.case, "10.36");
        assert_eq!(state, saved);
    }

    #[test]
    fn a_must_attack_retreat_overspends_only_what_it_costs_past_the_cpa() {
        // R-118: a unit already at its CPA has nothing left, so every CP
        // of the retreat is overspend and earns a DP per whole point, on
        // top of the 3.
        let data = graziani();
        let (mut state, before) = under_a_declared_zoc(&data);
        let krrc = pid("unit:cw:1-krrc");
        let cpa = Cp::whole(state.cpa(&state.pieces[&krrc]).unwrap());
        for id in &before {
            let cpa = Cp::whole(state.cpa(&state.pieces[id]).unwrap());
            state.pieces.get_mut(id).unwrap().cp_spent = cpa;
        }
        let level = state.pieces[&krrc].cohesion.level;
        assign_nothing(&data, &mut state);
        assert_eq!(state.pieces[&krrc].cp_spent, cpa);
        let path = way_out(&data, &state, &before);
        let events = state
            .apply(&data, Side::Cw, Order::Retreat { path, pieces: vec![] })
            .unwrap();
        let cost: Cp = events
            .iter()
            .filter_map(|e| match e {
                Event::Moved { cost, .. } => Some(*cost),
                _ => None,
            })
            .sum();
        assert!(cost >= Cp::whole(1));
        assert_eq!(state.pieces[&krrc].cp_spent, cpa + cost);
        let overspend = i32::try_from(cost.floor()).unwrap();
        assert_eq!(state.pieces[&krrc].cohesion.level, level - 3 - overspend);
    }

    #[test]
    fn a_probe_at_minus_four_or_better_holds_a_hex_off() {
        let data = graziani();
        let mut state = assigning(&data);
        state.zoc.insert(hex("C4020"), true);
        // Six points would be 1 actual against 3, basic −2, and a full
        // assault. Two points (under the 5-raw floor) probe at −3,
        // enough to hold the hex off.
        state
            .apply(
                &data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:cw:1-krrc",
                        vec![],
                        vec![alloc(Some("C4020"), 2)],
                    )],
                },
            )
            .unwrap();
        state
            .apply(
                &data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![],
                },
            )
            .unwrap();
        state
            .apply(
                &data,
                Side::Cw,
                Order::Assault {
                    target: hex("C4020"),
                },
            )
            .unwrap();
        assert_eq!(state.combat.assaults[&hex("C4020")].basic, -3);
        if matches!(state.pending, Some(Pending::ForcedRetreat { .. })) {
            state.apply(&data, Side::Axis, Order::Pass).unwrap();
        }
        state.apply(&data, Side::Cw, Order::Pass).unwrap();
        assert_eq!(state.pending, None);
        assert_eq!(state.clock.segment, Some(Segment::ReserveRelease));
    }

    /// Steps 1–3 passed with the anti-tank company forward; the
    /// Commonwealth to assign.
    fn assigning_against_the_anti_tank_coy(data: &Data, state: &mut GameState) {
        for (side, order) in [
            (Side::Cw, Order::GunPositions { forward: vec![] }),
            (
                Side::Axis,
                Order::GunPositions {
                    forward: vec![pid("unit:it:1st-libyan-anti-tank-coy")],
                },
            ),
            (Side::Cw, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Pass),
        ] {
            state.apply(data, side, order).unwrap();
        }
        assert_eq!(state.clock.segment, Some(Segment::ForceAssignment));
    }

    fn anti_armour_events(events: &[Event]) -> Vec<(Side, u32, u32)> {
        events
            .iter()
            .filter_map(|e| match e {
                Event::AntiArmour {
                    side,
                    points,
                    damage,
                    ..
                } => Some((*side, *points, *damage)),
                _ => None,
            })
            .collect()
    }

    /// The side and shift of each anti-armour shot when 1 RTR at `from`
    /// fires at the anti-tank company at `to` and it fires back.
    fn shots_between(from: &str, to: &str) -> Vec<(Side, i32)> {
        let data = graziani();
        let mut state = with_tanks(&data);
        for p in state.pieces.values_mut() {
            match p.hex().cloned() {
                Some(h) if h == hex("C4020") => p.location = Location::Hex(hex(to)),
                Some(h) if h == hex("C4021") => p.location = Location::Hex(hex(from)),
                _ => {}
            }
        }
        assigning_against_the_anti_tank_coy(&data, &mut state);
        let mut events = Vec::new();
        for (side, unit, at, points) in [
            (Side::Cw, "unit:cw:1-rtr", Some(to), 7),
            (Side::Axis, "unit:it:1st-libyan-anti-tank-coy", None, 2),
        ] {
            let assignments = vec![assign(unit, vec![alloc(at, points)], vec![])];
            events.extend(
                state
                    .apply(&data, side, Order::AssignForces { assignments })
                    .unwrap(),
            );
        }
        events
            .iter()
            .filter_map(|e| match e {
                Event::AntiArmour { side, shift, .. } => Some((*side, *shift)),
                _ => None,
            })
            .collect()
    }

    #[test]
    fn return_fire_is_shifted_by_the_hex_of_the_armour_and_not_by_the_hexside() {
        // Chart 14.6 shifts for the hex of the target, whoever fires, and
        // for a hexside that the attackers cross (R-015).
        assert_eq!(
            shots_between("C1108", "C1109"),
            [(Side::Cw, 0), (Side::Axis, -1)]
        );
        // C4121 to C4220 climbs a slope.
        assert_eq!(
            shots_between("C4121", "C4220"),
            [(Side::Cw, -1), (Side::Axis, 0)]
        );
    }

    #[test]
    fn armour_assaulting_down_an_escarpment_takes_no_return_fire_14_6() {
        assert_eq!(shots_between("C4020", "C4121"), [(Side::Cw, -2)]);
    }

    /// Sets a one-weapon piece to `points` TOE points.
    fn set_points(state: &mut GameState, id: &str, points: u32) {
        let p = state.pieces.get_mut(&pid(id)).unwrap();
        p.weapons[0].points = points;
        p.toe = points;
    }

    #[test]
    fn return_fire_hits_armour_in_the_anti_armour_role_too() {
        // 14.11: every armoured unit committed to either role is a
        // target; 1 RTR fires anti-armour only and is still shot at.
        let data = graziani();
        let mut state = with_tanks(&data);
        assigning_against_the_anti_tank_coy(&data, &mut state);
        state
            .apply(
                &data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:cw:1-rtr",
                        vec![alloc(Some("C4020"), 7)],
                        vec![],
                    )],
                },
            )
            .unwrap();
        let events = state
            .apply(
                &data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:it:1st-libyan-anti-tank-coy",
                        vec![alloc(None, 2)],
                        vec![],
                    )],
                },
            )
            .unwrap();
        let fired = anti_armour_events(&events);
        // 21 raw cruiser points are 2 actual; the two 47/32s, 8 raw, 1.
        assert_eq!(fired.len(), 2, "{fired:?}");
        assert_eq!((fired[0].0, fired[0].1), (Side::Cw, 2));
        assert_eq!((fired[1].0, fired[1].1), (Side::Axis, 1));
        let damage = fired[1].2;
        assert_eq!(state.pieces[&pid("unit:cw:1-rtr")].toe, 7 - damage.min(7));
    }

    #[test]
    fn anti_armour_fire_is_simultaneous() {
        // 14.0: both sides fire at the strength they had before any
        // damage landed. The I(M) tank battalion (seven M 11/39, AA 2,
        // protection 2) joins the anti-tank company at C4020; 1 RTR,
        // raised to 30 A9 points, fires 25 of them (75 raw, 8 actual:
        // at least 8 damage, four M 11/39 points) and assaults with 5.
        let data = graziani();
        let mut state = with_tanks(&data);
        state
            .pieces
            .get_mut(&pid("unit:it:im-tank-bn"))
            .unwrap()
            .location = Location::Hex(hex("C4020"));
        set_points(&mut state, "unit:cw:1-rtr", 30);
        assigning_against_the_anti_tank_coy(&data, &mut state);
        state
            .apply(
                &data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:cw:1-rtr",
                        vec![alloc(Some("C4020"), 25)],
                        vec![alloc(Some("C4020"), 5)],
                    )],
                },
            )
            .unwrap();
        let events = state
            .apply(
                &data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![
                        assign(
                            "unit:it:1st-libyan-anti-tank-coy",
                            vec![alloc(None, 2)],
                            vec![],
                        ),
                        assign("unit:it:im-tank-bn", vec![alloc(None, 7)], vec![]),
                    ],
                },
            )
            .unwrap();
        let fired = anti_armour_events(&events);
        assert_eq!(fired.len(), 2, "{fired:?}");
        assert_eq!((fired[0].0, fired[0].1), (Side::Cw, 8));
        assert!(fired[0].2 >= 8, "{fired:?}");
        assert!(state.pieces[&pid("unit:it:im-tank-bn")].toe <= 3);
        // The Axis fired 8 + 14 = 22 raw, 2 actual: its strength before
        // the cruisers' fire landed, not after.
        assert_eq!((fired[1].0, fired[1].1), (Side::Axis, 2));
    }

    /// Graziani set up with the halftracks module as given, and a `t`
    /// battalion of five points at C4020.
    fn halftrack_state(data: &Data, on: bool, riding: bool) -> (GameState, PieceId) {
        let mut state = crate::state::test_support::set_up(data, 3);
        state.modules.halftracks = on;
        let id = super::super::strength::test_support::halftrack(data, &mut state, 5, riding);
        (state, id)
    }

    fn shares_of(ids: &[&PieceId], state: &GameState) -> Vec<Share> {
        ids.iter()
            .map(|id| Share {
                piece: (*id).clone(),
                points: state.pieces[*id].toe,
            })
            .collect()
    }

    #[test]
    fn a_halftrack_on_foot_takes_no_anti_armour_loss_r177() {
        let data = graziani();
        let (mut state, ht) = halftrack_state(&data, true, false);
        let mut shares = shares_of(&[&ht], &state);
        let mut lost = BTreeMap::new();
        let (_, removed) =
            state.anti_armour_losses(&data, &mut shares, 6, &mut lost, &mut Vec::new());
        assert_eq!(removed, 0);
        assert_eq!(state.pieces[&ht].toe, 5);
    }

    #[test]
    fn halftracks_alone_double_their_protection_14_48() {
        // 2 damage: one doubled point (2) absorbs it all.
        let data = graziani();
        let (mut state, ht) = halftrack_state(&data, true, true);
        let mut shares = shares_of(&[&ht], &state);
        let mut lost = BTreeMap::new();
        let mut events = Vec::new();
        let (absorbed, removed) =
            state.anti_armour_losses(&data, &mut shares, 2, &mut lost, &mut events);
        assert_eq!((absorbed, removed), (2, 1));
        assert_eq!(state.pieces[&ht].toe, 4);
        // The motorisation point that carried it went with it (§32),
        // and the loss says so.
        assert_eq!(state.pieces[&ht].motorised, 4);
        assert!(
            events.contains(&Event::Losses {
                piece: ht.clone(),
                points: 1,
                toe: 4,
                motorisation: 1,
            }),
            "{events:?}"
        );
    }

    #[test]
    fn return_fire_doubles_halftracks_by_the_hex_they_attack_from() {
        // Riding halftracks attack from C4020 and the LXII(L) tanks
        // (CV33, protection 1) from C4021: C4020's halftracks are alone
        // there, so 2 damage is one doubled halftrack point.
        let data = graziani();
        let (mut state, ht) = halftrack_state(&data, true, true);
        let tanks = pid("unit:it:lxiil-tank-bn");
        state.put(&tanks, Location::Hex(hex("C4021")));
        let mut shares = shares_of(&[&ht, &tanks], &state);
        let mut lost = BTreeMap::new();
        let tanks_toe = state.pieces[&tanks].toe;
        let (absorbed, removed) =
            state.anti_armour_losses(&data, &mut shares, 2, &mut lost, &mut Vec::new());
        assert_eq!((absorbed, removed), (2, 1));
        assert_eq!(state.pieces[&ht].toe, 4);
        assert_eq!(state.pieces[&tanks].toe, tanks_toe);
    }

    #[test]
    fn halftracks_beside_tanks_keep_protection_1() {
        // The LXII(L) tanks (CV33, protection 1) share the fire: 2 damage
        // takes two points of protection 1.
        let data = graziani();
        let (mut state, ht) = halftrack_state(&data, true, true);
        let tanks = pid("unit:it:lxiil-tank-bn");
        state.put(&tanks, Location::Hex(hex("C4020")));
        let mut shares = shares_of(&[&ht, &tanks], &state);
        let mut lost = BTreeMap::new();
        let (absorbed, removed) =
            state.anti_armour_losses(&data, &mut shares, 2, &mut lost, &mut Vec::new());
        assert_eq!((absorbed, removed), (2, 2));
    }

    #[test]
    fn no_more_than_two_halftrack_points_are_lost_a_segment_e004() {
        let data = graziani();
        let (mut state, ht) = halftrack_state(&data, true, true);
        let mut lost = BTreeMap::new();
        let mut shares = shares_of(&[&ht], &state);
        let (_, removed) =
            state.anti_armour_losses(&data, &mut shares, 20, &mut lost, &mut Vec::new());
        assert_eq!(removed, 2);
        assert_eq!(state.pieces[&ht].toe, 3);
        assert_eq!(state.pieces[&ht].motorised, 3);
        // A second attack in the same segment takes none.
        let mut shares = shares_of(&[&ht], &state);
        let (_, removed) =
            state.anti_armour_losses(&data, &mut shares, 20, &mut lost, &mut Vec::new());
        assert_eq!(removed, 0);
        assert_eq!(state.pieces[&ht].toe, 3);
    }

    #[test]
    fn without_the_module_a_halftrack_on_foot_absorbs_as_armour() {
        let data = graziani();
        let (mut state, ht) = halftrack_state(&data, false, false);
        let mut shares = shares_of(&[&ht], &state);
        let mut lost = BTreeMap::new();
        let (_, removed) =
            state.anti_armour_losses(&data, &mut shares, 3, &mut lost, &mut Vec::new());
        assert_eq!(removed, 3);
        assert_eq!(state.pieces[&ht].toe, 2);
    }

    #[test]
    fn a_halftrack_is_never_withheld_from_close_assault_r177() {
        // Infantry class: an unassigned halftrack defends in full.
        let data = graziani();
        for (on, held) in [(true, false), (false, true)] {
            let (state, ht) = halftrack_state(&data, on, true);
            let commits = state.defending_commits(&data, Side::Axis, &hex("C4020"), true);
            assert_eq!(
                !commits.iter().any(|c| c.piece == ht),
                held,
                "module {on}: {commits:?}"
            );
        }
    }

    #[test]
    fn anti_armour_fire_at_riding_halftracks_takes_two_points_at_most() {
        // 1 RTR, raised to 30 A9 points, fires all 30 at C4020 (90 raw,
        // 9 actual: at least 8 damage), where the riding `t` is the only
        // armour; the Axis assigns nothing.
        let data = graziani();
        let mut state = with_tanks(&data);
        state.modules.halftracks = true;
        let ht = super::super::strength::test_support::halftrack(&data, &mut state, 5, true);
        set_points(&mut state, "unit:cw:1-rtr", 30);
        assigning_against_the_anti_tank_coy(&data, &mut state);
        state
            .apply(
                &data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:cw:1-rtr",
                        vec![alloc(Some("C4020"), 30)],
                        vec![],
                    )],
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
        let fired = anti_armour_events(&events);
        assert_eq!(fired.len(), 1, "{fired:?}");
        assert!(fired[0].2 >= 4, "{fired:?}");
        assert_eq!(state.pieces[&ht].toe, 3);
        assert_eq!(state.pieces[&ht].motorised, 3);
    }

    #[test]
    fn an_assault_whose_attackers_were_all_killed_no_longer_blocks_the_step() {
        // 1 RTR, down to one A9 point, is the only unit assigned to
        // assault C4020; seven 47/32 points (28 raw, 3 actual: at least
        // 1 damage on any roll) kill it in step 5.
        let data = graziani();
        let mut state = with_tanks(&data);
        set_points(&mut state, "unit:cw:1-rtr", 1);
        set_points(&mut state, "unit:it:1st-libyan-anti-tank-coy", 7);
        assigning_against_the_anti_tank_coy(&data, &mut state);
        state
            .apply(
                &data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:cw:1-rtr",
                        vec![],
                        vec![alloc(Some("C4020"), 1)],
                    )],
                },
            )
            .unwrap();
        let events = state
            .apply(
                &data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:it:1st-libyan-anti-tank-coy",
                        vec![alloc(None, 7)],
                        vec![],
                    )],
                },
            )
            .unwrap();
        assert!(events.contains(&Event::Eliminated {
            piece: pid("unit:cw:1-rtr")
        }));
        assert_eq!(state.clock.segment, Some(Segment::CloseAssault));
        assert_eq!(state.to_act(), Some(Side::Cw));
        // Nobody is left to make the assault, and the step can end.
        let err = state
            .apply(
                &data,
                Side::Cw,
                Order::Assault {
                    target: hex("C4020"),
                },
            )
            .unwrap_err();
        assert_eq!(err.case, "15.2x");
        state.apply(&data, Side::Cw, Order::Pass).unwrap();
        assert_eq!(state.clock.segment, Some(Segment::ReserveRelease));
        assert!(!state.combat.assaults.contains_key(&hex("C4020")));
    }

    /// 1 KRRC and 1 RTR assigned against C4020 with `rtr_points` cruiser
    /// points to close assault; the anti-tank company returns fire, so
    /// the defended hex has paid 3 CP before the assault is made.
    fn after_return_fire(data: &Data, rtr_points: u32) -> GameState {
        after_return_fire_with(data, rtr_points, |_| {})
    }

    /// `after_return_fire`, with `prepare` run on the state before the
    /// combat segment opens.
    fn after_return_fire_with(
        data: &Data,
        rtr_points: u32,
        prepare: impl FnOnce(&mut GameState),
    ) -> GameState {
        let mut state = with_tanks(data);
        prepare(&mut state);
        assigning_against_the_anti_tank_coy(data, &mut state);
        state
            .apply(
                data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![
                        assign("unit:cw:1-krrc", vec![], vec![alloc(Some("C4020"), 6)]),
                        assign(
                            "unit:cw:1-rtr",
                            vec![],
                            vec![alloc(Some("C4020"), rtr_points)],
                        ),
                    ],
                },
            )
            .unwrap();
        state
            .apply(
                data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:it:1st-libyan-anti-tank-coy",
                        vec![alloc(None, 2)],
                        vec![],
                    )],
                },
            )
            .unwrap();
        assert_eq!(state.clock.segment, Some(Segment::CloseAssault));
        for id in c4020_ids(&state) {
            assert_eq!(state.combat.charged[&id], Cp::whole(3), "{id}");
        }
        state
    }

    #[test]
    fn unsupported_tanks_cost_at_most_four_for_the_whole_assault() {
        // 15.4: 30 unsupported A9 points from C4021 (ten bands) and seven
        // M 11/39 points from C4020 (three bands) cost four, not seven.
        let data = graziani();
        let mut state = with_tanks(&data);
        set_points(&mut state, "unit:cw:1-rtr", 30);
        let commits = vec![
            Commit {
                piece: pid("unit:cw:1-rtr"),
                hex: hex("C4021"),
                points: 30,
            },
            Commit {
                piece: pid("unit:it:im-tank-bn"),
                hex: hex("C4020"),
                points: 7,
            },
        ];
        assert_eq!(state.unsupported_tanks(&data, &commits[..1]), 4);
        assert_eq!(state.unsupported_tanks(&data, &commits[1..]), 3);
        assert_eq!(state.unsupported_tanks(&data, &commits), 4);
    }

    #[test]
    fn a_bad_attack_refunds_two_of_the_cp_the_hex_already_paid() {
        // 6.3: a final differential of −4 or worse gives every defender
        // back 2 of the CP it spent, including the 3 charged for the
        // anti-armour exchange in step 5. The attackers' morale is set
        // so low that no roll can lift the column.
        let data = graziani();
        let mut state = after_return_fire(&data, 7);
        for id in ["unit:cw:1-krrc", "unit:cw:1-rtr"] {
            state.pieces.get_mut(&pid(id)).unwrap().morale = Some(-20);
        }
        let events = state
            .apply(
                &data,
                Side::Cw,
                Order::Assault {
                    target: hex("C4020"),
                },
            )
            .unwrap();
        let Some(Event::Assault {
            probe,
            basic,
            shifts,
            ..
        }) = find_assault(&events)
        else {
            panic!("no assault");
        };
        assert!(!probe);
        assert!(basic + shifts <= -4, "{basic} + {shifts}");
        let bn = pid("unit:it:viii-libyan-bn");
        let coy = pid("unit:it:1st-libyan-anti-tank-coy");
        assert!(events.contains(&Event::CombatCpRefunded {
            piece: bn.clone(),
            cp: BAD_ATTACK_REFUND,
            dp: 0,
        }));
        for id in [&bn, &coy] {
            assert_eq!(state.pieces[id].cp_spent, Cp::whole(1), "{id}");
            assert_eq!(state.pieces[id].cp_enemy_half, Cp::whole(1), "{id}");
            assert_eq!(state.combat.charged[id], Cp::whole(1), "{id}");
            assert_eq!(state.pieces[id].cohesion.dp_tally, 0, "{id}");
        }
    }

    #[test]
    fn a_bad_attack_on_a_defender_at_its_cpa_costs_the_dp_of_the_net_cp() {
        // 6.21 with 6.3: the Libyan battalion starts the segment at its
        // CPA. Step 5 charges it 3 (3 DP), the −4 refund gives 2 back,
        // and the 2 DP that CP earned go with it: 1 CP over, 1 DP, as if
        // it had paid the table's net 1 outright. Two more CP in the
        // stage make 3 DP, not 5.
        let data = graziani();
        let bn = pid("unit:it:viii-libyan-bn");
        let mut state = after_return_fire_with(&data, 7, |s| {
            let cpa = Cp::whole(s.cpa(&s.pieces[&bn]).unwrap());
            s.pieces.get_mut(&bn).unwrap().cp_spent = cpa;
        });
        let cpa = Cp::whole(state.cpa(&state.pieces[&bn]).unwrap());
        assert_eq!(state.pieces[&bn].cohesion.dp_tally, 3);
        for id in ["unit:cw:1-krrc", "unit:cw:1-rtr"] {
            state.pieces.get_mut(&pid(id)).unwrap().morale = Some(-20);
        }
        let events = state
            .apply(
                &data,
                Side::Cw,
                Order::Assault {
                    target: hex("C4020"),
                },
            )
            .unwrap();
        assert!(events.contains(&Event::CombatCpRefunded {
            piece: bn.clone(),
            cp: BAD_ATTACK_REFUND,
            dp: 2,
        }));
        assert_eq!(state.pieces[&bn].cp_spent, cpa + Cp::whole(1));
        assert_eq!(state.pieces[&bn].cohesion.dp_tally, 1);
        assert_eq!(state.pieces[&bn].cohesion.level, -1);
        let mut later = Vec::new();
        state.charge(&bn, Cp::whole(2), true, &mut later);
        assert_eq!(state.pieces[&bn].cohesion.dp_tally, 3);
        assert_eq!(state.pieces[&bn].cohesion.level, -3);
    }

    #[test]
    fn a_probe_is_judged_on_the_toe_available_at_assignment() {
        // 15.9x: 1 RTR commits 3 of 7 cruiser points, a probe. Seven
        // 47/32 points (28 raw, 3 actual) return fire and kill at least
        // one point in step 5; the attack is still a probe, judged on
        // the 7 points it had when assigned.
        let data = graziani();
        let mut state = with_tanks(&data);
        set_points(&mut state, "unit:it:1st-libyan-anti-tank-coy", 7);
        assigning_against_the_anti_tank_coy(&data, &mut state);
        state
            .apply(
                &data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:cw:1-rtr",
                        vec![],
                        vec![alloc(Some("C4020"), 3)],
                    )],
                },
            )
            .unwrap();
        state
            .apply(
                &data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:it:1st-libyan-anti-tank-coy",
                        vec![alloc(None, 7)],
                        vec![],
                    )],
                },
            )
            .unwrap();
        let rtr = pid("unit:cw:1-rtr");
        let toe = state.pieces[&rtr].toe;
        assert!((3..7).contains(&toe), "{toe}");
        assert!(state.combat.probing.contains(&rtr));
        let events = state
            .apply(
                &data,
                Side::Cw,
                Order::Assault {
                    target: hex("C4020"),
                },
            )
            .unwrap();
        let Some(Event::Assault { probe, .. }) = find_assault(&events) else {
            panic!("no assault");
        };
        assert!(probe);
        assert!(state.combat.assaults[&hex("C4020")].probe);
        assert_eq!(state.pieces[&rtr].cp_spent, Cp::whole(2));
        assert!(!state.pieces[&rtr].engaged && !state.pieces[&rtr].contact);
    }

    /// C4020 assaulted by 1 KRRC after every combat unit and HQ there has
    /// lost its TOE as `all_tanks` leaves a tank battalion (61.38): the
    /// points are broken down for it, not destroyed.
    fn assault_a_hex_of_bare_units(
        tanks_with_units: bool,
    ) -> (GameState, Vec<PieceId>, Vec<Event>) {
        let data = graziani();
        let mut state = assigning(&data);
        state.modules.tanks_with_units = tanks_with_units;
        state
            .apply(
                &data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:cw:1-krrc",
                        vec![],
                        vec![alloc(Some("C4020"), 6)],
                    )],
                },
            )
            .unwrap();
        state
            .apply(
                &data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![],
                },
            )
            .unwrap();
        let bare: Vec<PieceId> = c4020_ids(&state)
            .into_iter()
            .filter(|id| matches!(state.pieces[id].kind, PieceKind::Combat | PieceKind::Hq))
            .collect();
        for id in &bare {
            let p = state.pieces.get_mut(id).unwrap();
            p.toe = 0;
            p.weapons.clear();
        }
        let events = state
            .apply(
                &data,
                Side::Cw,
                Order::Assault {
                    target: hex("C4020"),
                },
            )
            .unwrap();
        let bare = bare
            .into_iter()
            .filter(|id| state.pieces[id].kind == PieceKind::Combat)
            .collect();
        (state, bare, events)
    }

    #[test]
    fn a_combat_unit_with_no_toe_left_alone_in_an_assaulted_hex_is_eliminated_19_62() {
        let (state, bare, events) = assault_a_hex_of_bare_units(true);
        assert!(!bare.is_empty());
        for id in &bare {
            assert_eq!(state.pieces[id].location, Location::Eliminated, "{id}");
            assert!(
                events.contains(&Event::Eliminated { piece: id.clone() }),
                "{id}"
            );
        }
        // The hex is cleared: a victory for the attacker (6.24).
        assert_eq!(state.pieces[&pid("unit:cw:1-krrc")].cohesion.level, 3);
        assert_eq!(state.pending, None);
    }

    #[test]
    fn without_tanks_with_units_a_bare_combat_unit_stands_as_before() {
        let (state, bare, _) = assault_a_hex_of_bare_units(false);
        for id in &bare {
            assert_eq!(state.pieces[id].hex(), Some(&hex("C4020")), "{id}");
        }
    }

    /// 1 RTR fires `aa` anti-armour points at C4020, where the Libyans
    /// have no armour, and 1 KRRC assaults it; the defenders commit
    /// nothing. With `release` on, as new games play.
    fn rtr_fires_at_nothing(data: &Data, aa: u32, release: bool) -> GameState {
        rtr_fires_at_nothing_with(data, aa, release, true)
    }

    fn rtr_fires_at_nothing_with(
        data: &Data,
        aa: u32,
        release: bool,
        krrc_assaults: bool,
    ) -> GameState {
        let mut state = with_tanks(data);
        state.modules.no_armour_release = release;
        let c4020 = Some("C4020");
        for (side, order) in [
            (Side::Cw, Order::GunPositions { forward: vec![] }),
            (Side::Axis, Order::GunPositions { forward: vec![] }),
            (Side::Cw, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Pass),
            (
                Side::Cw,
                Order::AssignForces {
                    assignments: if krrc_assaults {
                        vec![
                            assign("unit:cw:1-krrc", vec![], vec![alloc(c4020, 6)]),
                            assign("unit:cw:1-rtr", vec![alloc(c4020, aa)], vec![]),
                        ]
                    } else {
                        vec![assign("unit:cw:1-rtr", vec![alloc(c4020, aa)], vec![])]
                    },
                },
            ),
            (
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![],
                },
            ),
        ] {
            state.apply(data, side, order).unwrap();
        }
        if krrc_assaults || release {
            assert_eq!(state.clock.segment, Some(Segment::CloseAssault));
        }
        state
    }

    /// C4020's Libyans with an Axis dummy tank formation among them
    /// (16.4), the Commonwealth's `assignments` made against them: the
    /// state, and the events of the step that resolves its fire.
    fn fight_a_dummy(data: &Data, assignments: Vec<Assignment>) -> (GameState, Vec<Event>) {
        let mut state = with_tanks(data);
        state.modules.no_armour_release = true;
        state
            .dummy_tanks
            .insert(Side::Axis, BTreeSet::from([hex("C4020")]));
        let mut events = Vec::new();
        for (side, order) in [
            (Side::Cw, Order::GunPositions { forward: vec![] }),
            (Side::Axis, Order::GunPositions { forward: vec![] }),
            (Side::Cw, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Pass),
            (Side::Cw, Order::AssignForces { assignments }),
            (
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![],
                },
            ),
        ] {
            events = state.apply(data, side, order).unwrap();
        }
        (state, events)
    }

    fn exposed(events: &[Event]) -> bool {
        events.iter().any(|e| {
            matches!(e, Event::DummyTankExposed { side: Side::Axis, hex } if *hex == hex_c4020())
        })
    }

    fn hex_c4020() -> HexId {
        hex("C4020")
    }

    #[test]
    fn anti_armour_fire_at_a_dummy_with_no_real_armour_kills_it_and_frees_nothing_16_45() {
        let data = graziani();
        let c4020 = Some("C4020");
        let (state, events) = fight_a_dummy(
            &data,
            vec![
                assign("unit:cw:1-krrc", vec![], vec![alloc(c4020, 6)]),
                assign("unit:cw:1-rtr", vec![alloc(c4020, 7)], vec![]),
            ],
        );
        assert!(exposed(&events), "{events:?}");
        assert!(state.dummy_tanks.is_empty());
        // The only armour was the dummy: no points go to the assault.
        assert!(state.anti_armour_releases(&data).is_empty());
    }

    #[test]
    fn a_close_assault_kills_a_dummy_16_44() {
        let data = graziani();
        let c4020 = Some("C4020");
        let (mut state, events) = fight_a_dummy(
            &data,
            vec![assign("unit:cw:1-krrc", vec![], vec![alloc(c4020, 6)])],
        );
        assert!(!exposed(&events), "no anti-armour fire: {events:?}");
        assert!(state.has_dummy_tank(Side::Axis, &hex_c4020()));
        let events = state
            .apply(
                &data,
                Side::Cw,
                Order::Assault {
                    target: hex_c4020(),
                },
            )
            .unwrap();
        assert!(exposed(&events), "{events:?}");
        assert!(state.dummy_tanks.is_empty());
    }

    /// 1 RTR (`rtr_points` cruisers) and a Commonwealth dummy in C4021
    /// fire anti-armour at C4020, whose anti-tank company (`coy_points`
    /// 47/32s) returns fire: the state and the step's events.
    fn return_fire_at_a_dummy(rtr_points: u32, coy_points: u32) -> (GameState, Vec<Event>) {
        let data = graziani();
        let mut state = with_tanks(&data);
        state
            .dummy_tanks
            .insert(Side::Cw, BTreeSet::from([hex("C4021")]));
        set_points(&mut state, "unit:cw:1-rtr", rtr_points);
        set_points(&mut state, "unit:it:1st-libyan-anti-tank-coy", coy_points);
        assigning_against_the_anti_tank_coy(&data, &mut state);
        state
            .apply(
                &data,
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:cw:1-rtr",
                        vec![alloc(Some("C4020"), rtr_points)],
                        vec![],
                    )],
                },
            )
            .unwrap();
        let events = state
            .apply(
                &data,
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![assign(
                        "unit:it:1st-libyan-anti-tank-coy",
                        vec![alloc(None, coy_points)],
                        vec![],
                    )],
                },
            )
            .unwrap();
        (state, events)
    }

    fn cw_dummy_exposed(events: &[Event]) -> bool {
        events.iter().any(|e| {
            matches!(e, Event::DummyTankExposed { side: Side::Cw, hex: h } if *h == hex("C4021"))
        })
    }

    #[test]
    fn return_fire_that_destroys_a_formations_real_armour_kills_its_dummy_16_45() {
        let (state, events) = return_fire_at_a_dummy(1, 40);
        assert_eq!(state.pieces[&pid("unit:cw:1-rtr")].toe, 0, "{events:?}");
        assert!(cw_dummy_exposed(&events), "{events:?}");
        assert!(!state.has_dummy_tank(Side::Cw, &hex("C4021")));
    }

    #[test]
    fn return_fire_that_leaves_real_armour_spares_the_dummy_16_45() {
        let (state, events) = return_fire_at_a_dummy(30, 2);
        assert!(state.pieces[&pid("unit:cw:1-rtr")].toe > 0, "{events:?}");
        assert!(!cw_dummy_exposed(&events), "{events:?}");
        assert!(state.has_dummy_tank(Side::Cw, &hex("C4021")));
    }

    fn release(piece: &str, at: &str, points: u32) -> Order {
        Order::ReleaseAntiArmour {
            piece: pid(piece),
            target: hex(at),
            points,
        }
    }

    #[test]
    fn half_the_anti_armour_points_aimed_at_a_hex_with_no_armour_may_join_its_assault_14_23() {
        let data = graziani();
        let mut state = rtr_fires_at_nothing(&data, 7, true);
        // Seven aimed: three may move, rounded down.
        assert_eq!(
            state.anti_armour_releases(&data),
            [(pid("unit:cw:1-rtr"), hex("C4020"), 3)]
        );
        let err = state
            .apply(&data, Side::Cw, release("unit:cw:1-rtr", "C4020", 4))
            .unwrap_err();
        assert_eq!(err.case, "14.23");
        let events = state
            .apply(&data, Side::Cw, release("unit:cw:1-rtr", "C4020", 2))
            .unwrap();
        assert!(matches!(
            events.as_slice(),
            [Event::AntiArmourReleased { points: 2, .. }]
        ));
        assert_eq!(
            state.anti_armour_releases(&data),
            [(pid("unit:cw:1-rtr"), hex("C4020"), 1)]
        );
        state
            .apply(&data, Side::Cw, release("unit:cw:1-rtr", "C4020", 1))
            .unwrap();
        assert!(state.anti_armour_releases(&data).is_empty());
        // The released points assault with the riflemen.
        let events = state
            .apply(
                &data,
                Side::Cw,
                Order::Assault {
                    target: hex("C4020"),
                },
            )
            .unwrap();
        let attackers = events
            .iter()
            .find_map(|e| match e {
                Event::Assault { attackers, .. } => Some(attackers.clone()),
                _ => None,
            })
            .expect("the assault");
        assert!(attackers.contains(&pid("unit:cw:1-rtr")));
        let a = &state.combat.assignments[&Side::Cw]
            .iter()
            .find(|a| a.piece == pid("unit:cw:1-rtr"))
            .unwrap()
            .clone();
        assert_eq!(
            (a.anti_armour.clone(), a.close_assault.clone()),
            (vec![alloc(Some("C4020"), 4)], vec![alloc(Some("C4020"), 3)])
        );
    }

    #[test]
    fn a_single_point_aimed_at_nothing_frees_none_14_23() {
        let data = graziani();
        let mut state = rtr_fires_at_nothing(&data, 1, true);
        assert!(state.anti_armour_releases(&data).is_empty());
        let err = state
            .apply(&data, Side::Cw, release("unit:cw:1-rtr", "C4020", 1))
            .unwrap_err();
        assert_eq!(err.case, "14.23");
    }

    #[test]
    fn without_the_module_nothing_is_released() {
        let data = graziani();
        let mut state = rtr_fires_at_nothing(&data, 6, false);
        assert!(state.anti_armour_releases(&data).is_empty());
        assert!(
            state
                .apply(&data, Side::Cw, release("unit:cw:1-rtr", "C4020", 3))
                .is_err()
        );
    }

    #[test]
    fn a_hex_that_holds_armour_frees_nothing_14_23() {
        let data = graziani();
        let mut state = with_tanks(&data);
        state.modules.no_armour_release = true;
        // Libyan tanks, if any, would stop it: give the hex an Italian
        // armoured unit by moving one there.
        let tank = state
            .pieces
            .values()
            .find(|p| {
                p.side == Side::Axis
                    && p.toe > 0
                    && state.parts(&data, p).iter().any(Part::armoured)
            })
            .map(|p| p.id.clone())
            .expect("an Italian armoured unit");
        state.pieces.get_mut(&tank).unwrap().location = Location::Hex(hex("C4020"));
        for (side, order) in [
            (Side::Cw, Order::GunPositions { forward: vec![] }),
            (Side::Axis, Order::GunPositions { forward: vec![] }),
            (Side::Cw, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Barrage { fires: vec![] }),
            (Side::Axis, Order::Pass),
            (
                Side::Cw,
                Order::AssignForces {
                    assignments: vec![
                        assign("unit:cw:1-krrc", vec![], vec![alloc(Some("C4020"), 6)]),
                        assign("unit:cw:1-rtr", vec![alloc(Some("C4020"), 6)], vec![]),
                    ],
                },
            ),
            (
                Side::Axis,
                Order::AssignForces {
                    assignments: vec![],
                },
            ),
        ] {
            state.apply(&data, side, order).unwrap();
        }
        assert!(state.anti_armour_releases(&data).is_empty());
    }

    #[test]
    fn the_close_assault_step_opens_for_a_release_with_no_assault_assigned_14_23() {
        let data = graziani();
        let mut state = rtr_fires_at_nothing_with(&data, 7, true, false);
        assert!(state.assaults_to_resolve().is_empty());
        state
            .apply(&data, Side::Cw, release("unit:cw:1-rtr", "C4020", 3))
            .unwrap();
        assert_eq!(state.assaults_to_resolve(), [hex("C4020")]);
        // Six of its seven points fired or assault: no probe (15.25).
        assert!(state.combat.probing.is_empty() && state.combat.probed.is_empty());
    }

    #[test]
    fn a_step_with_nothing_to_release_or_assault_is_skipped_as_before() {
        let data = graziani();
        let state = rtr_fires_at_nothing_with(&data, 7, false, false);
        assert_ne!(state.clock.segment, Some(Segment::CloseAssault));
    }

    #[test]
    fn only_the_phasing_side_sees_what_it_may_release_14_23() {
        use crate::view::{Aliases, view_for};
        let data = graziani();
        let state = rtr_fires_at_nothing(&data, 7, true);
        let a = Aliases::new([9; 32]);
        let cw = view_for(&state, &data, &a, Some(Side::Cw), false).unwrap();
        assert_eq!(cw["combat"]["no_armour"]["C4020"], 3);
        assert_eq!(cw["anti_armour_releases"].as_array().unwrap().len(), 1);
        for viewer in [Some(Side::Axis), None] {
            let v = view_for(&state, &data, &a, viewer, false).unwrap();
            assert!(v["combat"].get("no_armour").is_none(), "{viewer:?}");
            assert_eq!(
                v["anti_armour_releases"],
                serde_json::json!([]),
                "{viewer:?}"
            );
        }
    }
}
