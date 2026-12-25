//! The Commonwealth's tank delivery squadrons and the German mobile tank
//! recovery squadron (22.6, 22.7). A squadron moves in phase K, with the
//! towing and not in the movement segment (5.2), on a CPA of 25 it never
//! exceeds, and never into an enemy ZOC (22.63). It tows up to three tank
//! points on 20 CP (22.65) and takes up to three repaired ones with it
//! in reserve (22.64). In its hex one comes off the field repair die for
//! its own side's broken-down tanks, and destroyed ones may be tried in
//! the field (22.62); the German one works on German tanks only (22.7).
//! It repairs nothing in a Game-Turn in which it tows (22.65), nor in the
//! OpStage after one in which it exceeded its CPA (22.66). Alone in an
//! enemy ZOC it is eliminated (`zoc.rs`), and it returns eight
//! Game-Turns later (22.63).
//!
//! 5.2 keeps it out of the movement segment and 21.62 puts all towing in
//! phase K; no case names a phase for a squadron that tows nothing, and
//! it moves in the same one here. No fuel is charged for a squadron: the
//! print gives it no rate.

use crate::breakdown::Wreck;
use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::{Location, Piece, PieceId, PieceKind};
use crate::state::GameState;
use crate::zoc::Zoc;
use cna_data::cp::Cp;
use cna_data::map::HexId;
use cna_data::oa::{Nation, Workshop as Values};
use cna_data::scenario::Side;
use cna_data::time::GameTime;
use cna_data::weapons::WeaponClass;
use cna_rules::movement::Weather;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// What a squadron has done, by the Game-Turn it did it in.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Workshop {
    /// The Game-Turn it last towed in, and the points towed then (22.65).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub towed: Option<(u8, u32)>,
    /// The Game-Turn it last helped a field repair in (22.65).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub worked: Option<u8>,
    /// It exceeded its CPA in the OpStage before this one (22.66).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub overdrawn: bool,
    /// The Game-Turn it was eliminated in (22.63).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lost: Option<u8>,
}

/// Tank points a squadron takes in tow from its hex.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Load {
    pub weapon: String,
    pub points: u32,
    /// Destroyed tanks, not broken-down ones.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub destroyed: bool,
}

/// The nation whose tanks a side's squadron works on (22.62, 22.7).
fn served(side: Side) -> Nation {
    match side {
        Side::Cw => Nation::Cw,
        Side::Axis => Nation::De,
    }
}

fn is_tank(data: &Data, nation: Nation, weapon: &str) -> bool {
    data.weapons
        .resolve(nation, weapon)
        .is_some_and(|r| r.class == WeaponClass::Tank)
}

fn values<'a>(data: &'a Data, p: &Piece) -> Option<&'a Values> {
    data.oa.unit(&p.id.unit()?)?.workshop.as_ref()
}

impl GameState {
    /// The squadron in `hex` that may work on `side`'s `weapon` among
    /// `markers` there now (22.13, 22.62, 22.65, 22.66, 22.7).
    pub(crate) fn workshop_for(
        &self,
        data: &Data,
        side: Side,
        hex: &HexId,
        weapon: &str,
        markers: &BTreeMap<HexId, Vec<Wreck>>,
    ) -> Option<PieceId> {
        let nation = served(side);
        let own = markers.get(hex).into_iter().flatten().any(|w| {
            w.side == side && w.weapon == weapon && w.nation.is_none_or(|n| n == nation)
        });
        if !own
            || !is_tank(data, nation, weapon)
            || self.repair_hold_bar(hex).is_some()
            || self.zoc_at(data, hex, side) != Zoc::Clear
            || self.weather_at(data, hex) != Weather::Normal
        {
            return None;
        }
        self.pieces
            .values()
            .find(|p| {
                p.side == side
                    && p.kind == PieceKind::Workshop
                    && p.hex() == Some(hex)
                    && self.workshops.get(&p.id).is_none_or(|w| {
                        !w.overdrawn && w.towed.is_none_or(|(t, _)| t != self.clock.game_turn)
                    })
            })
            .map(|p| p.id.clone())
    }

    /// Whether a squadron helps this repair, noting that it did.
    pub(crate) fn workshop_works(
        &mut self,
        data: &Data,
        side: Side,
        hex: &HexId,
        weapon: &str,
        destroyed: bool,
    ) -> bool {
        let markers = if destroyed {
            &self.destroyed_tanks
        } else {
            &self.broken_down
        };
        let Some(id) = self.workshop_for(data, side, hex, weapon, markers) else {
            return false;
        };
        self.workshops.entry(id).or_default().worked = Some(self.clock.game_turn);
        true
    }

    /// Whether the phasing player has a squadron that may still move.
    pub(crate) fn workshops_to_move(&self) -> bool {
        self.pieces.values().any(|p| {
            p.kind == PieceKind::Workshop
                && Some(p.side) == self.phasing()
                && match &p.location {
                    Location::Hex(_) => self.cpa(p).is_some_and(|c| p.cp_spent < Cp::whole(c)),
                    Location::Box(_) | Location::Transit { .. } => {
                        !p.landed && p.cp_spent == Cp::ZERO
                    }
                    _ => false,
                }
        })
    }

    /// `Order::MoveWorkshop`: `piece` moves along `path` with what it
    /// tows and holds in reserve.
    pub(crate) fn move_workshop(
        &mut self,
        data: &Data,
        player: Side,
        piece: &PieceId,
        path: &[HexId],
        tow: &[Load],
        reserve: &[(String, u32)],
    ) -> Result<Vec<Event>, Illegal> {
        self.tow_time(player)?;
        let p = self
            .pieces
            .get(piece)
            .filter(|p| p.side == player && p.kind == PieceKind::Workshop)
            .ok_or_else(|| Illegal::new("22.65", format!("{piece} is no tank squadron of yours")))?;
        let Some(hex) = p.hex().cloned() else {
            return Err(Illegal::new("22.65", format!("{piece} is not on the map")));
        };
        let v = values(data, p).expect("a squadron's counter has its values");
        let turn = self.clock.game_turn;
        let record = self.workshops.get(piece).cloned().unwrap_or_default();
        let left = Cp::whole(v.cpa).saturating_sub(p.cp_spent);
        let towing: u32 = tow.iter().map(|l| l.points).sum();
        let before = record.towed.filter(|(t, _)| *t == turn).map_or(0, |(_, n)| n);
        for (i, l) in tow.iter().enumerate() {
            if tow[..i]
                .iter()
                .any(|m| m.weapon == l.weapon && m.destroyed == l.destroyed)
            {
                return Err(Illegal::new("22.65", format!("{} is named twice", l.weapon)));
            }
            self.tow_bar(player, &hex, &l.weapon, l.points, l.destroyed)?;
            let markers = if l.destroyed {
                &self.destroyed_tanks
            } else {
                &self.broken_down
            };
            let tank = markers.get(&hex).into_iter().flatten().any(|w| {
                w.side == player
                    && w.weapon == l.weapon
                    && is_tank(data, w.nation.unwrap_or(served(player)), &w.weapon)
            });
            if !tank {
                return Err(Illegal::new(
                    "22.65",
                    format!("a squadron tows tanks, not {}", l.weapon),
                ));
            }
        }
        if before + towing > v.tow_points {
            return Err(Illegal::new(
                "22.65",
                format!("a squadron tows {} tank points at most", v.tow_points),
            ));
        }
        if towing > 0 && record.worked == Some(turn) {
            return Err(Illegal::new(
                "22.65",
                format!("{piece} has made field repairs this Game-Turn and may not tow"),
            ));
        }
        let cap = if towing > 0 {
            left.min(Cp::whole(v.tow_cp))
        } else {
            left
        };
        let costs = self.tow_way(data, player, &hex, path, cap)?;
        if let Some(h) = path.iter().find(|h| {
            self.zoc_at(data, h, player) != Zoc::Clear || self.holder(h) == Some(player.other())
        }) {
            return Err(Illegal::new(
                "22.63",
                format!("{piece} may not enter {h}, which the enemy controls"),
            ));
        }
        if towing > 0 {
            self.toward_facility(data, player, &hex, path)?;
        }
        let held: u32 = reserve.iter().map(|(_, n)| n).sum();
        if held > v.reserve {
            return Err(Illegal::new(
                "22.64",
                format!("a squadron holds {} tank points in reserve at most", v.reserve),
            ));
        }
        for (i, (weapon, n)) in reserve.iter().enumerate() {
            let there = self
                .repaired
                .get(&player)
                .and_then(|m| m.get(&hex))
                .and_then(|m| m.get(weapon))
                .copied()
                .unwrap_or(0);
            if *n == 0
                || *n > there
                || reserve[..i].iter().any(|(w, _)| w == weapon)
                || ![Nation::Cw, Nation::De, Nation::It]
                    .into_iter()
                    .filter(|n| crate::captured::side_of(*n) == player)
                    .any(|n| is_tank(data, n, weapon))
            {
                return Err(Illegal::new(
                    "22.64",
                    format!("{there} repaired {weapon} at {hex} may go into reserve, not {n}"),
                ));
            }
        }
        let to = path.last().expect("checked").clone();
        let mut events = Vec::new();
        let mut at = hex.clone();
        for (next, cost) in path.iter().zip(costs) {
            self.pieces.get_mut(piece).expect("checked").location = Location::Hex(next.clone());
            events.push(Event::Moved {
                pieces: vec![piece.clone()],
                from: at,
                to: next.clone(),
                cost,
            });
            self.charge(piece, cost, false, &mut events);
            at = next.clone();
        }
        for l in tow {
            events.push(self.tow_points(player, &hex, &to, &l.weapon, l.points, l.destroyed));
        }
        if towing > 0 {
            self.workshops.entry(piece.clone()).or_default().towed = Some((turn, before + towing));
        }
        for (weapon, n) in reserve {
            self.move_reserve(player, &hex, &to, weapon, *n);
            events.push(Event::ReserveMoved {
                piece: piece.clone(),
                from: hex.clone(),
                to: to.clone(),
                weapon: weapon.clone(),
                points: *n,
            });
        }
        Ok(events)
    }

    fn move_reserve(&mut self, side: Side, from: &HexId, to: &HexId, weapon: &str, n: u32) {
        if from == to {
            return;
        }
        let hexes = self.repaired.get_mut(&side).expect("checked");
        let here = hexes.get_mut(from).expect("checked");
        let points = here.get_mut(weapon).expect("checked");
        *points -= n;
        if *points == 0 {
            here.remove(weapon);
        }
        if here.is_empty() {
            hexes.remove(from);
        }
        *hexes
            .entry(to.clone())
            .or_default()
            .entry(weapon.to_string())
            .or_default() += n;
    }

    /// As an OpStage ends: which squadrons exceeded their CPA in it
    /// (22.66).
    pub(crate) fn workshops_overdrawn(&mut self) {
        let over: Vec<(PieceId, bool)> = self
            .pieces
            .values()
            .filter(|p| p.kind == PieceKind::Workshop)
            .map(|p| {
                let over = self.cpa(p).is_some_and(|c| p.cp_spent > Cp::whole(c));
                (p.id.clone(), over)
            })
            .collect();
        for (id, over) in over {
            if over || self.workshops.contains_key(&id) {
                self.workshops.entry(id).or_default().overdrawn = over;
            }
        }
    }

    /// Phase D: `side`'s squadrons eliminated eight Game-Turns ago return
    /// where its reinforcements land (22.63). True when one did.
    pub(crate) fn workshops_return(
        &mut self,
        data: &Data,
        side: Side,
        now: GameTime,
        at: &Location,
        events: &mut Vec<Event>,
    ) -> bool {
        let back: Vec<PieceId> = self
            .workshops
            .iter()
            .filter(|(id, w)| {
                self.pieces.get(*id).is_some_and(|p| {
                    p.side == side
                        && w.lost.is_some_and(|t| {
                            values(data, p).is_some_and(|v| now.game_turn >= t + v.returns_after)
                        })
                })
            })
            .map(|(id, _)| id.clone())
            .collect();
        for id in &back {
            self.workshops.remove(id);
            let p = self.pieces.get_mut(id).expect("listed");
            p.location = at.clone();
            p.landed = true;
        }
        let any = !back.is_empty();
        if any {
            events.push(Event::Arrived {
                pieces: back,
                at: at.clone(),
            });
        }
        any
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::clock::{Half, Phase};
    use crate::order::Order;
    use crate::state::Modules;
    use cna_data::scenario::{FacilityKind, OffMapBox};

    fn pid(s: &str) -> PieceId {
        PieceId::from(s.to_owned())
    }

    fn hex(s: &str) -> HexId {
        HexId::parse(s).unwrap()
    }

    /// The scenario set up, at phase K of `player`.
    fn phase_k(data: &Data, player: Side) -> GameState {
        let modules = Modules {
            breakdown: true,
            destroyed_tanks: true,
            capture_on_move: true,
            ..Modules::default()
        };
        let mut state = GameState::with_modules(data, 5, modules).unwrap();
        crate::state::test_support::auto_place(data, &mut state);
        state.player_a = Some(player);
        state.clock.phase = Phase::Repair;
        state.clock.half = Some(Half::A);
        state
    }

    fn wreck(side: Side, nation: Nation, weapon: &str, points: u32) -> Wreck {
        Wreck {
            side,
            nation: Some(nation),
            weapon: weapon.into(),
            points,
            this_stage: 0,
            towed: 0,
            unit: None,
        }
    }

    const A: &str = "unit:cw:tank-delivery-a";

    /// Squadron A two or more hexes from Alexandria with a tow that costs
    /// more than 10 CP and no more than 20, and the path of it.
    fn far_out(data: &Data) -> (GameState, HexId, Vec<HexId>) {
        let mut state = phase_k(data, Side::Cw);
        let facility = hex("E3613");
        for from in data.map.within(&facility, 5) {
            let mut path = Vec::new();
            let mut at = from.clone();
            while at != facility {
                let here = GameState::distance(data, &at, &facility, 9);
                let Some(next) = data
                    .map
                    .neighbours(&at)
                    .into_iter()
                    .find(|n| GameState::distance(data, n, &facility, 9) < here)
                else {
                    break;
                };
                path.push(next.clone());
                at = next;
            }
            let Ok(costs) = state.tow_way(data, Side::Cw, &from, &path, Cp::whole(20)) else {
                continue;
            };
            let cost = costs.iter().fold(Cp::ZERO, |n, c| n + *c);
            if cost > Cp::whole(10)
                && state.repair_facilities(data, Side::Cw).get(&from).is_none()
                && state.toward_facility(data, Side::Cw, &from, &path).is_ok()
            {
                state.put(&pid(A), Location::Hex(from.clone()));
                return (state, from, path);
            }
        }
        panic!("no hex by {facility} is 11 to 20 CP away");
    }

    fn go(path: &[HexId], tow: Vec<Load>, reserve: Vec<(String, u32)>) -> Order {
        Order::MoveWorkshop {
            piece: pid(A),
            path: path.to_vec(),
            tow,
            reserve,
        }
    }

    fn load(points: u32, destroyed: bool) -> Load {
        Load {
            weapon: "Matilda".into(),
            points,
            destroyed,
        }
    }

    #[test]
    fn the_squadrons_start_where_the_errata_put_them_22_61_22_7() {
        let at = |name: &str, id: &str| {
            let data = Data::load(name).unwrap();
            phase_k(&data, Side::Cw)
                .pieces
                .get(&pid(id))
                .map(|p| p.location.clone())
        };
        let recovery = "unit:de:tank-recovery";
        assert_eq!(
            at("rommels-arrival", recovery),
            Some(Location::Box(OffMapBox::Tripolitania))
        );
        assert_eq!(at("rommels-arrival", A), None);
        for name in ["operation-crusader", "the-last-chance"] {
            let data = Data::load(name).unwrap();
            assert_eq!(at(name, recovery), Some(Location::Hex(hex("A4827"))));
            let cairo = &data.map.place("cairo").unwrap().hexes;
            for squadron in ["a", "b", "c"] {
                let here = at(name, &format!("unit:cw:tank-delivery-{squadron}"));
                assert!(matches!(here, Some(Location::Hex(h)) if cairo.contains(&h)));
            }
        }
        assert_eq!(at("campaign-game", A), None);
        let data = Data::load("campaign-game").unwrap();
        let mut state = phase_k(&data, Side::Cw);
        (state.clock.game_turn, state.clock.stage) = (29, 2);
        state.arrive(&data, &mut Vec::new());
        assert!(state.pieces[&pid(A)].hex().is_some(), "4.43");
    }

    #[test]
    fn a_squadron_takes_one_off_the_field_die_for_its_own_tanks_22_62() {
        let data = Data::load("operation-crusader").unwrap();
        let (mut state, at, _) = far_out(&data);
        let table = |die: u8| data.vehicle_repair.row(die).unwrap().field_tank_percent;
        let order = |weapon: &str| Order::Repair {
            hex: at.clone(),
            weapon: weapon.into(),
            fuel_from: None,
            unit: None,
        };
        state.broken_down.insert(
            at.clone(),
            vec![
                wreck(Side::Cw, Nation::Cw, "Matilda", 20),
                wreck(Side::Cw, Nation::De, "PzIIIH", 20),
            ],
        );
        let mut seen = 0;
        for seed in 0..40 {
            let mut s = state.clone();
            s.rng = crate::rng::GameRng::new(seed);
            let Event::FieldRepaired { die, repaired, .. } =
                s.apply(&data, Side::Cw, order("Matilda")).unwrap()[0]
            else {
                panic!("no field repair")
            };
            let of = |d: u8| cna_rules::breakdown::losses(20, table(d).unwrap());
            assert_eq!(repaired, of(die - 1), "a {die}");
            seen += u32::from(of(die) != of(die - 1));
            s.workshops_overdrawn();
            // An enemy tank has no help.
            let mut e = state.clone();
            e.rng = crate::rng::GameRng::new(seed);
            let Event::FieldRepaired { die, repaired, .. } =
                e.apply(&data, Side::Cw, order("PzIIIH")).unwrap()[0]
            else {
                panic!("no field repair")
            };
            assert_eq!(repaired, of(die));
        }
        assert!(seen > 0);
    }

    #[test]
    fn destroyed_tanks_come_back_in_the_field_on_a_one_and_are_never_junked_22_62() {
        let data = Data::load("operation-crusader").unwrap();
        let (mut state, at, path) = far_out(&data);
        state.destroyed_tanks.insert(
            at.clone(),
            vec![
                wreck(Side::Cw, Nation::Cw, "Matilda", 30),
                wreck(Side::Cw, Nation::De, "PzIIIH", 2),
            ],
        );
        let offers = state.destroyed_tank_repairs(&data);
        assert_eq!(offers.len(), 1, "22.62: no enemy tanks: {offers:?}");
        assert_eq!((offers[0].points, offers[0].kind), (30, FacilityKind::Field));
        let events = state
            .apply(
                &data,
                Side::Cw,
                Order::RepairDestroyedTanks {
                    hex: at.clone(),
                    weapon: "Matilda".into(),
                    points: 30,
                    fuel_from: None,
                },
            )
            .unwrap();
        let Event::DestroyedTanksRepaired {
            dice,
            repaired,
            junked,
            ..
        } = &events[0]
        else {
            panic!("no repair")
        };
        let ones = u32::try_from(dice.iter().filter(|d| **d == 1).count()).unwrap();
        assert_eq!((*repaired, *junked), (ones, 0));
        // Having repaired, it tows nothing this Game-Turn (22.65), but it
        // may move.
        state
            .broken_down
            .insert(at.clone(), vec![wreck(Side::Cw, Nation::Cw, "Matilda", 1)]);
        let tow = go(&path, vec![load(1, false)], vec![]);
        assert_eq!(state.clone().apply(&data, Side::Cw, tow).unwrap_err().case, "22.65");
        assert!(state.apply(&data, Side::Cw, go(&path, vec![], vec![])).is_ok());
    }

    #[test]
    fn a_squadron_tows_three_points_on_20_cp_with_its_reserve_22_64_22_65() {
        let data = Data::load("operation-crusader").unwrap();
        let (mut state, at, path) = far_out(&data);
        let to = path.last().unwrap().clone();
        state
            .broken_down
            .insert(at.clone(), vec![wreck(Side::Cw, Nation::Cw, "Matilda", 4)]);
        state
            .destroyed_tanks
            .insert(at.clone(), vec![wreck(Side::Cw, Nation::Cw, "Matilda", 4)]);
        let waiting = |s: &GameState, h: &HexId| {
            s.repaired
                .get(&Side::Cw)
                .and_then(|m| m.get(h))
                .and_then(|m| m.get("Matilda"))
                .copied()
                .unwrap_or(0)
        };
        state
            .repaired
            .entry(Side::Cw)
            .or_default()
            .entry(at.clone())
            .or_default()
            .insert("Matilda".into(), 5);
        let held = waiting(&state, &to);
        // Without a squadron the same way is too long (21.63).
        let alone = Order::Tow {
            hex: at.clone(),
            weapon: "Matilda".into(),
            points: 1,
            path: path.clone(),
            destroyed: false,
        };
        assert_eq!(state.clone().apply(&data, Side::Cw, alone).unwrap_err().case, "21.6x");
        let refused = |tow: Vec<Load>, reserve: Vec<(String, u32)>| {
            state
                .clone()
                .apply(&data, Side::Cw, go(&path, tow, reserve))
                .unwrap_err()
                .case
        };
        assert_eq!(refused(vec![load(2, false), load(2, true)], vec![]), "22.65");
        assert_eq!(refused(vec![], vec![("Matilda".into(), 4)]), "22.64");
        state
            .apply(
                &data,
                Side::Cw,
                go(
                    &path,
                    vec![load(2, false), load(1, true)],
                    vec![("Matilda".into(), 3)],
                ),
            )
            .unwrap();
        assert_eq!(state.pieces[&pid(A)].hex(), Some(&to));
        let points = |m: &BTreeMap<HexId, Vec<Wreck>>, h: &HexId| -> u32 {
            m.get(h).into_iter().flatten().map(|w| w.points).sum()
        };
        assert_eq!(points(&state.broken_down, &at), 2);
        assert_eq!(points(&state.broken_down, &to), 2);
        assert_eq!(points(&state.destroyed_tanks, &to), 1);
        assert_eq!((waiting(&state, &at), waiting(&state, &to)), (2, held + 3));
        // Towed tanks wait out the phase (22.13), and the squadron repairs
        // nothing this Game-Turn (22.65).
        assert!(state.destroyed_tank_repairs(&data).iter().all(|o| o.hex != to));
        state.start_stage();
        assert_eq!(state.destroyed_tank_repairs(&data)[0].kind, FacilityKind::Major);
        state.put(&pid(A), Location::Hex(at.clone()));
        state
            .destroyed_tanks
            .insert(at.clone(), vec![wreck(Side::Cw, Nation::Cw, "Matilda", 1)]);
        let field = |s: &GameState| s.destroyed_tank_repairs(&data).iter().any(|o| o.hex == at);
        assert!(!field(&state));
        state.clock.game_turn += 1;
        assert!(field(&state));
    }

    #[test]
    fn a_squadron_moves_in_phase_k_within_25_cp_only_5_2_22_63() {
        let data = Data::load("operation-crusader").unwrap();
        let (mut state, _, path) = far_out(&data);
        assert_eq!(state.able_to_move(&state.pieces[&pid(A)]).unwrap_err().case, "5.2");
        assert!(state.repairs_to_try(&data), "phase K opens for it");
        state.pieces.get_mut(&pid(A)).unwrap().cp_spent = Cp::whole(15);
        let err = state
            .clone()
            .apply(&data, Side::Cw, go(&path, vec![], vec![]))
            .unwrap_err();
        assert_eq!(err.case, "21.6x");
        // Over its CPA it repairs nothing in the next OpStage (22.66).
        let at = state.pieces[&pid(A)].hex().unwrap().clone();
        state
            .destroyed_tanks
            .insert(at.clone(), vec![wreck(Side::Cw, Nation::Cw, "Matilda", 1)]);
        state.pieces.get_mut(&pid(A)).unwrap().cp_spent = Cp::whole(26);
        state.start_stage();
        assert!(state.destroyed_tank_repairs(&data).is_empty());
        state.start_stage();
        assert_eq!(state.destroyed_tank_repairs(&data).len(), 1);
    }

    #[test]
    fn alone_in_an_enemy_zoc_it_is_eliminated_and_back_in_eight_game_turns_22_63() {
        let data = Data::load("operation-crusader").unwrap();
        let (mut state, at, path) = far_out(&data);
        let axis: Vec<PieceId> = state
            .pieces
            .values()
            .filter(|p| p.side == Side::Axis && p.kind == PieceKind::Combat)
            .map(|p| p.id.clone())
            .collect();
        let before = path[0].clone();
        let beside: Vec<HexId> = data
            .map
            .neighbours(&before)
            .into_iter()
            .filter(|h| *h != at && state.holder(h).is_none())
            .collect();
        assert!(beside.iter().any(|next| {
            let mut tried = state.clone();
            for id in axis.iter().take(20) {
                tried.put(id, Location::Hex(next.clone()));
            }
            let exerts = tried.zoc_at(&data, &before, Side::Cw) != Zoc::Clear
                && tried.zoc_at(&data, &at, Side::Cw) == Zoc::Clear;
            if exerts {
                state = tried;
            }
            exerts
        }));
        let err = state
            .clone()
            .apply(&data, Side::Cw, go(&path[..1], vec![], vec![]))
            .unwrap_err();
        assert_eq!(err.case, "22.63");
        state.put(&pid(A), Location::Hex(before));
        state.player_a = Some(Side::Axis);
        state.capture_lone_non_combat(&data, &[], &mut Vec::new());
        assert_eq!(state.pieces[&pid(A)].location, Location::Eliminated);
        let lost = state.clock.game_turn;
        state.clock.game_turn = lost + 7;
        state.arrive(&data, &mut Vec::new());
        assert_eq!(state.pieces[&pid(A)].location, Location::Eliminated);
        state.clock.game_turn = lost + 8;
        state.arrive(&data, &mut Vec::new());
        assert_eq!(state.pieces[&pid(A)].hex(), Some(&hex("E1730")));
    }

    #[test]
    fn the_german_squadron_works_on_german_tanks_only_22_7() {
        let data = Data::load("operation-crusader").unwrap();
        let mut state = phase_k(&data, Side::Axis);
        let id = pid("unit:de:tank-recovery");
        let at = data
            .map
            .neighbours(&hex("A4827"))
            .into_iter()
            .find(|h| state.facility_bar(&data, Side::Axis, h).is_err())
            .unwrap();
        state.put(&id, Location::Hex(at.clone()));
        state.destroyed_tanks.insert(
            at.clone(),
            vec![
                wreck(Side::Axis, Nation::It, "M13/40", 2),
                wreck(Side::Axis, Nation::Cw, "Matilda", 2),
                wreck(Side::Axis, Nation::De, "PzIIIH", 2),
            ],
        );
        let offers = state.destroyed_tank_repairs(&data);
        assert_eq!(offers.len(), 1, "{offers:?}");
        assert_eq!(offers[0].weapon, "PzIIIH");
    }
}
