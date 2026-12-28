//! Battle groups (19.7): in phase C the Axis forms an ad hoc
//! brigade-level HQ from units standing in one hex. A German group is a
//! group while a German unit is attached to it, an Italian one while
//! anything is; the HQ goes when the last such unit is detached, not
//! when it is lost in combat (the Kampfgruppen sheet, notes 1 and 2).
//! `limits.rs` judges what a group carries (19.72, 19.73).

use crate::clock::Phase;
use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::{Location, PieceId, PieceKind};
use crate::state::GameState;
use cna_data::oa::{Echelon, Nation, UnitId};
use cna_data::scenario::Side;

/// Italian battle groups in play at one time (19.73).
const ITALIAN_GROUPS: usize = 2;
/// Italian units in all the German groups together (sheet note 4).
pub(crate) const ITALIANS_IN_GERMAN_GROUPS: usize = 3;

impl GameState {
    /// Italian battle groups have no printed HQ counter or chart row
    /// (19.73). They are the Italian HQs without an ID code on the OA.
    pub(crate) fn counterless_group(piece: &crate::piece::Piece) -> bool {
        piece.kind == PieceKind::Hq && piece.nation == Some(Nation::It) && piece.id_code.is_none()
    }

    pub(crate) fn is_battle_group(data: &Data, id: &PieceId) -> bool {
        id.unit()
            .and_then(|u| data.oa.unit(&u))
            .is_some_and(|u| u.echelon == Some(Echelon::BattleGroup))
    }

    /// The battle groups in play of one nation.
    pub(crate) fn battle_groups_of<'a>(
        &'a self,
        data: &'a Data,
        nation: Nation,
    ) -> impl Iterator<Item = &'a PieceId> {
        self.pieces
            .values()
            .filter(move |p| {
                p.nation == Some(nation)
                    && p.location != Location::Eliminated
                    && Self::is_battle_group(data, &p.id)
            })
            .map(|p| &p.id)
    }

    /// The battle group HQs `player` may form now, for the browser's
    /// phase C control: the sheets' names never in play (19.71).
    pub fn free_battle_groups(&self, data: &Data, player: Side) -> Vec<PieceId> {
        if player != Side::Axis
            || self.clock.phase != Phase::Organisation
            || self.to_act() != Some(player)
        {
            return Vec::new();
        }
        let italians = self.battle_groups_of(data, Nation::It).count() < ITALIAN_GROUPS;
        data.oa
            .units()
            .filter(|u| u.echelon == Some(Echelon::BattleGroup))
            .filter(|u| u.id.nation() == Nation::De || italians)
            .map(|u| PieceId::from(&u.id))
            .filter(|id| !self.pieces.contains_key(id))
            .collect()
    }

    /// `Order::FormBattleGroup` (19.71): `group`'s HQ comes into play in
    /// the units' hex and each of `units` attaches to it, as a
    /// non-assigned unit does.
    pub(crate) fn form_battle_group(
        &mut self,
        data: &Data,
        player: Side,
        group: &PieceId,
        units: &[PieceId],
    ) -> Result<Vec<Event>, Illegal> {
        let bad = |why: String| Illegal::new("19.71", why);
        if player != Side::Axis || self.clock.phase != Phase::Organisation {
            return Err(bad("the Axis forms battle groups, in phase C".into()));
        }
        let sheet = group
            .unit()
            .and_then(|u| data.oa.unit(&u))
            .filter(|u| u.echelon == Some(Echelon::BattleGroup))
            .ok_or_else(|| bad(format!("{group} is not a battle group HQ")))?;
        if self.pieces.contains_key(group) {
            return Err(bad(format!("{group} has already been formed")));
        }
        let nation = sheet.id.nation();
        if nation == Nation::It
            && self.battle_groups_of(data, Nation::It).count() >= ITALIAN_GROUPS
        {
            return Err(Illegal::new(
                "19.73",
                format!("{ITALIAN_GROUPS} Italian battle groups are in play already"),
            ));
        }
        let first = units
            .first()
            .and_then(|id| self.pieces.get(id))
            .ok_or_else(|| bad("a battle group is formed from units in play".into()))?;
        let Location::Hex(hex) = first.location.clone() else {
            return Err(bad(format!("{} is not on a hex", first.id)));
        };
        if !units
            .iter()
            .any(|id| self.pieces.get(id).is_some_and(|p| p.nation == Some(nation)))
        {
            return Err(bad(format!("{group} is formed with a unit of its nation")));
        }
        let mut next = self.clone();
        let mut hq = crate::setup::piece_for(player, sheet, &data.chars, &data.oa);
        hq.location = Location::Hex(hex.clone());
        next.pieces.insert(group.clone(), hq);
        let mut events = vec![Event::BattleGroupFormed {
            piece: group.clone(),
            hex: hex.clone(),
        }];
        for id in units {
            events.extend(next.attach(data, player, id, group)?);
        }
        if let Some(over) = next.over_ceiling_at(data, &hex) {
            return Err(over);
        }
        *self = next;
        Ok(events)
    }

    /// After a unit left `group` by detaching: a German group without a
    /// German unit, or an Italian one with nothing attached, is gone.
    /// What is left on it stands alone, and its anti-tank guns are
    /// replacement points in the hex.
    pub(crate) fn disband_battle_group(
        &mut self,
        data: &Data,
        group: &PieceId,
        events: &mut Vec<Event>,
    ) {
        if !Self::is_battle_group(data, group) {
            return;
        }
        let unit = group.unit().expect("a battle group is on a sheet");
        let nation = unit.nation();
        if self
            .attached_under(&unit)
            .iter()
            .any(|q| q.nation == Some(nation))
        {
            return;
        }
        let left: Vec<PieceId> = self
            .pieces
            .values()
            .filter(|q| q.attached_to.as_ref() == Some(&unit))
            .map(|q| q.id.clone())
            .collect();
        events.extend(left.into_iter().map(|piece| Event::Detached {
            piece,
            from: group.clone(),
        }));
        self.release_attached(group);
        let p = self.pieces.remove(group).expect("a group in play");
        if let Some(hex) = p.hex() {
            for (weapon, points) in self.augmented(&p) {
                *self
                    .repaired
                    .entry(p.side)
                    .or_default()
                    .entry(hex.clone())
                    .or_default()
                    .entry(weapon)
                    .or_default() += points;
            }
        }
        self.theatre.upgrades.remove(group);
        self.theatre.motor_cpa.remove(group);
        self.moved.remove(group);
        self.split
            .retain(|piece, parent| piece != group && parent != group);
        events.push(Event::BattleGroupDisbanded {
            piece: group.clone(),
        });
    }

    /// Why `piece`, an Italian unit or one carrying some, may not join
    /// German battle group `to` (sheet note 4).
    pub(crate) fn italians_refusal(
        &self,
        data: &Data,
        piece: &PieceId,
        to: &PieceId,
    ) -> Option<String> {
        if !Self::is_battle_group(data, to) || self.pieces[to].nation != Some(Nation::De) {
            return None;
        }
        let italians = |head: &UnitId| {
            self.attached_under(head)
                .iter()
                .filter(|q| q.nation == Some(Nation::It))
                .count()
        };
        let new = usize::from(self.pieces[piece].nation == Some(Nation::It))
            + piece.unit().map_or(0, |u| italians(&u));
        let held: usize = self
            .battle_groups_of(data, Nation::De)
            .filter_map(PieceId::unit)
            .map(|u| italians(&u))
            .sum();
        (new > 0 && held + new > ITALIANS_IN_GERMAN_GROUPS).then(|| {
            format!(
                "the German battle groups would hold {} Italian units, over {ITALIANS_IN_GERMAN_GROUPS}",
                held + new
            )
        })
    }

    /// Whether `hq` counts as infantry for 19.81: its counter does, or
    /// it is an Italian battle group, which has no counter, with an
    /// infantry battalion attached.
    pub(crate) fn infantry_headquarters(&self, data: &Data, id: &PieceId) -> bool {
        let Some(p) = self.pieces.get(id).filter(|p| p.kind == PieceKind::Hq) else {
            return false;
        };
        let Some(unit) = id.unit() else {
            return false;
        };
        data.oa.unit(&unit).is_some_and(|u| u.infantry_hq)
            || (p.nation == Some(Nation::It)
                && Self::is_battle_group(data, id)
                && self
                    .attached_under(&unit)
                    .iter()
                    .any(|q| self.infantry_battalion(data, q)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::movement::test_support::pid;
    use crate::state::test_support::set_up;
    use crate::order::Order;
    use cna_data::cp::Cp;

    const BACH: &str = "unit:de:kg-bach";
    const GRAF: &str = "unit:de:kg-graf";
    /// Two tank battalions and a reconnaissance battalion the scenario
    /// has on the map.
    const TANKS: &str = "unit:de:i-8-pz-bn";
    const TANKS_2: &str = "unit:de:ii-8-pz-bn";
    const RECCE: &str = "unit:de:33-aufkl-bn";

    fn data() -> Data {
        Data::load("operation-crusader").unwrap()
    }

    /// Phase C with `ids` standing alone in one empty hex.
    fn organising(data: &Data, ids: &[&str]) -> GameState {
        let mut s = set_up(data, 3);
        s.player_a = Some(Side::Axis);
        s.clock.phase = Phase::Organisation;
        s.clock.half = None;
        s.clock.segment = None;
        let hex = data
            .map
            .hexes()
            .map(|h| h.id.clone())
            .find(|h| {
                data.map.hex(h).unwrap().terrain.name() == "clear"
                    && s.pieces_at(h).is_empty()
                    && data.map.neighbours(h).iter().all(|n| s.pieces_at(n).is_empty())
            })
            .unwrap();
        for id in ids {
            s.put(&pid(id), Location::Hex(hex.clone()));
        }
        s
    }

    fn form(group: &str, units: &[&str]) -> Order {
        Order::FormBattleGroup {
            group: pid(group),
            units: units.iter().map(|u| pid(u)).collect(),
        }
    }

    /// `n` battalions of `nation` on the map whose characteristics row
    /// starts with `kind`.
    fn battalions(data: &Data, nation: Nation, kind: &str, n: usize) -> Vec<String> {
        let s = set_up(data, 3);
        let out: Vec<String> = s
            .pieces
            .values()
            .filter(|p| {
                p.nation == Some(nation)
                    && p.kind == PieceKind::Combat
                    && p.equivalent == Some(cna_data::characteristics::Equivalent::Battalion)
                    && data
                        .chars
                        .row(nation, p.id_code.as_deref().unwrap_or_default())
                        .is_some_and(|r| r.unit_type.starts_with(kind))
                    && !s.pieces.values().any(|q| q.attached_to == p.id.unit())
            })
            .take(n)
            .map(|p| p.id.to_string())
            .collect();
        assert_eq!(out.len(), n, "{nation:?} {kind}");
        out
    }

    fn strs(v: &[String]) -> Vec<&str> {
        v.iter().map(String::as_str).collect()
    }

    #[test]
    fn a_battle_group_is_formed_from_units_in_one_hex_and_stacks_as_a_brigade_19_71() {
        let data = data();
        let inf = battalions(&data, Nation::De, "Infantry", 2);
        let units = [TANKS, &inf[0], &inf[1]];
        let mut s = organising(&data, &units);
        assert!(s.free_battle_groups(&data, Side::Axis).contains(&pid(BACH)));
        let before = s.pieces[&pid(TANKS)].cp_spent;
        s.apply(&data, Side::Axis, form(BACH, &units)).unwrap();
        let hq = &s.pieces[&pid(BACH)];
        assert_eq!(hq.kind, PieceKind::Hq);
        assert_eq!(hq.location, s.pieces[&pid(TANKS)].location);
        assert_eq!(s.pieces[&pid(TANKS)].attached_to, pid(BACH).unit());
        assert_eq!(s.pieces[&pid(TANKS)].cp_spent, before + Cp::whole(2));
        assert_eq!(s.stacked(&data, hq.hex().unwrap()), 2);
        assert!(!s.free_battle_groups(&data, Side::Axis).contains(&pid(BACH)));
        let err = s.apply(&data, Side::Axis, form(BACH, &units)).unwrap_err();
        assert_eq!(err.case, "19.71");
    }

    #[test]
    fn a_german_group_takes_one_tank_and_two_infantry_battalions_19_72() {
        let data = data();
        let inf = battalions(&data, Nation::De, "Infantry", 3);
        let s = organising(&data, &[TANKS, TANKS_2, &inf[0], &inf[1], &inf[2]]);
        for units in [vec![TANKS, TANKS_2], strs(&inf)] {
            let before = s.to_json().unwrap();
            let mut t = s.clone();
            let err = t.apply(&data, Side::Axis, form(BACH, &units)).unwrap_err();
            assert_eq!(err.case, "19.5", "{units:?}");
            assert_eq!(t.to_json().unwrap(), before, "nothing changed");
        }
    }

    #[test]
    fn the_group_goes_with_its_last_german_unit_and_its_guns_are_points() {
        let data = data();
        let it = battalions(&data, Nation::It, "Infantry", 1);
        let mut s = organising(&data, &[TANKS, &it[0]]);
        s.apply(&data, Side::Axis, form(BACH, &[TANKS, &it[0]]))
            .unwrap();
        s.clock.game_turn = 75; // Axis battery formation, map D
        s.absorb_for_test(&data, BACH, "5cm", 3);
        let hex = s.pieces[&pid(BACH)].hex().unwrap().clone();
        s.apply(&data, Side::Axis, Order::Detach { piece: pid(TANKS) })
            .unwrap();
        assert!(!s.pieces.contains_key(&pid(BACH)));
        assert_eq!(s.pieces[&pid(&it[0])].attached_to, None);
        assert_eq!(s.repaired[&Side::Axis][&hex]["5cm"], 3);
        assert!(s.free_battle_groups(&data, Side::Axis).contains(&pid(BACH)));
    }

    #[test]
    fn a_unit_lost_in_combat_does_not_disband_the_group() {
        let data = data();
        let mut s = organising(&data, &[TANKS]);
        s.apply(&data, Side::Axis, form(BACH, &[TANKS])).unwrap();
        s.surrender(&pid(TANKS), &mut Vec::new());
        assert!(s.pieces.contains_key(&pid(BACH)));
    }

    #[test]
    fn the_german_groups_hold_three_italian_units_together() {
        let data = data();
        let it = battalions(&data, Nation::It, "Infantry", 4);
        let mut ids = vec![TANKS, RECCE];
        ids.extend(strs(&it));
        let mut s = organising(&data, &ids);
        s.apply(&data, Side::Axis, form(BACH, &[TANKS, &it[0], &it[1]]))
            .unwrap();
        s.apply(&data, Side::Axis, form(GRAF, &[RECCE, &it[2]]))
            .unwrap();
        let err = s
            .apply(
                &data,
                Side::Axis,
                Order::Attach {
                    piece: pid(&it[3]),
                    to: pid(GRAF),
                },
            )
            .unwrap_err();
        assert!(err.reason.contains("4 Italian"), "{}", err.reason);
    }

    #[test]
    fn an_italian_group_moves_at_its_members_pace_without_a_printed_hq_rating() {
        let data = data();
        let inf = battalions(&data, Nation::It, "Infantry", 2);
        let mut s = organising(&data, &strs(&inf));
        let pace = inf.iter().filter_map(|id| s.base_cpa(&s.pieces[&pid(id)])).min().unwrap();
        let group = "unit:it:bg-allegri";
        s.apply(&data, Side::Axis, form(group, &strs(&inf))).unwrap();
        let hq = &s.pieces[&pid(group)];
        assert!(GameState::counterless_group(hq));
        assert_eq!(hq.cpa, None);
        assert_eq!(s.base_cpa(hq), Some(pace));
        assert_eq!(hq.cp_spent, Cp::whole(4));
        assert_eq!(hq.cohesion.level, 0);
    }

    #[test]
    fn two_italian_groups_stand_at_one_time_19_73() {
        let data = data();
        let it = battalions(&data, Nation::It, "Infantry", 3);
        let mut s = organising(&data, &strs(&it));
        for (group, bn) in [("allegri", &it[0]), ("bignami", &it[1])] {
            let group = format!("unit:it:bg-{group}");
            s.apply(&data, Side::Axis, form(&group, &[bn])).unwrap();
        }
        let err = s
            .apply(&data, Side::Axis, form("unit:it:bg-piana", &[&it[2]]))
            .unwrap_err();
        assert_eq!(err.case, "19.73");
        s.apply(&data, Side::Axis, Order::Detach { piece: pid(&it[0]) })
            .unwrap();
        s.apply(&data, Side::Axis, form("unit:it:bg-piana", &[&it[2]]))
            .unwrap();
    }
}
