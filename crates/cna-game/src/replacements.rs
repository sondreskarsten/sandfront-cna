//! Replacement points from repair (22.5, 20.4x): repaired TOE points
//! wait in the hex they were repaired in, and a unit there absorbs them
//! in phase C at a CP per two points, never above its printed strength
//! (19.6x).

use crate::clock::Phase;
use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::{Piece, PieceId, PieceKind};
use crate::state::GameState;
use cna_data::cp::Cp;
use cna_data::oa::ToeEntry;
use cna_data::scenario::Side;
use cna_data::weapons::WeaponClass;

/// The American tanks of the Commonwealth's tank chart, and how many
/// points of them a battalion holds (4.46).
const AMERICAN_TANKS: [&str; 3] = ["Grant M3", "Sherman", "Stuart M3"];
const AMERICAN_TOE: u32 = 9;

impl GameState {
    /// Whether `weapon`'s points fit `piece` (19.6x): a recce vehicle
    /// class fits a recce unit of that class (R-125); a model the unit
    /// lists fits it; any tank fits a unit with tanks.
    pub(crate) fn fits(&self, data: &Data, piece: &Piece, weapon: &str) -> bool {
        if let Some(fits) = self.fits_captured(data, piece, weapon) {
            return fits;
        }
        if crate::sheet_notes::recce_vehicle(data, piece)
            .is_some_and(|v| v.as_str() == weapon)
        {
            return true;
        }
        if piece.weapons.iter().any(|w| w.weapon == weapon) {
            return true;
        }
        let row = piece.nation.and_then(|n| data.weapons.resolve(n, weapon));
        // 19.65: armoured recce and armoured car units take light tanks too.
        if crate::sheet_notes::recce_vehicle(data, piece).is_some()
            && row.is_some_and(|r| crate::patrol::LIGHT_TANKS.contains(&r.id.as_str()))
        {
            return true;
        }
        let tank = row.is_some_and(|r| r.class == WeaponClass::Tank);
        // The Scorpions stay with the unit they came in (23.15).
        tank && weapon != "Scorpion" && self.parts(data, piece).iter().any(|p| p.tank)
    }

    /// The most TOE points `piece` may hold (19.61): its sheet's printed
    /// strength, or the characteristics row's maximum where that is more
    /// (a unit that arrived under strength may be built up to it).
    pub(crate) fn toe_ceiling(&self, data: &Data, piece: &Piece) -> u32 {
        self.toe_ceiling_with(data, piece, None)
    }

    /// `toe_ceiling` with points of `weapon` about to join: a Commonwealth
    /// tank battalion of American tanks alone holds nine (4.46, note †).
    pub(crate) fn toe_ceiling_with(&self, data: &Data, piece: &Piece, weapon: Option<&str>) -> u32 {
        let Some(unit) = piece.id.unit().and_then(|u| data.oa.unit(&u)) else {
            return piece.toe;
        };
        // The 4/6 South African Armoured Cars are two battalions in one
        // counter from game-turn 94 on (63.31).
        if piece.id.as_str() == "unit:cw:4-sa" && matches!(data.slug(), "the-last-chance" | "the-long-retreat") {
            return 8.max(piece.toe);
        }
        if let Some(most) = Self::coastal_ceiling(data, piece, &unit.toe) {
            return most.max(piece.toe);
        }
        let row = piece
            .id_code
            .as_deref()
            .and_then(|code| data.chars.row(unit.id.nation(), code));
        let max = row
            .and_then(|r| r.max_toe.as_ref())
            .and_then(|m| m.value)
            .and_then(|v| u32::try_from(v).ok())
            .unwrap_or(0);
        let guns = self.augmented_points(piece);
        let most = crate::setup::toe_points(unit, row).max(max);
        let mut models = piece.weapons.iter().filter(|w| w.points > 0).map(|w| w.weapon.as_str()).chain(weapon).peekable();
        let american = piece.side == Side::Cw
            && piece.id_code.as_deref() == Some("g")
            && models.peek().is_some()
            && models.all(|m| AMERICAN_TANKS.contains(&m));
        let most = if american { most.min(AMERICAN_TOE) } else { most };
        most.max(piece.toe - guns) + guns
    }

    /// `Order::Absorb` (19.61, 20.41): in phase C `piece` takes `points`
    /// of the player's repaired `weapon` points waiting in its hex, a CP
    /// per two (rounded up) from it and from its parent if the parent
    /// stands there too.
    pub(crate) fn absorb_replacements(
        &mut self,
        data: &Data,
        player: Side,
        piece: &PieceId,
        weapon: &str,
        points: u32,
    ) -> Result<Vec<Event>, Illegal> {
        self.absorb_points(data,player,piece,weapon,points,false,false)
    }

    /// Trained anti-tank gun points join a unit that is no anti-tank
    /// unit (19.8, 19.9), at the CP of any replacement.
    pub(crate) fn absorb_guns(&mut self, data: &Data, player: Side, piece: &PieceId,
        weapon: &str, points: u32) -> Result<Vec<Event>, Illegal> {
        let p = &self.pieces[piece];
        self.check_guns(data, p, weapon, points)?;
        let before = self.augmented(p);
        let events = self.absorb_points(data, player, piece, weapon, points, true, true)?;
        self.note_guns(data, piece, weapon, points, before);
        Ok(events)
    }

    // The production ledger checks chart eligibility, landing, timing and
    // availability before issuing new points. Repair orders draw locally.
    pub(crate) fn absorb_points(&mut self, data:&Data, player:Side, piece:&PieceId,
        weapon:&str, points:u32, production:bool, guns:bool) -> Result<Vec<Event>,Illegal> {
        if self.clock.phase != Phase::Organisation {
            return Err(Illegal::new(
                "20.41",
                format!(
                    "replacement points are absorbed in phase C, not at {}",
                    self.clock
                ),
            ));
        }
        let p = self
            .pieces
            .get(piece)
            .filter(|p| p.side == player && matches!(p.kind, PieceKind::Combat | PieceKind::Hq))
            .ok_or_else(|| {
                Illegal::new("20.41", format!("{piece} is not one of {player}'s units"))
            })?;
        let Some(hex) = p.hex().cloned() else {
            return Err(Illegal::new("20.41", format!("{piece} is not on the map")));
        };
        let waiting = self
            .repaired
            .get(&player)
            .and_then(|m| m.get(&hex))
            .and_then(|m| m.get(weapon))
            .copied()
            .unwrap_or(0);
        if points == 0 || (!production && points > waiting) {
            return Err(Illegal::new(
                "20.41",
                format!("{waiting} repaired {weapon} points wait in {hex}, not {points}"),
            ));
        }
        let chart=production && (weapon=="Personnel" || p.nation.is_some_and(|n|
            data.weapons.resolve(n,weapon).is_some() || data.chars.row(n,weapon).is_some()));
        if !chart && !self.fits(data, p, weapon) {
            return Err(Illegal::new(
                "19.6x",
                format!("{weapon} points do not rebuild {piece}"),
            ));
        }
        self.coastal_refusal(data, p, weapon, points)?;
        let ceiling = self.toe_ceiling_with(data, p, Some(weapon)) + if guns { points } else { 0 };
        // Points broken down for the unit come back to it when repaired,
        // so they keep their room under the ceiling (61.38's `all_tanks`).
        let held = self.held_for(piece);
        if p.toe + held + points > ceiling {
            return Err(Illegal::new(
                "19.61",
                format!(
                    "{piece} would hold {} TOE points: at most {ceiling}",
                    p.toe + held + points
                ),
            ));
        }
        let parent = p
            .parent
            .as_ref()
            .map(PieceId::from)
            .filter(|id| self.pieces.get(id).is_some_and(|q| q.hex() == Some(&hex)));
        // A model joins the unit's weapon list; a recce class's points
        // are unlisted, rated by the unit's ID code.
        // Captured points join the unit's own weapon of their class
        // (R-152), or its ID code's points.
        let joins = self.captured_joins(p, weapon);
        let listed = joins.is_some()
            || p.weapons.iter().any(|w| w.weapon == weapon)
            || p.nation.is_some_and(|n| {
                data.weapons.resolve(n, weapon).is_some() || data.chars.row(n, weapon).is_some()
            });
        let entry = joins.unwrap_or_else(|| weapon.to_string());
        let cp = Cp::whole(points.div_ceil(2));
        let mut events = vec![Event::Absorbed {
            piece: piece.clone(),
            weapon: weapon.to_string(),
            points,
            cp,
        }];
        self.note_coastal_point(piece);
        let unit = self.pieces.get_mut(piece).expect("checked");
        unit.toe += points;
        if listed {
            match unit.weapons.iter_mut().find(|w| w.weapon == entry) {
                Some(w) => w.points += points,
                None => unit.weapons.push(ToeEntry {
                    weapon: entry,
                    points,
                }),
            }
        }
        for id in std::iter::once(piece.clone()).chain(parent) {
            self.charge(&id, cp, false, &mut events);
        }
        if production {return Ok(events)}
        let mine = self.repaired.get_mut(&player).expect("checked");
        let here = mine.get_mut(&hex).expect("checked");
        let left = here.get_mut(weapon).expect("checked");
        *left -= points;
        if *left == 0 {
            here.remove(weapon);
        }
        if here.is_empty() {
            mine.remove(&hex);
        }
        if mine.is_empty() {
            self.repaired.remove(&player);
        }
        Ok(events)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::movement::test_support::pid;
    use crate::order::Order;
    use crate::state::Modules;
    use crate::state::test_support::auto_place;
    use cna_data::map::HexId;

    const TANKS: &str = "unit:it:iim-tank-bn";
    const MALETTI: &str = "unit:it:maletti-div-hq";

    fn graziani() -> Data {
        Data::load("grazianis-offensive").unwrap()
    }

    /// Phase C of GT1, the Axis to act, with the tank battalion three
    /// points down and those three repaired in its hex.
    fn organising(data: &Data, modules: Modules) -> (GameState, HexId, String) {
        let mut state = GameState::with_modules(data, 3, modules).unwrap();
        auto_place(data, &mut state);
        let tanks = pid(TANKS);
        let p = state.pieces.get_mut(&tanks).unwrap();
        let w = p.weapons.iter_mut().find(|w| w.points >= 3).unwrap();
        w.points -= 3;
        let weapon = w.weapon.clone();
        p.toe -= 3;
        let hex = p.hex().unwrap().clone();
        state.repaired.insert(
            Side::Axis,
            [(hex.clone(), [(weapon.clone(), 3)].into())].into(),
        );
        state
            .apply(
                data,
                Side::Axis,
                Order::DeclareInitiative {
                    player_a: Side::Axis,
                },
            )
            .unwrap();
        assert_eq!(state.clock.phase, Phase::Organisation);
        (state, hex, weapon)
    }

    fn absorb(piece: &str, weapon: &str, points: u32) -> Order {
        Order::Absorb {
            piece: pid(piece),
            weapon: weapon.to_string(),
            points,
        }
    }

    #[test]
    fn a_unit_absorbs_repaired_points_in_its_hex_at_a_cp_per_two_19_61() {
        let data = graziani();
        let (mut state, _, weapon) = organising(&data, Modules::UNASKED);
        // II(M)'s own regiment, brought to it from Bardia.
        let (tanks, hq) = (pid(TANKS), pid("unit:it:trivioli-2nd-regt-hq"));
        assert_eq!(state.pieces[&tanks].parent, hq.unit());
        let at = state.pieces[&tanks].location.clone();
        state.put(&hq, at);
        let toe = state.pieces[&tanks].toe;
        let before = (state.pieces[&tanks].cp_spent, state.pieces[&hq].cp_spent);
        state
            .apply(&data, Side::Axis, absorb(TANKS, &weapon, 3))
            .unwrap();
        let p = &state.pieces[&tanks];
        assert_eq!(p.toe, toe + 3);
        assert!(
            p.weapons
                .iter()
                .any(|w| w.weapon == weapon && w.points >= 3)
        );
        assert_eq!(p.cp_spent, before.0 + Cp::whole(2));
        assert_eq!(state.pieces[&hq].cp_spent, before.1 + Cp::whole(2));
        assert!(state.repaired.is_empty());
    }

    #[test]
    fn only_points_waiting_in_the_unit_s_hex_and_only_in_phase_c_20_41() {
        let data = graziani();
        let (mut state, _, weapon) = organising(&data, Modules::UNASKED);
        let err = state
            .apply(&data, Side::Axis, absorb(TANKS, &weapon, 4))
            .unwrap_err();
        assert_eq!(err.case, "20.41");
        let far = state
            .pieces
            .values()
            .find(|q| {
                q.side == Side::Axis
                    && q.kind == PieceKind::Combat
                    && q.hex().is_some()
                    && q.hex() != state.pieces[&pid(TANKS)].hex()
            })
            .unwrap()
            .id
            .clone();
        let err = state
            .apply(
                &data,
                Side::Axis,
                Order::Absorb {
                    piece: far,
                    weapon: weapon.clone(),
                    points: 1,
                },
            )
            .unwrap_err();
        assert_eq!(err.case, "20.41");
        state.apply(&data, Side::Axis, Order::Pass).unwrap();
        state.apply(&data, Side::Cw, Order::Pass).unwrap();
        let err = state
            .apply(&data, Side::Axis, absorb(TANKS, &weapon, 1))
            .unwrap_err();
        assert_eq!(err.case, "20.41");
    }

    #[test]
    fn never_above_printed_strength_19_61() {
        let data = graziani();
        let (mut state, hex, weapon) = organising(&data, Modules::UNASKED);
        let tanks = pid(TANKS);
        let ceiling = state.toe_ceiling(&data, &state.pieces[&tanks]);
        state.pieces.get_mut(&tanks).unwrap().toe = ceiling - 1;
        let err = state
            .apply(&data, Side::Axis, absorb(TANKS, &weapon, 2))
            .unwrap_err();
        assert_eq!(err.case, "19.61");
        assert_eq!(state.repaired[&Side::Axis][&hex][&weapon], 3);
    }

    #[test]
    fn points_held_for_repair_keep_their_room_under_the_ceiling_19_61() {
        let data = graziani();
        let (mut state, hex, weapon) = organising(&data, Modules::UNASKED);
        let tanks = pid(TANKS);
        let ceiling = state.toe_ceiling(&data, &state.pieces[&tanks]);
        state.pieces.get_mut(&tanks).unwrap().toe = ceiling - 3;
        // Two of its points wait broken down for it (61.38's `all_tanks`).
        state
            .broken_down
            .entry(hex.clone())
            .or_default()
            .push(crate::breakdown::Wreck {
                side: Side::Axis,
                nation: state.pieces[&tanks].nation,
                weapon: weapon.clone(),
                points: 2,
                this_stage: 0,
                towed: 0,
                unit: tanks.unit(),
            });
        let err = state
            .apply(&data, Side::Axis, absorb(TANKS, &weapon, 2))
            .unwrap_err();
        assert_eq!(err.case, "19.61");
        state
            .apply(&data, Side::Axis, absorb(TANKS, &weapon, 1))
            .unwrap();
    }

    #[test]
    fn tank_points_do_not_rebuild_infantry_19_6x() {
        let data = graziani();
        let (mut state, hex, weapon) = organising(&data, Modules::UNASKED);
        let foot = state.pieces.values().find(|q| {
            q.side == Side::Axis
                && q.kind == PieceKind::Combat
                && q.hex() == Some(&hex)
                && !state.parts(&data, q).iter().any(|p| p.tank)
        });
        let Some(foot) = foot.map(|q| q.id.clone()) else {
            // Nobody else in the hex: stand a Libyan battalion there.
            let bn = pid("unit:it:viii-libyan-bn");
            state.pieces.get_mut(&bn).unwrap().location = crate::piece::Location::Hex(hex);
            let err = state
                .apply(
                    &data,
                    Side::Axis,
                    absorb("unit:it:viii-libyan-bn", &weapon, 1),
                )
                .unwrap_err();
            assert_eq!(err.case, "19.6x");
            return;
        };
        let err = state
            .apply(
                &data,
                Side::Axis,
                Order::Absorb {
                    piece: foot,
                    weapon,
                    points: 1,
                },
            )
            .unwrap_err();
        assert_eq!(err.case, "19.6x");
    }

    #[test]
    fn phase_c_opens_for_repaired_points_without_abstract_supply_20_41() {
        let data = graziani();
        let modules = Modules {
            breakdown: true,
            ..Modules::default()
        };
        let (mut state, _, weapon) = organising(&data, modules);
        state
            .apply(&data, Side::Axis, absorb(TANKS, &weapon, 2))
            .unwrap();
    }
}
