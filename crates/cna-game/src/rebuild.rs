//! Units that come back after their elimination: engineers (23.12), units of
//! one or two TOE points (addendum to 19.62), headquarters whose units are
//! still there (19.63), and the infantry of the Sabratha Division in Rommel's
//! arrival (61.41). The road and railroad construction units take no
//! replacement points: they return by themselves as reinforcements, six
//! Operations Stages after the one they were eliminated in (key f of chart
//! 20.3).

use crate::clock::Phase;
use crate::data::Data;
use crate::piece::{Location, Piece, PieceId, PieceKind};
use crate::setup;
use crate::state::GameState;
use anyhow::{Result, ensure};
use cna_data::map::HexId;
use cna_data::oa::{Unit, UnitId};
use cna_data::scenario::Side;
use cna_data::time::GameTime;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

/// The regiments that lost their three battalions before Rommel's arrival.
const SABRATHA: [&str; 2] = ["unit:it:85th-infantry-regt-hq", "unit:it:86th-infantry-regt-hq"];

/// OpStages counted from the first of the game.
fn stage_number(t: GameTime) -> u32 {
    (u32::from(t.game_turn) - 1) * 3 + u32::from(t.opstage)
}

/// The South African road construction battalion and the two New Zealand
/// railroad construction units (key f of chart 20.3): the Commonwealth
/// counters of the Construction (Road/RR) row, ID code uu.
pub(crate) fn is_construction(p: &Piece) -> bool {
    p.kind == PieceKind::Combat
        && p.nation == Some(cna_data::oa::Nation::Cw)
        && p.id_code.as_deref() == Some("uu")
}

/// What a lost unit may come back as.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Rebuild {
    /// The most TOE points; 0 for a headquarters, which comes back as a cadre.
    pub most: u32,
    /// Hexes with no stacking room for it.
    pub full: BTreeSet<HexId>,
}

fn slots(u: &Unit) -> BTreeSet<&String> {
    u.fills.iter().chain(&u.fills_part).collect()
}

impl GameState {
    /// The six battalions are not in the set-up but may be rebuilt (61.41).
    pub(crate) fn enroll_sabratha(&mut self, data: &Data) {
        if data.slug() != "rommels-arrival" {
            return;
        }
        for u in data.oa.units() {
            let regiment = u.parent.as_ref().is_some_and(|p| SABRATHA.contains(&p.as_str()));
            if let Some(mut p) = regiment.then(|| self.fresh(data, &u.id)).flatten()
                && !self.pieces.contains_key(&p.id)
            {
                p.location = Location::Eliminated;
                self.pieces.insert(p.id.clone(), p);
            }
        }
    }

    /// A new counter of the unit, without strength points.
    fn fresh(&self, data: &Data, unit: &UnitId) -> Option<Piece> {
        let id = PieceId::from(unit);
        let side = crate::captured::side_of(unit.nation());
        let now = GameTime::new(self.clock.game_turn, self.clock.stage);
        let mut p = setup::reinforcement(side, unit, &data.oa, &data.chars, now, Location::Eliminated)
            .ok()?
            .into_iter()
            .find(|p| p.id == id)?;
        p.toe = 0;
        p.weapons.clear();
        Some(p)
    }

    /// Between OpStages: a construction unit found eliminated was lost in
    /// the OpStage that just ended. The clock already shows the new one.
    pub(crate) fn note_construction_lost(&mut self) {
        let now = stage_number(GameTime::new(self.clock.game_turn, self.clock.stage));
        let before = now.saturating_sub(1).max(1);
        let lost = GameTime::new(((before - 1) / 3 + 1) as u8, ((before - 1) % 3 + 1) as u8);
        for p in self.pieces.values() {
            if is_construction(p) && p.location == Location::Eliminated {
                self.construction_lost.entry(p.id.clone()).or_insert(lost);
            }
        }
    }

    /// Phase D: a construction unit returns to play as a reinforcement,
    /// where the Commonwealth's land, in the sixth OpStage after the one
    /// it was eliminated in, at the strength of its sheet and for no
    /// replacement points (key f of chart 20.3). True when one did.
    pub(crate) fn construction_returns(
        &mut self,
        data: &Data,
        now: GameTime,
        at: &Location,
        events: &mut Vec<crate::event::Event>,
    ) -> bool {
        let due: Vec<PieceId> = self
            .construction_lost
            .iter()
            .filter(|(id, lost)| {
                stage_number(now) >= stage_number(**lost) + 6
                    && self.pieces.get(*id).is_some_and(|p| p.location == Location::Eliminated)
            })
            .map(|(id, _)| id.clone())
            .collect();
        let mut back = Vec::new();
        for id in due {
            self.construction_lost.remove(&id);
            let Some(unit) = id.unit() else { continue };
            let Some(mut p) = setup::reinforcement(Side::Cw, &unit, &data.oa, &data.chars, now, at.clone())
                .ok()
                .and_then(|pieces| pieces.into_iter().find(|p| p.id == id))
            else {
                continue;
            };
            let old = &self.pieces[&id];
            p.morale = old.morale;
            p.id_code = old.id_code.clone();
            p.landed = true;
            self.theatre.upgrades.remove(&id);
            self.theatre.motor_cpa.remove(&id);
            self.pieces.insert(id.clone(), p);
            back.push(id);
        }
        // One that is in play again by another way waits no longer.
        self.construction_lost
            .retain(|id, _| self.pieces.get(id).is_some_and(|p| p.location == Location::Eliminated));
        if back.is_empty() {
            return false;
        }
        self.attach_where_stacked(Some(&back));
        events.push(crate::event::Event::Arrived { pieces: back, at: at.clone() });
        true
    }

    /// The units that may be rebuilt now, in the hex of trained replacement
    /// points.
    pub fn rebuild_options(&self, data: &Data) -> BTreeMap<PieceId, Rebuild> {
        if self.clock.phase != Phase::Organisation {
            return BTreeMap::new();
        }
        let mut stands: BTreeMap<&HexId, u32> = BTreeMap::new();
        for p in self.pieces.values() {
            if let Some(h) = p.hex() {
                stands.entry(h).or_insert(0);
            }
        }
        for (h, n) in &mut stands {
            *n = self.stacked(data, h);
        }
        let option = |p: &Piece| -> Option<Rebuild> {
            if p.location != Location::Eliminated || p.guard.is_some() || is_construction(p) {
                return None;
            }
            let unit = p.id.unit()?;
            let sheet = data.oa.unit(&unit)?;
            let row = p.nation.zip(p.id_code.as_deref()).and_then(|(n, code)| data.chars.row(n, code))?;
            let most = match p.kind {
                PieceKind::Hq if self.half_left(data, &unit) => 0,
                PieceKind::Combat => {
                    let most = self.toe_ceiling(data, p);
                    let engineer = row.unit_type.contains("Engineer");
                    let sabratha = self.scenario == "rommels-arrival" && sheet.parent.as_ref().is_some_and(|u| SABRATHA.contains(&u.as_str()));
                    (engineer || sabratha || matches!(most, 1 | 2)).then_some(most).filter(|n| *n > 0)?
                }
                _ => return None,
            };
            let points = self.own_points(data, &Piece { toe: most, ..p.clone() });
            let room = |h: &HexId| {
                let terrain = data.map.hex(h).map_or("", |x| x.terrain.name());
                data.terrain.ceiling(terrain).unwrap_or(0).max(self.stack_allowance.get(h).copied().unwrap_or(0))
            };
            let full = stands.iter().filter(|(h, n)| **n + points > room(h)).map(|(h, _)| (*h).clone()).collect();
            Some(Rebuild { most, full })
        };
        self.pieces.values().filter_map(|p| Some((p.id.clone(), option(p)?))).collect()
    }

    /// Whether at least half the units assigned to a lost headquarters exist
    /// and are attached to no other (19.63).
    fn half_left(&self, data: &Data, unit: &UnitId) -> bool {
        let own = |u: &Option<UnitId>| u.as_ref().is_none_or(|u| u == unit);
        let assigned: Vec<&Piece> = self
            .pieces
            .values()
            .filter(|p| p.id.unit().and_then(|u| data.oa.unit(&u)).is_some_and(|s| s.parent.as_ref() == Some(unit)))
            .collect();
        let left = assigned.iter().filter(|p| p.location != Location::Eliminated && own(&p.parent) && own(&p.attached_to)).count();
        !assigned.is_empty() && 2 * left >= assigned.len()
    }

    /// Whether other units fill every place of the unit's kind that the
    /// sheet gives its parent: rebuilt, it is independent then.
    fn place_taken(&self, data: &Data, sheet: &Unit) -> bool {
        let Some(parent) = &sheet.parent else { return false };
        let mine = slots(sheet);
        let alike = |u: &Unit| !slots(u).is_disjoint(&mine);
        let in_play = |id: &UnitId| self.pieces.get(&PieceId::from(id)).is_some_and(|p| p.location != Location::Eliminated);
        let free = data.oa.units().filter(|u| u.parent.as_ref() == Some(parent) && alike(u) && !in_play(&u.id)).count();
        let standing = self
            .pieces
            .values()
            .filter(|q| q.location != Location::Eliminated)
            .filter(|q| q.parent.as_ref() == Some(parent) || q.substitute && q.attached_to.as_ref() == Some(parent))
            .filter_map(|q| data.oa.unit(&q.id.unit()?))
            .filter(|u| u.parent.as_ref() != Some(parent) && alike(u))
            .count();
        standing > 0 && standing >= free
    }

    /// Puts a lost unit back in `hex` as a new counter without strength;
    /// its replacement points follow. The units a headquarters lost with
    /// its elimination are assigned to it again.
    pub(crate) fn rebuild(&mut self, data: &Data, id: &PieceId, hex: &HexId) -> Result<()> {
        let option = self.rebuild_options(data).remove(id);
        ensure!(option.is_some_and(|o| !o.full.contains(hex)), "{id} may not be rebuilt in {hex}");
        let unit = id.unit().expect("listed");
        let sheet = data.oa.unit(&unit).expect("listed");
        let old = &self.pieces[id];
        let mut p = self.fresh(data, &unit).expect("listed");
        p.morale = old.morale;
        p.id_code = old.id_code.clone();
        p.location = Location::Hex(hex.clone());
        p.parent = sheet.parent.clone().filter(|u| {
            self.pieces.get(&PieceId::from(u)).is_some_and(|q| q.location != Location::Eliminated) && !self.place_taken(data, sheet)
        });
        if p.kind == PieceKind::Hq {
            for q in self.pieces.values_mut() {
                let its = q.id.unit().and_then(|u| data.oa.unit(&u)).is_some_and(|s| s.parent.as_ref() == Some(&unit));
                if its && q.parent.is_none() && q.attached_to.is_none() && q.location != Location::Eliminated {
                    q.parent = Some(unit.clone());
                }
            }
        }
        self.theatre.upgrades.remove(id);
        self.theatre.motor_cpa.remove(id);
        self.pieces.insert(id.clone(), p);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use cna_data::scenario::Side;

    fn organising(slug: &str) -> (Data, GameState) {
        let data = Data::load(slug).unwrap();
        let mut state = GameState::combined_game(&data, 7).unwrap();
        state.clock.phase = Phase::Organisation;
        (data, state)
    }

    fn tobruk(data: &Data) -> HexId {
        data.map.place("tobruk").unwrap().hex.clone()
    }

    fn row<'d>(data: &'d Data, p: &Piece) -> &'d str {
        p.nation.zip(p.id_code.as_deref()).and_then(|(n, code)| data.chars.row(n, code)).map_or("", |r| r.unit_type.as_str())
    }

    #[test]
    fn an_eliminated_construction_unit_returns_in_the_sixth_stage_after_20_3_key_f() {
        // Scan n101, key f of chart 20.3: the South African road
        // construction battalion and the two New Zealand railroad
        // construction units take no replacement points; an eliminated
        // one returns as a reinforcement during the sixth Operations
        // Stage after the one it was eliminated in.
        let (data, mut state) = organising("campaign-game");
        let cairo = data.map.place("cairo").unwrap().hex.clone();
        let at = Location::Hex(cairo.clone());
        state.clock.game_turn = 60;
        state.clock.stage = 1;
        let ids: Vec<PieceId> = ["unit:cw:1-sarc", "unit:cw:10-nz-rr", "unit:cw:13-nz-rr"]
            .iter()
            .map(|s| PieceId::from(UnitId::parse(s).unwrap()))
            .collect();
        for id in &ids {
            let unit = id.unit().unwrap();
            let p = setup::reinforcement(Side::Cw, &unit, &data.oa, &data.chars, GameTime::new(60, 1), Location::Hex(tobruk(&data)))
                .unwrap()
                .into_iter()
                .find(|p| &p.id == id)
                .unwrap();
            assert!(is_construction(&p), "{id}");
            state.pieces.insert(id.clone(), p);
        }
        let full = state.pieces[&ids[0]].toe;
        // Only these three are construction units.
        assert_eq!(state.pieces.values().filter(|p| is_construction(p)).count(), 3);
        // Eliminated in 60/1.
        let p = state.pieces.get_mut(&ids[0]).unwrap();
        p.location = Location::Eliminated;
        p.toe = 0;
        p.weapons.clear();
        // No replacement points bring it back.
        assert!(!state.rebuild_options(&data).contains_key(&ids[0]));
        state.clock.stage = 2;
        state.note_construction_lost();
        assert_eq!(state.construction_lost.get(&ids[0]), Some(&GameTime::new(60, 1)));
        // The record stands at later stage starts.
        state.clock.stage = 3;
        state.note_construction_lost();
        assert_eq!(state.construction_lost.get(&ids[0]), Some(&GameTime::new(60, 1)));
        // Five stages after: not yet.
        let mut events = Vec::new();
        assert!(!state.construction_returns(&data, GameTime::new(61, 3), &at, &mut events));
        assert_eq!(state.pieces[&ids[0]].location, Location::Eliminated);
        // The sixth stage after 60/1 is 62/1.
        assert!(state.construction_returns(&data, GameTime::new(62, 1), &at, &mut events));
        let back = &state.pieces[&ids[0]];
        assert_eq!((back.hex(), back.toe), (Some(&cairo), full));
        assert!(state.construction_lost.is_empty());
        assert!(matches!(events.as_slice(), [crate::event::Event::Arrived { pieces, .. }] if pieces == &ids[..1]));
        // The others never left.
        assert_eq!(state.pieces[&ids[1]].hex(), Some(&tobruk(&data)));
    }

    #[test]
    fn engineers_and_small_units_come_back_and_battalions_do_not_19_62_23_12() {
        let (data, mut state) = organising("campaign-game");
        let most = |s: &GameState, p: &Piece| s.toe_ceiling(&data, p);
        let of = |s: &GameState, test: &dyn Fn(&Piece) -> bool| {
            s.pieces.values().find(|p| p.side == Side::Axis && p.kind == PieceKind::Combat && test(p)).unwrap().id.clone()
        };
        let engineer = of(&state, &|p| row(&data, p).contains("Engineer"));
        let small = of(&state, &|p| !row(&data, p).contains("Engineer") && most(&state, p) == 2);
        let large = of(&state, &|p| !row(&data, p).contains("Engineer") && most(&state, p) > 2);
        assert!(state.rebuild_options(&data).is_empty());
        for id in [&engineer, &small, &large] {
            let p = state.pieces.get_mut(id).unwrap();
            p.location = Location::Eliminated;
            p.toe = 0;
            p.weapons.clear();
        }
        let options = state.rebuild_options(&data);
        assert_eq!(options.keys().collect::<BTreeSet<_>>(), BTreeSet::from([&engineer, &small]));
        assert_eq!(options[&small].most, 2);
        let hex = HexId::parse("C4506").unwrap();
        assert!(state.rebuild(&data, &large, &hex).is_err());
        state.rebuild(&data, &small, &hex).unwrap();
        let p = &state.pieces[&small];
        assert_eq!((p.hex(), p.toe, p.cohesion.level), (Some(&hex), 0, 0));
        state.clock.phase = Phase::Arrival;
        assert!(state.rebuild_options(&data).is_empty());
    }

    #[test]
    fn a_headquarters_comes_back_while_half_its_units_stand_19_63() {
        let (data, mut state) = organising("campaign-game");
        let units = |s: &GameState, hq: &PieceId| -> Vec<PieceId> {
            data.oa.units().filter(|u| u.parent == hq.unit()).map(|u| PieceId::from(&u.id)).filter(|id| s.pieces.contains_key(id)).collect()
        };
        let mut heads = state.pieces.values().filter(|p| p.kind == PieceKind::Hq && p.side == Side::Axis && units(&state, &p.id).len() > 2);
        let (hq, other) = (heads.next().unwrap().id.clone(), heads.next().unwrap().id.clone());
        let unit = hq.unit().unwrap();
        let own = units(&state, &hq);
        state.put(&hq, Location::Eliminated);
        for id in &own {
            let p = state.pieces.get_mut(id).unwrap();
            (p.parent, p.attached_to) = (None, None);
        }
        assert_eq!(state.rebuild_options(&data)[&hq].most, 0);
        let mut lost = state.clone();
        for id in &own[..own.len() / 2 + 1] {
            lost.put(id, Location::Eliminated);
        }
        assert!(!lost.rebuild_options(&data).contains_key(&hq));
        let mut parted = state.clone();
        for id in &own {
            parted.pieces.get_mut(id).unwrap().attached_to = other.unit();
        }
        assert!(!parted.rebuild_options(&data).contains_key(&hq));
        state.rebuild(&data, &hq, &tobruk(&data)).unwrap();
        assert_eq!((state.pieces[&hq].toe, state.pieces[&hq].hex()), (0, Some(&tobruk(&data))));
        assert!(own.iter().all(|id| state.pieces[id].parent.as_ref() == Some(&unit)));
    }

    #[test]
    fn the_battalions_of_the_sabratha_may_be_rebuilt_61_41() {
        let (data, mut state) = organising("rommels-arrival");
        let lost: Vec<PieceId> = state.rebuild_options(&data).into_keys().collect();
        assert_eq!(lost.len(), 6);
        assert!(lost.iter().all(|id| state.pieces[id].toe == 0 && id.as_str().ends_with("-infantry-bn")));
        let hex = HexId::parse("A2703").unwrap();
        let raw = format!(r#"[{{"kind":"rebuild","piece":"{}","amount":3,"hex":"{hex}"}}]"#, lost[0]);
        state.resolve_support(&data, &raw).unwrap();
        let p = &state.pieces[&lost[0]];
        assert_eq!((p.toe, p.hex()), (3, Some(&hex)));
        let (data, state) = organising("grazianis-offensive");
        assert!(state.rebuild_options(&data).is_empty());
    }
}
