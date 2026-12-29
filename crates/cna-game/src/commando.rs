//! Commandos put ashore by the Commonwealth fleet: Layforce (27.7) and the
//! SAS Brigade (27.8). A ship placed off a coastal hex in phase E carries
//! the unit from Alexandria, the port from which ships are placed (30.15).

use crate::clock::{Phase, Segment};
use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::fleet::{ALEXANDRIA, sea_hexes_to};
use crate::piece::{Location, Piece, PieceId, PieceKind, Port};
use crate::state::GameState;
use cna_data::cp::Cp;
use cna_data::map::{HexId, Terrain as Fill};
use cna_data::scenario::Side;
use cna_rules::movement::{Mobility, Step, step_cost};

const LAYFORCE: &str = "unit:cw:a";
const SAS: &str = "unit:cw:sas";

/// Stage openings in a row in Alexandria before a landing: three stages make
/// the full game-turn of 27.73, and the unit starts a fourth there (27.72).
const BERTHED: u8 = 4;

/// Its CPA beside an LRDG unit (27.88).
pub(crate) const SAS_CPA_WITH_LRDG: u32 = 30;

/// Where a ship that took Layforce aboard brings it (27.77).
pub(crate) fn home() -> HexId {
    HexId::parse(ALEXANDRIA[1]).expect("a printed hex")
}

impl GameState {
    /// The SAS Brigade in one hex with an LRDG unit, on foot (27.81, 27.88).
    pub(crate) fn escorted_sas(&self, p: &Piece) -> bool {
        self.combined
            && p.id.as_str() == SAS
            && p.motorised == 0
            && p.hex().is_some_and(|h| {
                self.pieces_at(h).iter().any(|q| q.kind == PieceKind::Raider && q.side == p.side)
            })
    }

    /// The commandos that may go aboard now, each with a ship placed off a
    /// coastal hex this OpStage. The ship left Alexandria this OpStage, where
    /// alone they board (27.72, 27.83, 30.15).
    pub(crate) fn boardings(&self, data: &Data) -> Vec<(PieceId, PieceId)> {
        if !self.combined || self.clock.phase != Phase::CwFleet {
            return Vec::new();
        }
        let ready = [LAYFORCE, SAS].into_iter().filter_map(|id| {
            let p = self.pieces.get(&PieceId::from(id.to_string()))?;
            (p.toe > 0
                && p.motorised == 0
                && p.attached_to.is_none()
                && !self.theatre.aboard.contains_key(&p.id)
                && p.hex().is_some_and(|h| ALEXANDRIA.contains(&h.as_str()))
                && (id != LAYFORCE || self.theatre.berthed.get(&p.id).is_some_and(|&n| n >= BERTHED)))
            .then(|| p.id.clone())
        });
        let ships: Vec<&PieceId> = self
            .fleet
            .iter()
            .filter(|(id, r)| {
                r.stationed
                    && r.at_sea == 0
                    && self.pieces[*id].hex().and_then(|h| data.map.hex(h)).is_some_and(|h| h.coastal && h.terrain != Fill::Sea)
            })
            .map(|(id, _)| id)
            .collect();
        ready.flat_map(|p| ships.iter().map(move |s| (p.clone(), (*s).clone()))).collect()
    }

    /// Phase E: a commando unit goes aboard a warship (30.36).
    pub(crate) fn embark(&mut self, data: &Data, player: Side, piece: &PieceId, ship: &PieceId) -> Result<Vec<Event>, Illegal> {
        if player != Side::Cw || !self.boardings(data).contains(&(piece.clone(), ship.clone())) {
            return Err(Illegal::new("30.36", format!("{piece} cannot go aboard {ship}")));
        }
        self.theatre.aboard.insert(piece.clone(), ship.clone());
        Ok(vec![Event::Embarked { piece: piece.clone(), ship: ship.clone() }])
    }

    /// The commandos aboard `ship`, who are lost if it sinks (30.36).
    pub(crate) fn commandos_aboard(&self, ship: &PieceId) -> Vec<PieceId> {
        self.theatre.aboard.iter().filter(|(_, s)| *s == ship).map(|(p, _)| p.clone()).collect()
    }

    fn commando_ship(&self, at: &HexId) -> Option<PieceId> {
        self.fleet
            .iter()
            .find(|(id, r)| !r.fired && self.pieces.get(*id).is_some_and(|p| p.hex() == Some(at)))
            .map(|(id, _)| id.clone())
    }

    fn commando(&self, id: &PieceId) -> Option<&Piece> {
        let p = self.pieces.get(id)?;
        (self.combined
            && matches!(id.as_str(), LAYFORCE | SAS)
            && p.kind == PieceKind::Combat
            && p.toe > 0
            && p.attached_to.is_none()
            && p.reserve.is_none()
            && self.pending.is_none()
            && self.clock.phase == Phase::MovementCombat
            && self.clock.segment == Some(Segment::Movement)
            && self.phasing() == Some(p.side)
            && !self.combat.pinned.contains(id)
            && !self.support.immobile.contains(id)
            && !p.cohesion.collapsed(&self.ruleset))
        .then_some(p)
    }

    /// The CP a commando unit pays to land in `to`; none if it may not.
    /// Five for each 50 sea hexes the ship moved or part of them, and for
    /// Layforce the terrain cost of the hex (27.73, 27.83).
    pub fn commando_landing(&self, data: &Data, id: &PieceId, to: &HexId) -> Option<Cp> {
        let p = self.commando(id)?;
        let from = p.hex().filter(|h| ALEXANDRIA.contains(&h.as_str()))?;
        let hex = data.map.hex(to)?;
        self.theatre.aboard.get(id).filter(|s| self.pieces[*s].hex() == Some(to))?;
        let layforce = id.as_str() == LAYFORCE;
        if p.motorised > 0
            || !hex.coastal
            || hex.terrain == Fill::Sea
            || self.holder(to) == Some(p.side.other())
            || layforce && (p.cp_spent != Cp::ZERO || self.theatre.berthed.get(id).is_none_or(|&n| n < BERTHED))
        {
            return None;
        }
        let step = Step { from: data.map.hex(from)?, to: hex, hexside: None, climbs: false, weather: self.weather_at(data, to) };
        let ground = step_cost(&data.terrain, Mobility::Foot, &step).ok()?;
        let cost = Cp::whole(5 * sea_hexes_to(&data.map, to)?.div_ceil(50)) + if layforce { ground } else { Cp::ZERO };
        let limit = data.terrain.ceiling(hex.terrain.name()).unwrap_or(0);
        let room = self.stacked(data, to) + self.own_points(data, p) <= limit;
        let able = self.voluntary_cap(id).is_none_or(|(cap, _, _)| p.cp_own_half() + cost <= cap);
        (room && able).then_some(cost)
    }

    /// Whether Layforce may go back aboard a ship that stayed in its landing
    /// hex (27.77).
    pub fn commando_return(&self, id: &PieceId) -> bool {
        id.as_str() == LAYFORCE
            && self.commando(id).and_then(Piece::hex).is_some_and(|h| {
                !ALEXANDRIA.contains(&h.as_str()) && self.commando_ship(h).is_some()
            })
    }

    pub(crate) fn land_commandos(&mut self, id: &PieceId, to: HexId) {
        self.theatre.landings.insert(id.clone(), (self.clock.game_turn, self.clock.stage));
        self.theatre.berthed.remove(id);
        self.theatre.aboard.remove(id);
        let p = self.pieces.get_mut(id).expect("checked");
        p.location = Location::Hex(to);
        p.contact = false;
        p.engaged = false;
    }

    /// Whether a stack is Layforce alone beside its ship, which meets any
    /// required retreat by going aboard (27.77).
    pub(crate) fn may_go_aboard(&self, pieces: &[PieceId]) -> bool {
        self.combined
            && matches!(pieces, [id] if id.as_str() == LAYFORCE
                && self.pieces[id].hex().is_some_and(|h| !ALEXANDRIA.contains(&h.as_str()) && self.commando_ship(h).is_some()))
    }

    /// 27.77: the ship and Layforce are in Alexandria at once.
    pub(crate) fn return_commandos(&mut self, id: &PieceId) {
        let Some(ship) = self.pieces[id].hex().and_then(|h| self.commando_ship(h)) else { return };
        let r = self.fleet.get_mut(&ship).expect("a ship's record");
        r.owed = crate::fleet::PORT_PER_SEA * r.at_sea;
        r.at_sea = 0;
        self.pieces.get_mut(&ship).expect("a ship").location = Location::Port(Port::Alexandria);
        let p = self.pieces.get_mut(id).expect("checked");
        p.location = Location::Hex(home());
        p.contact = false;
        p.engaged = false;
    }

    /// Commandos who did not land are back in Alexandria, and counts the
    /// stages that Layforce opens in Alexandria (27.73).
    pub(crate) fn berth_commandos(&mut self) {
        self.theatre.aboard.clear();
        let id = PieceId::from(LAYFORCE.to_string());
        let there = self.combined
            && self.pieces.get(&id).and_then(Piece::hex).is_some_and(|h| ALEXANDRIA.contains(&h.as_str()));
        if there {
            let n = self.theatre.berthed.entry(id).or_insert(0);
            *n = (*n + 1).min(BERTHED);
        } else {
            self.theatre.berthed.remove(&id);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::combat::RetreatReason;
    use crate::movement::test_support::{hex, pid};
    use crate::order::{Allocation, Assignment, Order};
    use crate::reach::Purpose;
    use crate::state::Pending;
    use crate::state::test_support::auto_place;

    fn in_alexandria(turn: u8) -> (Data, GameState, PieceId) {
        let data = Data::load("campaign-game").unwrap();
        let mut state = GameState::combined_game(&data, 7).unwrap();
        auto_place(&data, &mut state);
        state.clock.game_turn = turn;
        state.clock.stage = 2;
        state.arrive(&data, &mut Vec::new());
        let id = PieceId::from(LAYFORCE.to_string());
        assert!(state.pieces[&id].hex().is_some_and(|h| ALEXANDRIA.contains(&h.as_str())));
        (data, state, id)
    }

    fn off_shore(turn: u8) -> (Data, GameState, PieceId, HexId) {
        let (data, mut state, id) = in_alexandria(turn);
        let to = data
            .map
            .hexes()
            .find(|h| h.coastal && h.terrain == Fill::Clear && state.pieces_at(&h.id).is_empty() && sea_hexes_to(&data.map, &h.id).is_some_and(|n| n > 50 && n <= 100))
            .unwrap()
            .id
            .clone();
        state.fleet_phase_opens(&data, &mut Vec::new());
        let ship = state.fleet.keys().next().unwrap().clone();
        state.pieces.get_mut(&ship).unwrap().location = Location::Hex(to.clone());
        state.theatre.aboard.insert(id.clone(), ship);
        state.clock.phase = Phase::MovementCombat;
        state.clock.segment = Some(Segment::Movement);
        state.player_a = Some(Side::Cw);
        state.clock.half = Some(crate::clock::Half::A);
        state.pending = None;
        (data, state, id, to)
    }

    fn wait_a_game_turn(state: &mut GameState) {
        let aboard = state.theatre.aboard.clone();
        for _ in 0..3 {
            state.berth_commandos();
        }
        state.theatre.aboard = aboard;
    }

    #[test]
    fn layforce_lands_after_a_game_turn_in_alexandria_27_72_27_73() {
        let (data, mut state, id, to) = off_shore(19);
        assert_eq!(state.phasing(), Some(Side::Cw));
        assert_eq!(state.commando_landing(&data, &id, &to), None);
        wait_a_game_turn(&mut state);
        let far = sea_hexes_to(&data.map, &to).unwrap().div_ceil(50);
        assert_eq!(far, 2);
        let cost = state.commando_landing(&data, &id, &to).unwrap();
        assert_eq!(cost, Cp::whole(12));
        let mut ashore = state.clone();
        ashore.pieces.get_mut(&id).unwrap().motorised = 1;
        assert_eq!(ashore.commando_landing(&data, &id, &to), None);
        let order = format!(r#"[{{"kind":"land-commandos","piece":"{id}","hex":"{to}","amount":1}}]"#);
        state.resolve_support(&data, &order).unwrap();
        assert_eq!(state.pieces[&id].hex(), Some(&to));
        assert_eq!(state.pieces[&id].cp_spent, Cp::whole(12));
        assert!(state.theatre.landings.contains_key(&id));
        assert!(state.commando_return(&id));
        state.resolve_support(&data, &format!(r#"[{{"kind":"return-commandos","piece":"{id}","amount":1}}]"#)).unwrap();
        assert!(state.pieces[&id].hex().is_some_and(|h| ALEXANDRIA.contains(&h.as_str())));
        assert!(state.commando_ship(&to).is_none());
    }

    #[test]
    fn the_sas_ride_with_a_patrol_at_a_cpa_of_thirty_and_raid_beyond_it_27_81_27_86_27_88() {
        let (data, mut state, layforce, to) = off_shore(19);
        let sas = PieceId::from(SAS.to_string());
        let mut brigade = state.pieces[&layforce].clone();
        brigade.id = sas.clone();
        state.pieces.insert(sas.clone(), brigade);
        state.player_a = Some(Side::Cw);
        let patrol = crate::raiders::tests::raider(&mut state, &to);
        for id in [&sas, &patrol] {
            let p = state.pieces.get_mut(id).unwrap();
            p.location = Location::Hex(to.clone());
            p.cp_spent = Cp::ZERO;
            p.motorised = 0;
        }
        state.pieces.get_mut(&sas).unwrap().toe = 1;
        state.support.immobile.clear();
        assert_eq!(state.cpa(&state.pieces[&sas]), Some(SAS_CPA_WITH_LRDG));
        let out = data
            .map
            .neighbours(&to)
            .into_iter()
            .find(|h| state.pieces_at(h).is_empty() && state.raid_entry(&data, &patrol, &to, h, false).is_ok())
            .unwrap();
        state.command.as_mut().unwrap().queue.clear();
        let order = crate::order::Order::Move { pieces: vec![patrol.clone(), sas.clone()], path: vec![out.clone()], assault: false, fuel_from: None };
        state.apply(&data, Side::Cw, order).unwrap();
        assert_eq!(state.pieces[&sas].hex(), Some(&out));
        assert_eq!(state.pieces[&patrol].hex(), Some(&out));
        state.pieces.get_mut(&patrol).unwrap().location = Location::Hex(to);
        let own = state.cpa(&state.pieces[&sas]).unwrap();
        assert!(own < SAS_CPA_WITH_LRDG);
        state.pieces.get_mut(&sas).unwrap().cp_spent = Cp::whole(own);
        assert!(state.raid_allowed(&data, &sas, Cp::whole(3)));
    }

    #[test]
    fn a_patrol_halts_a_convoy_within_four_cp_for_five_and_goes_back_27_59() {
        let (data, mut state, _, far) = off_shore(19);
        let id = crate::raiders::tests::raider(&mut state, &far);
        let near = data.map.neighbours(&far).into_iter().find(|h| state.raider_way(&data, &id, h).is_some()).unwrap();
        let way = state.raider_way(&data, &id, &near).unwrap();
        assert!(way > Cp::ZERO && way <= Cp::whole(4), "{way:?}");
        assert_eq!(state.raider_way(&data, &id, &far), Some(Cp::ZERO));
        let order = |kind: &str, to: &HexId| format!(r#"[{{"kind":"{kind}","piece":"{id}","hex":"{to}","amount":1}}]"#);
        state.resolve_support(&data, &order("intercept", &near)).unwrap();
        assert_eq!(state.pieces[&id].hex(), Some(&near));
        assert_eq!(state.pieces[&id].cp_spent, Cp::whole(5));
        assert!(!state.pieces[&id].hidden);
        state.resolve_support(&data, &order("raider-back", &far)).unwrap();
        assert_eq!(state.pieces[&id].hex(), Some(&far));
        assert!(state.pieces[&id].hidden);
        state.pieces.get_mut(&id).unwrap().cp_spent = Cp::whole(48);
        assert!(state.resolve_support(&data, &order("intercept", &near)).is_err());
        state.resolve_support(&data, &format!(r#"[{{"kind":"lose-raider","piece":"{id}","amount":2}}]"#)).unwrap();
        assert_eq!(state.pieces[&id].location, Location::Eliminated);
    }

    /// Use the actual station, embarkation and landing orders. Sollum is
    /// next to the Libyan infantry at C4020 in the campaign deployment.
    fn at_sollum() -> (Data, GameState, PieceId, PieceId) {
        let (data, mut state, unit) = in_alexandria(19);
        let coast = hex("C4021");
        state.command.as_mut().unwrap().queue.clear();
        state.clock.phase = Phase::CwFleet;
        state.fleet_phase_opens(&data, &mut Vec::new());
        wait_a_game_turn(&mut state);
        let ship = state.station_options(&data, Side::Cw).unwrap().ships[0].clone();
        let station = Order::Station {
            ship: ship.clone(),
            hex: coast.clone(),
        };
        state.apply(&data, Side::Cw, station).unwrap();
        let embark = Order::Embark {
            piece: unit.clone(),
            ship: ship.clone(),
        };
        state.apply(&data, Side::Cw, embark).unwrap();
        assert!(state.close_fleet_phase(&data, &mut Vec::new()));
        state.clock.phase = Phase::MovementCombat;
        state.clock.segment = Some(Segment::Movement);
        state.player_a = Some(Side::Cw);
        state.clock.half = Some(crate::clock::Half::A);
        let landing = format!(
            r#"[{{"kind":"land-commandos","piece":"{unit}","hex":"{coast}","amount":1}}]"#
        );
        state.resolve_support(&data, &landing).unwrap();
        assert_eq!(state.pieces[&unit].hex(), Some(&coast));
        assert_eq!(state.pieces[&ship].hex(), Some(&coast));
        (data, state, unit, ship)
    }

    #[test]
    fn layforce_can_board_after_a_rolled_coastal_defeat_27_77() {
        let (data, mut state, unit, ship) = at_sollum();
        let target = hex("C4021");
        state.clock.half = Some(crate::clock::Half::B);
        state.open_step(&data, Segment::ForceAssignment, &mut Vec::new());
        let assignments = ["unit:it:viii-libyan-bn", "unit:it:ix-libyan-bn"]
            .into_iter()
            .map(|id| Assignment {
                piece: pid(id),
                anti_armour: vec![],
                close_assault: vec![Allocation {
                    target: Some(target.clone()),
                    points: 5,
                }],
            })
            .collect();
        state
            .apply(&data, Side::Axis, Order::AssignForces { assignments })
            .unwrap();
        let defend = Order::AssignForces { assignments: vec![] };
        state.apply(&data, Side::Cw, defend).unwrap();
        state.rng = crate::rng::GameRng::new(2);
        let events = state
            .apply(&data, Side::Axis, Order::Assault { target })
            .unwrap();
        assert!(events.iter().any(|event| matches!(
            event,
            Event::Assault { attacker, defender, .. }
                if (attacker.reading, defender.reading, defender.retreat) == (66, 33, 1)
        )));
        let Some(Pending::ForcedRetreat { pieces, reason, .. }) = &state.pending else {
            panic!("the defeat must order a retreat");
        };
        assert_eq!(*reason, RetreatReason::AssaultResult);
        assert_eq!(pieces, &vec![unit.clone()]);
        let routes = state
            .reachable(&data, Side::Cw, pieces, Purpose::ForcedRetreat)
            .unwrap();
        let back = routes.iter().find(|r| r.hex == home()).unwrap();
        assert_eq!((back.cp, back.short), (Cp::ZERO, 0));
        let order = Order::Retreat {
            path: back.path.clone(),
            pieces: vec![],
        };
        state.apply(&data, Side::Cw, order).unwrap();
        assert_eq!(state.pieces[&unit].hex(), Some(&home()));
        assert_eq!(state.pieces[&ship].location, Location::Port(Port::Alexandria));
        assert_eq!(state.fleet[&ship].owed, crate::fleet::PORT_PER_SEA);
        assert!(state.pending.is_none());
    }

    #[test]
    fn boarding_in_parts_waits_for_the_land_remainder_9_35_10_36() {
        let (data, mut state, unit, ship) = at_sollum();
        let crew = pid("unit:cw:sgsu-1");
        state.place_ground_support(&crew, Side::Cw, 25, Location::Hex(hex("C4021")));
        state.zoc.insert(hex("C4020"), true);
        state.clock.segment = Some(Segment::CloseAssault);
        let events = state.apply(&data, Side::Cw, Order::Pass).unwrap();
        assert!(events.contains(&Event::RetreatOrdered {
            pieces: vec![unit.clone(), crew.clone()],
            hexes: 3,
            reason: RetreatReason::MustAttack,
        }));
        let order = Order::Retreat {
            path: vec![home()],
            pieces: vec![unit.clone()],
        };
        let events = state.apply(&data, Side::Cw, order).unwrap();
        assert!(!events.iter().any(|e| matches!(e, Event::PhaseStarted { .. })));
        assert_eq!(state.clock.segment, Some(Segment::CloseAssault));
        assert_eq!(state.pieces[&ship].location, Location::Port(Port::Alexandria));
        assert_eq!(state.pieces[&unit].hex(), Some(&home()));
        let Some(Pending::ForcedRetreat { pieces, .. }) = &state.pending else {
            panic!("the ground crew still owes a retreat");
        };
        assert_eq!(pieces, &vec![crew.clone()]);
        let routes = state
            .reachable(&data, Side::Cw, pieces, Purpose::ForcedRetreat)
            .unwrap();
        let back = routes.iter().find(|r| r.short == 0).unwrap();
        let order = Order::Retreat {
            path: back.path.clone(),
            pieces: vec![],
        };
        state.apply(&data, Side::Cw, order).unwrap();
        assert_eq!(state.pieces[&crew].hex(), Some(&back.hex));
        assert_eq!(state.clock.segment, Some(Segment::ReserveRelease));
        assert!(state.pending.is_none());
    }

    #[test]
    fn going_aboard_meets_a_required_retreat_27_77() {
        let (data, mut state, id, to) = off_shore(19);
        wait_a_game_turn(&mut state);
        let order = format!(r#"[{{"kind":"land-commandos","piece":"{id}","hex":"{to}","amount":1}}]"#);
        state.resolve_support(&data, &order).unwrap();
        state.command.as_mut().unwrap().queue.clear();
        // Having a ship available does not itself order a retreat.
        let err = state
            .reachable(
                &data,
                Side::Cw,
                std::slice::from_ref(&id),
                crate::reach::Purpose::ForcedRetreat,
            )
            .unwrap_err();
        assert_eq!(err.case, "15.82");
        state.pending = Some(crate::state::Pending::ForcedRetreat {
            side: Side::Cw,
            pieces: vec![id.clone()],
            hexes: 2,
            from: vec![data.map.neighbours(&to)[0].clone()],
            reason: crate::combat::RetreatReason::AssaultResult,
            raw: 10,
            read: 0,
            overrun: false,
        });
        let toe = state.pieces[&id].toe;
        let ways = state.reachable(&data, Side::Cw, std::slice::from_ref(&id), crate::reach::Purpose::ForcedRetreat).unwrap();
        assert!(ways.iter().any(|w| w.hex == home() && w.short == 0));
        let mut stranded = state.clone();
        let ship = stranded.commando_ship(&to).unwrap();
        stranded.pieces.get_mut(&ship).unwrap().location = Location::Port(Port::Alexandria);
        assert!(stranded.apply(&data, Side::Cw, crate::order::Order::Retreat { path: vec![home()], pieces: vec![] }).is_err());
        state.apply(&data, Side::Cw, crate::order::Order::Retreat { path: vec![home()], pieces: vec![] }).unwrap();
        assert_eq!(state.pieces[&id].hex(), Some(&home()));
        assert_eq!(state.pieces[&id].toe, toe);
        assert!(state.pending.is_none());
        assert!(state.commando_ship(&to).is_none());
    }

    #[test]
    fn a_swamp_hex_or_one_without_a_ship_takes_no_landing_8_37_27_77() {
        let (data, mut state, id, to) = off_shore(19);
        wait_a_game_turn(&mut state);
        let ship = state.commando_ship(&to).unwrap();
        let swamp = data.map.hexes().find(|h| h.coastal && h.terrain == Fill::Swamp).unwrap().id.clone();
        state.pieces.get_mut(&ship).unwrap().location = Location::Hex(swamp.clone());
        assert_eq!(state.commando_landing(&data, &id, &swamp), None);
        assert_eq!(state.commando_landing(&data, &id, &to), None);
    }

    #[test]
    fn commandos_go_aboard_in_phase_e_and_are_lost_with_their_ship_30_36() {
        let (data, mut state, id, to) = off_shore(19);
        wait_a_game_turn(&mut state);
        let ship = state.theatre.aboard.remove(&id).unwrap();
        assert_eq!(state.commando_landing(&data, &id, &to), None);
        state.clock.phase = Phase::CwFleet;
        state.clock.segment = None;
        state.command.as_mut().unwrap().queue.clear();
        assert!(state.boardings(&data).is_empty());
        state.fleet.get_mut(&ship).unwrap().stationed = true;
        assert_eq!(state.station_options(&data, Side::Cw).unwrap().boardings, vec![(id.clone(), ship.clone())]);
        let order = crate::order::Order::Embark { piece: id.clone(), ship: ship.clone() };
        assert!(state.clone().apply(&data, Side::Axis, order.clone()).is_err());
        state.apply(&data, Side::Cw, order).unwrap();
        assert!(state.boardings(&data).is_empty());
        state.clock.phase = Phase::MovementCombat;
        state.clock.segment = Some(Segment::Movement);
        assert!(state.commando_landing(&data, &id, &to).is_some());
        let near = data.map.neighbours(state.pieces[&id].hex().unwrap()).into_iter().find(|h| data.map.hex(h).is_some_and(|x| x.terrain != Fill::Sea)).unwrap();
        let walk = crate::order::Order::Move { pieces: vec![id.clone()], path: vec![near], assault: false, fuel_from: None };
        assert_eq!(state.clone().apply(&data, Side::Cw, walk).unwrap_err().case, "30.36");
        let mut ashore = state.clone();
        ashore.land_commandos(&id, to.clone());
        assert!(ashore.damage_ship(&data, &ship, 99));
        assert_eq!(ashore.pieces[&id].hex(), Some(&to));
        assert!(!state.damage_ship(&data, &ship, 0));
        assert!(state.pieces[&id].hex().is_some());
        assert!(state.damage_ship(&data, &ship, 99));
        assert_eq!(state.pieces[&id].location, Location::Eliminated);
        assert!(state.theatre.aboard.is_empty());
    }
}
