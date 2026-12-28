//! The sequence of play as the state walks it: initiative (7.1x), the
//! initiative declaration and weather (phases A and B), and the phases
//! this mission passes through. `advance` runs the clock from wherever it
//! stands to the next moment that waits for an order.

use crate::clock::Phase;
use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::Piece;

use crate::state::{GameState, Weather};
use cna_data::cp::Cp;
use cna_data::scenario::{Side, Status};
use cna_data::time::GameTime;
use cna_data::weather::WeatherKind;

impl GameState {
    /// The first moment of play after set-up.
    pub(crate) fn start_play(&mut self, data: &Data) -> Vec<Event> {
        let mut events = Vec::new();
        self.place_tanks_with_units(data);
        self.hold_for_release(data);
        self.allow_set_up_overfills(data);
        for p in self.pieces.values_mut() {
            p.host = None;
        }
        self.advance(data, &mut events);
        events
    }

    /// Phase A: the holder names Player A (7.1x).
    pub(crate) fn declare_initiative(
        &mut self,
        data: &Data,
        player_a: Side,
    ) -> Result<Vec<Event>, Illegal> {
        if self.clock.phase != Phase::InitiativeDeclaration {
            return Err(Illegal::new(
                "7.1x",
                format!("initiative is declared in phase A, not at {}", self.clock),
            ));
        }
        self.player_a = Some(player_a);
        let mut events = vec![Event::InitiativeDeclared { player_a }];
        self.clock = self.clock.next();
        self.advance(data, &mut events);
        Ok(events)
    }

    /// Nothing more this phase (C, E, F, G, H, J or K).
    pub(crate) fn pass(&mut self, data: &Data) -> Result<Vec<Event>, Illegal> {
        match self.clock.phase {
            Phase::ReserveDesignation
            | Phase::MovementCombat
            | Phase::TruckConvoy
            | Phase::Rail
            | Phase::Repair
            | Phase::Patrol => {}
            Phase::CwFleet => {
                let mut events = Vec::new();
                if self.close_fleet_phase(data, &mut events) {
                    self.leave_fleet_phase(data, &mut events);
                }
                return Ok(events);
            }
            Phase::Organisation => {
                // Player B closes land reorganisation. Segments postponed
                // until then still belong to C and precede every arrival.
                if !self.organised {
                    self.organised = true;
                    return Ok(Vec::new());
                }
                if self.command.as_mut().is_some_and(|cmd| cmd.reopen_organisation()) {
                    return Ok(Vec::new());
                }
                let mut events = Vec::new();
                self.leave_organisation(data, &mut events);
                return Ok(events);
            }
            Phase::InitiativeDeclaration => {
                return Err(Illegal::new(
                    "7.1x",
                    "the initiative holder must declare who is Player A",
                ));
            }
            _ => {
                return Err(Illegal::new(
                    "5.2",
                    format!("nothing to pass at {}", self.clock),
                ));
            }
        }
        if self.clock.segment == Some(crate::clock::Segment::CloseAssault) {
            return self.end_close_assault_step(data);
        }
        let mut events = Vec::new();
        self.before_leaving_g(data, &mut events)?;
        if self.clock.phase == Phase::TruckConvoy {
            self.escape_unguarded(data, &mut events);
        }
        if self.clock.phase == Phase::MovementCombat {
            self.lift_revealed_dummies(&mut events);
        }
        self.cycle = 0;
        self.continuing.clear();
        // Once per raider and hex a stage, across both movement segments
        // (27.91's general notes).
        self.raided.clear();
        self.rommel_raided.clear();
        self.spot_chances.clear();
        self.spot_tried.clear();
        self.clock = self.clock.end_phase();
        self.advance(data, &mut events);
        Ok(events)
    }

    fn leave_organisation(&mut self, data: &Data, events: &mut Vec<Event>) {
        self.organised = false;
        self.clock = self.clock.next();
        self.advance(data, events);
    }

    /// Called when a support window closes, including a window with no
    /// legal orders. Only the last deferred segment completes Player B's
    /// pass. The existing organised flag and queue survive a save together.
    pub fn finish_deferred_organisation(&mut self, data: &Data, events: &mut Vec<Event>) {
        if !self.organised || self.clock.phase != Phase::Organisation
            || self.command.as_ref().is_none_or(|cmd| !cmd.queue.is_empty())
        {
            return;
        }
        let before = self.clock;
        self.leave_organisation(data, events);
        // Arrival and counter substitution now run outside GameState::play.
        self.part_from_rommel(events);
        self.unassign_orphans(events);
        self.drop_orphan_dummy_tanks(events);
        self.pace_all(data);
        let actor = self.to_act();
        self.command.as_mut().expect("combined game").advance(Some(before), self.clock, actor);
    }

    /// Runs the clock on until a phase that waits for a player (A, F or
    /// G) or the end of the scenario.
    pub(crate) fn advance(&mut self, data: &Data, events: &mut Vec<Event>) {
        loop {
            let clock = self.clock;
            if clock.phase == Phase::InitiativeDeclaration {
                self.withdraw_after_stage(data, events);
                if self.end_by_automatic_win(data, events) {
                    return;
                }
            }
            if GameTime::new(clock.game_turn, clock.stage) > data.scenario.end {
                let report = crate::victory::evaluate(data, self);
                self.over = Some(report.clone());
                events.push(Event::GameOver { report });
                return;
            }
            if clock.phase == Phase::Organisation {
                self.finish_construction(data, events);
                self.settle_substitutes(data, events);
                self.disband_selby_force(events);
                self.drop_refits(data);
            }
            match clock.phase {
                Phase::InitiativeDeclaration => {
                    self.count_construction(data, events);
                    self.take_gains(data, events);
                    self.start_stage();
                    if clock.stage == 1 {
                        self.probe_exit.clear();
                        self.roll_rommel_recall(data, events);
                        self.naval_convoy_stage(data, events);
                    }
                    self.mark_rommel_escort(data);
                    self.determine_initiative(data, events);
                    events.push(Event::PhaseStarted { clock });
                    return;
                }
                Phase::Weather => self.roll_weather(data, events),
                Phase::ReserveDesignation => {
                    events.push(Event::PhaseStarted { clock });
                    return;
                }
                Phase::MovementCombat => {
                    for p in self.pieces.values_mut() {
                        p.phase_cp = Cp::ZERO;
                        p.storm_cp = Cp::ZERO;
                    }
                    events.push(Event::PhaseStarted { clock });
                    self.open_movement_segment(data, events);
                    return;
                }
                Phase::Arrival => {
                    if !self.arrive(data, events) {
                        events.push(Event::PhaseSkipped { clock });
                    }
                }
                // Phase C opens for supply under the module, and for
                // repaired points waiting to be absorbed (20.41).
                Phase::Organisation
                    if self.modules.abstract_supply
                        || self.modules.construction
                        || !self.repaired.is_empty() =>
                {
                    events.push(Event::PhaseStarted { clock });
                    return;
                }
                Phase::TruckConvoy
                    if {
                        self.marched.clear();
                        if let Some(side) = self.phasing() {
                            self.prisoners_off_map_on(data, side, events);
                            self.walk_escapees(data, side, events);
                        }
                        self.combined || self.trucks_to_move() || self.prisoners_to_handle()
                    } =>
                {
                    events.push(Event::PhaseStarted { clock });
                    return;
                }
                Phase::Rail if {
                    self.rail_runs.clear();
                    self.rail_to_move(data)
                } => {
                    events.push(Event::PhaseStarted { clock });
                    return;
                }
                Phase::Repair if self.repairs_to_try(data) || self.phasing().is_some_and(|s|self.support.truck_repairs.contains(&s)) => {
                    events.push(Event::PhaseStarted { clock });
                    return;
                }
                // Phase E waits for the Commonwealth while a ship may sail
                // (30.1x); else its ships' port time runs on.
                Phase::CwFleet if self.fleet_phase_opens(data, events) => {
                    events.push(Event::PhaseStarted { clock });
                    return;
                }
                Phase::CwFleet => {
                    if !self.close_fleet_phase(data, events) {
                        events.push(Event::PhaseStarted { clock });
                        return;
                    }
                    events.push(Event::PhaseSkipped { clock });
                }
                Phase::Patrol if self.patrols_to_send(data) => {
                    events.push(Event::PhaseStarted { clock });
                    return;
                }
                Phase::Organisation
                | Phase::TruckConvoy
                | Phase::Rail
                | Phase::Repair
                | Phase::Patrol => events.push(Event::PhaseSkipped { clock }),
            }
            self.clock = self.clock.next();
        }
    }

    /// The same one-based OpStage as the support roster (Run::step).
    fn lesson_stage(&self) -> f64 {
        (f64::from(self.clock.game_turn) - 1.) * 3. + f64::from(self.clock.stage)
    }

    /// A released unit may return for another lesson at its lower morale
    /// (17.36). Its assignment, not its setup status, binds it for this
    /// stage. Reaction is the exception in 5.2 C.3. An instructor is free
    /// to move, at the cost of interrupting the lesson (17.33–35).
    pub(crate) fn training_allows(&self, p: &Piece, reaction: bool) -> Result<(), Illegal> {
        let studying = self.command.as_ref()
            .and_then(|c| c.support.extra.training.as_deref())
            .and_then(|s| s.roster.at(p.id.as_str()))
            .is_some_and(|r| r.stage.get() == Some(&self.lesson_stage()));
        if studying && !reaction {
            return Err(Illegal::new(
                "48.0",
                format!("{} is studying this stage and may only move by reaction", p.id),
            ));
        }
        if !studying && p.status == Some(Status::InTraining) {
            return Err(Illegal::new(
                "5.2",
                format!("{} is in training and may not move voluntarily", p.id),
            ));
        }
        Ok(())
    }

    /// The bookkeeping between OpStages: unspent CP are lost (6.16), a
    /// unit that spent none rests, bar one in training (6.24) or moved by
    /// rail (8.73, 1979 errata), reserve ends (18.2x), and
    /// engaged markers come off (15.81).
    pub(crate) fn start_stage(&mut self) {
        self.note_construction_lost();
        let railed = std::mem::take(&mut self.railed);
        self.field_rolled.clear();
        self.tripoli.start_stage();
        self.returned.clear();
        self.destroyed_rolled.clear();
        for w in self.broken_down.values_mut().flatten() {
            w.this_stage = 0;
            w.towed = 0;
        }
        for w in self.destroyed_tanks.values_mut().flatten() {
            w.towed = 0;
        }
        self.workshops_overdrawn();
        self.stage_record = Default::default();
        self.rail_runs.clear();
        self.rail_supply_way = None;
        self.blockship_fired = false;
        self.road_split.clear();
        self.road_parts.clear();
        self.coast_fire = Default::default();
        // The land clock already points to the new stage. The support
        // module closes the preceding roster after this transition.
        let previous = self.lesson_stage() - 1.;
        let mut school = std::collections::BTreeSet::new();
        if let Some(roster) = self.command.as_ref()
            .and_then(|c| c.support.extra.training.as_deref())
            .and_then(|s| s.roster.get())
        {
            for (id, record) in roster {
                if record.stage.get() == Some(&previous) {
                    school.insert(id.as_str());
                    school.insert(record.teacher.text());
                }
            }
        }
        for p in self.pieces.values_mut() {
            if p.cp_spent == Cp::ZERO
                && p.status != Some(Status::InTraining)
                && !school.contains(p.id.as_str())
                && !railed.contains(&p.id)
            {
                p.cohesion.rest();
            }
            p.cp_spent = Cp::ZERO;
            p.cp_enemy_half = Cp::ZERO;
            p.cp_barraged = Cp::ZERO;
            p.reserve = None;
            p.released = None;
            p.released_assaulted = false;
            p.released_disorganised = false;
            p.landed = false;
            p.flown = false;
            p.fuelled = false;
            p.escorted = false;
            p.breakdown_halves = 0;
            p.breakdown_checked = None;
            p.phase_cp = Cp::ZERO;
            p.storm_cp = Cp::ZERO;
            p.fuelled_over = false;
            p.engaged = false;
        }
    }

    /// Who holds initiative this Game-Turn (7.1x): the scenario's holder
    /// while its grant lasts, else one die plus the rating each, ties
    /// re-rolled. Decided at the first OpStage of a Game-Turn, and again
    /// at the OpStage where a scenario's grant runs out mid-turn.
    fn determine_initiative(&mut self, data: &Data, events: &mut Vec<Event>) {
        let now = GameTime::new(self.clock.game_turn, self.clock.stage);
        let granted = |t: GameTime| {
            data.scenario
                .initiative
                .filter(|i| t <= i.through)
                .map(|i| i.side)
        };
        if let Some(side) = granted(now) {
            if self.initiative != Some(side) || now.opstage == 1 {
                self.initiative = Some(side);
                events.push(Event::InitiativeDetermined {
                    holder: side,
                    rolled: false,
                });
            }
            return;
        }
        let grant_just_ended =
            now.opstage > 1 && granted(GameTime::new(now.game_turn, now.opstage - 1)).is_some();
        // 62.7 and 63.6 roll for every OpStage, against 7.12's Game-Turn.
        let each_stage = matches!(data.scenario.group, 3 | 4);
        if now.opstage != 1 && !each_stage && !grant_just_ended && self.initiative.is_some() {
            return;
        }
        let axis_rating = self.axis_initiative_rating(data);
        let cw_rating = data
            .initiative
            .commonwealth(now.game_turn)
            .expect("initiative-ratings.json covers the scenario's turns");
        let holder = loop {
            let axis = self.rng.d6();
            events.push(Event::DieRolled {
                purpose: "initiative".into(),
                value: axis,
            });
            let cw = self.rng.d6();
            events.push(Event::DieRolled {
                purpose: "initiative".into(),
                value: cw,
            });
            match (axis + axis_rating).cmp(&(cw + cw_rating)) {
                std::cmp::Ordering::Greater => break Side::Axis,
                std::cmp::Ordering::Less => break Side::Cw,
                std::cmp::Ordering::Equal => continue,
            }
        };
        self.initiative = Some(holder);
        events.push(Event::InitiativeDetermined {
            holder,
            rolled: true,
        });
    }

    /// Phase B (29.6): two dice read sequentially on the season's row;
    /// a storm rolls one die more for the sheets it covers (29.7).
    fn roll_weather(&mut self, data: &Data, events: &mut Vec<Event>) {
        let a = self.rng.d6();
        let b = self.rng.d6();
        for v in [a, b] {
            events.push(Event::DieRolled {
                purpose: "weather".into(),
                value: v,
            });
        }
        let kind = data
            .weather
            .roll(self.clock.game_turn, a * 10 + b)
            .expect("weather.json covers every reading of the scenario's turns");
        let sheets = |state: &mut GameState, events: &mut Vec<Event>| {
            let die = state.rng.d6();
            events.push(Event::DieRolled {
                purpose: "storm location".into(),
                value: die,
            });
            data.weather
                .storm_sheets(die)
                .expect("foul-weather-location.json has every die")
                .to_vec()
        };
        self.weather = match kind {
            WeatherKind::Normal => Weather::Normal,
            WeatherKind::Hot => Weather::Hot,
            WeatherKind::Sandstorm => Weather::Sandstorm {
                sheets: sheets(self, events),
            },
            WeatherKind::Rainstorm => Weather::Rainstorm {
                sheets: sheets(self, events),
            },
        };
        events.push(Event::WeatherSet {
            weather: self.weather.clone(),
        });
    }
}
