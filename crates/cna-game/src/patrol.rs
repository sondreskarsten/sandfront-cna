//! Phase L, patrols (SPI 16.x; cna `rules/60-combat.md`, *Patrols and
//! reconnaissance*): the phasing player sends patrol points from eligible
//! units against an enemy hex. Nothing moves; three dice decide what the
//! patrol loses, what it learns and what it costs the hex patrolled.
//! The owner of the hex answers a patrol that learns something: he picks
//! the units he describes, may misstate their strength by two points and
//! may pass a dummy tank formation off as a tank battalion (16.45, 16.5x).
//! He also picks the unit that takes the objective loss (16.34).

use crate::clock::Phase;
use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::{Piece, PieceId, PieceKind};
use crate::state::{GameState, Pending};
use cna_data::characteristics::Equivalent;
use cna_data::map::HexId;
use cna_data::patrol::Revealed;
use cna_data::scenario::Side;
use cna_rules::movement::{Mobility, Step, Weather as StepWeather, step_cost};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

/// Points a hex may send in one patrol (16.13).
const PER_HEX: u32 = 2;
/// Points one patrol may send against its target (16.13).
const PER_TARGET: u32 = 3;
/// How far the target may be, in hexes (16.22).
const RANGE: u32 = 5;
/// A unit at this cohesion or worse supplies no points (16.14).
const COHESION_BAR: i32 = -8;
/// How far the owner may misstate a strength (16.51).
const MISSTATED: u32 = 2;
/// The light tanks whose points patrol (16.11, E-010), by chart row.
pub(crate) const LIGHT_TANKS: &[&str] = &[
    "weapon:it:cv-33-l3-35",
    "weapon:it:l-6-40",
    "weapon:cw:mark-vi-light",
    "weapon:cw:stuart-m3",
    "weapon:de:pz-i",
];

/// What this OpStage has recorded for phase L (16.21, 16.22); cleared as
/// a stage begins.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct StageRecord {
    /// Sides that fired anti-armour or close-assaulted this stage.
    #[serde(default, skip_serializing_if = "BTreeSet::is_empty")]
    pub fought: BTreeSet<Side>,
    /// Hexes barraged or bombed this stage: none may be patrolled (16.21).
    #[serde(default, skip_serializing_if = "BTreeSet::is_empty")]
    pub barraged: BTreeSet<HexId>,
    /// Patrol points sent this phase L, by the hex they left and by the
    /// hex they went against: 16.13's limits hold across every patrol of
    /// the phase, or two patrols would send what one may not.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub patrolled_from: BTreeMap<HexId, u32>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub patrolled_at: BTreeMap<HexId, u32>,
    /// Coastal groups that took their anti-aircraft point this stage.
    #[serde(default, skip_serializing_if = "BTreeSet::is_empty")]
    pub flak_added: BTreeSet<PieceId>,
}

impl StageRecord {
    pub(crate) fn is_empty(&self) -> bool {
        self.fought.is_empty()
            && self.barraged.is_empty()
            && self.patrolled_from.is_empty()
            && self.patrolled_at.is_empty()
            && self.flak_added.is_empty()
    }
}

/// A unit the defender describes to a patrol (16.5x): its counter, and
/// the TOE strength its owner states, within two points of the true one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Described {
    pub piece: PieceId,
    pub toe: u32,
    /// Whether the unit is motorised, once the report is made (16.51).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub motorised: Option<bool>,
}

/// One patrol's three rolls and what came of them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PatrolReport {
    pub side: Side,
    pub target: HexId,
    pub sources: Vec<(PieceId, u32)>,
    /// The Patrol Survival die as rolled; none when the target holds no
    /// combat units (16.31).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub survival_die: Option<u8>,
    /// Patrol points killed and captured.
    pub killed: u32,
    pub captured: u32,
    /// The Reconnaissance die; none for a wiped-out patrol.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recon_die: Option<u8>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub described: Vec<Described>,
    /// The Objective Loss die and the target's TOE points lost.
    pub objective_die: u8,
    pub objective_killed: u32,
    pub objective_captured: u32,
    /// The objective loss was a truck point, in a hex without combat
    /// units (16.34).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub objective_truck: bool,
}

/// What the owner of a patrolled hex may answer (16.45, 16.5x): the units
/// he may describe with their true strengths, how many he must, and the
/// names a dummy tank formation there may borrow (16.44).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PatrolQuestion {
    pub units: Vec<Described>,
    pub least: u32,
    pub most: u32,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub dummy_names: Vec<PieceId>,
}

/// A unit the phasing player may patrol with now, for the browser's
/// phase L panel: its hex, the points it may send (16.11, less what its
/// hex has already sent this phase, 16.13) and the hexes it could send
/// them against (16.22). Built from who holds each hex alone, which both
/// sides see (3.61).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PatrolSource {
    pub piece: PieceId,
    pub hex: HexId,
    pub points: u32,
    pub targets: Vec<HexId>,
}

/// Which kind of unit a piece is, for patrols.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Role {
    Combat,
    AntiAir,
    Engineer,
    Hq,
}

fn bad(case: &'static str, reason: impl Into<String>) -> Illegal {
    Illegal::new(case, reason)
}

/// The unit sheets write one tank in several ways ("CV33", "CV 33"): the
/// chart row it stands for decides.
fn light_tank(data: &Data, p: &Piece, weapon: &str) -> bool {
    p.nation
        .and_then(|n| data.weapons.resolve(n, weapon))
        .is_some_and(|row| LIGHT_TANKS.contains(&row.id.as_str()))
}

impl GameState {
    /// As a combat segment closes: whether the phasing player fired
    /// anti-armour or close-assaulted in it, and which hexes were
    /// barraged (16.21, 16.22).
    /// Only with the module on, so a game without it saves as before.
    pub(crate) fn record_for_patrols(&mut self) {
        if !self.modules.patrols {
            return;
        }
        if let Some(side) = self.phasing() {
            let fought = self.combat.assignments.get(&side).is_some_and(|all| {
                all.iter()
                    .flat_map(|a| a.anti_armour.iter().chain(&a.close_assault))
                    .any(|a| a.target.is_some() && a.points > 0)
            });
            if fought {
                self.stage_record.fought.insert(side);
            }
        }
        let barraged = self.combat.barraged.keys().cloned();
        self.stage_record.barraged.extend(barraged);
    }

    fn unit_type<'a>(&self, data: &'a Data, p: &Piece) -> Option<&'a str> {
        p.nation
            .zip(p.id_code.as_deref())
            .and_then(|(n, code)| data.chars.row(n, code))
            .map(|r| r.unit_type.as_str())
    }

    pub(crate) fn is_recce(&self, data: &Data, p: &Piece) -> bool {
        crate::sheet_notes::recce_vehicle(data, p).is_some()
    }

    /// TOE points `p` could send on patrol (16.11): all of a recce or
    /// motorised (or mechanised) infantry unit's, else its light tanks',
    /// an HQ's own included.
    pub(crate) fn patrol_points(&self, data: &Data, p: &Piece) -> u32 {
        if !matches!(p.kind, PieceKind::Combat | PieceKind::Hq)
            || p.hex().is_none() || p.cohesion.level <= COHESION_BAR
        {
            return 0;
        }
        let infantry = self
            .unit_type(data, p)
            .is_some_and(|t| t.starts_with("Infantry"));
        if self.is_recce(data, p) || (infantry && self.mobility(data, p).motorised()) {
            return p.toe;
        }
        p.weapons
            .iter()
            .filter(|w| light_tank(data, p, &w.weapon))
            .map(|w| w.points)
            .sum()
    }

    /// Patrol losses come off the points sent (16.31): a unit that sends
    /// only its light tanks loses light tanks.
    fn take_patrol_loss(
        &mut self,
        data: &Data,
        id: &PieceId,
        points: u32,
        events: &mut Vec<Event>,
    ) -> u32 {
        let p = &self.pieces[id];
        if self.patrol_points(data, p) == p.toe {
            return self.take_loss(id, points, events);
        }
        let mut taken = 0;
        while taken < points {
            let p = &self.pieces[id];
            let light = p
                .weapons
                .iter()
                .find(|w| w.points > 0 && light_tank(data, p, &w.weapon))
                .map(|w| w.weapon.clone());
            if light.is_none() || !self.take_loss_entry(id, light.as_deref()) {
                break;
            }
            taken += 1;
        }
        self.note_losses(id, taken, events);
        taken
    }

    fn role(&self, data: &Data, p: &Piece) -> Role {
        if p.kind == PieceKind::Hq {
            return Role::Hq;
        }
        match self.unit_type(data, p) {
            Some(t) if t.contains("Anti-air") => Role::AntiAir,
            Some(t) if t.starts_with("Engineer") || t.starts_with("Construction") => Role::Engineer,
            Some(t) if t.starts_with("Headquarters") => Role::Hq,
            _ => Role::Combat,
        }
    }

    /// The enemy's units in `hex` a patrol meets: combat units and HQs.
    /// Supply units and Rommel are neither described nor lose TOE here
    /// Truck rows are checked separately in trucks_at (§16.34).
    fn patrolled(&self, hex: &HexId, side: Side) -> Vec<PieceId> {
        self.pieces_at(hex)
            .into_iter()
            .filter(|p| {
                p.side == side.other() && matches!(p.kind, PieceKind::Combat | PieceKind::Hq)
            })
            .map(|p| p.id.clone())
            .collect()
    }

    /// Whether `side` may patrol in this phase L at all (16.21): it fired
    /// no anti-armour and made no close assault this stage.
    fn may_patrol(&self, side: Side) -> bool {
        self.modules.patrols && !self.stage_record.fought.contains(&side)
    }

    /// Every unit `player` may patrol with now and its targets (16.1x,
    /// 16.2x); empty outside its phase L. `apply` still judges a patrol:
    /// two sources' points together may break 16.13's limits.
    pub fn patrol_options(&self, data: &Data, player: Side) -> Vec<PatrolSource> {
        if self.clock.phase != Phase::Patrol
            || self.pending.is_some()
            || self.phasing() != Some(player)
            || !self.may_patrol(player)
        {
            return Vec::new();
        }
        let left_at = |h: &HexId| {
            PER_TARGET.saturating_sub(self.stage_record.patrolled_at.get(h).copied().unwrap_or(0))
        };
        let mut out = Vec::new();
        for p in self.pieces.values().filter(|p| p.side == player) {
            let Some(hex) = p.hex() else { continue };
            if self.weather_at(data, hex) != StepWeather::Normal {
                continue;
            }
            let sent = self
                .stage_record
                .patrolled_from
                .get(hex)
                .copied()
                .unwrap_or(0);
            let points = self
                .patrol_points(data, p)
                .min(PER_HEX.saturating_sub(sent));
            if points == 0 {
                continue;
            }
            let targets: Vec<HexId> = data
                .map
                .within(hex, RANGE)
                .into_iter()
                .filter(|h| self.patrol_target(player, h))
                .filter(|h| !self.stage_record.barraged.contains(h))
                .filter(|h| self.weather_at(data, h) == StepWeather::Normal)
                .filter(|h| left_at(h) > 0)
                .filter(|h| self.patrol_path(data, player, self.mobility(data, p), hex, h))
                .collect::<BTreeSet<_>>()
                .into_iter()
                .collect();
            if !targets.is_empty() {
                out.push(PatrolSource {
                    piece: p.id.clone(),
                    hex: hex.clone(),
                    points,
                    targets,
                });
            }
        }
        out
    }

    /// Whether phase L opens: patrols are allowed, and some eligible unit
    /// stands within range of an enemy-held hex not barraged this stage.
    pub(crate) fn patrols_to_send(&self, data: &Data) -> bool {
        let Some(side) = self.phasing() else {
            return false;
        };
        if !self.may_patrol(side) {
            return false;
        }
        let targets: BTreeSet<HexId> = self
            .pieces
            .values()
            .filter(|p| p.side == side.other() && p.kind.holds_ground())
            .filter_map(|p| p.hex().cloned())
            .chain(self.support.trucks.iter().filter(|(s, _)| *s == side.other()).map(|(_, h)| h.clone()))
            .filter(|h| !self.stage_record.barraged.contains(h))
            .filter(|h| self.weather_at(data, h) == StepWeather::Normal)
            .collect();
        if targets.is_empty() {
            return false;
        }
        let mut sources: Vec<(HexId, Mobility)> = Vec::new();
        for p in self.pieces.values() {
            if p.side == side
                && self.patrol_points(data, p) > 0
                && let Some(h) = p.hex()
                && self.weather_at(data, h) == StepWeather::Normal
            {
                let source = (h.clone(), self.mobility(data, p));
                if !sources.contains(&source) {
                    sources.push(source);
                }
            }
        }
        sources.iter().any(|(s, mobility)| {
            data.map
                .within(s, RANGE)
                .iter()
                .any(|h| targets.contains(h) && self.patrol_path(data, side, *mobility, s, h))
        })
    }

    /// A path of at most five hexes from `from` to `target` that avoids
    /// enemy-held hexes and enemy-controlled ones, bar the target's own
    /// ZOC (16.22).
    // Every hex next to an enemy-held one counts as enemy-controlled: the
    // patroller sees who holds a hex, not whether it could exert a ZOC
    // (its strength is hidden, 3.61), so a refusal must not tell it.
    fn patrol_path(
        &self,
        data: &Data,
        side: Side,
        mobility: Mobility,
        from: &HexId,
        target: &HexId,
    ) -> bool {
        let around_target: BTreeSet<HexId> = data.map.neighbours(target).into_iter().collect();
        let open = |h: &HexId| -> bool {
            if h == target {
                return true;
            }
            if self.holder(h) == Some(side.other()) {
                return false;
            }
            around_target.contains(h)
                || !data
                    .map
                    .neighbours(h)
                    .iter()
                    .any(|n| {
                        self.holder(n) == Some(side.other())
                            && self.could_exert(data, n)
                            && self.reaches(data, n, h)
                    })
        };
        let mut seen: BTreeSet<HexId> = BTreeSet::from([from.clone()]);
        let mut frontier = vec![from.clone()];
        for _ in 0..RANGE {
            let mut next = Vec::new();
            for h in &frontier {
                for n in data.map.neighbours(h) {
                    if seen.contains(&n) || !open(&n) || !self.patrol_step(data, mobility, h, &n) {
                        continue;
                    }
                    if n == *target {
                        return true;
                    }
                    seen.insert(n.clone());
                    next.push(n);
                }
            }
            frontier = next;
        }
        false
    }

    /// Whether the terrain lets a patrol of `mobility` go from `at` to `to`.
    fn patrol_step(&self, data: &Data, mobility: Mobility, at: &HexId, to: &HexId) -> bool {
        let (Some(from), Some(into)) = (data.map.hex(at), data.map.hex(to)) else {
            return false;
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
        step_cost(&data.terrain, mobility, &step).is_ok()
    }

    /// The checks of 16.1x and 16.2x, in the rules' order.
    fn check_patrol(
        &self,
        data: &Data,
        player: Side,
        sources: &[(PieceId, u32)],
        target: &HexId,
    ) -> Result<(), Illegal> {
        if !self.modules.patrols || self.clock.phase != Phase::Patrol {
            return Err(bad(
                "16.21",
                format!("patrols go out in phase L, not at {}", self.clock),
            ));
        }
        if self.phasing() != Some(player) {
            return Err(bad("16.21", "only the phasing player patrols"));
        }
        if !self.may_patrol(player) {
            return Err(bad(
                "16.21",
                "no patrol in a stage you fired anti-armour or close-assaulted",
            ));
        }
        if sources.is_empty() || sources.iter().any(|(_, n)| *n == 0) {
            return Err(bad("16.1", "a patrol sends at least one point a unit"));
        }
        let mut per_hex: BTreeMap<HexId, u32> = BTreeMap::new();
        let mut per_piece: BTreeMap<&PieceId, u32> = BTreeMap::new();
        for (id, n) in sources {
            let p = self
                .pieces
                .get(id)
                .filter(|p| p.side == player && matches!(p.kind, PieceKind::Combat | PieceKind::Hq))
                .ok_or_else(|| bad("16.11", format!("{id} is not one of your combat units")))?;
            let hex = p
                .hex()
                .ok_or_else(|| bad("16.11", format!("{id} is not on the map")))?;
            if p.cohesion.level <= COHESION_BAR {
                return Err(bad(
                    "16.14",
                    format!("{id} is at cohesion {} and cannot patrol", p.cohesion.level),
                ));
            }
            let can = self.patrol_points(data, p);
            if can == 0 {
                return Err(bad(
                    "16.11",
                    format!("{id} has no recce, light tank or motorised infantry points"),
                ));
            }
            let asked = per_piece.entry(id).or_insert(0);
            *asked += n;
            if *asked > can {
                return Err(bad(
                    "16.11",
                    format!("{id} has {can} patrol points, not {asked}"),
                ));
            }
            let from = per_hex.entry(hex.clone()).or_insert(0);
            *from += n;
            let sent = self
                .stage_record
                .patrolled_from
                .get(hex)
                .copied()
                .unwrap_or(0);
            if sent + *from > PER_HEX {
                return Err(bad(
                    "16.13",
                    format!("at most {PER_HEX} patrol points leave {hex}"),
                ));
            }
            if self.weather_at(data, hex) != StepWeather::Normal {
                return Err(bad(
                    "16.17",
                    format!("no patrol starts in a storm at {hex}"),
                ));
            }
        }
        let total: u32 = sources.iter().map(|(_, n)| n).sum::<u32>()
            + self
                .stage_record
                .patrolled_at
                .get(target)
                .copied()
                .unwrap_or(0);
        if total > PER_TARGET {
            return Err(bad(
                "16.13",
                format!("at most {PER_TARGET} patrol points go against one hex, not {total}"),
            ));
        }
        if !self.patrol_target(player, target) {
            return Err(bad("16.22", format!("{target} holds no enemy unit")));
        }
        if self.weather_at(data, target) != StepWeather::Normal {
            return Err(bad(
                "16.17",
                format!("no patrol enters a storm at {target}"),
            ));
        }
        if self.stage_record.barraged.contains(target) {
            return Err(bad(
                "16.22",
                format!("{target} was barraged this stage and cannot be patrolled"),
            ));
        }
        for id in per_piece.keys() {
            let p = &self.pieces[*id];
            let hex = p.hex().expect("checked on the map");
            if !self.patrol_path(data, player, self.mobility(data, p), hex, target) {
                return Err(bad(
                    "16.22",
                    format!(
                        "no path of {RANGE} hexes or fewer from {hex} to {target} clear of the enemy that {id} can go"
                    ),
                ));
            }
        }
        Ok(())
    }

    /// `Order::Patrol` (16.x): the checks, then the three dice.
    pub(crate) fn patrol(
        &mut self,
        data: &Data,
        player: Side,
        sources: &[(PieceId, u32)],
        target: &HexId,
        exclude: &[PieceId],
    ) -> Result<Vec<Event>, Illegal> {
        self.check_patrol(data, player, sources, target)?;
        let mut events = Vec::new();
        let enemy = player.other();
        let sent: u32 = sources.iter().map(|(_, n)| n).sum();
        for (id, n) in sources {
            let hex = self.pieces[id].hex().cloned().expect("checked on the map");
            *self.stage_record.patrolled_from.entry(hex).or_insert(0) += n;
        }
        *self
            .stage_record
            .patrolled_at
            .entry(target.clone())
            .or_insert(0) += sent;
        let defenders = self.patrolled(target, player);
        let combat_present = defenders
            .iter()
            .any(|id| self.role(data, &self.pieces[id]) == Role::Combat);

        // 1. Patrol Survival (16.31, 16.6).
        let mut survival_die = None;
        let (mut killed, mut captured) = (0, 0);
        if combat_present {
            let die = self.rng.d6();
            survival_die = Some(die);
            let all_recce = sources
                .iter()
                .all(|(id, _)| self.is_recce(data, &self.pieces[id]));
            let modifier = if all_recce {
                data.patrol.survival.recce_only_modifier
            } else {
                0
            };
            let row = data
                .patrol
                .survival
                .row(i32::from(die) + modifier)
                .expect("patrol-survival.json has a row for every modified die");
            killed = row.killed.min(sent);
            captured = row.captured.min(sent - killed);
            let mut owed = killed + captured;
            for (id, n) in sources {
                if owed == 0 {
                    break;
                }
                owed -= self.take_patrol_loss(data, id, owed.min(*n), &mut events);
            }
            if captured > 0 {
                self.capture_prisoners(data, enemy, target, captured, &mut events);
            }
        }
        let surviving = sent - killed - captured;

        // 2. Reconnaissance (16.5x, 16.7): the owner answers.
        let mut report = PatrolReport {
            side: player,
            target: target.clone(),
            sources: sources.to_vec(),
            survival_die,
            killed,
            captured,
            recon_die: None,
            described: Vec::new(),
            objective_die: 0,
            objective_killed: 0,
            objective_captured: 0,
            objective_truck: false,
        };
        if surviving > 0 {
            let die = self.rng.d6();
            report.recon_die = Some(die);
            let count = match data.patrol.reconnaissance.revealed(die, surviving) {
                Revealed::Count(n) => n,
                Revealed::All(_) => u32::MAX,
            };
            if count > 0 {
                self.pending = Some(Pending::PatrolReport {
                    side: enemy,
                    count,
                    exclude: exclude.to_vec(),
                    report: Box::new(report.clone()),
                });
                if self.patrol_question(data).is_some_and(|q| q.most > 0) {
                    return Ok(events);
                }
                self.pending = None;
            }
        }
        self.patrol_objective(data, report, &mut events);
        Ok(events)
    }

    /// What the patrol at hand asks the owner of the hex, if one does.
    pub(crate) fn patrol_question(&self, data: &Data) -> Option<PatrolQuestion> {
        let Some(Pending::PatrolReport {
            side,
            count,
            exclude,
            report,
        }) = &self.pending
        else {
            return None;
        };
        let here: Vec<&Piece> = self
            .patrolled(&report.target, side.other())
            .iter()
            .map(|id| &self.pieces[id])
            .collect();
        let combat = here.iter().any(|p| self.role(data, p) == Role::Combat);
        let mut open: Vec<&Piece> = here
            .into_iter()
            .filter(|p| !combat || !matches!(self.role(data, p), Role::Hq | Role::AntiAir))
            .collect();
        // Battalions alone where there are any (16.53).
        let battalion = |p: &&Piece| p.equivalent == Some(Equivalent::Battalion);
        if open.iter().any(battalion) {
            open.retain(battalion);
        }
        open.retain(|p| !exclude.contains(&p.id));
        open.sort_by_key(|p| p.id.clone());
        let dummy_names: Vec<PieceId> = if self.dummy_tank_hexes(*side).contains(&report.target) {
            self.pieces
                .values()
                .filter(|p| p.side == *side && battalion(p) && !exclude.contains(&p.id))
                .filter(|p| self.unit_type(data, p).is_some_and(|t| t.starts_with("Tank")))
                .filter(|p| p.hex() != Some(&report.target))
                .map(|p| p.id.clone())
                .collect()
        } else {
            Vec::new()
        };
        let units = open.len() as u32;
        Some(PatrolQuestion {
            units: open
                .into_iter()
                .map(|p| Described {
                    piece: p.id.clone(),
                    toe: p.toe,
                    motorised: None,
                })
                .collect(),
            least: units.min(*count),
            most: (units + u32::from(!dummy_names.is_empty())).min(*count),
            dummy_names,
        })
    }

    /// `Order::DescribeToPatrol`, or a pass: the first units, truly.
    pub(crate) fn describe_to_patrol(
        &mut self,
        data: &Data,
        answer: Option<(&[Described], Option<&Described>)>,
    ) -> Result<Vec<Event>, Illegal> {
        let question = self
            .patrol_question(data)
            .ok_or_else(|| bad("16.5", "no patrol waits for a report"))?;
        let mut told: Vec<Described>;
        let mut dummy = None;
        match answer {
            None => {
                told = question.units;
                told.truncate(question.least as usize);
            }
            Some((units, claimed)) => {
                told = units.to_vec();
                for (i, d) in units.iter().enumerate() {
                    let Some(actual) = question.units.iter().find(|u| u.piece == d.piece) else {
                        return Err(bad("16.52", format!("{} is no unit to describe", d.piece)));
                    };
                    if units[..i].iter().any(|u| u.piece == d.piece) {
                        return Err(bad("16.5", format!("{} is described twice", d.piece)));
                    }
                    if d.toe.abs_diff(actual.toe) > MISSTATED {
                        return Err(bad(
                            "16.51",
                            format!("the strength of {} is stated within {MISSTATED} points", d.piece),
                        ));
                    }
                }
                if let Some(d) = claimed {
                    if !question.dummy_names.contains(&d.piece) {
                        return Err(bad(
                            "16.45",
                            format!("no dummy tank formation here goes by the name of {}", d.piece),
                        ));
                    }
                    dummy = Some(d.clone());
                }
                let n = units.len() as u32 + u32::from(dummy.is_some());
                if n < question.least || n > question.most {
                    return Err(bad(
                        "16.5",
                        format!("the patrol is told of {} units, not {n}", question.least),
                    ));
                }
            }
        }
        let Some(Pending::PatrolReport { report, .. }) = self.pending.take() else {
            unreachable!("asked above");
        };
        let mut report = *report;
        // 12.24: a described unit is identified to the patroller (R-182).
        self.identify(report.side, told.iter().map(|d| d.piece.clone()));
        told.extend(dummy);
        told.sort_by_key(|d| d.piece.clone());
        for d in &mut told {
            d.motorised = Some(self.mobility(data, &self.pieces[&d.piece]).motorised());
        }
        report.described = told;
        let mut events = Vec::new();
        self.patrol_objective(data, report, &mut events);
        Ok(events)
    }

    /// 3. Objective Loss (16.34, 16.8). A choice among several units is
    /// their owner's.
    fn patrol_objective(&mut self, data: &Data, mut report: PatrolReport, events: &mut Vec<Event>) {
        let die = self.rng.d6();
        let row = data
            .patrol
            .objective_loss
            .row(i32::from(die))
            .expect("objective-loss.json has a row for every die");
        report.objective_die = die;
        report.objective_killed = row.killed;
        report.objective_captured = row.captured;
        let sent: u32 = report.sources.iter().map(|(_, n)| n).sum();
        if report.killed + report.captured == sent {
            report.objective_killed += report.objective_captured;
            report.objective_captured = 0;
        }
        let victims = self.patrol_victims(data, report.side, &report.target);
        let owed = report.objective_killed + report.objective_captured;
        if owed > 0 && victims.len() > 1 {
            self.pending = Some(Pending::PatrolLoss {
                side: report.side.other(),
                pieces: victims,
                report: Box::new(report),
            });
            return;
        }
        self.settle_patrol(data, report, victims.first(), events);
    }

    /// The units one of which takes the objective loss: the combat units,
    /// or else no unit where a truck point stands, or else anti-aircraft
    /// units, engineers and headquarters in that order (16.34).
    fn patrol_victims(&self, data: &Data, side: Side, target: &HexId) -> Vec<PieceId> {
        let mut by_role: BTreeMap<Role, Vec<PieceId>> = BTreeMap::new();
        for id in self.patrolled(target, side) {
            let p = &self.pieces[&id];
            if p.toe > 0 {
                by_role.entry(self.role(data, p)).or_default().push(id);
            }
        }
        match by_role.into_iter().next() {
            Some((role, _)) if role != Role::Combat && self.trucks_at(side.other(), target) => {
                Vec::new()
            }
            Some((_, ids)) => ids,
            None => Vec::new(),
        }
    }

    /// Whether `hex` holds a unit or a truck convoy of the enemy (16.22, 16.34).
    fn patrol_target(&self, side: Side, hex: &HexId) -> bool {
        match self.holder(hex) {
            Some(holder) => holder == side.other(),
            None => (self.combined && self.trucks_at(side.other(), hex))
                || self.has_supply_convoy(side.other(), hex),
        }
    }

    fn has_supply_convoy(&self, side: Side, hex: &HexId) -> bool {
        self.supply_convoys.get(&side).is_some_and(|rows|
            rows.iter().any(|c| &c.hex == hex && c.total() > 0))
    }

    fn trucks_at(&self, side: Side, hex: &HexId) -> bool {
        if self.combined {
            return self.support.trucks.contains(&(side, hex.clone()));
        }
        self.motorisation
            .get(&side)
            .and_then(|m| m.get(&hex.to_string()))
            .is_some_and(|n| *n > 0)
            || self.has_supply_convoy(side, hex)
    }

    /// `Order::TakePatrolLoss`, or a pass: the first of the units.
    pub(crate) fn take_objective_loss(
        &mut self,
        data: &Data,
        piece: Option<&PieceId>,
    ) -> Result<Vec<Event>, Illegal> {
        let Some(Pending::PatrolLoss { pieces, .. }) = &self.pending else {
            return Err(bad("16.34", "no patrol loss waits to be taken"));
        };
        let victim = piece.unwrap_or(&pieces[0]).clone();
        if !pieces.contains(&victim) {
            return Err(bad(
                "16.34",
                format!("the loss does not come from {victim}"),
            ));
        }
        let Some(Pending::PatrolLoss { report, .. }) = self.pending.take() else {
            unreachable!("matched above");
        };
        let mut events = Vec::new();
        self.settle_patrol(data, *report, Some(&victim), &mut events);
        Ok(events)
    }

    fn settle_patrol(
        &mut self,
        data: &Data,
        mut report: PatrolReport,
        victim: Option<&PieceId>,
        events: &mut Vec<Event>,
    ) {
        let enemy = report.side.other();
        let owed = report.objective_killed + report.objective_captured;
        let taken = match victim {
            Some(id) if owed > 0 => self.take_loss(id, owed, events),
            _ => 0,
        };
        if owed > 0 && victim.is_none() && self.trucks_at(enemy, &report.target) {
            report.objective_truck = true;
            // The support ledger takes a real truck point off by the event.
            if let Some(m) = self.motorisation.get_mut(&enemy)
                && let Some(n) = m.get_mut(&report.target.to_string())
            {
                *n = n.saturating_sub(owed);
                if *n == 0 {
                    m.remove(&report.target.to_string());
                }
            } else if let Some(convoy) = self.supply_convoys.get_mut(&enemy).and_then(|rows|
                rows.iter_mut().find(|c| c.hex == report.target && c.total() > 0))
            {
                convoy.lose_to_patrol();
            }
        } else {
            report.objective_captured = report.objective_captured.min(taken);
            report.objective_killed = taken - report.objective_captured;
            if report.objective_captured > 0 {
                self.capture_prisoners(
                    data,
                    report.side,
                    &report.target,
                    report.objective_captured,
                    events,
                );
            }
        }
        events.insert(0, Event::Patrolled(Box::new(report)));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::movement::test_support::{hex, moving, pid};
    use crate::order::{Allocation, Assignment, Order};
    use crate::piece::Location;

    fn graziani() -> Data {
        Data::load("grazianis-offensive").unwrap()
    }

    const KRRC: &str = "unit:cw:1-krrc";

    /// The Commonwealth's phase K, patrols on, 1 KRRC (on foot)
    /// at C4021 beside the Axis in C4020.
    fn at_repair(data: &Data) -> GameState {
        let mut state = moving(data, 3, Side::Cw);
        state.modules.patrols = true;
        state.pieces.get_mut(&pid(KRRC)).unwrap().location = Location::Hex(hex("C4021"));
        state.clock.phase = Phase::Repair;
        state.clock.segment = None;
        state
    }

    fn at_patrol(data: &Data) -> GameState {
        let mut state = at_repair(data);
        state.apply(data, Side::Cw, Order::Pass).unwrap();
        assert_eq!(state.clock.phase, Phase::Patrol);
        state
    }

    fn patrol(sources: &[(&str, u32)], target: &str) -> Order {
        Order::Patrol {
            sources: sources.iter().map(|(p, n)| (pid(p), *n)).collect(),
            target: hex(target),
            exclude: vec![],
        }
    }

    const HUS: &str = "unit:cw:11-hus";
    const AUSCAV: &str = "unit:cw:6-auscav";

    fn put(state: &mut GameState, id: &str, at: &str) {
        state.pieces.get_mut(&pid(id)).unwrap().location = Location::Hex(hex(at));
    }

    /// 11 Hussars (recce, 6 points) beside the Axis in C4020.
    fn hussars(data: &Data) -> GameState {
        let mut state = at_patrol(data);
        put(&mut state, HUS, "C4021");
        state
    }

    /// Sends the patrol; the Axis passes on whatever it is asked.
    fn send(state: &mut GameState, data: &Data, order: Order) -> Vec<Event> {
        let mut events = state.apply(data, Side::Cw, order).unwrap();
        while let Some(p) = state.pending.clone() {
            assert_eq!(p.side(), Side::Axis);
            events.extend(state.apply(data, Side::Axis, Order::Pass).unwrap());
        }
        events
    }

    fn refusal(state: &mut GameState, data: &Data, order: Order) -> Illegal {
        let before = serde_json::to_string(&*state).unwrap();
        let e = state.apply(data, Side::Cw, order).unwrap_err();
        assert_eq!(serde_json::to_string(&*state).unwrap(), before);
        e
    }

    #[test]
    fn phase_l_opens_after_a_stage_with_no_assault_and_stays_skipped_after_one_16_21() {
        let data = graziani();
        let state = at_patrol(&data);
        assert_eq!(state.clock.phase, Phase::Patrol);
        let mut fought = at_repair(&data);
        fought.stage_record.fought.insert(Side::Cw);
        fought.apply(&data, Side::Cw, Order::Pass).unwrap();
        assert_ne!(fought.clock.phase, Phase::Patrol);
        // A storm over every source keeps it shut (16.17).
        let mut storm = at_repair(&data);
        storm.weather = crate::state::Weather::Sandstorm { sheets: vec!['C'] };
        storm.apply(&data, Side::Cw, Order::Pass).unwrap();
        assert_ne!(storm.clock.phase, Phase::Patrol);
        // Off without the module, as old saves play.
        let mut old = at_repair(&data);
        old.modules.patrols = false;
        old.apply(&data, Side::Cw, Order::Pass).unwrap();
        assert_ne!(old.clock.phase, Phase::Patrol);
        // Pass ends phase L.
        let mut state = state;
        state.apply(&data, Side::Cw, Order::Pass).unwrap();
        assert_ne!(state.clock.phase, Phase::Patrol);
    }

    #[test]
    fn a_combat_segment_with_anti_armour_or_assault_records_the_stage_fought() {
        let data = graziani();
        let mut state = at_repair(&data);
        state.clock.phase = Phase::MovementCombat;
        state.combat.assignments.insert(
            Side::Cw,
            vec![Assignment {
                piece: pid(KRRC),
                anti_armour: vec![],
                close_assault: vec![Allocation {
                    target: None,
                    points: 3,
                }],
            }],
        );
        state.combat.barraged.insert(hex("C4120"), 4);
        state.record_for_patrols();
        assert!(state.stage_record.fought.is_empty(), "nothing aimed");
        assert!(state.stage_record.barraged.contains(&hex("C4120")));
        state.combat.assignments.get_mut(&Side::Cw).unwrap()[0].close_assault[0].target =
            Some(hex("C4020"));
        state.record_for_patrols();
        assert!(state.stage_record.fought.contains(&Side::Cw));
        state.start_stage();
        assert!(state.stage_record.is_empty());
    }

    #[test]
    fn each_eligibility_limit_refuses_16_1x_16_2x() {
        let data = graziani();
        let mut state = hussars(&data);
        // Not phase L.
        let mut early = at_repair(&data);
        put(&mut early, HUS, "C4021");
        refusal(&mut early, &data, patrol(&[(HUS, 1)], "C4020"));
        // Not the phasing player.
        assert!(
            state
                .apply(&data, Side::Axis, patrol(&[(HUS, 1)], "C4020"))
                .is_err()
        );
        // Infantry on foot sends no points.
        let e = refusal(&mut state, &data, patrol(&[(KRRC, 1)], "C4020"));
        assert_eq!(e.case, "16.11");
        // More points than the unit has.
        let mut weak = hussars(&data);
        weak.pieces.get_mut(&pid(HUS)).unwrap().toe = 1;
        assert_eq!(
            refusal(&mut weak, &data, patrol(&[(HUS, 2)], "C4020")).case,
            "16.11"
        );
        // Two a hex.
        let e = refusal(&mut state, &data, patrol(&[(HUS, 3)], "C4020"));
        assert_eq!(e.case, "16.13");
        // Three a target.
        let mut pooled = hussars(&data);
        put(&mut pooled, AUSCAV, "C4022");
        let e = refusal(
            &mut pooled,
            &data,
            patrol(&[(HUS, 2), (AUSCAV, 2)], "C4020"),
        );
        assert_eq!(e.case, "16.13");
        assert!(e.reason.contains("at most 3"));
        // Cohesion -8.
        let mut shaken = hussars(&data);
        shaken.pieces.get_mut(&pid(HUS)).unwrap().cohesion.level = -8;
        assert_eq!(
            refusal(&mut shaken, &data, patrol(&[(HUS, 1)], "C4020")).case,
            "16.14"
        );
        // A storm on the sheet.
        let mut storm = hussars(&data);
        storm.weather = crate::state::Weather::Sandstorm { sheets: vec!['C'] };
        assert_eq!(
            refusal(&mut storm, &data, patrol(&[(HUS, 1)], "C4020")).case,
            "16.17"
        );
        // No enemy in the target.
        assert_eq!(
            refusal(&mut state, &data, patrol(&[(HUS, 1)], "C3922")).case,
            "16.22"
        );
        // Barraged this stage.
        let mut barraged = hussars(&data);
        barraged.stage_record.barraged.insert(hex("C4020"));
        assert_eq!(
            refusal(&mut barraged, &data, patrol(&[(HUS, 1)], "C4020")).case,
            "16.22"
        );
        // Too far.
        let mut far = hussars(&data);
        put(&mut far, HUS, "E1730");
        let e = refusal(&mut far, &data, patrol(&[(HUS, 1)], "C4020"));
        assert!(e.reason.contains("no path"), "{e:?}");
        // And the patrol the limits allow goes out.
        send(&mut state, &data, patrol(&[(HUS, 2)], "C4020"));
    }

    #[test]
    fn the_hex_and_target_limits_hold_across_the_phases_patrols_16_13() {
        let data = graziani();
        // Two a hex: one point now, two more refused, one more allowed.
        let mut state = hussars(&data);
        send(&mut state, &data, patrol(&[(HUS, 1)], "C4020"));
        assert_eq!(
            refusal(&mut state, &data, patrol(&[(HUS, 2)], "C4020")).case,
            "16.13"
        );
        send(&mut state, &data, patrol(&[(HUS, 1)], "C4020"));
        // Three a target, pooled from two hexes over two patrols.
        let mut pooled = hussars(&data);
        put(&mut pooled, AUSCAV, "C4022");
        send(&mut pooled, &data, patrol(&[(HUS, 2)], "C4020"));
        let e = refusal(&mut pooled, &data, patrol(&[(AUSCAV, 2)], "C4020"));
        assert!(e.reason.contains("at most 3"), "{e:?}");
        send(&mut pooled, &data, patrol(&[(AUSCAV, 1)], "C4020"));
        // The next stage starts afresh.
        pooled.start_stage();
        assert!(pooled.stage_record.is_empty());
    }

    #[test]
    fn patrol_options_offer_each_eligible_unit_its_points_and_targets() {
        let data = graziani();
        let mut state = hussars(&data);
        let options = state.patrol_options(&data, Side::Cw);
        let hus = options
            .iter()
            .find(|o| o.piece == pid(HUS))
            .expect("11 Hussars may patrol");
        assert_eq!(hus.hex, hex("C4021"));
        assert_eq!(hus.points, PER_HEX, "6 TOE, but two a hex");
        assert!(hus.targets.contains(&hex("C4020")));
        assert!(!hus.targets.contains(&hex("C3922")), "no enemy there");
        // Every target offered is one the engine takes.
        for t in &hus.targets {
            let mut probe = state.clone();
            probe
                .apply(&data, Side::Cw, patrol(&[(HUS, 1)], t.as_str()))
                .unwrap_or_else(|e| panic!("{t}: {e:?}"));
        }
        // On foot, 1 KRRC has no points to offer.
        assert!(options.iter().all(|o| o.piece != pid(KRRC)));
        // Not the Axis's, and none once the hex has sent its two.
        assert!(state.patrol_options(&data, Side::Axis).is_empty());
        send(&mut state, &data, patrol(&[(HUS, 2)], "C4020"));
        assert!(
            state
                .patrol_options(&data, Side::Cw)
                .iter()
                .all(|o| o.hex != hex("C4021"))
        );
        // Nor outside phase L.
        assert!(at_repair(&data).patrol_options(&data, Side::Cw).is_empty());
        // The view carries them to their owner alone.
        let fresh = hussars(&data);
        let aliases = crate::view::Aliases::new([3; 32]);
        let cw = crate::view::view_for(&fresh, &data, &aliases, Some(Side::Cw), false).unwrap();
        let listed = cw["patrol_options"]
            .as_array()
            .expect("the Commonwealth's options");
        assert!(listed.iter().any(|o| o["piece"] == HUS && o["points"] == 2));
        let axis = crate::view::view_for(&fresh, &data, &aliases, Some(Side::Axis), false).unwrap();
        assert!(axis.get("patrol_options").is_none());
        assert_eq!(
            crate::view::leaks(&fresh, &cw, Side::Axis),
            Vec::<String>::new()
        );
    }

    fn report(events: &[Event]) -> PatrolReport {
        events
            .iter()
            .find_map(|e| match e {
                Event::Patrolled(r) => Some((**r).clone()),
                _ => None,
            })
            .expect("a patrol report")
    }

    #[test]
    fn the_three_rolls_apply_each_table_row_16_6_to_16_8() {
        let data = graziani();
        let t = &data.patrol;
        let mut survival_rows = BTreeSet::new();
        let mut objective_rows = BTreeSet::new();
        let mut wiped_seen = false;
        let base = hussars(&data);
        for seed in 0..80 {
            let mut state = base.clone();
            state.rng = crate::rng::GameRng::new(seed);
            let toe_before = state.pieces[&pid(HUS)].toe;
            let defenders = state.patrolled(&hex("C4020"), Side::Cw);
            let enemy_toe: u32 = defenders.iter().map(|id| state.pieces[id].toe).sum();
            let events = send(&mut state, &data, patrol(&[(HUS, 1)], "C4020"));
            let r = report(&events);
            // All recce: one off the die.
            let die = r.survival_die.expect("combat units in C4020");
            let row = t.survival.row(i32::from(die) - 1).unwrap();
            survival_rows.insert((row.killed, row.captured));
            assert_eq!(r.killed, row.killed.min(1));
            assert_eq!(r.captured, row.captured.min(1 - r.killed));
            assert_eq!(
                state.pieces[&pid(HUS)].toe,
                toe_before - r.killed - r.captured
            );
            let wiped = r.killed + r.captured == 1;
            let o = t.objective_loss.row(i32::from(r.objective_die)).unwrap();
            objective_rows.insert((o.killed, o.captured));
            if wiped {
                wiped_seen = true;
                assert_eq!(r.recon_die, None, "a wiped-out patrol learns nothing");
                assert!(r.described.is_empty());
                assert_eq!(r.objective_captured, 0, "its captures read as kills");
                assert_eq!(r.objective_killed, o.killed + o.captured);
            } else {
                let Revealed::Count(n) = t.reconnaissance.revealed(r.recon_die.unwrap(), 1) else {
                    panic!("one point never reveals all")
                };
                assert_eq!(r.described.len(), n as usize);
                assert!(
                    r.described.iter().all(|d| {
                        data.chars
                            .row(
                                state.pieces[&d.piece].nation.unwrap(),
                                state.pieces[&d.piece].id_code.as_deref().unwrap(),
                            )
                            .is_some_and(|row| row.unit_type != "Headquarters")
                    }),
                    "no HQ while combat units are present"
                );
                assert_eq!(
                    (r.objective_killed, r.objective_captured),
                    (o.killed, o.captured)
                );
            }
            let after: u32 = defenders.iter().map(|id| state.pieces[id].toe).sum();
            assert_eq!(enemy_toe - after, r.objective_killed + r.objective_captured);
        }
        // All recce, the die never reads 6: the both-lost row is out of reach.
        assert_eq!(survival_rows.len(), 3, "{survival_rows:?}");
        assert!(!survival_rows.contains(&(1, 1)));
        assert_eq!(objective_rows.len(), 3, "{objective_rows:?}");
        assert!(wiped_seen);
    }

    #[test]
    fn described_units_are_battalions_first_and_never_an_excluded_one_16_53() {
        let data = graziani();
        let base = hussars(&data);
        for seed in 0..40 {
            let mut state = base.clone();
            state.rng = crate::rng::GameRng::new(seed);
            let exclude = vec![pid("unit:it:ix-libyan-bn")];
            let before = state.pieces.clone();
            let events = send(&mut state, &data, Order::Patrol {
                        sources: vec![(pid(HUS), 2)],
                        target: hex("C4020"),
                        exclude: exclude.clone(),
                    });
            let r = report(&events);
            assert!(r.described.iter().all(|d| !exclude.contains(&d.piece)));
            assert!(
                r.described
                    .iter()
                    .all(|d| { state.pieces[&d.piece].equivalent == Some(Equivalent::Battalion) }),
                "six battalions outnumber any roll on two points"
            );
            for d in &r.described {
                assert_eq!(d.toe, before[&d.piece].toe, "stated exactly");
            }
        }
    }

    #[test]
    fn described_units_are_identified_to_the_patroller_for_its_barrages_r182() {
        let data = graziani();
        let mut base = hussars(&data);
        base.modules.blind_barrage = true;
        let mut seen = false;
        for seed in 0..20 {
            let mut state = base.clone();
            state.rng = crate::rng::GameRng::new(seed);
            let events = send(&mut state, &data, Order::Patrol {
                        sources: vec![(pid(HUS), 2)],
                        target: hex("C4020"),
                        exclude: vec![],
                    });
            let described: BTreeSet<PieceId> = report(&events)
                .described
                .iter()
                .map(|d| d.piece.clone())
                .collect();
            let known = state.identified.get(&Side::Cw).cloned().unwrap_or_default();
            assert_eq!(known, described, "seed {seed}");
            seen |= !described.is_empty();
        }
        assert!(seen, "some seed describes a unit");
    }

    #[test]
    fn the_enemy_sees_the_descriptions_and_nothing_more_3_61_16_5x() {
        let data = graziani();
        let base = hussars(&data);
        let aliases = crate::view::Aliases::new([3; 32]);
        let mut described = false;
        for seed in 0..30 {
            let mut state = base.clone();
            state.rng = crate::rng::GameRng::new(seed);
            let events = send(&mut state, &data, patrol(&[(HUS, 2)], "C4020"));
            let r = report(&events);
            described |= !r.described.is_empty();
            for viewer in [Side::Cw, Side::Axis] {
                let seen = crate::view::events_for(&state, &aliases, &events, Some(viewer), false);
                let patrolled: Vec<_> = seen
                    .iter()
                    .filter(|v| v.get("patrolled").is_some())
                    .collect();
                assert_eq!(patrolled.len(), 1, "public to both");
                for v in &seen {
                    assert_eq!(
                        crate::view::leaks(&state, v, viewer.other()),
                        Vec::<String>::new(),
                        "{v}"
                    );
                }
            }
            // The described TOE is the one internal let through.
            let cw = crate::view::events_for(&state, &aliases, &events, Some(Side::Cw), false);
            let p = cw.iter().find(|v| v.get("patrolled").is_some()).unwrap();
            assert_eq!(
                p["patrolled"]["described"].as_array().map_or(0, Vec::len),
                r.described.len()
            );
            // The Axis's own losses stay its own.
            assert!(
                cw.iter().all(|v| v.get("losses").is_none_or(|l| {
                    state.pieces[&PieceId::from(l["piece"].as_str().unwrap().to_owned())].side
                        == Side::Cw
                })),
                "{cw:?}"
            );
        }
        assert!(described);
    }

    #[test]
    fn a_supply_unit_in_the_target_is_never_described_nor_loses_toe() {
        let data = graziani();
        let mut base = hussars(&data);
        let supply = base
            .pieces
            .values()
            .find(|p| p.side == Side::Axis && p.kind.is_supply())
            .map(|p| p.id.clone())
            .expect("an Axis supply unit");
        base.pieces.get_mut(&supply).unwrap().location = Location::Hex(hex("C4020"));
        for seed in 0..30 {
            let mut state = base.clone();
            state.rng = crate::rng::GameRng::new(seed);
            let events = send(&mut state, &data, patrol(&[(HUS, 2)], "C4020"));
            assert!(report(&events).described.iter().all(|d| d.piece != supply));
            assert_eq!(state.pieces[&supply].toe, base.pieces[&supply].toe);
        }
    }

    #[test]
    fn a_unit_that_sends_its_light_tanks_loses_light_tanks_16_31() {
        let data = graziani();
        let mut s = moving(&data, 3, Side::Cw);
        let id = pid("unit:cw:1-6-rajrf");
        let p = s.pieces.get_mut(&id).unwrap();
        p.toe = 6;
        p.weapons = vec![
            cna_data::oa::ToeEntry {
                weapon: "Mark VI Light".to_owned(),
                points: 2,
            },
            cna_data::oa::ToeEntry {
                weapon: "A13 Cruiser".to_owned(),
                points: 4,
            },
        ];
        assert_eq!(s.patrol_points(&data, &s.pieces[&id]), 2);
        let mut events = Vec::new();
        assert_eq!(s.take_patrol_loss(&data, &id, 2, &mut events), 2);
        let left: Vec<(String, u32)> = s.pieces[&id]
            .weapons
            .iter()
            .map(|w| (w.weapon.clone(), w.points))
            .collect();
        assert!(left.contains(&("A13 Cruiser".to_owned(), 4)), "{left:?}");
        assert_eq!(s.patrol_points(&data, &s.pieces[&id]), 0);
    }

    #[test]
    fn an_hq_sends_its_own_light_tanks_16_11() {
        let data = graziani();
        let mut s = moving(&data, 3, Side::Axis);
        let id = pid("unit:it:aresca-1st-regt-hq");
        let hex = s
            .pieces
            .values()
            .find_map(|p| p.hex().cloned())
            .expect("a piece on the map");
        let p = s.pieces.get_mut(&id).unwrap();
        assert_eq!(p.kind, PieceKind::Hq);
        p.location = crate::piece::Location::Hex(hex);
        assert_eq!(s.patrol_points(&data, &s.pieces[&id]), 1);
    }

    #[test]
    fn every_light_tank_of_the_unit_sheets_patrols_16_11() {
        for (slug, id) in [
            ("grazianis-offensive", "unit:it:xxil-tank-bn"),
            ("grazianis-offensive", "unit:it:lxiil-tank-bn"),
        ] {
            let data = Data::load(slug).unwrap();
            let state = moving(&data, 3, Side::Axis);
            let p = &state.pieces[&pid(id)];
            assert_eq!(state.patrol_points(&data, p), p.toe, "{id}");
            assert!(p.toe > 0);
        }
    }

    /// A patrol of the 11 Hussars on C4020, over seeds until `want` holds
    /// of the state it leaves.
    fn until(base: &GameState, data: &Data, want: impl Fn(&GameState) -> bool) -> GameState {
        for seed in 0..200 {
            let mut state = base.clone();
            state.rng = crate::rng::GameRng::new(seed);
            state
                .apply(data, Side::Cw, patrol(&[(HUS, 2)], "C4020"))
                .unwrap();
            if want(&state) {
                return state;
            }
        }
        panic!("no seed does it");
    }

    fn describe(units: Vec<Described>, dummy: Option<Described>) -> Order {
        Order::DescribeToPatrol { units, dummy }
    }

    #[test]
    fn the_owner_picks_the_units_he_describes_and_may_misstate_two_points_16_51_16_52() {
        let data = graziani();
        let mut base = hussars(&data);
        base.modules.blind_barrage = true;
        let state = until(&base, &data, |s| {
            s.patrol_question(&data).is_some_and(|q| q.least == 1)
        });
        let q = state.patrol_question(&data).unwrap();
        assert_eq!((q.least, q.most), (1, 1));
        assert!(q.units.len() > 1);
        let last = q.units.last().unwrap().clone();
        let try_with = |order: Order| {
            let mut s = state.clone();
            s.apply(&data, Side::Axis, order).map(|_| s)
        };
        assert_eq!(try_with(describe(vec![], None)).unwrap_err().case, "16.5");
        assert_eq!(
            try_with(describe(q.units[..2].to_vec(), None)).unwrap_err().case,
            "16.5"
        );
        let told = |toe: u32| Described {
            piece: last.piece.clone(),
            toe,
            motorised: None,
        };
        assert_eq!(
            try_with(describe(vec![told(last.toe + 3)], None))
                .unwrap_err()
                .case,
            "16.51"
        );
        assert_eq!(
            try_with(describe(vec![], Some(told(last.toe))))
                .unwrap_err()
                .case,
            "16.45",
            "no dummy stands there"
        );
        let s = try_with(describe(vec![told(last.toe + 2)], None)).unwrap();
        assert!(s.identified[&Side::Cw].contains(&last.piece));
        // The Commonwealth is asked nothing and sees no list.
        let aliases = crate::view::Aliases::new([3; 32]);
        let view =
            |side| crate::view::view_for(&state, &data, &aliases, Some(side), false).unwrap();
        assert!(view(Side::Axis).get("patrol_question").is_some());
        assert!(view(Side::Cw).get("patrol_question").is_none());
        assert!(state.clone().apply(&data, Side::Cw, Order::Pass).is_err());
    }

    #[test]
    fn a_dummy_tank_formation_passes_for_a_tank_battalion_of_any_strength_16_45() {
        let data = graziani();
        let mut base = hussars(&data);
        base.dummy_tanks
            .insert(Side::Axis, BTreeSet::from([hex("C4020")]));
        let mut state = until(&base, &data, |s| {
            s.patrol_question(&data).is_some_and(|q| q.least == 1)
        });
        let q = state.patrol_question(&data).unwrap();
        let name = q.dummy_names.first().expect("a tank battalion").clone();
        let false_tanks = Described {
            piece: name.clone(),
            toe: 40,
            motorised: None,
        };
        let events = state
            .apply(&data, Side::Axis, describe(vec![], Some(false_tanks.clone())))
            .unwrap();
        if state.pending.is_none() {
            let r = report(&events);
            assert_eq!((&r.described[0].piece, r.described[0].toe), (&name, 40));
        }
        assert!(
            state
                .identified
                .get(&Side::Cw)
                .is_none_or(|known| !known.contains(&name)),
            "the real battalion is not found out"
        );
    }

    #[test]
    fn the_owner_picks_the_combat_unit_that_takes_the_loss_16_34() {
        let data = graziani();
        let base = hussars(&data);
        let mut state = None;
        for seed in 0..200 {
            let mut s = base.clone();
            s.rng = crate::rng::GameRng::new(seed);
            s.apply(&data, Side::Cw, patrol(&[(HUS, 2)], "C4020"))
                .unwrap();
            if matches!(s.pending, Some(Pending::PatrolReport { .. })) {
                s.apply(&data, Side::Axis, Order::Pass).unwrap();
            }
            if s.pending.is_some() {
                state = Some(s);
                break;
            }
        }
        let mut state = state.expect("some seed costs the Axis a point");
        let Some(Pending::PatrolLoss { pieces, .. }) = state.pending.clone() else {
            panic!("{:?}", state.pending)
        };
        assert!(pieces.len() > 1);
        let aliases = crate::view::Aliases::new([3; 32]);
        let cw = crate::view::view_for(&state, &data, &aliases, Some(Side::Cw), false).unwrap();
        assert!(cw["pending"]["patrol-loss"].get("pieces").is_none());
        let last = pieces.last().unwrap().clone();
        let before = state.pieces[&last].toe;
        let e = state
            .clone()
            .apply(&data, Side::Axis, Order::TakePatrolLoss { piece: pid(HUS) })
            .unwrap_err();
        assert_eq!(e.case, "16.34");
        state
            .apply(&data, Side::Axis, Order::TakePatrolLoss { piece: last.clone() })
            .unwrap();
        assert!(state.pieces[&last].toe < before);
        assert!(state.pending.is_none());
    }

    #[test]
    fn a_truck_point_goes_where_no_combat_unit_stands_16_34() {
        let data = graziani();
        let mut base = hussars(&data);
        // One anti-aircraft unit or headquarters alone in the hex.
        let at = hex("C4020");
        let here: Vec<PieceId> = base
            .pieces
            .values()
            .filter(|p| p.side == Side::Axis && p.hex() == Some(&at))
            .map(|p| p.id.clone())
            .collect();
        for id in &here {
            let p = &base.pieces[id];
            if base.role(&data, p) == Role::Combat {
                base.pieces.get_mut(id).unwrap().location = Location::Hex(hex("C3520"));
            }
        }
        put(&mut base, "unit:it:maletti-div-hq", "C4020");
        base.motorisation
            .entry(Side::Axis)
            .or_default()
            .insert(at.to_string(), 5);
        let enemy: u32 = base.pieces.values().filter(|p| p.side == Side::Axis).map(|p| p.toe).sum();
        let mut lost = false;
        for seed in 0..60 {
            let mut state = base.clone();
            state.rng = crate::rng::GameRng::new(seed);
            let r = report(&send(&mut state, &data, patrol(&[(HUS, 1)], "C4020")));
            assert_eq!(r.survival_die, None);
            let owed = r.objective_killed + r.objective_captured;
            assert_eq!(state.motorisation[&Side::Axis]["C4020"], 5 - owed);
            assert_eq!(r.objective_truck, owed > 0);
            let after: u32 = state.pieces.values().filter(|p| p.side == Side::Axis).map(|p| p.toe).sum();
            assert_eq!(after, enemy);
            lost |= owed > 0;
        }
        assert!(lost);
    }

    #[test]
    fn a_patrol_goes_only_where_its_unit_can_16_22() {
        let data = graziani();
        let state = hussars(&data);
        let shut = data
            .map
            .within(&hex("C4021"), 12)
            .into_iter()
            .find(|h| {
                data.map
                    .neighbours(h)
                    .into_iter()
                    .any(|n| !state.patrol_step(&data, Mobility::Recce, h, &n))
            });
        assert!(shut.is_some(), "some hexside near the frontier is shut");
    }

    #[test]
    fn a_hex_bombed_from_the_air_is_not_patrolled_16_21() {
        let data = graziani();
        let mut state = hussars(&data);
        state.combined = true;
        state
            .resolve_support(&data, r#"[{"kind":"bombed","amount":0,"hex":"C4020"}]"#)
            .unwrap();
        state.combined = false;
        assert_eq!(
            refusal(&mut state, &data, patrol(&[(HUS, 1)], "C4020")).case,
            "16.22"
        );
    }

    #[test]
    fn a_hex_with_only_a_truck_convoy_is_a_target_and_loses_the_truck_16_34() {
        let data = graziani();
        let mut state = hussars(&data);
        let empty = hex("C3922");
        let there: Vec<PieceId> = state.pieces_at(&empty).iter().map(|p| p.id.clone()).collect();
        for id in there {
            state.pieces.get_mut(&id).unwrap().location = Location::Hex(hex("E1730"));
        }
        assert!(!state.patrol_target(Side::Cw, &empty));
        state.combined = true;
        state.support.trucks.insert((Side::Axis, empty.clone()));
        assert!(state.patrol_target(Side::Cw, &empty));
        assert!(!state.patrol_target(Side::Axis, &empty));
        assert!(state.patrol_victims(&data, Side::Cw, &empty).is_empty());
    }

    #[test]
    fn a_bare_headquarters_shuts_only_its_own_hex_16_22() {
        let data = graziani();
        let mut state = hussars(&data);
        for p in state.pieces.values_mut().filter(|p| p.side == Side::Axis) {
            p.location = Location::Hex(hex("A2802"));
        }
        let hq = pid("unit:it:maletti-div-hq");
        let (from, to) = (hex("C3516"), hex("C3519"));
        let open = |s: &GameState| s.patrol_path(&data, Side::Cw, Mobility::Recce, &from, &to);
        assert!(open(&state));
        for n in data.map.neighbours(&hex("C3517")) {
            if n != from && n != hex("C3518") && n != hex("C3517") {
                state.pieces.get_mut(&hq).unwrap().location = Location::Hex(n);
                assert!(open(&state));
            }
        }
    }
}
