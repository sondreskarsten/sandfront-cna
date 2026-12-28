//! Move orders (SPI 8.1x, 6.1x): a stack moves hex by hex in a movement
//! segment, each step priced by `cna_rules::movement::step_cost` for
//! every piece in it, the stack paying the dearest (R-004); CP over the
//! CPA earns DP at once (6.21); a foot unit never spends past 150 % of
//! its CPA in its own half (8.1x).

use crate::clock::{Phase, Segment};
use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::{Location, Piece, PieceId, PieceKind, Reserve};
use crate::reach::Purpose;
use crate::state::{GameState, Pending, Weather};
use crate::zoc::Zoc;
use cna_data::characteristics::{Mark, Rating};
use cna_data::cp::Cp;
use cna_data::map::{HexId, Terrain};
use cna_data::oa::ReconVehicle;
use cna_data::scenario::Side;
use cna_rules::movement::{Mobility, Step, Weather as StepWeather, step_cost};

/// The Commonwealth never goes west of Marble Arch, A2109 (8.1x).
const MARBLE_ARCH_COL: u8 = 9;

/// A priced path: the hexes the stack will enter with each step's cost,
/// whether it first breaks off from contact, and where it has to pause
/// for a ZOC declaration (the hex it was about to enter, the hexes to
/// ask about).
#[derive(Debug, Default)]
pub(crate) struct Plan {
    pub(crate) steps: Vec<(HexId, Cp)>,
    pub(crate) break_off: bool,
    /// §13.22 also charges a defender when the enemy brought a zone to it
    /// after contact markers were set. This never changes movement markers.
    pub(crate) retreat_zoc: bool,
    pub(crate) interrupt: Option<(HexId, Vec<HexId>)>,
    /// The last step enters an enemy ZOC (10.2x).
    pub(crate) ends_in_zoc: bool,
}

/// A stack as a plan prices it: who it is, how each piece moves, and
/// whether it breaks off first.
#[derive(Debug)]
pub(crate) struct Mover {
    voluntary: bool,
    pub(crate) side: Side,
    /// A combat unit is in it, so it may enter an enemy ZOC (10.29).
    pub(crate) combat: bool,
    pub(crate) break_off: bool,
    /// Rommel alone, retreating: enemy ZOC neither stops nor holds him
    /// and he pays no break-off (31.0).
    pub(crate) free_of_zoc: bool,
    /// A raider goes in among the enemy to raid (27.42).
    raiding: bool,
    mobilities: Vec<Mobility>,
    pub(crate) pieces: Vec<PieceId>,
}

/// Where a stack starts from, as far as ZOC goes.
#[derive(Debug)]
pub(crate) enum Start {
    /// Standing in an enemy ZOC (true) or clear of one.
    In(bool),
    /// Next to these enemy hexes that have not declared (10.16).
    Undeclared(Vec<HexId>),
}

fn pace(data: &Data, p: &Piece) -> Option<Rating> {
    let printed = p.cpa.as_ref()?;
    // Emplaced guns, printed 0, never move whatever they are.
    let fixed = printed.mark == Some(Mark::KeepsCpa) || printed.value == Some(0);
    if !matches!(p.kind, PieceKind::Combat | PieceKind::Hq) || fixed {
        return None;
    }
    let held = p.weapons.iter().filter(|w| w.points > 0);
    let points: u32 = held.clone().map(|w| w.points).sum();
    let slowest = held
        .filter_map(|w| data.weapons.resolve(p.nation?, &w.weapon)?.cpa.clone())
        .chain((points < p.toe).then(|| printed.clone()))
        .min_by_key(|r| r.value)?;
    (slowest.value != printed.value).then_some(slowest)
}

/// A stack whose move an enemy's answer interrupts, and the hex the
/// whole move began in.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct Paused {
    pub pieces: Vec<PieceId>,
    pub start: HexId,
}

impl GameState {
    /// Ends the pause of a stack the enemy has answered: what does not
    /// move on in `moving` has stopped and checks for breakdown (21.24).
    /// Returns where the move of `moving` began, if it was paused.
    pub(crate) fn stop_paused(
        &mut self,
        data: &Data,
        moving: &[PieceId],
        events: &mut Vec<Event>,
    ) -> Option<HexId> {
        let Paused { pieces, start } = self.paused.take()?;
        let goes_on = !moving.is_empty() && moving.iter().all(|id| pieces.contains(id));
        let rest: Vec<PieceId> = pieces
            .into_iter()
            .filter(|id| !(goes_on && moving.contains(id)) && self.pieces.contains_key(id))
            .collect();
        if !rest.is_empty() {
            self.check_breakdown(data, &rest, &start, events);
        }
        goes_on.then_some(start)
    }

    /// The weather over a hex (29.4x, 29.5x). A sandstorm spares the
    /// delta and the sea (29.41, 29.46).
    pub(crate) fn weather_at(&self, data: &Data, hex: &HexId) -> StepWeather {
        match &self.weather {
            Weather::Sandstorm { sheets }
                if sheets.contains(&hex.sheet())
                    && !data.map.hex(hex).is_some_and(|h| matches!(h.terrain, Terrain::Delta | Terrain::Sea)) =>
            {
                StepWeather::Sandstorm
            }
            Weather::Rainstorm { sheets } if sheets.contains(&hex.sheet()) => {
                StepWeather::Rainstorm
            }
            _ => StepWeather::Normal,
        }
    }

    /// The CPA a piece moves on this stage: its `base_cpa` and what
    /// Rommel lends it (R-137).
    pub(crate) fn cpa(&self, piece: &Piece) -> Option<u32> {
        self.base_cpa(piece).map(|c| c + piece.rommel_cpa)
    }

    /// The CPA a piece has of its own (6.1x): its printed allowance, or
    /// for a parent the slowest unit attached to it, nested attachments
    /// included (3.32, 6.15); none for a printed 0, which cannot move on its
    /// own. A supply unit moves on 15 with its motorisation points, else
    /// not at all (32.5x). Whether a unit is motorised and 8.17's cap go
    /// by this, not by Rommel's bonus (R-137).
    pub(crate) fn base_cpa(&self, piece: &Piece) -> Option<u32> {
        // The points carrying a supply unit move it at CPA 15 (32.5x).
        if piece.kind == PieceKind::Raider {
            return Some(crate::raiders::RAIDER_CPA);
        }
        if self.escorted_sas(piece) {
            return Some(crate::commando::SAS_CPA_WITH_LRDG);
        }
        if piece.kind.is_supply() {
            return (self.modules.abstract_supply && piece.motorised >= piece.supply_transport_needed() && !piece.flown)
                .then_some(15);
        }
        let mut cpa = self.riding_cpa(piece)
            .map(|c| c as i32)
            .or_else(|| self.gun_cpa(piece))
            .or_else(|| piece.allowance().and_then(|r| r.value));
        if cpa.is_none() && !Self::counterless_group(piece) {
            return None;
        }
        if let Some(unit) = piece.id.unit()
        {
            let mut heads = vec![unit];
            while let Some(head) = heads.pop() {
                for q in self.attached_to(&head) {
                    if q.location != piece.location {
                        continue;
                    }
                    if let Some(v) = self
                        .riding_cpa(q)
                        .map(|c| c as i32)
                        .or_else(|| q.allowance().and_then(|r| r.value))
                        && v > 0
                    {
                        cpa = Some(cpa.map_or(v, |own| own.min(v)));
                    }
                    if let Some(u) = q.id.unit() {
                        heads.push(u);
                    }
                }
            }
        }
        // A counterless group takes its components' minimum without imposing
        // a ceiling. Before its first attachment is charged, an empty HQ
        // has the rules engine's 30 CPA fallback (R/derived.R).
        let cpa = cpa.unwrap_or(30);
        (cpa > 0).then_some(u32::try_from(cpa).unwrap_or(0))
    }

    /// Reads every unit's CPA off the weapons it holds now (4.46): the
    /// slowest one's. Points beyond the listed weapons keep the row's.
    pub(crate) fn pace_all(&mut self, data: &Data) {
        for p in self.pieces.values_mut() {
            p.pace = pace(data, p);
        }
    }

    /// Enemy units at cohesion −26 or worse next to `at` surrender when
    /// a combat piece of `pieces` comes alongside, whatever its size
    /// (6.26, R-001).
    pub(crate) fn surrender_collapsed(
        &mut self,
        data: &Data,
        pieces: &[PieceId],
        at: &HexId,
        events: &mut Vec<Event>,
    ) {
        let Some(side) = pieces
            .iter()
            .map(|id| &self.pieces[id])
            .find(|p| self.is_combatant(p))
            .map(|p| p.side)
        else {
            return;
        };
        let near = data.map.neighbours(at);
        let gone: Vec<PieceId> = self
            .pieces
            .values()
            .filter(|p| {
                p.side != side
                    && matches!(p.kind, PieceKind::Combat | PieceKind::Hq)
                    && (p.cohesion.collapsed(&self.ruleset) || (self.support.pasta.contains(&p.id) && p.cohesion.level <= -10))
                    && p.hex().is_some_and(|h| near.contains(h))
            })
            .map(|p| p.id.clone())
            .collect();
        if gone.is_empty() {
            return;
        }
        let prisoners = self.prisoner_points(data, &gone);
        let spoils = self.spoils(data, &gone);
        self.capture_motorised(&gone, side, at, events);
        for id in &gone {
            self.surrender(id, events);
        }
        events.push(Event::Surrendered { pieces: gone });
        self.capture_prisoners(data, side, at, prisoners, events);
        self.capture_spoils(side, at, spoils, events);
    }

    /// A foot unit on its motorisation points moves as medium trucks:
    /// 20 carrying infantry, 15 a gun (R-123).
    fn riding_cpa(&self, piece: &Piece) -> Option<u32> {
        if !self.modules.abstract_supply && !self.combined {
            return None;
        }
        crate::organisation::riding(piece).map(|c| {
            if let Some(cpa)=self.theatre.motor_cpa.get(&piece.id){return *cpa;}
            if c == cna_rules::supply::Carrying::Gun {
                15
            } else {
                20
            }
        })
    }

    /// How a piece moves on the chart: foot at CPA 10 or less (8.1x),
    /// recce by its characteristics row, any other vehicle.
    pub(crate) fn mobility(&self, data: &Data, piece: &Piece) -> Mobility {
        // A raider moves as a recce vehicle (27.32).
        if piece.kind == PieceKind::Raider {
            return Mobility::Recce;
        }
        if self.escorted_sas(piece) {
            return Mobility::Recce;
        }
        if self.base_cpa(piece).is_none_or(|c| c <= 10) {
            return Mobility::Foot;
        }
        // Infantry on light trucks, whose allowance is 25 (54.2), and
        // motorcycles go where light trucks go (3.4, 8.44, 8.45).
        if piece.id.unit().is_some_and(|u| u.motorcycle())
            || crate::organisation::riding(piece).is_some() && self.theatre.motor_cpa.get(&piece.id) == Some(&25)
        {
            return Mobility::LightVehicle;
        }
        let recce = piece
            .nation
            .zip(piece.id_code.as_deref())
            .and_then(|(n, code)| data.chars.row(n, code))
            .is_some_and(|r| {
                r.unit_type.contains("Recce") || r.unit_type.contains("Reconnaissance")
            });
        // The desert patrols ride trucks: no recce vehicle of theirs is printed.
        let trucks = crate::sheet_notes::recce_vehicle(data, piece) == Some(ReconVehicle::Truck);
        if recce && !trucks {
            Mobility::Recce
        } else {
            Mobility::Vehicle
        }
    }

    /// The hex a stack to move stands on, after checking it is the
    /// player's, together, and able to move.
    pub(crate) fn moving_stack(
        &self,
        player: Side,
        pieces: &[PieceId],
        phasing: bool,
    ) -> Result<HexId, Illegal> {
        let Some(first) = pieces.first() else {
            return Err(Illegal::new("8.1x", "no pieces to move"));
        };
        let mut from: Option<HexId> = None;
        for (i, id) in pieces.iter().enumerate() {
            if pieces[..i].contains(id) {
                return Err(Illegal::new("8.1x", format!("{id} is listed twice")));
            }
            let p = self
                .pieces
                .get(id)
                .ok_or_else(|| Illegal::new("8.1x", format!("{id}: no such piece")))?;
            if p.side != player {
                return Err(Illegal::new("8.1x", format!("{id} is not {player}'s")));
            }
            let Location::Hex(h) = &p.location else {
                return Err(Illegal::new("8.1x", format!("{id} is not on the map")));
            };
            match &from {
                None => from = Some(h.clone()),
                Some(f) if f != h => {
                    return Err(Illegal::new(
                        "8.1x",
                        format!("{id} is at {h}, not with {first} at {f}"),
                    ));
                }
                Some(_) => {}
            }
            self.able_to_move(p)?;
            if phasing && !self.may_continue(id) {
                return Err(Illegal::new(
                    "8.2x",
                    format!(
                        "{id} ended the last movement segment more than two hexes from any enemy combat unit and may not move again this phase"
                    ),
                ));
            }
        }
        // In the movement segment a supply unit goes only with a friendly
        // combat unit, which it starts and ends stacked with (32.31): both
        // unmoved this segment, or one it has moved with.
        let kind = |id: &PieceId| self.pieces[id].kind;
        let escorted = |s: &PieceId| {
            pieces.iter().any(|c| {
                self.is_combatant(&self.pieces[c])
                    && if self.moved.contains(s) {
                        self.escorts.get(s).is_some_and(|e| e.contains(c))
                    } else {
                        !self.moved.contains(c)
                    }
            })
        };
        if phasing
            && pieces
                .iter()
                .any(|id| kind(id).is_supply() && !escorted(id))
        {
            return Err(Illegal::new(
                "32.31",
                "a supply unit moves in the movement segment only with a friendly combat unit it started the segment with",
            ));
        }
        Ok(from.expect("at least one piece"))
    }

    /// Whether a piece may move voluntarily at all.
    pub(crate) fn able_to_move(&self, p: &Piece) -> Result<(), Illegal> {
        match p.kind {
            PieceKind::Combat | PieceKind::Hq | PieceKind::Raider => {}
            PieceKind::Workshop => {
                return Err(Illegal::new(
                    "5.2",
                    format!("{}: a tank squadron moves in phase K, with the towing", p.id),
                ));
            }
            PieceKind::GroundSupport if matches!(self.pending, Some(Pending::Reaction { .. })) => {}
            PieceKind::GroundSupport => {
                return Err(Illegal::new(
                    "35.12",
                    format!("{}: a ground support unit moves in the truck convoy phase", p.id),
                ));
            }
            PieceKind::Ship => {
                return Err(Illegal::new(
                    "30.1x",
                    format!("{}: a ship does not move; it is placed in phase E", p.id),
                ));
            }
            PieceKind::Blockship => {
                return Err(Illegal::new(
                    "30.17",
                    format!("{}: the San Giorgio is immobile", p.id),
                ));
            }
            PieceKind::Commander => {
                if self.rommel_recalled {
                    return Err(Illegal::new(
                        "31.0",
                        format!("{}: Rommel is in Germany this Game-Turn", p.id),
                    ));
                }
            }
            PieceKind::SupplyUnit | PieceKind::DummySupplyUnit => {
                if !self.modules.abstract_supply {
                    return Err(Illegal::new(
                        "32.x",
                        format!("{}: supply units are inert without abstract supply", p.id),
                    ));
                }
                if p.motorised < p.supply_transport_needed() {
                    return Err(Illegal::new(
                        "32.31",
                        format!(
                            "{}: a supply unit moves only with its motorisation points",
                            p.id
                        ),
                    ));
                }
            }
        }
        if self.cpa(p).is_none() {
            return Err(Illegal::new(
                "6.1x",
                format!("{}: a CPA of 0 cannot move on its own", p.id),
            ));
        }
        if p.cohesion.collapsed(&self.ruleset) || (self.support.pasta.contains(&p.id) && p.cohesion.level <= -10) {
            return Err(Illegal::new(
                "6.26",
                format!(
                    "{} is at cohesion {}: it cannot move",
                    p.id, p.cohesion.level
                ),
            ));
        }
        self.garrison_held(p)?;
        self.training_allows(p, matches!(self.pending, Some(Pending::Reaction { .. })))?;
        if p.reserve == Some(Reserve::II) {
            return Err(Illegal::new(
                "18.2x",
                format!("{} is in Reserve II and may not move until released", p.id),
            ));
        }
        Ok(())
    }

    /// Whether a stack is making a Reserve I shift (18.2x): every piece
    /// in Reserve I, or none of them.
    fn reserve_shift(&self, pieces: &[PieceId]) -> Result<bool, Illegal> {
        let in_reserve = |id: &PieceId| self.pieces[id].reserve == Some(Reserve::I);
        let n = pieces.iter().filter(|id| in_reserve(id)).count();
        if n != 0 && n != pieces.len() {
            return Err(Illegal::new(
                "18.2x",
                "a unit in reserve moves only with units in reserve",
            ));
        }
        Ok(n != 0)
    }

    /// Water limits chosen movement in either half (§6.14, §52.52, §52.6).
    /// This is separate from the ordinary 150% limit in the unit's own half.
    pub(crate) fn water_margin(&self, pieces: &[PieceId]) -> Option<(Cp, &'static str)> {
        pieces.iter().filter_map(|id| {
            let case = if self.support.dry_infantry.contains(id) {
                "52.52"
            } else if self.support.pasta.contains(id) {
                "52.6"
            } else {
                return None;
            };
            let p = &self.pieces[id];
            Some((Cp::whole(self.cpa(p)?).saturating_sub(p.cp_spent), case))
        }).min()
    }

    pub(crate) fn check_chosen_water(&self, pieces: &[PieceId], moving: Cp) -> Result<(), Illegal> {
        if let Some((left, case)) = self.water_margin(pieces)
            && moving > left
        {
            return Err(Illegal::new(case, format!(
                "Short of water. This stack can choose at most {left} more movement CP."
            )));
        }
        Ok(())
    }

    /// Prices a path for a stack: the hexes entered and what each step
    /// costs the stack (the dearest piece's price, R-004), with the ZOC
    /// rules of 10.2x: entering an enemy ZOC adds nothing and ends the move,
    /// never straight from one ZOC into another, and a non-combat stack
    /// never into one unoccupied (10.29). The plan stops short of a hex
    /// next to enemy units that have not said whether they exert a ZOC
    /// (10.16).
    pub(crate) fn plan(
        &self,
        data: &Data,
        pieces: &[PieceId],
        from: &HexId,
        path: &[HexId],
    ) -> Result<Plan, Illegal> {
        self.plan_with(data, pieces, from, path, Purpose::Move)
    }

    /// `plan` for a `purpose`: a forced retreat may leave an enemy ZOC it
    /// entered this segment, being no voluntary move (15.82), a reaction
    /// the ZOC the mover brought to it (R-139), and Rommel retreating
    /// alone ignores enemy ZOC (31.0).
    pub(crate) fn plan_with(
        &self,
        data: &Data,
        pieces: &[PieceId],
        from: &HexId,
        path: &[HexId],
        purpose: Purpose,
    ) -> Result<Plan, Illegal> {
        if path.is_empty() {
            return Err(Illegal::new("8.1x", "an empty path"));
        }
        let mover = self.mover(data, pieces, purpose);
        let mut plan = Plan {
            break_off: mover.break_off,
            ..Plan::default()
        };
        let mut at_in_zoc = match self.start(data, &mover, from, purpose)? {
            Start::In(in_zoc) => in_zoc,
            Start::Undeclared(hexes) => {
                // The first step is checked before the move is parked on
                // the declaration: an order that could never be taken is
                // refused, not logged (8.1x).
                self.entry(data, &mover, from, &path[0])?;
                plan.interrupt = Some((path[0].clone(), hexes));
                return Ok(plan);
            }
        };
        plan.retreat_zoc = purpose == Purpose::RetreatBeforeAssault && at_in_zoc;
        plan.break_off |= plan.retreat_zoc;
        let mut at = from.clone();
        for to in path {
            let (cost, zoc) = self.step_into(data, &mover, &at, to, at_in_zoc)?;
            match zoc {
                Zoc::Undeclared(hexes) => {
                    plan.interrupt = Some((to.clone(), hexes));
                    return Ok(plan);
                }
                Zoc::Exerts => {
                    plan.steps.push((to.clone(), cost));
                    plan.ends_in_zoc = true;
                    if path.last() != Some(to) {
                        return Err(Illegal::new(
                            "10.2x",
                            format!("{to} is in an enemy ZOC: the move ends there"),
                        ));
                    }
                    return Ok(plan);
                }
                Zoc::Clear => {}
            }
            at_in_zoc = false;
            plan.steps.push((to.clone(), cost));
            at = to.clone();
        }
        Ok(plan)
    }

    /// Whether the stack is desert raiders, or an LRDG with the SAS Brigade
    /// it escorts out of sight (27.32, 27.88).
    pub(crate) fn on_patrol(&self, pieces: &[PieceId]) -> bool {
        let raider = |id: &PieceId| self.pieces[id].kind == PieceKind::Raider;
        pieces.iter().any(raider)
            && pieces.iter().all(|id| raider(id) || self.escorted_sas(&self.pieces[id]))
    }

    /// The fixed facts about a stack a plan for `purpose` prices.
    pub(crate) fn mover(&self, data: &Data, pieces: &[PieceId], purpose: Purpose) -> Mover {
        // Raiders need not stop in enemy ZOC (27.32), at the risk of
        // being spotted.
        let free_of_zoc = (matches!(
            purpose,
            Purpose::RetreatBeforeAssault | Purpose::ForcedRetreat
        ) && !self.rommel_recalled
            && pieces
                .iter()
                .all(|id| self.pieces[id].kind == PieceKind::Commander))
            || self.on_patrol(pieces);
        Mover {
            voluntary: matches!(purpose, Purpose::Move | Purpose::React),
            side: self.pieces[&pieces[0]].side,
            combat: !free_of_zoc && pieces.iter().any(|id| self.is_combatant(&self.pieces[id])),
            // A stack in contact or engaged breaks off before it moves
            // (8.6x). Contact only exists in an enemy ZOC; an engaged
            // unit need not be in one, so this is the pieces' state, not
            // the hex's.
            break_off: !free_of_zoc
                && pieces
                    .iter()
                    .any(|id| self.pieces[id].contact || self.pieces[id].engaged),
            free_of_zoc,
            raiding: false,
            mobilities: pieces
                .iter()
                .map(|id| self.mobility(data, &self.pieces[id]))
                .collect(),
            pieces: pieces.to_vec(),
        }
    }

    /// Where the stack stands: in an enemy ZOC it either breaks off or
    /// is stopped (10.22), unless another friendly combat unit there
    /// cancels the ZOC (10.26), as it did when the stack entered; next
    /// to enemy units that have not said whether they exert one, the
    /// move waits (10.16). A defender may leave before assault by
    /// paying to break off (13.22). Reactions and forced retreats keep
    /// their own rules. None of these waives the zone-to-zone check.
    pub(crate) fn start(
        &self,
        data: &Data,
        mover: &Mover,
        from: &HexId,
        purpose: Purpose,
    ) -> Result<Start, Illegal> {
        if mover.free_of_zoc {
            return Ok(Start::In(false));
        }
        Ok(match self.zoc_at(data, from, mover.side) {
            Zoc::Exerts => {
                let cancelled = self.friendly_combat_in(from, mover.side, &mover.pieces);
                if !mover.break_off && !cancelled
                    && !mover.pieces.iter().all(|id| self.probe_exit.get(id) == Some(from))
                    && !matches!(
                    purpose, Purpose::ForcedRetreat | Purpose::React | Purpose::RetreatBeforeAssault
                ) {
                    return Err(Illegal::new(
                        "10.2x",
                        format!(
                            "{} entered an enemy ZOC at {from} this segment and stays until a later one",
                            mover.pieces[0]
                        ),
                    ));
                }
                Start::In(!cancelled)
            }
            Zoc::Clear => Start::In(false),
            Zoc::Undeclared(hexes) => Start::Undeclared(hexes),
        })
    }

    /// One step of the stack from `at` into `to`: what it costs (the
    /// dearest piece's price, R-004) and the enemy ZOC it finds there,
    /// with the refusals of 8.1x, the chart, and 10.2x: never straight
    /// from one ZOC into another, and a non-combat stack never into one
    /// unoccupied (10.29). A ZOC adds nothing to the price of the hex
    /// (10.22), which is paid all the same (8.11, chart 6.3).
    pub(crate) fn step_into(
        &self,
        data: &Data,
        mover: &Mover,
        at: &HexId,
        to: &HexId,
        at_in_zoc: bool,
    ) -> Result<(Cp, Zoc), Illegal> {
        let hex = self.entry(data, mover, at, to)?;
        let built = self.hexside(data, at, to);
        let hexside = built.as_deref();
        let step = Step {
            from: data.map.hex(at).expect("on the map"),
            to: hex,
            hexside,
            climbs: hexside.is_some_and(|hs| hs.climbs(at, to)),
            weather: self.weather_at(data, to),
        };
        // A motorised piece goes round a road or track already full (9.33).
        let round = self.hexside_round(data, &mover.pieces, at, to);
        let round = Step {
            hexside: round.as_deref(),
            ..step
        };
        let mut cost = Cp::ZERO;
        for (id, m) in mover.pieces.iter().zip(&mover.mobilities) {
            let step = if m.motorised() { &round } else { &step };
            // 53.31: men and guns that must fall back drive into a salt
            // marsh and leave their trucks in it.
            let on_foot = self.combined
                && !mover.voluntary
                && crate::organisation::riding(&self.pieces[id]).is_some()
                && step.to.terrain == cna_data::map::Terrain::SaltMarsh
                && step.from.terrain != cna_data::map::Terrain::SaltMarsh;
            let price = step_cost(&data.terrain, *m, step);
            let price = if on_foot && price.is_err() { step_cost(&data.terrain, Mobility::Foot, step) } else { price };
            match price {
                Ok(c) => {
                    let mines =
                        self.minefield_cost(data, mover.side, &mover.pieces, id, m.motorised(), to);
                    cost = cost.max(c + mines);
                }
                Err(p) => {
                    return Err(Illegal::new(
                        p.case,
                        format!("{id} may not enter {to} from {at}: {}", p.reason),
                    ));
                }
            }
        }
        let zoc = if mover.free_of_zoc || self.friendly_combat_in(to, mover.side, &mover.pieces) {
            Zoc::Clear
        } else {
            self.zoc_at(data, to, mover.side)
        };
        if self.combined && mover.voluntary {
            for id in &mover.pieces {
                if self.theatre.aboard.contains_key(id) {
                    return Err(Illegal::new("30.36",format!("{id} is aboard a warship.")));
                }
                if self.support.immobile.contains(id) && self.pieces[id].kind == PieceKind::Raider {
                    return Err(Illegal::new("27.35",format!("{id} waits for one ammunition and two fuel points from a friendly dump.")));
                }
                if self.support.immobile.contains(id) {
                    return Err(Illegal::new("52.5",format!("{id} cannot move while out of water or pinned.")));
                }
                if self.support.pinned.contains(id) && (at_in_zoc || zoc == Zoc::Exerts) {
                    return Err(Illegal::new("41.9",format!("{id} is pinned and cannot enter or leave an enemy zone.")));
                }
                // §50.12 allows an escort in the stack or at the destination.
                if zoc == Zoc::Exerts && self.support.unarmed.contains(id)
                    && !self.support.armed_dumps.contains(&(mover.side,to.clone()))
                    && !mover.pieces.iter().chain(self.pieces_at(to).iter().map(|p| &p.id)).any(|escort|{
                        let p=&self.pieces[escort];
                        p.side==mover.side && self.is_combatant(p) && !self.support.unarmed.contains(escort)
                    }) {
                    return Err(Illegal::new("50.12",format!("{id} needs an armed escort or ammunition at the destination.")));
                }
                if zoc == Zoc::Exerts && self.support.no_entry.contains(id) {
                    return Err(Illegal::new("51.23",format!("{id} cannot enter an enemy zone on short supply.")));
                }
            }
        }
        if zoc == Zoc::Exerts {
            if at_in_zoc {
                return Err(Illegal::new(
                    "10.2x",
                    format!("{at} and {to} are both enemy-controlled: no ZOC-to-ZOC move"),
                ));
            }
            if !mover.combat && !self.engineers_join(to, &mover.pieces) {
                return Err(Illegal::new(
                    "10.29",
                    format!(
                        "{to} is an unoccupied enemy-controlled hex: no non-combat unit enters one"
                    ),
                ));
            }
        }
        Ok((cost, zoc))
    }

    /// What a raider pays to enter the hex it raids (27.42, 27.62).
    pub(crate) fn raid_entry(
        &self,
        data: &Data,
        id: &PieceId,
        at: &HexId,
        to: &HexId,
        raiding: bool,
    ) -> Result<Cp, Illegal> {
        let mut mover = self.mover(data, std::slice::from_ref(id), Purpose::Move);
        mover.raiding = raiding;
        Ok(self.step_into(data, &mover, at, to, false)?.0)
    }

    /// Whether the stack may step from `at` into `to` at all (8.1x): on
    /// the map, adjacent, not an enemy-held hex (a combat unit may enter
    /// one of lone enemy supply, capturing it, 32.1x), and east of
    /// Marble Arch for the Commonwealth. The terrain is the chart's.
    fn entry<'a>(
        &self,
        data: &'a Data,
        mover: &Mover,
        at: &HexId,
        to: &HexId,
    ) -> Result<&'a cna_data::map::Hex, Illegal> {
        let side = mover.side;
        let Some(hex) = data.map.hex(to) else {
            return Err(Illegal::new("8.1x", format!("{to}: not on the map")));
        };
        if !data.map.adjacent(at, to) {
            return Err(Illegal::new(
                "8.1x",
                format!("{to} is not adjacent to {at}"),
            ));
        }
        let enemies: Vec<&Piece> = self
            .pieces_at(to)
            .into_iter()
            .filter(|q| q.side != side && q.kind.holds_ground())
            .collect();
        let capturable = mover.combat && enemies.iter().all(|q| q.kind.is_supply());
        if let Some(enemy) = enemies.first().filter(|_| !capturable && !mover.raiding) {
            return Err(Illegal::new(
                "8.1x",
                format!("{to} holds the enemy unit {}", enemy.id),
            ));
        }
        if side == Side::Cw && to.sheet() == 'A' && to.col() < MARBLE_ARCH_COL {
            return Err(Illegal::new(
                "8.1x",
                format!("{to} is west of Marble Arch: no Commonwealth unit goes there"),
            ));
        }
        Ok(hex)
    }

    /// Charges a piece CP, earning a DP for every whole point over its
    /// CPA (6.21).
    pub(crate) fn charge(
        &mut self,
        id: &PieceId,
        cost: Cp,
        enemy_half: bool,
        events: &mut Vec<Event>,
    ) {
        let cpa = Cp::whole(self.cpa(&self.pieces[id]).unwrap_or(0));
        let p = self.pieces.get_mut(id).expect("checked");
        let before = p.cp_spent.saturating_sub(cpa).floor();
        p.cp_spent += cost;
        if enemy_half {
            p.cp_enemy_half += cost;
        }
        let dp = p.cp_spent.saturating_sub(cpa).floor() - before;
        // Supply units have no cohesion to lose (32.1x: no combat value).
        let supply = p.kind.is_supply();
        if dp > 0 && !supply {
            p.cohesion.earn_dp(dp);
            events.push(Event::Disorganised {
                piece: id.clone(),
                dp,
                level: p.cohesion.level,
            });
        }
    }

    /// What a voluntary move needs before any path is looked at: a
    /// movement segment, and a stack of the player's that may move now;
    /// where it stands and whether it is a Reserve I shift (18.2x).
    pub(crate) fn stack_to_move(
        &self,
        player: Side,
        pieces: &[PieceId],
    ) -> Result<(HexId, bool), Illegal> {
        if self.clock.phase == Phase::TruckConvoy && self.modules.abstract_supply {
            // The truck convoy phase moves supply units alone, and only
            // those that did not move in G (32.31).
            for id in pieces {
                let p = self
                    .pieces
                    .get(id)
                    .ok_or_else(|| Illegal::new("32.31", format!("no piece {id}")))?;
                if !p.kind.is_supply() {
                    return Err(Illegal::new(
                        "32.31",
                        format!("{id}: only supply units move in the truck convoy phase"),
                    ));
                }
                if p.escorted {
                    return Err(Illegal::new(
                        "32.31",
                        format!("{id} moved in the movement and combat phase: not again in H"),
                    ));
                }
            }
            let from = self.moving_stack(player, pieces, false)?;
            return Ok((from, false));
        }
        if self.clock.phase != Phase::MovementCombat
            || self.clock.segment != Some(Segment::Movement)
        {
            return Err(Illegal::new(
                "8.1x",
                format!(
                    "voluntary movement happens in a movement segment, not at {}",
                    self.clock
                ),
            ));
        }
        let shift = pieces
            .iter()
            .all(|id| self.pieces.get(id).is_some_and(|p| p.reserve.is_some()));
        let from = self.moving_stack(player, pieces, !shift)?;
        let shift = self.reserve_shift(pieces)?;
        Ok((from, shift))
    }

    /// What breaking off costs a piece (8.6x).
    pub(crate) fn break_off_cost(p: &Piece) -> Cp {
        Cp::break_off(p.engaged, p.contact)
    }

    /// An existing engagement costs four even when a new zone would
    /// ordinarily cost two. The costs never stack (8.65–66, 13.22).
    pub(crate) fn departure_cost(&self, id: &PieceId, retreat_zoc: bool) -> Cp {
        let p = &self.pieces[id];
        Cp::break_off(p.engaged, (p.contact || retreat_zoc) && !self.probe_exit.contains_key(id))
    }

    /// Breaking off before a stack leaves an enemy ZOC (8.6x): each piece
    /// pays its own cost, in the enemy's half when `enemy_half`, and is
    /// out of contact.
    pub(crate) fn pay_break_off(
        &mut self,
        pieces: &[PieceId],
        enemy_half: bool,
        events: &mut Vec<Event>,
    ) {
        for id in pieces {
            let cost = Self::break_off_cost(&self.pieces[id]);
            if cost > Cp::ZERO {
                events.push(Event::ContactBroken {
                    piece: id.clone(),
                    cost,
                });
                self.charge(id, cost, enemy_half, events);
            }
            let p = self.pieces.get_mut(id).expect("checked");
            p.contact = false;
            p.engaged = false;
        }
    }

    /// `Order::Move`: the stack walks `path` in the phasing player's
    /// movement segment.
    pub(crate) fn move_pieces(
        &mut self,
        data: &Data,
        player: Side,
        pieces: &[PieceId],
        path: &[HexId],
        assault: bool,
        fuel_from: Option<&PieceId>,
    ) -> Result<Vec<Event>, Illegal> {
        let pieces = &self.carried(pieces)?;
        let (from, shift) = self.stack_to_move(player, pieces)?;
        let mut plan = self.plan(data, pieces, &from, path)?;
        // Supply stacking binds where the move ends (32.1x).
        let supply = pieces
            .iter()
            .filter(|id| self.pieces[*id].kind.is_supply())
            .count();
        if supply > 0
            && let Some(end) = path.last()
            && let Some(e) = self.supply_stack_refusal(data, PieceKind::SupplyUnit, end, supply)
        {
            return Err(e);
        }
        if shift {
            // A Reserve I unit shifts one hex a segment, free, never into
            // an enemy ZOC (18.2x).
            if path.len() != 1 {
                return Err(Illegal::new(
                    "18.2x",
                    "a unit in reserve shifts one hex a movement segment",
                ));
            }
            if let Some(id) = pieces.iter().find(|id| self.shifted.contains(id)) {
                return Err(Illegal::new(
                    "18.2x",
                    format!("{id} has made its reserve shift this segment"),
                ));
            }
            if plan.ends_in_zoc {
                return Err(Illegal::new(
                    "18.2x",
                    format!(
                        "{}: a unit in reserve never shifts into an enemy ZOC",
                        path[0]
                    ),
                ));
            }
            for step in &mut plan.steps {
                step.1 = Cp::ZERO;
            }
        }
        if plan.ends_in_zoc
            && let Some(end) = path.last()
            && let Some(e) = self.held_over_ceiling(data, pieces, end)
        {
            return Err(e);
        }
        // A reinforcement's first hex is free (20.1x).
        let landed = pieces.iter().all(|id| self.pieces[id].landed);
        if landed && let Some(step) = plan.steps.first_mut() {
            step.1 = Cp::ZERO;
        }
        let mut total: Cp = plan.steps.iter().map(|(_, c)| *c).sum();
        self.check_chosen_water(pieces, total)?;
        let break_off = Self::break_off_cost;
        if plan.break_off && !plan.steps.is_empty() {
            total += pieces
                .iter()
                .map(|id| break_off(&self.pieces[id]))
                .max()
                .unwrap_or(Cp::ZERO);
        }
        self.raider_cap(pieces, total)?;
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
        let payments = if plan.steps.is_empty() {
            Vec::new()
        } else {
            self.plan_fuel(data, pieces, total, fuel_from)?
        };
        let mut events = Vec::new();
        // A supply unit burning its last contents is spent at departure
        // (§§32.15, 32.24). Keep ordinary escort costs for settle_fuel.
        let mut payments = payments;
        let live;
        let pieces = if self.modules.supply_move_fuel && !self.combined
            && payments.iter().any(|pay| self.pieces[&pay.piece].kind == PieceKind::SupplyUnit)
        {
            let (supply, later): (Vec<_>, Vec<_>) = payments.into_iter()
                .partition(|pay| self.pieces[&pay.piece].kind == PieceKind::SupplyUnit);
            self.spend_fuel(data, total, supply, &mut events);
            payments = later;
            live = pieces.iter().filter(|id| self.pieces[*id].hex().is_some())
                .cloned().collect::<Vec<_>>();
            if live.is_empty() {
                return Ok(events);
            }
            &live
        } else {
            pieces
        };
        if plan.break_off && !plan.steps.is_empty() {
            self.pay_break_off(pieces, false, &mut events);
        }
        let combat = !self.on_patrol(pieces) && pieces.iter().any(|id| self.is_combatant(&self.pieces[id]));
        let mut at = from.clone();
        let mut reaction = None;
        let last = plan.steps.last().map(|(h, _)| h.clone());
        let mut announced_at = None;
        for (to, cost) in plan.steps {
            for id in pieces {
                // Even a path that loops back has used its free exit.
                self.probe_exit.remove(id);
                let p = self.pieces.get_mut(id).expect("checked");
                p.location = Location::Hex(to.clone());
                // A raider on the move is off the map again (27.31).
                if p.kind == PieceKind::Raider {
                    p.hidden = true;
                }
            }
            self.collect_breakdown(data, pieces, &at, &to, cost);
            events.push(Event::Moved {
                pieces: pieces.to_vec(),
                from: at.clone(),
                to: to.clone(),
                cost,
            });
            for id in pieces {
                self.charge(id, cost, false, &mut events);
            }
            self.capture_supply_entered(pieces, &to, &mut events);
            self.capture_wrecks(data, pieces, &to, &mut events);
            self.mine_rolls(data, pieces, &to, &mut events);
            if let Some(side) = pieces.first().map(|id| self.pieces[id].side) {
                self.reveal_minefield(side, &to, &mut events);
            }
            self.surrender_collapsed(data, pieces, &to, &mut events);
            self.free_prisoners(data, pieces, &to, &mut events);
            if self.spot_raiders(data, pieces, &to, &mut events) {
                // The stop for a spotting is a step all the same (10.29).
                if combat {
                    self.capture_lone_non_combat(data, &[], &mut events);
                }
                at = to;
                break;
            }
            // 27.42: told of a raider here, the stack stops so its
            // combat units may try to spot it.
            let announced = combat && self.announce_raiders(pieces, &to, &mut events);
            let left = std::mem::replace(&mut at, to);
            // Next to enemy units that may react: the move waits here
            // (8.5x). Only a combat unit's arrival asks the question.
            if combat {
                let eligible = self.reactors_next_to(data, &at, &left, pieces, assault);
                self.capture_lone_rommel(data, &eligible, &mut events);
                self.capture_lone_non_combat(data, &eligible, &mut events);
                // R-138: Rommel offered a reaction stands in the mover's
                // ZOC, so in contact: he pays to break off if he goes.
                for id in &eligible {
                    let p = self.pieces.get_mut(id).expect("offered");
                    if p.kind == PieceKind::Commander {
                        p.contact = true;
                    }
                }
                if !eligible.is_empty() {
                    reaction = Some(eligible);
                    break;
                }
            }
            if announced {
                announced_at = Some(at.clone());
                break;
            }
        }
        // The fuel falls due as the stack walks: past its CPA only if
        // it got there (32.22), though the whole path had to be payable.
        self.settle_fuel(data, payments, &mut events);
        // Stopped short by a raider (27.42): the step a ZOC declaration
        // was to precede is not coming.
        if announced_at.is_some() && announced_at != last {
            plan.interrupt = None;
        }
        // A breakdown check for the stack that stops (21.24), from where
        // its move began; one that waits on the enemy's answer has not.
        let start = self.stop_paused(data, pieces, &mut events).unwrap_or(from.clone());
        if reaction.is_some() || plan.interrupt.is_some() {
            self.paused = Some(Paused {
                pieces: pieces.to_vec(),
                start,
            });
        } else {
            self.check_breakdown(data, pieces, &start, &mut events);
        }
        if at != from {
            self.moved.extend(pieces.iter().cloned());
            self.release_contact_around(data, &from, player);
            if shift {
                self.shifted.extend(pieces.iter().cloned());
            }
            let in_g = self.clock.phase == Phase::MovementCombat;
            let combat: Vec<PieceId> = pieces
                .iter()
                .filter(|id| self.is_combatant(&self.pieces[*id]))
                .cloned()
                .collect();
            for id in pieces {
                if in_g && self.pieces[id].kind.is_supply() {
                    self.escorts
                        .entry(id.clone())
                        .or_default()
                        .extend(combat.iter().cloned());
                }
                let p = self.pieces.get_mut(id).expect("checked");
                p.landed = false;
                // A supply unit moves in G or in H, not both (32.31).
                p.escorted |= in_g && p.kind.is_supply();
            }
        }
        // A stack its own breakdown check destroyed draws no reaction.
        let reaction = reaction.filter(|_| pieces.iter().any(|id| self.pieces[id].hex().is_some()));
        if let Some(eligible) = reaction {
            events.push(Event::ReactionOffered {
                pieces: eligible.clone(),
                at,
            });
            self.pending = Some(Pending::Reaction {
                side: player.other(),
                eligible,
                pinner: assault.then(|| self.pinner(data, pieces)),
            });
            return Ok(events);
        }
        if let Some((before, declare)) = plan.interrupt {
            events.push(Event::MoveInterrupted {
                pieces: pieces.to_vec(),
                at,
                before,
                declare: declare.clone(),
            });
            self.pending = Some(Pending::DeclareZoc {
                side: player.other(),
                hexes: declare,
                at_start: false,
            });
        }
        Ok(events)
    }
}

#[cfg(test)]
pub(crate) mod test_support {
    use super::*;
    use crate::order::Order;
    use crate::state::test_support::set_up;

    pub fn pid(s: &str) -> PieceId {
        PieceId::from(cna_data::oa::UnitId::parse(s).unwrap())
    }

    pub fn hex(s: &str) -> HexId {
        HexId::parse(s).unwrap()
    }

    pub fn path(v: &[&str]) -> Vec<HexId> {
        v.iter().map(|s| hex(s)).collect()
    }

    /// Supply a current assignment for isolated movement tests. The
    /// Combined replay exercises the school and its actual study orders.
    pub fn lesson(state: &mut GameState, pupil: &PieceId, teacher: &str) {
        let record = serde_json::json!({"roster": {(pupil.as_str()): {
            "stage": (u16::from(state.clock.game_turn) - 1) * 3 + u16::from(state.clock.stage),
            "completed": 2, "teacher": teacher, "hex": state.pieces[pupil].hex().unwrap()
        }}});
        state.command_mut().unwrap().support.load("training", &record.to_string()).unwrap();
    }

    /// Takes every piece off a road hex, so that the road limit of 9.33 leaves
    /// the way open.
    pub fn clear_road(state: &mut GameState, at: &str) {
        let here: Vec<PieceId> = state.pieces.values().filter(|p| p.hex() == Some(&hex(at))).map(|p| p.id.clone()).collect();
        for id in here {
            state.pieces.get_mut(&id).unwrap().location = Location::Hex(hex("C2520"));
        }
    }

    /// A set-up game in GT1 OpStage 1 with `first` as Player A, in its
    /// phase G movement segment.
    pub fn moving(data: &Data, seed: u64, first: Side) -> GameState {
        let mut state = set_up(data, seed);
        state
            .apply(
                data,
                Side::Axis,
                Order::DeclareInitiative { player_a: first },
            )
            .unwrap();
        state.apply(data, first, Order::Pass).unwrap();
        assert_eq!(state.clock.phase, Phase::MovementCombat);
        assert_eq!(state.clock.segment, Some(Segment::Movement));
        state
    }

    pub fn mv(pieces: &[&str], p: &[&str]) -> Order {
        Order::Move {
            pieces: pieces.iter().map(|s| pid(s)).collect(),
            path: path(p),
            assault: false,
            fuel_from: None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::test_support::*;
    use super::*;
    use crate::order::Order;

    fn graziani() -> Data {
        Data::load("grazianis-offensive").unwrap()
    }

    fn snapshot(state: &GameState) -> String {
        serde_json::to_string(state).unwrap()
    }

    #[test]
    fn a_released_pupil_can_return_to_school_and_hold_its_parent_for_one_stage_48_0() {
        use crate::clock::Half;
        let data = Data::load("campaign-game").unwrap();
        let mut s = GameState::combined_game(&data, 7).unwrap();
        crate::state::test_support::auto_place(&data, &mut s);
        let pupil = pid("unit:cw:2-3-aus");
        let parent = PieceId::from(s.pieces[&pupil].parent.as_ref().unwrap());
        let teacher = pid("unit:cw:1-krrc");
        let idle = pid("unit:cw:2-rflbde");
        s.pending = None;
        s.command_mut().unwrap().queue.clear();
        s.player_a = Some(Side::Cw);
        s.clock.phase = Phase::MovementCombat;
        s.clock.half = Some(Half::A);
        s.clock.segment = Some(Segment::Movement);
        s.pieces.retain(|id, _| [&parent, &pupil, &teacher, &idle].contains(&id));
        for p in s.pieces.values_mut() {
            p.location = Location::Hex(hex("E1730"));
            p.attached_to = None;
            p.cp_spent = Cp::ZERO;
            p.cohesion.level = -7;
        }
        s.pieces.get_mut(&pupil).unwrap().attached_to = parent.unit();
        assert_eq!(s.able_to_move(&s.pieces[&pupil]).unwrap_err().case, "5.2");
        for id in [&pupil, &parent] {
            let release = serde_json::json!([{"kind":"release-training","piece":id,"amount":1}]);
            s.resolve_support(&data, &release.to_string()).unwrap();
            s.able_to_move(&s.pieces[id]).unwrap();
        }
        lesson(&mut s, &pupil, teacher.as_str());
        assert_eq!(s.able_to_move(&s.pieces[&pupil]).unwrap_err().case, "48.0");
        s.able_to_move(&s.pieces[&teacher]).unwrap();
        let party = std::slice::from_ref(&parent);
        let offer = s.reachable(&data, Side::Cw, party, Purpose::Move).unwrap_err();
        let order = s.move_pieces(&data, Side::Cw, party, &[hex("E1729")], false, None).unwrap_err();
        assert_eq!(offer.case, "48.0");
        assert_eq!(offer.reason, order.reason);
        assert!(order.reason.contains(pupil.as_str()));
        assert_eq!(s.pieces[&pupil].cp_spent, Cp::ZERO);

        // 6.24 excludes the pupil and teacher, not everyone in the hex.
        // The roster remains here to prove stale records expire by date.
        s.clock.stage = 2;
        s.start_stage();
        for id in [&pupil, &teacher] {
            assert_eq!(s.pieces[id].cohesion.level, -7);
        }
        assert_eq!(s.pieces[&idle].cohesion.level, -2);
        s.moving_stack(Side::Cw, &s.carried(party).unwrap(), true).unwrap();
        s.clock.stage = 3;
        s.start_stage();
        for id in [&pupil, &teacher] {
            assert_eq!(s.pieces[id].cohesion.level, -2);
        }
    }

    #[test]
    fn a_move_outside_a_movement_segment_is_illegal() {
        let data = graziani();
        let mut state = crate::state::test_support::set_up(&data, 3);
        state
            .apply(
                &data,
                Side::Axis,
                Order::DeclareInitiative { player_a: Side::Cw },
            )
            .unwrap();
        assert_eq!(state.clock.phase, Phase::ReserveDesignation);
        let before = snapshot(&state);
        let err = state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["C3923"]))
            .unwrap_err();
        assert_eq!(err.case, "8.1x");
        assert_eq!(snapshot(&state), before);
    }

    #[test]
    fn a_collapsed_unit_cannot_move() {
        // 6.26: at the collapse level a unit stays where it is.
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        let krrc = pid("unit:cw:1-krrc");
        state.pieces.get_mut(&krrc).unwrap().cohesion.level = -cna_rules::cohesion::COLLAPSE;
        let before = snapshot(&state);
        let err = state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["C3923"]))
            .unwrap_err();
        assert_eq!(err.case, "6.26");
        assert_eq!(snapshot(&state), before);
    }

    /// A Libyan battalion moved next to C3924 and away from C3922 and
    /// C3923, at cohesion `level`; 1 KRRC then walks C3923, C3924.
    fn krrc_comes_alongside(
        level: i32,
    ) -> (
        GameState,
        PieceId,
        Result<Vec<Event>, crate::event::Illegal>,
    ) {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        let near = |h: &str| data.map.neighbours(&hex(h));
        let spot = near("C3924")
            .into_iter()
            .find(|h| {
                !near("C3923").contains(h)
                    && !near("C3922").contains(h)
                    && *h != hex("C3922")
                    && *h != hex("C3923")
                    && state.holder(h).is_none()
            })
            .unwrap();
        let bn = pid("unit:it:viii-libyan-bn");
        let p = state.pieces.get_mut(&bn).unwrap();
        p.location = Location::Hex(spot);
        p.cohesion.level = level;
        let r = state.apply(
            &data,
            Side::Cw,
            mv(&["unit:cw:1-krrc"], &["C3923", "C3924"]),
        );
        (state, bn, r)
    }

    #[test]
    fn a_collapsed_unit_surrenders_to_any_enemy_coming_alongside_6_26() {
        let (state, bn, r) = krrc_comes_alongside(-26);
        let events = r.unwrap();
        assert!(
            events.contains(&Event::Surrendered {
                pieces: vec![bn.clone()]
            }),
            "{events:?}"
        );
        assert_eq!(state.pieces[&bn].location, Location::Eliminated);
    }

    #[test]
    fn a_unit_above_minus_26_does_not_6_26() {
        let (state, bn, r) = krrc_comes_alongside(-25);
        let surrendered = r
            .iter()
            .flatten()
            .any(|e| matches!(e, Event::Surrendered { .. }));
        assert!(!surrendered);
        assert_ne!(state.pieces[&bn].location, Location::Eliminated);
    }

    #[test]
    fn a_foot_battalion_pays_the_chart_and_overspend_is_dp() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        let krrc = pid("unit:cw:1-krrc");
        assert_eq!(state.pieces[&krrc].hex(), Some(&hex("C3922")));
        assert_eq!(state.cpa(&state.pieces[&krrc]), Some(10));
        // Seven clear hexes east along row 39, the C3926-C3927 unfinished
        // road a track: 2+2+2+2+1+2+2 = 13 CP, 3 over the CPA.
        let events = state
            .apply(
                &data,
                Side::Cw,
                mv(
                    &["unit:cw:1-krrc"],
                    &[
                        "C3923", "C3924", "C3925", "C3926", "C3927", "C3928", "C3929",
                    ],
                ),
            )
            .unwrap();
        let p = &state.pieces[&krrc];
        assert_eq!(p.hex(), Some(&hex("C3929")));
        assert_eq!(p.cp_spent, Cp::whole(13));
        assert_eq!(p.cohesion.level, -3);
        assert_eq!(p.cohesion.dp_tally, 3);
        let costs: Vec<Cp> = events
            .iter()
            .filter_map(|e| match e {
                Event::Moved { cost, .. } => Some(*cost),
                _ => None,
            })
            .collect();
        assert_eq!(costs, [2, 2, 2, 2, 1, 2, 2].map(Cp::whole));
        assert!(events.contains(&Event::Disorganised {
            piece: krrc.clone(),
            dp: 1,
            level: -1
        }));
        // Up to 150 % (15) is allowed; past it is not (8.1x).
        state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["C3930"]))
            .unwrap();
        assert_eq!(state.pieces[&krrc].cp_spent, Cp::whole(15));
        let before = snapshot(&state);
        let err = state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["C3931"]))
            .unwrap_err();
        assert_eq!(err.case, "8.1x");
        assert!(
            err.reason.contains("150") || err.reason.contains("15"),
            "{}",
            err.reason
        );
        assert_eq!(snapshot(&state), before);
        let moves = state
            .log
            .iter()
            .filter(|o| matches!(o.order, Order::Move { .. }))
            .count();
        assert_eq!(moves, 2);
    }

    #[test]
    fn bad_paths_pieces_and_enemy_hexes_are_rejected() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        let before = snapshot(&state);
        let cases: Vec<(Order, &str)> = vec![
            // Not adjacent.
            (mv(&["unit:cw:1-krrc"], &["C3924"]), "8.1x"),
            // Not on the map.
            (mv(&["unit:cw:1-krrc"], &["C9999"]), "8.1x"),
            // Not the player's.
            (mv(&["unit:it:maletti-div-hq"], &["C3618"]), "8.1x"),
            // No such piece, no pieces, no path, a piece twice.
            (mv(&["unit:cw:nobody"], &["C3923"]), "8.1x"),
            (mv(&[], &["C3923"]), "8.1x"),
            (mv(&["unit:cw:1-krrc"], &[]), "8.1x"),
            (
                mv(&["unit:cw:1-krrc", "unit:cw:1-krrc"], &["C3923"]),
                "8.1x",
            ),
            // Two pieces on different hexes.
            (mv(&["unit:cw:1-krrc", "unit:cw:1-rnf"], &["C3923"]), "8.1x"),
            // Into an enemy-occupied hex: 11 Hussars at C3020 next to the
            // Fort Maddalena garrison at C3019.
            (mv(&["unit:cw:11-hus"], &["C3019"]), "8.1x"),
            // Sea.
            (mv(&["unit:cw:1-krrc"], &["C4022"]), "8.37"),
            // A supply unit is inert.
            (
                Order::Move {
                    pieces: vec![PieceId::supply(Side::Cw, 1)],
                    path: path(&["C3923"]),
                    assault: false,
                    fuel_from: None,
                },
                "32.x",
            ),
        ];
        assert!(data.map.adjacent(&hex("C3020"), &hex("C3019")));
        assert_eq!(
            state.pieces[&pid("unit:it:fort-maddalenna-garrison-bn")].hex(),
            Some(&hex("C3019"))
        );
        for (order, case) in cases {
            let err = state.apply(&data, Side::Cw, order.clone()).unwrap_err();
            assert_eq!(err.case, case, "{order:?}: {}", err.reason);
            assert_eq!(snapshot(&state), before, "{order:?}");
        }
    }

    #[test]
    fn a_mixed_stack_pays_the_dearer_cost_and_obeys_both_prohibitions() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        // 1 KRRC (foot) and 7 Med (artillery, CPA 20, a vehicle) share
        // C3922. By the unfinished road (a track) to C3822 both pay 1.
        let events = state
            .apply(
                &data,
                Side::Cw,
                mv(&["unit:cw:1-krrc", "unit:cw:7-med"], &["C3822"]),
            )
            .unwrap();
        assert_eq!(
            events,
            [Event::Moved {
                pieces: vec![pid("unit:cw:1-krrc"), pid("unit:cw:7-med")],
                from: hex("C3922"),
                to: hex("C3822"),
                cost: Cp::whole(1)
            }]
        );
        assert_eq!(state.pieces[&pid("unit:cw:7-med")].cp_spent, Cp::whole(1));
        // Up the escarpment to C3722 the battalion alone pays 2 + 6; the
        // stack may not go (R-004, 8.4x).
        let before = snapshot(&state);
        let err = state
            .apply(
                &data,
                Side::Cw,
                mv(&["unit:cw:1-krrc", "unit:cw:7-med"], &["C3722"]),
            )
            .unwrap_err();
        assert_eq!(err.case, "8.4x");
        assert_eq!(snapshot(&state), before);
        state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["C3722"]))
            .unwrap();
        assert_eq!(state.pieces[&pid("unit:cw:1-krrc")].cp_spent, Cp::whole(9));
        assert_eq!(
            state.pieces[&pid("unit:cw:7-med")].hex(),
            Some(&hex("C3822"))
        );
    }

    #[test]
    fn a_vehicle_on_the_road_pays_half_points() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Axis);
        // The 1st Libyan Division HQ (CPA 20 printed; its slowest attached
        // unit is CPA 10, so it moves at 10, on foot) at C4020; the LXII(L)
        // tank battalion (CPA 30) at C3918 with the 62nd Marmarica.
        let hq = pid("unit:it:1st-libyan-infantry-hq");
        assert_eq!(state.cpa(&state.pieces[&hq]), Some(10));
        assert_eq!(state.mobility(&data, &state.pieces[&hq]), Mobility::Foot);
        let tanks = pid("unit:it:lxiil-tank-bn");
        state.stand_alone(&tanks);
        assert_eq!(state.pieces[&tanks].hex(), Some(&hex("C3918")));
        assert_eq!(
            state.mobility(&data, &state.pieces[&tanks]),
            Mobility::Vehicle
        );
        for h in ["C3919", "C3920", "C4020", "C4120"] {
            clear_road(&mut state, h);
        }
        // C3918 to C3919 (clear, plain): 2; C3919 to C3920 by track: 1;
        // C3920 to C4020 by track: 1; C4020 to C4120 by road: ½.
        state
            .apply(
                &data,
                Side::Axis,
                mv(
                    &["unit:it:lxiil-tank-bn"],
                    &["C3919", "C3920", "C4020", "C4120"],
                ),
            )
            .unwrap();
        assert_eq!(state.pieces[&tanks].cp_spent, Cp::halves(9));
        assert_eq!(state.pieces[&tanks].cohesion.level, 0);
    }

    #[test]
    fn the_commonwealth_never_goes_west_of_marble_arch() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        let hus = pid("unit:cw:11-hus");
        state.put(&hus, Location::Hex(hex("A2110")));
        let before = snapshot(&state);
        let err = state
            .apply(
                &data,
                Side::Cw,
                mv(&["unit:cw:11-hus"], &["A2109", "A2108"]),
            )
            .unwrap_err();
        assert_eq!(err.case, "8.1x");
        assert!(err.reason.contains("Marble Arch"), "{}", err.reason);
        assert_eq!(snapshot(&state), before);
        state
            .apply(&data, Side::Cw, mv(&["unit:cw:11-hus"], &["A2109"]))
            .unwrap();
    }

    #[test]
    fn after_the_first_segment_only_units_near_the_enemy_move_again() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        // 1 KRRC steps east, far from any Axis unit; 11 Hussars at C3020
        // sit next to the Fort Maddalena garrison battalion.
        state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["C3923"]))
            .unwrap();
        crate::state::test_support::through_combat(&data, &mut state);
        assert!(state.continuing.contains(&pid("unit:cw:11-hus")));
        assert!(!state.continuing.contains(&pid("unit:cw:1-krrc")));
        state.apply(&data, Side::Cw, Order::EndSegment).unwrap();
        assert_eq!(state.clock.segment, Some(Segment::Movement));
        let before = snapshot(&state);
        let err = state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["C3924"]))
            .unwrap_err();
        assert_eq!(err.case, "8.2x");
        assert_eq!(snapshot(&state), before);
        state
            .apply(&data, Side::Cw, mv(&["unit:cw:11-hus"], &["C3021"]))
            .unwrap();
        // A new phase starts afresh: in the Axis half every Axis unit may
        // make its first move.
        crate::state::test_support::through_combat(&data, &mut state);
        state.apply(&data, Side::Cw, Order::Pass).unwrap();
        state.apply(&data, Side::Axis, Order::Pass).unwrap();
        assert_eq!(state.cycle, 0);
        assert!(state.continuing.is_empty());
        state
            .apply(
                &data,
                Side::Axis,
                mv(&["unit:it:xxi-corps-artillery-regt"], &["A0102"]),
            )
            .unwrap_or_else(|e| panic!("{e}"));
    }

    #[test]
    fn cp_is_reset_at_the_start_of_an_opstage_and_rest_restores_cohesion() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        let krrc = pid("unit:cw:1-krrc");
        state
            .apply(
                &data,
                Side::Cw,
                mv(
                    &["unit:cw:1-krrc"],
                    &[
                        "C3923", "C3924", "C3925", "C3926", "C3927", "C3928", "C3929",
                    ],
                ),
            )
            .unwrap();
        assert_eq!(state.pieces[&krrc].cohesion.level, -3);
        crate::state::test_support::pass_stage(&data, &mut state);
        assert_eq!(state.clock.stage, 2);
        let p = &state.pieces[&krrc];
        assert_eq!(p.cp_spent, Cp::ZERO);
        // It spent CP, so no rest: still -3. A unit that spent nothing
        // rests, but never above 0.
        assert_eq!(p.cohesion.level, -3);
        crate::state::test_support::pass_stage(&data, &mut state);
        assert_eq!(state.pieces[&krrc].cohesion.level, 0);
        assert_eq!(state.pieces[&krrc].cohesion.dp_tally, 3);
    }

    #[test]
    fn a_seam_pair_is_crossed_and_refused_like_any_hexside() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        // 1 KRRC (foot) at C0633 (rough) crosses the seam slope to D0701
        // (clear), the higher hex: 2 + 2 up; back is 3 + 1 down.
        let krrc = pid("unit:cw:1-krrc");
        state.put(&krrc, Location::Hex(hex("C0633")));
        let events = state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["D0701"]))
            .unwrap();
        assert_eq!(
            events[0],
            Event::Moved {
                pieces: vec![krrc.clone()],
                from: hex("C0633"),
                to: hex("D0701"),
                cost: Cp::whole(4)
            }
        );
        state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["C0633"]))
            .unwrap();
        assert_eq!(state.pieces[&krrc].cp_spent, Cp::whole(8));
        // 7 Med (vehicles) at D2233 may not climb the seam escarpment
        // into E2301, the higher hex (8.4x); by the coast road across
        // C4033|D4001 it pays the road rate, ½.
        let med = pid("unit:cw:7-med");
        state.put(&med, Location::Hex(hex("D2233")));
        let before = snapshot(&state);
        let err = state
            .apply(&data, Side::Cw, mv(&["unit:cw:7-med"], &["E2301"]))
            .unwrap_err();
        assert_eq!(err.case, "8.4x");
        assert_eq!(snapshot(&state), before);
        state.put(&med, Location::Hex(hex("C4033")));
        let events = state
            .apply(&data, Side::Cw, mv(&["unit:cw:7-med"], &["D4001"]))
            .unwrap();
        assert_eq!(
            events[0],
            Event::Moved {
                pieces: vec![med],
                from: hex("C4033"),
                to: hex("D4001"),
                cost: Cp::halves(1)
            }
        );
    }

    #[test]
    fn an_engaged_unit_disengages_for_4_cp_whatever_the_zoc() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        // 1 KRRC at C3922 is engaged from an earlier close assault, but
        // no enemy ZOC reaches C3922: it still pays 4 CP to disengage
        // (8.6x) before the 2 for C3923.
        let krrc = pid("unit:cw:1-krrc");
        state.pieces.get_mut(&krrc).unwrap().engaged = true;
        assert_eq!(state.zoc_at(&data, &hex("C3922"), Side::Cw), Zoc::Clear);
        let events = state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["C3923"]))
            .unwrap();
        assert_eq!(
            events[0],
            Event::ContactBroken {
                piece: krrc.clone(),
                cost: Cp::whole(4)
            }
        );
        let p = &state.pieces[&krrc];
        assert_eq!(p.cp_spent, Cp::whole(6));
        assert!(!p.engaged);
    }

    #[test]
    fn a_move_from_an_undeclared_hex_is_validated_before_the_interrupt() {
        let data = graziani();
        let mut state = moving(&data, 3, Side::Cw);
        // 1 KRRC stands at C4021 next to the 1st Libyan Division at
        // C4020, whose ZOC has not been declared this segment. A path
        // that is not even adjacent is refused outright, not parked on
        // the declaration.
        let krrc = pid("unit:cw:1-krrc");
        state.put(&krrc, Location::Hex(hex("C4021")));
        assert!(matches!(
            state.zoc_at(&data, &hex("C4021"), Side::Cw),
            Zoc::Undeclared(_)
        ));
        let before = snapshot(&state);
        let err = state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["C0101"]))
            .unwrap_err();
        assert_eq!(err.case, "8.1x");
        assert!(err.reason.contains("not adjacent"), "{}", err.reason);
        assert_eq!(snapshot(&state), before);
        assert_eq!(state.pending, None);
        let err = state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["C4020"]))
            .unwrap_err();
        assert_eq!(err.case, "8.1x");
        assert!(err.reason.contains("enemy"), "{}", err.reason);
        assert_eq!(snapshot(&state), before);
        // A sound first step still waits for the declaration.
        let events = state
            .apply(&data, Side::Cw, mv(&["unit:cw:1-krrc"], &["C4121"]))
            .unwrap();
        assert!(matches!(events[0], Event::MoveInterrupted { .. }));
        assert!(matches!(state.pending, Some(Pending::DeclareZoc { .. })));
    }

    #[test]
    fn motorcycles_and_infantry_on_light_trucks_move_as_light_trucks_8_44_8_45() {
        let data = Data::load("campaign-game").unwrap();
        let state = GameState::combined_game(&data, 7).unwrap();
        let mobility = |id: &str| state.mobility(&data, &state.pieces[&pid(id)]);
        assert_eq!(
            mobility("unit:it:201st-bersaglieri-mitrg-coy"),
            Mobility::LightVehicle
        );
        let foot = state
            .pieces
            .values()
            .find(|p| {
                crate::organisation::carriable(p) == Some(cna_rules::supply::Carrying::Infantry)
                    && p.toe > 0
                    && state.mobility(&data, p) == Mobility::Foot
            })
            .unwrap()
            .id
            .clone();
        for (cpa, moves) in [(25, Mobility::LightVehicle), (20, Mobility::Vehicle)] {
            let mut on = state.clone();
            let p = on.pieces.get_mut(&foot).unwrap();
            p.motorised = p.toe;
            on.theatre.motor_cpa.insert(foot.clone(), cpa);
            assert_eq!(on.mobility(&data, &on.pieces[&foot]), moves);
        }
    }
}
