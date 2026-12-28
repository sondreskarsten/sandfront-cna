//! Reinforcements (SPI 20.1x, 4.42): in phase D of the OpStage the
//! schedule names, a listed unit lands with its sheet subtree, the
//! Commonwealth at Cairo, or at Alexandria where the schedule prints it
//! (20.14), and the Axis in the Tripoli box, paying nothing
//! to land or for its first hex. Stacking does not bind an arrival
//! (only returning withdrawn units, out of scope). A unit withdrawn
//! under the `withdrawals` module returns as it left. The Benghazi
//! diversion (20.15) is an order of the combined game. With the
//! `scenario_arrivals` module on, a scenario's own `arrivals` rows land
//! their units at their OpStage and place, with motorisation points for
//! their trucks, and a unit named there does not arrive by the schedule
//! (R-181). With `returning_transport` on, a return printed "Tpt: See
//! ..." brings back the motorisation points that left on the withdrawals
//! it names (R-157).

use crate::data::Data;
use crate::event::Event;
use crate::piece::{Location, PieceId};
use crate::setup;
use crate::state::GameState;
use cna_data::oa::{Arrival, ToeEntry, UnitId};
use cna_data::cp::Cp;
use cna_data::scenario::{OffMapBox, Side};
use cna_data::schedule::Row;
use cna_data::time::GameTime;

impl GameState {
    /// 62.32: points promised to a unit already in play, in the stage
    /// after one in which it did not move, or else in the stage the
    /// scenario names. Before the stage's records are cleared.
    pub(crate) fn take_gains(&mut self, data: &Data, events: &mut Vec<Event>) {
        let now = GameTime::new(self.clock.game_turn, self.clock.stage);
        for g in data.scenario.sides.values().flat_map(|s| &s.gains) {
            let id = PieceId::from(&g.unit);
            let Some(p) = self.pieces.get_mut(&id) else {
                continue;
            };
            let rested = if self.modules.breakdown {
                p.breakdown_halves == 0
            } else {
                p.cp_spent == Cp::ZERO
            };
            let due = now == g.otherwise || (now == g.at && rested);
            if !due || !self.gained.insert(id.clone()) {
                continue;
            }
            p.toe += g.points;
            match p.weapons.iter_mut().find(|w| w.weapon == g.weapon) {
                Some(w) => w.points += g.points,
                None => p.weapons.push(ToeEntry {
                    weapon: g.weapon.clone(),
                    points: g.points,
                }),
            }
            events.push(Event::Absorbed {
                piece: id,
                weapon: g.weapon.clone(),
                points: g.points,
                cp: Cp::ZERO,
            });
        }
    }

    /// Phase D: every arrival the schedule names for this OpStage. True
    /// when anything landed.
    pub(crate) fn arrive(&mut self, data: &Data, events: &mut Vec<Event>) -> bool {
        let now = GameTime::new(self.clock.game_turn, self.clock.stage);
        let (mut any, formed) = self.replace_counters(data, now, events);
        for side in [Side::Axis, Side::Cw] {
            let at = match side {
                Side::Cw => Location::Hex(
                    data.map
                        .place("cairo")
                        .expect("places.json has Cairo")
                        .hex
                        .clone(),
                ),
                Side::Axis => Location::Box(OffMapBox::Tripoli),
            };
            let own = &data.scenario.side(side).arrivals;
            let own = if self.modules.scenario_arrivals {
                own.as_slice()
            } else {
                &[]
            };
            // Both a scenario's own arrivals and a schedule row's "less"
            // cover the named counter and its descendants on the OA sheet.
            let on_sheet = |unit: &UnitId, heads: &[UnitId]| {
                let mut at = Some(unit.clone());
                let mut steps = 0;
                while let Some(u) = at {
                    if heads.contains(&u) {
                        return true;
                    }
                    steps += 1;
                    if steps > 16 {
                        break;
                    }
                    at = data.oa.unit(&u).and_then(|r| r.parent.clone());
                }
                false
            };
            let named = |unit: &UnitId| own.iter().any(|a| on_sheet(unit, &a.units));
            // (head, where, motorisation points, OA arrival cut-off, by
            // the scenario's own row, schedule row for this landing only)
            let mut landings: Vec<(&UnitId, Location, u32, GameTime, bool, Option<&Row>)> = Vec::new();
            let strengths: Vec<_> = data
                .schedule
                .arrivals(side, now)
                .flat_map(|r| &r.strengths)
                .collect();
            let hosts: Vec<_> = data
                .schedule
                .arrivals(side, now)
                .flat_map(|r| &r.hosts)
                .collect();
            if self.workshops_return(data, side, now, &at, events) {
                any = true;
            }
            if side == Side::Cw && self.construction_returns(data, now, &at, events) {
                any = true;
            }
            for row in data.schedule.arrivals(side, now) {
                // A return brings back the transport that left on the
                // withdrawals it names (R-157), with its first unit.
                let mut points = self.transport_back(row);
                let at = row
                    .place
                    .as_deref()
                    .and_then(|p| data.map.place(p))
                    .map_or_else(|| at.clone(), |p| Location::Hex(p.hex.clone()));
                for head in &row.units {
                    if !named(head) {
                        landings.push((head, at.clone(), points, now, false, Some(row)));
                        points = 0;
                    }
                }
            }
            for head in formed.iter().filter(|u| (u.nation() == cna_data::oa::Nation::Cw) == (side == Side::Cw) && !named(u)) {
                landings.push((head, at.clone(), 0, now, false, None));
            }
            for a in own.iter().filter(|a| a.at == now) {
                let place = setup::resolve(&a.placement, &data.map)
                    .expect("cna's arrival placements are on the map");
                assert!(
                    !matches!(place, Location::Pending(_)),
                    "an arrival lands in one hex or box: {:?}",
                    a.placement
                );
                // The motorisation points come once, with the first unit.
                let mut points = if self.modules.abstract_supply {
                    setup::motorising_points(&data.scenario, a.trucks)
                } else {
                    0
                };
                for head in &a.units {
                    // Landing ahead of its OA date, a unit still brings
                    // the units its sheet gives it by then (R-181).
                    let cut = match data.oa.unit(head).and_then(|u| u.arrives) {
                        Some(Arrival::At(t)) => t.max(now),
                        _ => now,
                    };
                    landings.push((head, place.clone(), points, cut, true, None));
                    points = 0;
                }
            }
            for (head, at, points, cut, by_row, row) in landings {
                let less = row.map_or(&[][..], |r| r.less.as_slice());
                let hq_only = row.is_some_and(|r| r.hq_only.contains(head));
                let pieces =
                    setup::reinforcement(side, head, &data.oa, &data.chars, cut, at.clone())
                        .expect("the schedule names units of the OA sheets");
                let mut ids = Vec::new();
                for mut p in pieces {
                    // 4.43a, 75/3: the 5th Indian HQ alone. The 9th Brigade
                    // and 144 Field land under their own entries in the row.
                    if hq_only && p.id != PieceId::from(head) {
                        continue;
                    }
                    // A deferred brigade retains its withdrawal record and
                    // any substitute until its own return (4 Indian, 28/3).
                    if !less.is_empty() && p.id.unit().is_some_and(|u| on_sheet(&u, less)) {
                        continue;
                    }
                    // The unit that left for a weak one comes back in its
                    // place (20.85).
                    if let Some(by) = self.stand_ins.get(&p.id).cloned()
                        && let Some(mut back) = self.withdrawn.remove(&by)
                    {
                        self.stand_ins.remove(&p.id);
                        self.returned.insert(by.clone());
                        back.location = at.clone();
                        back.landed = true;
                        self.restore(data, &mut back);
                        ids.push(by.clone());
                        self.pieces.insert(by, back);
                        continue;
                    }
                    // A voluntary withdrawal comes back only by order.
                    // The II/155 comes only in place of the I/75.
                    let successor = p.id.unit().and_then(|u| data.oa.unit(&u))
                        .is_some_and(|u| u.replaces.is_some() && u.arrives.is_none());
                    if successor
                        || self.pieces.contains_key(&p.id)
                        || self
                            .voluntary
                            .get(&p.id)
                            .is_some_and(|v| v.away_since.is_some())
                        || (!by_row && p.id.unit().is_some_and(|u| named(&u)))
                    {
                        continue;
                    }
                    if self.combined {crate::operations::initial_morale(data,&mut p);}
                    // A withdrawn unit comes back with the weapons it
                    // left with, at full strength.
                    if let Some(back) = self.withdrawn.remove(&p.id) {
                        p = back;
                        self.returned.insert(p.id.clone());
                        p.location = at.clone();
                        self.restore(data, &mut p);
                    }
                    // GT 99: 42 and 44 RTR return with Scorpions.
                    // GT 31 and 35: New Zealand battalions with 2 points.
                    if let Some(s) = strengths.iter().find(|s| Some(&s.unit) == p.id.unit().as_ref()) {
                        p.toe = s.total();
                        p.weapons = s.weapons.clone();
                    }
                    if let Some(h) = hosts.iter().find(|h| Some(&h.unit) == p.id.unit().as_ref()) {
                        p.host = Some(h.to.clone());
                    }
                    p.landed = true;
                    ids.push(p.id.clone());
                    self.pieces.insert(p.id.clone(), p);
                }
                self.attach_where_stacked(Some(&ids));
                if points > 0
                    && !ids.is_empty()
                    && let Some(key) = at.key()
                {
                    *self
                        .motorisation
                        .entry(side)
                        .or_default()
                        .entry(key)
                        .or_default() += points;
                }
                if !ids.is_empty() {
                    any = true;
                    events.push(Event::Arrived {
                        pieces: ids,
                        at: at.clone(),
                    });
                }
            }
        }
        self.join_division(data, &formed, events);
        if self.supply_arrivals(data, events) {
            any = true;
        }
        any
    }

    /// The notes of the unit sheets: on its date a new headquarters
    /// counter takes the place of an old one, with its hex, points and
    /// units. True when one did; and the new counters whose old one is
    /// out of play, which land as reinforcements.
    fn replace_counters(
        &mut self,
        data: &Data,
        now: GameTime,
        events: &mut Vec<Event>,
    ) -> (bool, Vec<UnitId>) {
        let (mut any, mut formed) = (false, Vec::new());
        for unit in data.oa.units() {
            let Some(old) = &unit.replaces else { continue };
            if unit.arrives != Some(Arrival::At(now)) || self.pieces.contains_key(&PieceId::from(&unit.id)) {
                continue;
            }
            if self.replace_counter(data, old, &unit.id, events) {
                any = true;
                self.join_division(data, std::slice::from_ref(&unit.id), events);
            } else {
                formed.push(unit.id.clone());
            }
        }
        (any, formed)
    }

    /// `new` for `old` in every record of the game.
    fn replace_counter(&mut self, data: &Data, old: &UnitId, new: &UnitId, events: &mut Vec<Event>) -> bool {
        let was = PieceId::from(old);
        if self.pieces.contains_key(&PieceId::from(new))
            || !self.pieces.get(&was).is_some_and(|p| p.location != Location::Eliminated)
        {
            return false;
        }
        let text = serde_json::to_string(self).expect("a game is saved as JSON");
        let text = text.replace(&format!("\"{old}\""), &format!("\"{new}\""));
        let mut next: GameState = serde_json::from_str(&text).expect("a saved game loads");
        // A command in the replay still names the counter available
        // when it was given. Only live references follow the replacement.
        if self.modules.dated_division_assignments {
            next.log = std::mem::take(&mut self.log);
        }
        next.command = self.command.take();
        next.support = std::mem::take(&mut self.support);
        *self = next;
        let piece = PieceId::from(new);
        let sheet = data.oa.unit(new).expect("the OA sheet names it");
        let p = self.pieces.get_mut(&piece).expect("renamed");
        p.id_code = sheet.id_code.clone();
        // Basic morale comes from the new formation, unlike the surviving
        // gun points, CP and cohesion carried by the same battalion.
        if self.modules.dated_division_assignments && new.as_str() == "unit:de:ii-155-arty-bn" {
            p.morale = data.oa.morale(new);
        }
        if sheet.parent.is_some() {
            p.parent = sheet.parent.clone();
        }
        events.push(Event::Replaced { piece, was });
        true
    }

    /// The units that a new division takes from other sheets, and the
    /// counter that changes with them (the II/155 for the I/75).
    fn join_division(&mut self, data: &Data, formed: &[UnitId], events: &mut Vec<Event>) {
        for head in formed {
            // The scheduled HQ change and its existing subordinates stand.
            // In new games the two cross-sheet transfers await phase C.
            if self.dated_division(head) {
                continue;
            }
            if !self.pieces.contains_key(&PieceId::from(head)) {
                continue;
            }
            for id in &data.oa.unit(head).expect("the OA sheet names it").assigns {
                let piece = PieceId::from(id);
                let Some(p) = self.pieces.get_mut(&piece).filter(|p| p.location != Location::Eliminated) else {
                    continue;
                };
                let from = p.parent.replace(head.clone());
                events.push(Event::Reassigned {
                    piece,
                    to: Some(PieceId::from(head)),
                    from: from.as_ref().map(PieceId::from),
                });
                self.replace_subordinates(data, id, events);
            }
        }
    }

    /// Only an actual transfer of the 155th exchanges I/75 for II/155.
    /// The counter swap keeps strength and references, never creates guns.
    pub(crate) fn replace_subordinates(&mut self, data: &Data, id: &UnitId, events: &mut Vec<Event>) {
        for unit in data.oa.units().filter(|u| u.parent.as_ref() == Some(id) && u.arrives.is_none()) {
            if let Some(old) = &unit.replaces {
                self.replace_counter(data, old, &unit.id, events);
            }
        }
    }
}

impl GameState {
    /// The motorisation points that left on the withdrawals `row` names
    /// in `transport_from` and have not come back yet, taken off the
    /// record (R-157); none without `returning_transport` and §32.
    fn transport_back(&mut self, row: &Row) -> u32 {
        if !self.modules.returning_transport || !self.modules.abstract_supply {
            return 0;
        }
        let mut points = 0;
        self.transport_out.retain(|t| {
            let back = row.transport_from.contains(&t.at);
            if back {
                points += t.points;
            }
            !back
        });
        points
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::movement::test_support::{hex, mv, pid};
    use crate::order::Order;
    use crate::piece::PieceKind;
    use crate::state::test_support::{pass_stage, set_up};
    use cna_data::cp::Cp;

    fn graziani() -> Data {
        Data::load("grazianis-offensive").unwrap()
    }

    #[test]
    fn layforce_lands_at_alexandria_and_the_others_at_cairo_20_14() {
        let data = Data::load("campaign-game").unwrap();
        let mut state = GameState::new(&data, 7).unwrap();
        let mut landed = |turn, stage, unit: &str| {
            state.clock.game_turn = turn;
            state.clock.stage = stage;
            state.arrive(&data, &mut Vec::new());
            state.pieces[&pid(unit)].hex().cloned()
        };
        assert_eq!(landed(19, 2, "unit:cw:a"), Some(hex("E3714")));
        assert_eq!(landed(33, 1, "unit:cw:4-fld"), Some(hex("E1730")));
    }

    #[test]
    fn a_new_headquarters_counter_takes_the_place_of_the_old_one() {
        let data = Data::load("rommels-arrival").unwrap();
        let mut state = set_up(&data, 7);
        let (old, new) = (pid("unit:de:5le-div-hq"), pid("unit:de:21-pz-div-hq"));
        let land = |state: &mut GameState, turn, stage| {
            state.clock.game_turn = turn;
            state.clock.stage = stage;
            let mut events = Vec::new();
            state.arrive(&data, &mut events);
            events
        };
        land(&mut state, 28, 1);
        land(&mut state, 35, 3);
        for id in [&old, &pid("unit:de:155-arty-regt-hq")] {
            state.pieces.get_mut(id).unwrap().location = Location::Hex(hex("B1010"));
        }
        state.pieces.get_mut(&old).unwrap().toe = 3;
        let gun = state.pieces[&pid("unit:de:i-75-arty-bn")].toe;
        let mut lost = state.clone();
        land(&mut state, 58, 1);
        assert!(state.pieces.contains_key(&old) && !state.pieces.contains_key(&new));
        let events = land(&mut state, 58, 2);
        assert!(events.contains(&Event::Replaced { piece: new.clone(), was: old.clone() }));
        let p = &state.pieces[&new];
        assert_eq!((p.hex(), p.toe), (Some(&hex("B1010")), 3));
        for id in ["unit:de:5-pz-regt-hq", "unit:de:104-schutzen-regt-hq", "unit:de:155-arty-regt-hq"] {
            assert_eq!(state.pieces[&pid(id)].parent, new.unit(), "{id}");
        }
        let guns = &state.pieces[&pid("unit:de:ii-155-arty-bn")];
        assert_eq!((guns.parent.clone(), guns.toe), (pid("unit:de:155-arty-regt-hq").unit(), gun));
        assert!(![&old, &pid("unit:de:i-75-arty-bn")].iter().any(|id| state.pieces.contains_key(*id)));
        // Out of play, the old counter gives nothing: the new one lands.
        lost.pieces.get_mut(&old).unwrap().location = Location::Eliminated;
        land(&mut lost, 58, 2);
        assert_eq!(lost.pieces[&new].location, Location::Box(OffMapBox::Tripoli));
        assert_eq!(lost.pieces[&pid("unit:de:155-arty-regt-hq")].parent, new.unit());
    }

    #[test]
    fn november_regiments_join_separately_by_choice_after_the_hq_arrives() {
        use crate::clock::Phase;
        use crate::state::Modules;

        let data = Data::load("rommels-arrival").unwrap();
        let mut state = set_up(&data, 7);
        let hq = pid("unit:de:21-pz-div-hq");
        let infantry = pid("unit:de:104-schutzen-regt-hq");
        let artillery = pid("unit:de:155-arty-regt-hq");
        let old = pid("unit:de:i-75-arty-bn");
        let new = pid("unit:de:ii-155-arty-bn");
        let shift = |s: &mut GameState, id: &PieceId| s.shift_parent(&data, Side::Axis, id, Some(&hq));
        let land = |s: &mut GameState, turn, stage| {
            s.clock.game_turn = turn;
            s.clock.stage = stage;
            s.arrive(&data, &mut Vec::new());
        };
        state.modules.parent_shifts = true;
        state.modules.reassignment = true;
        land(&mut state, 28, 1);
        land(&mut state, 35, 3);
        let prior = state.pieces[&infantry].parent.clone();
        assert!(prior.is_some());
        assert!(state.pieces[&artillery].parent.is_none());
        let strength = state.pieces[&old].toe;
        let save = serde_json::to_string(&state).unwrap();
        assert!(!save.contains("dated_division_assignments"));
        let mut legacy: GameState = serde_json::from_str(&save).unwrap();
        land(&mut legacy, 58, 2);
        assert_eq!(legacy.pieces[&infantry].parent, hq.unit());
        assert!(legacy.pieces.contains_key(&new));

        assert!(Modules::ALL.dated_division_assignments);
        state.modules.dated_division_assignments = true;
        let mut state: GameState = serde_json::from_str(&serde_json::to_string(&state).unwrap()).unwrap();
        land(&mut state, 58, 2);
        assert_eq!(state.pieces[&infantry].parent, prior);
        assert!(state.pieces[&artillery].parent.is_none());
        assert!(state.pieces.contains_key(&old) && !state.pieces.contains_key(&new));
        assert_eq!(state.pieces[&pid("unit:de:5-pz-regt-hq")].parent, hq.unit());
        state.clock.phase = Phase::Organisation;
        state.player_a = Some(Side::Axis);
        let at = Location::Hex(hex("B1010"));
        for id in [&hq, &infantry, &artillery] {
            state.put(id, at.clone());
        }
        for id in [&infantry, &artillery] {
            assert!(state.parent_shifts(&data, Side::Axis).contains(&(id.clone(), Some(hq.clone()))));
            assert!(shift(&mut state, id).is_err());
        }
        // Under 19.5 only one extra brigade may attach at a time.
        let mut foot = state.clone();
        foot.attach(&data, Side::Axis, &infantry, &hq).unwrap();
        state.attach(&data, Side::Axis, &artillery, &hq).unwrap();
        for turn in [54, 59] {
            let mut missed = state.clone();
            missed.clock.game_turn = turn;
            let before = serde_json::to_string(&missed).unwrap();
            for id in [&infantry, &artillery] {
                assert!(shift(&mut missed, id).is_err());
                assert!(!missed.parent_shifts(&data, Side::Axis).contains(&(id.clone(), Some(hq.clone()))));
            }
            assert!(missed.reassign(&data, Side::Axis, &artillery).is_err());
            assert_eq!(serde_json::to_string(&missed).unwrap(), before);
        }

        shift(&mut foot, &infantry).unwrap();
        assert_eq!(foot.pieces[&infantry].parent, hq.unit());
        assert!(foot.pieces[&artillery].parent.is_none());
        assert!(foot.pieces.contains_key(&old) && !foot.pieces.contains_key(&new));
        assert!(shift(&mut foot, &infantry).is_err());

        state.put(&old, at);
        let attach = Order::Attach { piece: old.clone(), to: hq.clone() };
        state.apply(&data, Side::Axis, attach.clone()).unwrap();
        let mut lost = state.clone();
        lost.put(&old, Location::Eliminated);
        lost.reassign(&data, Side::Axis, &artillery).unwrap();
        assert_eq!(lost.pieces[&artillery].parent, hq.unit());
        assert!(!lost.pieces.contains_key(&new));

        let events = shift(&mut state, &artillery).unwrap();
        assert!(events.contains(&Event::Replaced { piece: new.clone(), was: old.clone() }));
        assert_eq!(state.pieces[&artillery].parent, hq.unit());
        assert_eq!(state.pieces[&new].parent, artillery.unit());
        assert_eq!(state.pieces[&new].toe, strength);
        assert_eq!(state.pieces[&new].attached_to, hq.unit());
        assert_eq!(state.pieces[&new].morale, Some(1));
        assert_eq!(state.log.last().unwrap().order, attach);
        assert_eq!(state.pieces[&infantry].parent, prior);
        assert!(!state.pieces.contains_key(&old));
        assert!(shift(&mut state, &artillery).is_err());
        state.attach(&data, Side::Axis, &infantry, &hq).unwrap();
        shift(&mut state, &infantry).unwrap();
        assert_eq!(state.pieces[&infantry].parent, hq.unit());
    }

    #[test]
    fn fifth_indian_hq_does_not_return_the_cavalry_at_75_3() {
        let data = Data::load("campaign-game").unwrap();
        let mut state = set_up(&data, 7);
        let land = |s: &mut GameState, turn, stage| {
            s.clock.game_turn = turn;
            s.clock.stage = stage;
            s.arrive(&data, &mut Vec::new());
        };
        for (turn, stage) in [(38, 2), (38, 3), (40, 3), (43, 2)] {
            land(&mut state, turn, stage);
        }
        let row = data.schedule.withdrawals(Side::Cw, GameTime::new(46, 3)).next().unwrap();
        let at = Location::Hex(hex("E1730"));
        state.clock.game_turn = 46;
        state.clock.stage = 3;
        state.motorisation.insert(Side::Cw, [(at.key().unwrap(), 20)].into());
        for id in state.withdrawal_members(&data, row) {
            state.pieces.get_mut(&id).unwrap().location = at.clone();
        }
        state.check_withdrawal(&data, row, None, &mut Vec::new());
        let cavalry = pid("unit:cw:1-doyc");
        assert!(state.withdrawn.contains_key(&cavalry));
        land(&mut state, 73, 1);
        land(&mut state, 75, 2);
        let returning = ["5-indian-div-hq", "9-in-hq", "2-wyork", "3-12-ffr", "3-5-mah", "144-fld"]
            .map(|id| pid(&format!("unit:cw:{id}")));
        assert!(returning.iter().all(|id| state.withdrawn.contains_key(id)));
        land(&mut state, 75, 3);
        assert!(returning.iter().all(|id| state.returned.contains(id) && state.pieces[id].location == at));
        assert!(state.withdrawn.contains_key(&cavalry));
        assert!(!state.returned.contains(&cavalry));
        assert!(!state.pieces.contains_key(&cavalry));
    }

    #[test]
    fn fourth_indian_returns_in_three_parts_including_the_two_brigade_sheets() {
        let data = Data::load("campaign-game").unwrap();
        let mut state = set_up(&data, 7);
        let first = [pid("unit:cw:4-in-hq"), pid("unit:cw:5-in-hq")];
        let eleven = [pid("unit:cw:11-in-hq"), pid("unit:cw:1-6-rajrf")];
        let seven = [pid("unit:cw:7-in-hq"), pid("unit:cw:1-rssx")];
        assert!(eleven.iter().all(|id| state.pieces.contains_key(id)));
        assert!(seven.iter().all(|id| !state.pieces.contains_key(id)));
        let land = |s: &mut GameState, turn, stage| {
            s.clock.game_turn = turn;
            s.clock.stage = stage;
            s.arrive(&data, &mut Vec::new());
        };
        land(&mut state, 5, 1);
        assert!(seven.iter().all(|id| state.pieces.contains_key(id)));
        let at = Location::Hex(hex("E1730"));
        state.motorisation.insert(Side::Cw, [(at.key().unwrap(), 42)].into());
        for (turn, stage) in [(13, 3), (14, 3), (15, 2)] {
            let row = data.schedule.withdrawals(Side::Cw, GameTime::new(turn, stage)).next().unwrap();
            for id in state.withdrawal_members(&data, row) {
                state.pieces.get_mut(&id).unwrap().location = at.clone();
            }
            state.check_withdrawal(&data, row, None, &mut Vec::new());
        }
        assert!(first.iter().chain(&eleven).chain(&seven).all(|id| state.withdrawn.contains_key(id)));
        land(&mut state, 28, 3);
        assert!(first.iter().all(|id| state.returned.contains(id)));
        assert!(eleven.iter().chain(&seven).all(|id| state.withdrawn.contains_key(id)));
        land(&mut state, 30, 1);
        assert!(eleven.iter().all(|id| state.returned.contains(id)));
        assert!(seven.iter().all(|id| state.withdrawn.contains_key(id)));
        land(&mut state, 30, 2);
        assert!(seven.iter().all(|id| state.returned.contains(id)));
    }

    #[test]
    fn a_unit_dated_on_its_sheet_only_arrives_too() {
        let data = Data::load("campaign-game").unwrap();
        let mut state = GameState::new(&data, 7).unwrap();
        for (turn, stage, unit) in [(28, 3, "146-fld"), (28, 3, "27-laa"), (65, 3, "1-marine"), (86, 1, "13-dcl")] {
            state.clock.game_turn = turn;
            state.clock.stage = stage;
            state.arrive(&data, &mut Vec::new());
            assert!(state.pieces.contains_key(&pid(&format!("unit:cw:{unit}"))), "{unit}");
        }
        assert_eq!(state.pieces[&pid("unit:cw:13-dcl")].attached_to, pid("unit:cw:18-in-hq").unit());
    }

    #[test]
    fn every_scenario_arrival_lands_in_one_hex_or_box_r_181() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../vendor/cna/data/scenarios");
        let mut n = 0;
        for f in std::fs::read_dir(dir).unwrap() {
            let path = f.unwrap().path();
            let slug = path.file_stem().unwrap().to_str().unwrap().to_owned();
            let Ok(data) = Data::load(&slug) else {
                continue;
            };
            for side in [Side::Axis, Side::Cw] {
                for a in &data.scenario.side(side).arrivals {
                    let at = setup::resolve(&a.placement, &data.map).unwrap();
                    assert!(!matches!(at, Location::Pending(_)), "{slug}: {a:?}");
                    for head in &a.units {
                        let pieces = setup::reinforcement(
                            side,
                            head,
                            &data.oa,
                            &data.chars,
                            a.at,
                            at.clone(),
                        )
                        .unwrap();
                        assert!(!pieces.is_empty(), "{slug}: {head}");
                        n += 1;
                    }
                }
            }
        }
        assert!(n >= 1, "Rommel's Arrival lands the 18th Australian");
    }

    #[test]
    fn every_arrival_of_the_scenario_resolves_to_pieces() {
        let data = graziani();
        let mut n = 0;
        for row in data.schedule.rows().filter(|r| r.at <= data.scenario.end) {
            for head in &row.units {
                let pieces = setup::reinforcement(
                    row.side,
                    head,
                    &data.oa,
                    &data.chars,
                    row.at,
                    Location::Box(OffMapBox::Tripoli),
                )
                .unwrap();
                assert!(!pieces.is_empty(), "{head}");
                assert_eq!(pieces[0].id, pid(head.as_str()));
                n += pieces.len();
            }
        }
        assert!(n > 8, "{n} pieces over six Game-Turns");
    }

    #[test]
    fn the_polish_brigade_lands_at_cairo_in_game_turn_one_opstage_three() {
        let data = graziani();
        let mut state = set_up(&data, 3);
        let polish = pid("unit:cw:polish-hq");
        pass_stage(&data, &mut state);
        pass_stage(&data, &mut state);
        assert_eq!((state.clock.game_turn, state.clock.stage), (1, 3));
        assert!(!state.pieces.contains_key(&polish));
        let before = state.pieces.len();
        let events = state
            .apply(
                &data,
                Side::Axis,
                Order::DeclareInitiative { player_a: Side::Cw },
            )
            .unwrap();
        let arrived = events
            .iter()
            .find_map(|e| match e {
                Event::Arrived { pieces, at } => Some((pieces.clone(), at.clone())),
                _ => None,
            })
            .expect("an arrival in phase D");
        assert_eq!(arrived.1, Location::Hex(hex("E1730")));
        assert_eq!(arrived.0[0], polish);
        assert!(arrived.0.len() > 1);
        assert_eq!(state.pieces.len(), before + arrived.0.len());
        for id in &arrived.0 {
            let p = &state.pieces[id];
            assert_eq!(p.location, Location::Hex(hex("E1730")));
            assert!(p.landed);
            assert_eq!(p.side, Side::Cw);
        }
        // Its first hex costs nothing (20.1x); after that it is an
        // ordinary unit.
        let bn = arrived
            .0
            .iter()
            .find(|id| {
                let p = &state.pieces[*id];
                p.kind == PieceKind::Combat && state.cpa(p).is_some()
            })
            .expect("a Polish combat unit")
            .clone();
        let out = data
            .map
            .neighbours(&hex("E1730"))
            .into_iter()
            .find(|h| data.map.hex(h).unwrap().terrain != cna_data::map::Terrain::Sea)
            .unwrap();
        state.apply(&data, Side::Cw, Order::Pass).unwrap();
        state.stand_alone(&bn);
        let events = state
            .apply(&data, Side::Cw, mv(&[bn.as_str()], &[out.as_str()]))
            .unwrap();
        assert!(matches!(&events[0], Event::Moved { cost, .. } if *cost == Cp::ZERO));
        assert_eq!(state.pieces[&bn].cp_spent, Cp::ZERO);
        assert!(!state.pieces[&bn].landed);
        // The next stage forgets the landing for the rest.
        pass_stage(&data, &mut state);
        assert!(!state.pieces[&polish].landed);
    }
}
