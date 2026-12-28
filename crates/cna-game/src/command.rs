//! Combined operations' support clock. A support window suspends the land
//! clock. It can have a different commander or even belong to the last turn.
use crate::clock::{Clock, Half, Phase};
use crate::state::{GameState, Pending};
use anyhow::{Result, ensure, bail, Context};
use cna_data::scenario::Side;
use cna_support::{PARTS, Support};
use serde::{Deserialize, Serialize};
use std::sync::Arc;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Mission {
    Training, Works, Production, Replacement, Drafts, AirPlan, StrategicAir, Convoys,
    Lanes, Stores, Logistics, Harbour, Coastal, Arrivals, Air, Scramble, TruckRepair, Convoy,
    Maintenance, Raid, AxisRail,
}

impl Mission {
    /// The segments of the organisation phase that the support game plays.
    fn organises(self) -> bool {
        matches!(self, Mission::Replacement | Mission::Training | Mission::Logistics | Mission::Works | Mission::Harbour)
    }
}

/// The orders that put an organisation window off.
const LATER: &str = "later";
const LAST: &str = "after-reorganisation";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Window {
    pub phase: Mission,
    pub turn: u8,
    pub stage: u8,
    pub side: Side,
    pub last_side: bool,
    pub started: bool,
}

// The first number interleaves support actions with the existing land log.
// History is shared by speculative forks until an action is committed.
type Action = (usize, Side, Mission, String);
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Command {
    version: u8,
    scenario: String,
    group: u8,
    rng: u32,
    pub queue: Vec<Window>,
    #[serde(with = "history")]
    actions: Arc<Vec<Action>>,
    // Extension fields owned by the remaining modules, in v1 insertion order.
    #[serde(skip)]
    extension: Arc<String>,
    /// Replacement points in a scenario shorter than a campaign (61.38,
    /// 62.38, 63.38). Older saves of these scenarios have none.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    replacements: bool,
    /// Only new Crusader deployments have the extra §62.47 opening order.
    /// A saved setup without this flag must retain its original queue.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    crusader_opening: bool,
    /// §60.37. The September opening is a separate Axis planning window.
    /// Legacy histories began with air orders, including old saves in setup.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    september_opening: bool,
    /// Organisation windows put off until the land game's reorganisation is
    /// done: the segments of phase C go in any order (48.0).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    aside: Vec<Window>,
    /// Supply, air, convoys, production and training, each saved in the
    /// field of its name.
    #[serde(skip)]
    pub support: Support,
}

mod history {
    use super::*;
    pub fn serialize<S: serde::Serializer>(v: &Arc<Vec<Action>>, s: S) -> Result<S::Ok, S::Error> {
        v.as_ref().serialize(s)
    }
    pub fn deserialize<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Arc<Vec<Action>>, D::Error> {
        Vec::deserialize(d).map(Arc::new)
    }
}

fn group(slug: &str) -> Result<u8> {
    Ok(match slug {
        "grazianis-offensive" | "italian-campaign" | "campaign-game" => 1,
        "rommels-arrival" | "desert-fox-campaign" | "short-campaign-game" => 2,
        "operation-crusader" => 3,
        "the-last-chance" | "the-long-retreat" => 4,
        _ => bail!("Unknown scenario {slug}"),
    })
}

fn campaign(slug: &str) -> bool {
    matches!(slug, "campaign-game" | "short-campaign-game" | "desert-fox-campaign")
}

impl Command {
    pub fn new(slug: &str, seed: u64) -> Result<Self> {
        let rng = (seed ^ (seed >> 32) ^ 0x31d46f72) as u32;
        Ok(Self {
            version: 1, scenario: slug.into(), group: group(slug)?, rng: rng.max(1),
            queue: vec![], actions: Arc::default(),
            extension: Arc::new(r#"{"pins":[],"ready":false}"#.into()),
            replacements: !campaign(slug) && slug != "the-last-chance",
            crusader_opening: slug == "operation-crusader",
            september_opening: false,
            aside: vec![],
            support: Support::default(),
        })
    }

    /// Called by the new Combined constructor before issuing setup orders.
    pub fn enable_september_opening(&mut self) -> Result<()> {
        if self.group == 1 {
            ensure!(self.queue.is_empty() && self.actions.is_empty(), "The opening has already begun");
            self.september_opening = true;
        }
        Ok(())
    }

    pub fn production(&self) -> bool {
        self.replacements || campaign(&self.scenario)
    }

    pub fn action_count(&self) -> usize { self.actions.len() }

    pub fn status(&self) -> serde_json::Value {
        serde_json::json!({"group": self.group, "queue": self.queue, "production": self.production()})
    }

    /// Keep the v1 support stream independent of the land game's ChaCha draws.
    pub fn roll(&mut self, max: f64) -> Result<f64> {
        ensure!(max >= 1. && max <= 9007199254740991. && max.fract() == 0., "Invalid die");
        let mut x = self.rng;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.rng = x;
        Ok(1. + (f64::from(x) * max / 4294967296.).floor())
    }

    fn push(&mut self, phase: Mission, clock: Clock, sides: &[Side]) {
        for (i, &side) in sides.iter().enumerate() {
            self.queue.push(Window {
                phase, turn: clock.game_turn, stage: clock.stage, side,
                last_side: i + 1 == sides.len(), started: false,
            });
        }
    }

    pub(crate) fn advance(&mut self, before: Option<Clock>, now: Clock, actor: Option<Side>) {
        use Mission::*;
        use Side::*;
        let both = &[Axis, Cw];
        if before.is_none_or(|a| (a.game_turn, a.stage) != (now.game_turn, now.stage)) {
            if let Some(a) = before.filter(|a| a.game_turn != now.game_turn) {
                self.push(Maintenance, a, both);
            }
            // §§61.44, 62.47. Both stage-three openings plan two future
            // Axis drafts. Crusader also plans November's current stage.
            if before.is_none() && now.stage > 1 {
                if self.production() {
                    if self.group == 3 && now.game_turn == 57 && now.stage == 3 && std::mem::take(&mut self.crusader_opening) {
                        self.push(Production, Clock { game_turn: 55, ..now }, &[Axis]);
                    }
                    self.push(Production, Clock { game_turn: now.game_turn - 1, ..now }, &[Axis]);
                    self.push(Production, now, &[Axis]);
                }
                self.push(Convoys, now, both);
            }
            // 63.38: the Commonwealth points of game-turn 105.
            if before.is_none() && self.production() && self.scenario == "the-long-retreat" {
                self.push(Production, Clock { game_turn: 101, ..now }, &[Cw]);
            }
            if now.stage == 1 {
                if before.is_none() && self.september_opening && now.game_turn == 1 {
                    // An Axis-only convoy window (last_side) books both September
                    // manifests. The normal two-sided window sails and searches.
                    self.push(Convoys, now, &[Axis]);
                }
                self.push(AirPlan, now, both);
                self.push(StrategicAir, now, both);
                self.push(Convoys, now, both);
                self.push(Lanes, now, both);
                self.push(Stores, now, both);
            }
        }
        if before.is_some_and(|a| a.phase == now.phase) { return; }
        if before.is_some_and(|a| a.phase == Phase::Organisation) {
            self.push(Arrivals, now, both);
            // 20.63, 48.0: future replacements are planned as the convoys arrive.
            if now.stage == 1 && self.production() { self.push(Production, now, both); }
        }
        match now.phase {
            Phase::Organisation => {
                if self.production() { self.push(Replacement, now, both); }
                self.push(Training, now, &[Cw]);
                for m in [Logistics, Works, Harbour] { self.push(m, now, both); }
            }
            Phase::ReserveDesignation if now.half == Some(Half::A) => self.push(Air, now, both),
            Phase::Repair | Phase::TruckConvoy => {
                if let Some(side) = actor {
                    if now.phase == Phase::Repair {
                        self.push(TruckRepair, now, &[side]);
                    } else {
                        self.push(Convoy, now, &[side]);
                        if self.production() { self.push(Drafts, now, &[side]); }
                        self.push(Coastal, now, &[side]);
                    }
                }
            }
            _ => {}
        }
    }

    /// One Axis railway window per naval convoy stage, including a
    /// scenario's opening schedule if it begins in operations stage three.
    pub(crate) fn schedule_axis_rail(&mut self) {
        if let Some(i) = self.queue.iter().position(|w| w.phase == Mission::Convoys && w.last_side && w.side == Side::Cw) {
            let clock = self.queue[i].clone();
            self.queue.insert(i + 1, Window { phase: Mission::AxisRail, side: Side::Axis, ..clock });
        }
    }

    /// Player B has passed. Finish the waiting C segments before the land
    /// clock runs D. Each window already received its entry bookkeeping.
    pub(crate) fn reopen_organisation(&mut self) -> bool {
        if self.aside.is_empty() {
            return false;
        }
        debug_assert!(self.queue.is_empty());
        self.queue.append(&mut self.aside);
        true
    }

    /// Mandatory entry and exit bookkeeping runs even without a legal choice.
    pub fn window(&mut self, start: bool) -> Result<()> {
        let current = self.queue.first_mut().context("No active support window")?;
        ensure!(current.started != start, "Support window out of sequence");
        if start {
            current.started = true;
            return Ok(());
        }
        let done = self.queue.remove(0);
        if matches!(done.phase, Mission::Air | Mission::Scramble) && done.last_side && let Some(air) = self.support.extra.air.as_deref().filter(|a| a.scrambling()) {
            let sides: Vec<Side> = [Side::Axis, Side::Cw].into_iter().filter(|s| air.decides(*s)).collect();
            for (i, &side) in sides.iter().enumerate() {
                self.queue.insert(i, Window { phase: Mission::Scramble, side, last_side: i + 1 == sides.len(), started: false, ..done.clone() });
            }
        }
        Ok(())
    }

    /// Puts the open organisation window off (48.0): behind the others of its
    /// phase, or behind the reorganisation of the land game.
    fn postpone(&mut self, id: &str) -> Result<()> {
        let w = self.queue.first().context("No active support window")?;
        ensure!(w.phase.organises() && w.started, "Only an organisation segment waits");
        let w = self.queue.remove(0);
        if id == LAST {
            self.aside.push(w);
        } else {
            let at = self.queue.iter().take_while(|x| x.phase.organises()).count();
            ensure!(self.queue[..at].iter().any(|x| x.side == w.side), "No other segment is open");
            self.queue.insert(at, w);
        }
        Ok(())
    }

    /// Whether the open window is the last of the land support air phase,
    /// whose close is the end of the mission completion segment (33.0).
    pub fn completes_missions(&self) -> bool {
        self.queue.first().is_some_and(|w| w.last_side && matches!(w.phase, Mission::Air | Mission::Scramble)
            && !self.support.extra.air.as_deref().is_some_and(|a| a.scrambling()))
    }

    /// A naval stamp alone cannot determine whether a schedule is still
    /// pending. Compare it to the ordinary (two-sided) window, excluding
    /// the separate pre-play booking and the preceding turn's maintenance.
    fn check_september_clock(&self, current: (u8, u8), deploying: bool, seed: u64) -> Result<()> {
        let sea = self.support.extra.sea.as_deref();
        if !self.september_opening {
            ensure!(sea.is_none_or(|s| !s.stamps.contains_key("booking-axis") && !s.stamps.contains_key("end-booking-axis")),
                "Unexpected September booking");
            return Ok(());
        }
        if deploying {
            ensure!(sea.is_none(), "September booking before deployment");
            return Ok(());
        }
        let Some(sea) = sea else {
            // A native deployment can be saved before the client starts
            // the first support window and creates its naval record.
            ensure!(self.queue.first().is_some_and(|w| w.phase == Mission::Convoys && w.side == Side::Axis
                && w.last_side && !w.started), "Missing September booking");
            return Ok(());
        };
        let booking = self.queue.first().filter(|w| w.phase == Mission::Convoys && w.side == Side::Axis && w.last_side);
        let booked = sea.stamps.contains_key("booking-axis");
        ensure!(booked == booking.is_none_or(|w| w.started)
            && sea.stamps.contains_key("end-booking-axis") == (booked && booking.is_none()),
            "September booking disagrees with campaign queue");
        if !booked {
            ensure!(sea.scheduled.is_empty() && sea.sailing.is_empty(), "Unstarted September booking has cargo");
            return Ok(());
        }
        if current.0 <= 2 {
            let mut ordinary = self.queue.iter().filter(|w| w.phase == Mission::Convoys && w.side == Side::Axis && !w.last_side);
            let window = ordinary.next();
            ensure!(ordinary.next().is_none() && window.is_none_or(|w| current == (w.turn, 1) && w.stage == 1),
                "Invalid September schedule");
            let stamp = |this_turn: bool| {
                let turn = if this_turn { current.0 } else { current.0.saturating_sub(1) };
                (turn > 0).then(|| 3. * f64::from(turn) + 1.)
            };
            ensure!(sea.stamps.get("convoys-axis").copied() == stamp(window.is_none_or(|w| w.started))
                && sea.stamps.get("end-convoys-axis").copied() == stamp(window.is_none()),
                "September sailing disagrees with campaign queue");
            // The versioned opening books both turns before any other
            // support rolls. Never draw again on the live command.
            let mut initial = Self::new(&self.scenario, seed)?;
            let dice = [initial.roll(6.)?, initial.roll(6.)?];
            cna_support::sea::validate_september_lift(sea, dice).map_err(anyhow::Error::msg)
        } else {
            ensure!(!sea.scheduled.contains_key(&1) && !sea.scheduled.contains_key(&2),
                "September manifest after sailing");
            cna_support::sea::validate_september(sea).map_err(anyhow::Error::msg)
        }
    }

    pub fn save(&self, extension: Option<&str>) -> Result<String> {
        let filled;
        let mut body = extension.unwrap_or(&self.extension);
        // During deployment the JS extension can still contain native
        // replacement flags after loading. Never write those fields twice.
        if self.replacements || self.september_opening || !self.support.is_empty() {
            let records = PARTS.map(|part| self.support.json(part));
            filled = serde_json::from_str::<Extension>(body)?
                .with(|key| records[PARTS.iter().position(|p| *p == key)?].as_deref());
            body = &filled;
        }
        let mut text = serde_json::to_string(self)?;
        text.pop();
        text.push(',');
        text.push_str(body.strip_prefix('{').context("Expected module object")?);
        Ok(text)
    }
}

impl GameState {
    pub fn command(&self) -> Result<&Command> {
        self.command.as_ref().context("Not a combined game")
    }

    pub fn command_mut(&mut self) -> Result<&mut Command> {
        self.command.as_mut().context("Not a combined game")
    }

    /// Record the intent only after the module has accepted its order. The
    /// caller rolls the entire fork back on a later effect or transition error.
    pub fn record_command(&mut self, side: Side, id: &str, raid: bool) -> Result<()> {
        ensure!(!self.is_over() && !id.is_empty(), "Invalid campaign order");
        let phase = if raid {
            ensure!(self.command()?.queue.is_empty() && self.clock.phase == Phase::MovementCombat
                && self.to_act() == Some(side), "Raid outside movement and combat");
            Mission::Raid
        } else {
            let w = self.command()?.queue.first().context("Missing support window")?;
            ensure!(w.started && side == w.side, "Wrong campaign commander");
            ensure!(id != LAST || self.clock.phase == Phase::Organisation && !self.organised,
                "The reorganisation is done");
            w.phase
        };
        let index = self.log.len();
        let cmd = self.command_mut()?;
        Arc::make_mut(&mut cmd.actions).push((index, side, phase, id.into()));
        if !raid && id == "end" { cmd.window(false)?; }
        if !raid && (id == LATER || id == LAST) { cmd.postpone(id)?; }
        Ok(())
    }

    pub(crate) fn load_command(&mut self, json: &str) -> Result<()> {
        #[derive(Deserialize)]
        struct Envelope<'a> {
            #[serde(borrow)]
            sandfront: Option<&'a serde_json::value::RawValue>,
        }
        let raw = serde_json::from_str::<Envelope>(json)?.sandfront;
        ensure!(self.combined == raw.is_some(), "Missing or unexpected campaign state");
        ensure!(!self.modules.crusader_pass || self.combined && self.scenario == "operation-crusader",
            "Invalid Crusader objective scenario");
        let Some(raw) = raw else { return Ok(()); };
        let mut cmd: Command = serde_json::from_str(raw.get()).context("Invalid campaign state")?;
        ensure!(cmd.version == 1 && cmd.scenario == self.scenario && cmd.group == group(&self.scenario)?
            && !self.modules.abstract_supply && !self.modules.pre_play_convoys, "Campaign rules mismatch");
        ensure!(cmd.rng != 0 && cmd.queue.len() <= 15, "Invalid campaign state");
        let current = (self.clock.game_turn, self.clock.stage);
        let deferred = |w: &Window| w.started && w.phase.organises() && (w.turn, w.stage) == current;
        if !cmd.aside.is_empty() {
            // Replacement, logistics, works and harbour for each side,
            // plus the single Commonwealth training window.
            ensure!(self.clock.phase == Phase::Organisation && cmd.aside.len() + cmd.queue.len() <= 9
                && cmd.aside.iter().all(deferred), "Invalid postponed organisation windows");
        }
        if self.organised && !cmd.queue.is_empty() {
            ensure!(self.clock.phase == Phase::Organisation && cmd.aside.is_empty()
                && cmd.queue.iter().all(deferred), "Invalid resumed organisation windows");
        }
        let deploying = matches!(self.pending, Some(Pending::SetUp { .. }));
        ensure!(!cmd.crusader_opening || deploying && cmd.group == 3 && cmd.replacements, "Invalid opening replacement window");
        ensure!(!(deploying || self.is_over()) || cmd.queue.is_empty(), "Inactive campaign queue");
        for (i, w) in cmd.queue.iter().enumerate() {
            ensure!((1..=111).contains(&w.turn) && (1..=3).contains(&w.stage)
                && w.phase != Mission::Raid && (i == 0 || !w.started || w.phase.organises()), "Invalid campaign sequence");
        }
        ensure!(!cmd.september_opening || cmd.group == 1, "Invalid September scenario");
        for (i, w) in cmd.queue.iter().enumerate() {
            if w.phase == Mission::Convoys && w.side == Side::Axis && w.last_side {
                ensure!(cmd.september_opening && i == 0 && current == (1, 1)
                    && (w.turn, w.stage) == current && self.clock.phase == Phase::InitiativeDeclaration
                    && cmd.queue.get(1).is_some_and(|next| next.phase == Mission::AirPlan && next.side == Side::Axis)
                    && cmd.actions.iter().all(|(_, side, phase, id)| *side == Side::Axis && *phase == Mission::Convoys && id != "end"),
                    "Invalid September convoy window");
            }
        }
        let trains: Vec<_> = cmd.queue.iter().filter(|w| w.phase == Mission::AxisRail).collect();
        ensure!(trains.len() <= 1 && trains.iter().all(|w| self.naval_rail() && w.side == Side::Axis
            && (w.turn, w.stage) == current), "Invalid Axis railway window");
        let mut previous = 0;
        for (index, _, _, id) in cmd.actions.iter() {
            ensure!((previous..=self.log.len()).contains(index) && !id.is_empty(), "Invalid campaign history");
            previous = *index;
        }
        let body = serde_json::from_str::<Extension>(raw.get())?;
        ensure!(body.ready == Some(!deploying), "Invalid deployment status");
        for (part, json) in body.fields.iter().filter(|(key, _)| PARTS.contains(&key.as_str())) {
            cmd.support.load(part, json).with_context(|| format!("Invalid {part} record"))?;
        }
        cmd.check_september_clock(current, deploying, self.rng.seed())?;
        // A pending supply charge must refer to this side's actual sealed
        // order. Old saves have no source receipts and create no credits.
        if let Some(ledger) = cmd.support.ledger.as_deref() {
            for side in [Side::Axis, Side::Cw] {
                let Some(bills) = ledger.army(side).assault_bills.get() else { continue };
                use crate::clock::Segment;
                ensure!(matches!(self.clock.segment, Some(Segment::ForceAssignment | Segment::AntiArmour | Segment::CloseAssault)),
                    "Assault payment outside combat");
                let rows = self.log.iter().rev().find_map(|entry| match &entry.order {
                    crate::order::Order::AssignForces { assignments } if entry.player == side => Some(assignments),
                    _ => None,
                }).context("Assault payment without assignment")?;
                for (id, b) in bills {
                    let assigned = || rows.iter().filter(move |a| a.piece.as_str() == id.as_str());
                    let shooter = self.pieces.get(&crate::piece::PieceId::from(id.clone()))
                        .context("Unknown assault payment shooter")?;
                    ensure!(shooter.side == side && (self.clock.segment != Some(Segment::ForceAssignment)
                        || shooter.hex().is_none_or(|h| h.to_string() == b.hex)),
                        "Assault payment source differs from shooter");
                    let anti: f64 = assigned().flat_map(|a| &a.anti_armour).map(|a| f64::from(a.points)).sum();
                    ensure!(self.phasing() == Some(side) && b.anti == anti * cna_support::data::data().ammo["anti-armor"]
                        && b.targets.iter().all(|(h, n)| {
                            let points: f64 = assigned().flat_map(|a| &a.close_assault)
                                .filter(|a| a.target.as_ref().is_some_and(|t| t.to_string() == *h))
                                .map(|a| f64::from(a.points)).sum();
                            points == *n
                        }), "Assault payment differs from assignment");
                }
            }
        }
        cmd.extension = Arc::new(body.json());
        self.command = Some(cmd);
        Ok(())
    }
}

// Parsing the extensions as raw JSON avoids normalising numbers, and avoids
// reordering dynamic unit and hex keys. Both affect compatibility with v1.
struct Extension<'a> { fields: Vec<(String, &'a str)>, ready: Option<bool> }
impl Extension<'_> {
    fn json(&self) -> String { self.with(|_| None) }
    fn with<'v>(&self, value: impl Fn(&str) -> Option<&'v str>) -> String {
        let mut json = String::from("{");
        for (key, raw) in &self.fields {
            if json.len() != 1 { json.push(','); }
            json.push_str(&serde_json::to_string(key).unwrap());
            json.push(':');
            json.push_str(value(key).unwrap_or(raw));
        }
        json.push('}');
        json
    }
}
impl<'de> Deserialize<'de> for Extension<'de> {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct Fields;
        impl<'de> serde::de::Visitor<'de> for Fields {
            type Value = Extension<'de>;
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str("campaign extension fields")
            }
            fn visit_map<M: serde::de::MapAccess<'de>>(self, mut map: M) -> Result<Extension<'de>, M::Error> {
                let mut fields = vec![];
                let mut ready = None;
                while let Some((key, value)) = map.next_entry::<String, &'de serde_json::value::RawValue>()? {
                    match key.as_str() {
                        "version" | "scenario" | "group" | "rng" | "queue" | "actions" | "replacements" | "crusader_opening" | "september_opening" | "aside" => continue,
                        "ready" => ready = serde_json::from_str(value.get()).ok(),
                        _ => {}
                    }
                    fields.push((key, value.get()));
                }
                Ok(Extension { fields, ready })
            }
        }
        d.deserialize_map(Fields)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn september_is_a_single_axis_booking_and_no_extra_rail_window() {
        use Mission::*;
        for slug in ["grazianis-offensive", "italian-campaign", "campaign-game"] {
            let mut legacy = Command::new(slug, 7).unwrap();
            let mut cmd = legacy.clone();
            cmd.enable_september_opening().unwrap();
            let saved = cmd.save(None).unwrap();
            let echoed = r#"{"september_opening":true,"pins":[],"ready":false}"#;
            assert_eq!(cmd.save(Some(echoed)).unwrap(), saved);
            let mut restored: Command = serde_json::from_str(&saved).unwrap();
            for c in [&mut legacy, &mut cmd, &mut restored] {
                c.advance(None, Clock::start(1), None);
                c.schedule_axis_rail();
            }
            assert_eq!(restored.queue, cmd.queue);
            let first = cmd.queue.remove(0);
            assert_eq!((first.phase, first.side, first.last_side), (Convoys, Side::Axis, true));
            assert_eq!(cmd.queue, legacy.queue);
            assert_eq!(cmd.queue[0].phase, AirPlan);
            assert_eq!(cmd.queue[5].side, Side::Cw);
            assert_eq!(cmd.queue[6].phase, AxisRail);
        }
        let mut later = Command::new("the-long-retreat", 7).unwrap();
        let original = later.save(None).unwrap();
        later.enable_september_opening().unwrap();
        assert_eq!(later.save(None).unwrap(), original);
    }

    #[test]
    fn opens_in_order_and_keeps_maintenance_on_previous_clock() {
        let mut cmd = Command::new("campaign-game", 7).unwrap();
        let old = Clock { stage: 3, phase: Phase::Patrol, half: Some(Half::B), ..Clock::start(9) };
        cmd.advance(Some(old), Clock::start(10), None);
        assert_eq!(cmd.queue.len(), 12);
        for (i, pair) in cmd.queue.chunks_exact(2).enumerate() {
            use Mission::*;
            assert_eq!(pair[0].phase, [Maintenance, AirPlan, StrategicAir, Convoys, Lanes, Stores][i]);
            assert_eq!(pair[0].phase, pair[1].phase);
            assert_eq!((pair[0].side, pair[1].side), (Side::Axis, Side::Cw));
            assert!(!pair[0].last_side && pair[1].last_side);
            assert_eq!((pair[0].turn, pair[0].stage), if i == 0 { (9, 3) } else { (10, 1) });
        }
        assert!(cmd.window(false).is_err());
        cmd.window(true).unwrap();
        assert!(cmd.window(true).is_err());
        cmd.window(false).unwrap();
        assert_eq!(cmd.queue.len(), 11);
    }

    /// 20.63: replacements are planned in the arrival phase, once a game-turn.
    #[test]
    fn replacements_are_planned_as_the_convoys_arrive() {
        let phases = |stage: u8| {
            let mut cmd = Command::new("campaign-game", 7).unwrap();
            let c = Clock { stage, phase: Phase::Organisation, ..Clock::start(10) };
            cmd.advance(Some(c), Clock { phase: Phase::Arrival, ..c }, None);
            cmd.queue.iter().map(|w| w.phase).collect::<Vec<_>>()
        };
        use Mission::*;
        assert_eq!(phases(1), [Arrivals, Arrivals, Production, Production]);
        assert_eq!(phases(2), [Arrivals, Arrivals]);
    }

    /// 48.0: the segments of the organisation phase go in any order.
    #[test]
    fn organisation_windows_wait_behind_each_other_or_the_reorganisation() {
        use Mission::*;
        let mut cmd = Command::new("campaign-game", 7).unwrap();
        let c = Clock { phase: Phase::Organisation, ..Clock::start(10) };
        cmd.advance(Some(Clock { phase: Phase::Weather, ..c }), c, None);
        let first = |cmd: &Command| (cmd.queue[0].phase, cmd.queue[0].side);
        assert_eq!(first(&cmd), (Replacement, Side::Axis));
        assert!(cmd.postpone(LATER).is_err(), "it has not begun");
        cmd.window(true).unwrap();
        cmd.postpone(LATER).unwrap();
        assert_eq!(first(&cmd), (Replacement, Side::Cw));
        assert_eq!((cmd.queue.last().unwrap().phase, cmd.queue.last().unwrap().started), (Replacement, true));
        cmd.window(true).unwrap();
        cmd.postpone(LAST).unwrap();
        while !cmd.queue.is_empty() {
            if !cmd.queue[0].started { cmd.window(true).unwrap(); }
            cmd.window(false).unwrap();
        }
        assert!(cmd.reopen_organisation());
        assert_eq!((first(&cmd), cmd.queue[0].started), ((Replacement, Side::Cw), true));
        assert_eq!(cmd.queue.len(), 1);
        cmd.window(false).unwrap();
        assert!(!cmd.reopen_organisation());
        cmd.advance(Some(c), Clock { phase: Phase::Arrival, ..c }, None);
        assert_eq!(cmd.queue[0].phase, Arrivals);
        cmd.window(true).unwrap();
        assert!(cmd.postpone(LATER).is_err());
    }

    #[test]
    fn deferred_school_precedes_the_polish_brigade_at_cairo_even_across_reload_48_0() {
        use crate::data::Data;
        use crate::event::Event;
        use crate::movement::test_support::{hex, pid};
        use crate::order::Order;
        use Mission::*;

        // Isolate GT1.3, when the brigade is due, with real deployed pieces
        // and the ordinary joint-phase orders. No support effects are needed.
        let data = Data::load("grazianis-offensive").unwrap();
        let mut state = GameState::combined_game(&data, 7).unwrap();
        crate::state::test_support::auto_place(&data, &mut state);
        let cmd = state.command_mut().unwrap();
        cmd.queue.clear();
        cmd.extension = Arc::new(r#"{"pins":[],"ready":true}"#.into());
        state.clock.stage = 3;
        let holder = state.to_act().unwrap();
        state.apply(&data, holder, Order::DeclareInitiative { player_a: Side::Cw }).unwrap();
        assert_eq!(state.clock.phase, Phase::Organisation);
        let polish = pid("unit:cw:polish-hq");
        let reload = |s: &GameState| {
            let saved = s.to_json().unwrap();
            let copy = GameState::from_json(&saved, &data).unwrap();
            assert_eq!(copy.to_json().unwrap(), saved);
            copy
        };
        let mut normal = state.clone();
        normal.command_mut().unwrap().queue.clear();
        normal.apply(&data, Side::Cw, Order::Pass).unwrap();
        normal.apply(&data, Side::Axis, Order::Pass).unwrap();
        assert_eq!(normal.pieces[&polish].hex(), Some(&hex("E1730")));

        while let Some(w) = state.command().unwrap().queue.first().cloned() {
            state.command_mut().unwrap().window(true).unwrap();
            if w.side == Side::Cw && matches!(w.phase, Replacement | Training) {
                state.record_command(w.side, LAST, false).unwrap();
            } else {
                state.command_mut().unwrap().window(false).unwrap();
            }
        }
        assert_eq!(state.command().unwrap().aside.len(), 2);
        state.apply(&data, Side::Cw, Order::Pass).unwrap();
        let mut state = reload(&state);
        let events = state.apply(&data, Side::Axis, Order::Pass).unwrap();
        assert!(!events.iter().any(|e| matches!(e, Event::Arrived { .. })));
        assert!(!state.pieces.contains_key(&polish));
        assert_eq!(state.clock.phase, Phase::Organisation);
        assert!(!state.production_room(&data).is_empty());
        assert!(state.command().unwrap().aside.is_empty());
        assert_eq!(state.command().unwrap().queue[0].phase, Replacement);
        assert!(state.record_command(Side::Cw, LAST, false).is_err());
        assert_eq!(state.apply(&data, Side::Axis, Order::Pass).unwrap_err().case, "48.0");
        state.record_command(Side::Cw, "end", false).unwrap();
        let mut waiting = vec![];
        state.finish_deferred_organisation(&data, &mut waiting);
        assert!(waiting.is_empty());
        assert_eq!(state.command().unwrap().queue[0].phase, Training);
        assert!(!state.pieces.contains_key(&polish));

        // A player ending the window and a school with no available orders
        // both continue the same pass, with exactly one land arrival.
        for explicit in [true, false] {
            let mut game = reload(&state);
            if explicit {
                game.record_command(Side::Cw, "end", false).unwrap();
            } else {
                game.command_mut().unwrap().window(false).unwrap();
            }
            let mut out = vec![];
            game.finish_deferred_organisation(&data, &mut out);
            game.finish_deferred_organisation(&data, &mut out);
            assert_eq!(out.iter().filter(|e| matches!(e,
                Event::Arrived { pieces, .. } if pieces.contains(&polish))).count(), 1);
            assert_eq!(game.command().unwrap().queue[0].phase, Arrivals);
            assert_eq!(game.command().unwrap().queue, normal.command().unwrap().queue);
            assert_eq!(game.clock, normal.clock);
            assert_eq!(game.pieces, normal.pieces);
            assert_eq!(game.log.len(), normal.log.len());
            assert!(!game.organised);
        }
    }

    #[test]
    fn truck_windows_follow_the_acting_side() {
        for side in [Side::Cw, Side::Axis] {
            let mut cmd = Command::new("grazianis-offensive", 7).unwrap();
            let now = Clock { phase: Phase::TruckConvoy, half: Some(Half::A), ..Clock::start(2) };
            cmd.advance(Some(Clock::start(2)), now, Some(side));
            assert!(cmd.queue.iter().all(|w| w.side == side && w.last_side));
            let phases: Vec<Mission> = cmd.queue.iter().map(|w| w.phase).collect();
            assert_eq!(phases, [Mission::Convoy, Mission::Drafts, Mission::Coastal]);
        }
    }

    /// 61.38, 62.47, 63.38, 63.47: what is planned before play.
    #[test]
    fn replacement_points_planned_before_play_follow_the_scenario() {
        let planned = |slug: &str, turn: u8, stage: u8| {
            let mut cmd = Command::new(slug, 7).unwrap();
            cmd.advance(None, Clock { stage, ..Clock::start(turn) }, None);
            cmd.queue.iter().filter(|w| w.phase == Mission::Production).map(|w| (w.turn, w.side)).collect::<Vec<_>>()
        };
        assert_eq!(planned("operation-crusader", 57, 3), [(55, Side::Axis), (56, Side::Axis), (57, Side::Axis)]);
        assert_eq!(planned("rommels-arrival", 26, 3), [(25, Side::Axis), (26, Side::Axis)]);
        assert_eq!(planned("the-long-retreat", 102, 1), [(101, Side::Cw)]);
        assert_eq!(planned("the-last-chance", 102, 1), []);
        let saved = Command::new("operation-crusader", 7).unwrap().save(None).unwrap();
        let extension = serde_json::from_str::<Extension>(&saved).unwrap().json();
        let mut again: Command = serde_json::from_str(&saved).unwrap();
        again.extension = Arc::new(extension);
        assert_eq!(again.save(None).unwrap(), saved);
        let echoed = r#"{"replacements":true,"crusader_opening":true,"pins":[],"ready":false}"#;
        assert_eq!(again.save(Some(echoed)).unwrap(), saved);
        let legacy = saved.replace(r#","crusader_opening":true"#, "");
        let mut prior: Command = serde_json::from_str(&legacy).unwrap();
        prior.advance(None, Clock { stage: 3, ..Clock::start(57) }, None);
        assert_eq!(prior.queue[0].turn, 56);
        let mut old = Command::new("operation-crusader", 7).unwrap();
        old.replacements = false;
        assert!(!old.production(), "a save from before has no pools");
    }

    #[test]
    fn v1_dice_forks_and_invalid_rolls_do_not_shift_results() {
        let mut cmd = Command::new("campaign-game", 0x31d46f72).unwrap();
        let mut fork = cmd.clone();
        assert_eq!(cmd.rng, 1);
        for bad in [0., 2.5, f64::NAN, f64::INFINITY] {
            assert!(cmd.roll(bad).is_err());
        }
        for word in [270369u32, 67634689, 2647435461, 307599695] {
            assert_eq!(cmd.roll(4294967296.).unwrap(), f64::from(word) + 1.);
            assert_eq!(f64::from(cmd.rng) + 1., fork.roll(4294967296.).unwrap());
        }
    }

    #[test]
    fn v1_native_save_preserves_module_fields_and_blocks_ground_bypass() {
        let data = crate::data::Data::load("grazianis-offensive").unwrap();
        let input = std::fs::read_to_string(cna_data::repo_root().join("theatre3d/service-cargo.json")).unwrap();
        let mut state = GameState::from_json(&input, &data).unwrap();
        assert_eq!(state.to_json().unwrap(), input);
        let order = state.log.last().unwrap().order.clone();
        assert_eq!(state.apply(&data, Side::Axis, order).unwrap_err().case, "48.0");
        assert!(state.record_command(Side::Cw, "end", false).is_err());
        assert_eq!(state.to_json().unwrap(), input);
        let frozen = state.clone();
        state.record_command(Side::Axis, "discharge-A", false).unwrap();
        assert_eq!(state.command().unwrap().action_count(), frozen.command().unwrap().action_count() + 1);
    }
}
