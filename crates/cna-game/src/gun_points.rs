//! From Game-Turn 75 (Axis track on map D and 19.91), an Axis
//! brigade-level HQ of an infantry kind (19.8) and
//! a Commonwealth infantry battalion (19.9) may take trained gun
//! replacement points as a second weapon beside the unit's
//! own points.

use crate::data::Data;
use crate::event::Illegal;
use crate::piece::{Location, Piece, PieceId, PieceKind};
use crate::state::GameState;
use cna_data::characteristics::{Equivalent, Mark};
use cna_data::scenario::{OffMapBox, Side};
use cna_data::weapons::WeaponClass;
use serde::Serialize;
use std::collections::BTreeMap;

/// The most anti-tank points an HQ holds, and the fewest it starts with
/// (19.81, 19.83).
const HQ_POINTS: u32 = 6;
const HQ_FIRST: u32 = 3;
/// Axis record track on map D (19.8) and 19.91.
const AUGMENT_FROM: u8 = 75;

/// The anti-tank points a unit may take now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GunRoom {
    pub least: u32,
    pub most: u32,
    /// The one gun an HQ may add to those it has (19.86).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub weapon: Option<String>,
}

fn unit_type<'a>(data: &'a Data, p: &Piece) -> &'a str {
    p.nation
        .zip(p.id_code.as_deref())
        .and_then(|(n, code)| data.chars.row(n, code))
        .map_or("", |r| r.unit_type.as_str())
}

impl GameState {
    /// The guns `piece` holds beyond its own points, by weapon.
    pub(crate) fn augmented(&self, piece: &Piece) -> BTreeMap<String, u32> {
        let Some(u) = self.theatre.upgrades.get(&piece.id) else {
            return BTreeMap::new();
        };
        u.guns
            .iter()
            .filter_map(|(weapon, n)| {
                let held = piece.weapons.iter().find(|w| &w.weapon == weapon)?.points;
                Some((weapon.clone(), held.min(*n)))
            })
            .filter(|(_, n)| *n > 0)
            .collect()
    }

    pub(crate) fn augmented_points(&self, piece: &Piece) -> u32 {
        self.augmented(piece).values().sum()
    }

    /// The CPA of an HQ's own that its guns set (19.85), unless its row
    /// keeps its CPA whatever it holds (4.46's `*`).
    pub(crate) fn gun_cpa(&self, piece: &Piece) -> Option<i32> {
        if piece.kind != PieceKind::Hq
            || piece.cpa.as_ref().and_then(|c| c.mark.as_ref()) == Some(&Mark::KeepsCpa)
            || self.augmented_points(piece) == 0
        {
            return None;
        }
        self.theatre.upgrades[&piece.id].gun_cpa
    }

    /// Whether every Axis anti-tank unit on the map or in the Tripoli
    /// and Tunisia boxes has 67 % of its maximum TOE (19.82).
    fn axis_guns_at_strength(&self, data: &Data) -> bool {
        self.pieces
            .values()
            .filter(|p| p.side == Side::Axis && p.kind == PieceKind::Combat)
            .filter(|p| {
                matches!(
                    p.location,
                    Location::Hex(_) | Location::Box(OffMapBox::Tripoli | OffMapBox::Tunisia)
                )
            })
            .filter(|p| unit_type(data, p).starts_with("Anti-tank"))
            .all(|p| 100 * p.toe >= 67 * self.toe_ceiling(data, p))
    }

    /// Whether every anti-tank regiment assigned to a parent of `piece`,
    /// however far up, is at its maximum TOE (19.96).
    fn parents_guns_full(&self, data: &Data, piece: &Piece) -> bool {
        let mut up = piece.parent.clone();
        for _ in 0..16 {
            let Some(head) = up else {
                return true;
            };
            let short = self.pieces.values().any(|q| {
                q.parent.as_ref() == Some(&head)
                    && q.location != Location::Eliminated
                    && q.equivalent == Some(Equivalent::Battalion)
                    && unit_type(data, q).starts_with("Anti-tank")
                    && q.toe < self.toe_ceiling(data, q)
            });
            if short {
                return false;
            }
            up = match self.pieces.get(&PieceId::from(&head)) {
                Some(p) => p.parent.clone(),
                None => data.oa.unit(&head).and_then(|u| u.parent.clone()),
            };
        }
        true
    }

    /// The anti-tank points `piece` may take now under 19.8 or 19.9, or
    /// the case that refuses them.
    pub(crate) fn gun_room(&self, data: &Data, piece: &Piece) -> Result<GunRoom, Illegal> {
        let id = &piece.id;
        let bad = |case: &'static str, why: &str| Err(Illegal::new(case, format!("{id} {why}")));
        let held = self.augmented(piece);
        let points: u32 = held.values().sum();
        if piece.kind == PieceKind::Hq {
            if piece.side != Side::Axis || !self.infantry_headquarters(data, id) {
                return bad("19.81", "is not an Axis brigade-level HQ of an infantry kind");
            }
            if self.clock.game_turn < AUGMENT_FROM {
                return bad("19.8", "forms an anti-tank battery from Game-Turn 75");
            }
            if !self.axis_guns_at_strength(data) {
                return bad(
                    "19.82",
                    "takes no guns: an Axis anti-tank unit is below 67 % of its maximum TOE",
                );
            }
            if points >= HQ_POINTS {
                return bad("19.81", "holds six anti-tank points already");
            }
            return Ok(GunRoom {
                least: if points == 0 { HQ_FIRST } else { 1 },
                most: HQ_POINTS - points,
                weapon: held.into_keys().next(),
            });
        }
        let row = piece
            .nation
            .zip(piece.id_code.as_deref())
            .and_then(|(n, code)| data.chars.row(n, code));
        let value = |r: Option<&cna_data::characteristics::Rating>| r.and_then(|r| r.value);
        let rated = row.is_some_and(|r| {
            r.unit_type.starts_with("Infantry")
                && value(r.cpa.as_ref()) == Some(10)
                && matches!(value(r.close_assault_offence.as_ref()), Some(1 | 2))
                && value(r.close_assault_defence.as_ref()) == Some(2)
        });
        if piece.side != Side::Cw
            || piece.equivalent != Some(Equivalent::Battalion)
            || piece.toe == 0
            || !rated
        {
            return bad(
                "19.92",
                "is not a Commonwealth infantry battalion of CPA 10 rated 1/2 or 2/2",
            );
        }
        if self.clock.game_turn < AUGMENT_FROM {
            return bad("19.91", "takes anti-tank guns from Game-Turn 75");
        }
        if !self.parents_guns_full(data, piece) {
            return bad(
                "19.96",
                "takes no guns: an anti-tank regiment of its parents is below its maximum TOE",
            );
        }
        let motorised = row
            .and_then(|r| r.cpa.as_ref())
            .is_some_and(|c| c.mark == Some(Mark::Motorisable));
        let most = if motorised { 2 } else { 1 };
        if points >= most {
            return bad("19.94", "holds all the anti-tank points it may");
        }
        Ok(GunRoom {
            least: 1,
            most: most - points,
            weapon: None,
        })
    }

    /// Every unit on a hex that may take anti-tank guns now, for the
    /// replacement ledger's offers.
    pub fn gun_rooms(&self, data: &Data) -> BTreeMap<PieceId, GunRoom> {
        if self.clock.phase != crate::clock::Phase::Organisation {
            return BTreeMap::new();
        }
        self.pieces
            .values()
            .filter(|p| p.hex().is_some())
            .filter_map(|p| Some((p.id.clone(), self.gun_room(data, p).ok()?)))
            .collect()
    }

    /// Whether `points` of `weapon` may join `piece` under 19.8 or 19.9.
    pub(crate) fn check_guns(
        &self,
        data: &Data,
        piece: &Piece,
        weapon: &str,
        points: u32,
    ) -> Result<(), Illegal> {
        let case = if piece.kind == PieceKind::Hq {
            "19.86"
        } else {
            "19.93"
        };
        let gun = piece
            .nation
            .and_then(|n| data.weapons.resolve(n, weapon))
            .is_some_and(|r| r.class == WeaponClass::AntiTank);
        if !gun {
            return Err(Illegal::new(
                case,
                format!("{weapon} is not an anti-tank gun of {}'s own", piece.id),
            ));
        }
        let room = self.gun_room(data, piece)?;
        if room.weapon.as_deref().is_some_and(|w| w != weapon) {
            return Err(Illegal::new(
                "19.86",
                format!("{} holds another type of anti-tank gun", piece.id),
            ));
        }
        if points < room.least || points > room.most {
            return Err(Illegal::new(
                if piece.kind == PieceKind::Hq {
                    "19.83"
                } else {
                    "19.94"
                },
                format!(
                    "{} takes {} to {} anti-tank points now, not {points}",
                    piece.id, room.least, room.most
                ),
            ));
        }
        Ok(())
    }

    /// Notes that `points` of `weapon` joined the `guns` that `piece`
    /// held beyond its own.
    pub(crate) fn note_guns(
        &mut self,
        data: &Data,
        id: &PieceId,
        weapon: &str,
        points: u32,
        mut guns: BTreeMap<String, u32>,
    ) {
        let p = &self.pieces[id];
        let cpa = p
            .nation
            .and_then(|n| data.weapons.resolve(n, weapon))
            .and_then(|r| r.cpa.as_ref())
            .and_then(|c| c.value);
        *guns.entry(weapon.to_string()).or_default() += points;
        let u = self.theatre.upgrades.entry(id.clone()).or_default();
        u.guns = guns;
        u.gun_cpa = cpa;
    }
}

#[cfg(test)]
impl GameState {
    /// Guns joining a unit, 19.82's and 19.96's strength aside.
    pub(crate) fn absorb_for_test(&mut self, data: &Data, id: &str, weapon: &str, points: u32) {
        let id = crate::movement::test_support::pid(id);
        let side = self.pieces[&id].side;
        self.fill_guns(data);
        self.absorb_guns(data, side, &id, weapon, points).unwrap();
    }

    /// Every anti-tank unit at its maximum TOE.
    pub(crate) fn fill_guns(&mut self, data: &Data) {
        let ids: Vec<PieceId> = self.pieces.keys().cloned().collect();
        for id in ids {
            let p = &self.pieces[&id];
            if unit_type(data, p).starts_with("Anti-tank") {
                let max = self.toe_ceiling(data, p);
                self.pieces.get_mut(&id).unwrap().toe = max;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::clock::Phase;
    use crate::movement::test_support::pid;
    use crate::state::test_support::set_up;

    fn organising(slug: &str, side: Side) -> (Data, GameState) {
        let data = Data::load(slug).unwrap();
        let mut s = set_up(&data, 3);
        s.player_a = Some(side);
        s.clock.phase = Phase::Organisation;
        s.clock.half = None;
        s.clock.segment = None;
        (data, s)
    }

    const HQ: &str = "unit:de:155-schutzen-regt-hq";

    #[test]
    fn an_axis_infantry_hq_takes_three_to_six_points_of_one_gun_19_8() {
        let (data, mut s) = organising("operation-crusader", Side::Axis);
        let id = pid(HQ);
        s.fill_guns(&data);
        s.clock.game_turn = 74;
        let before = s.to_json().unwrap();
        let err = s.absorb_guns(&data, Side::Axis, &id, "5cm", 3).unwrap_err();
        assert_eq!(err.case, "19.8");
        assert_eq!(before, s.to_json().unwrap());
        s.clock.game_turn = 75;
        let err = s
            .absorb_guns(&data, Side::Axis, &id, "5cm", 2)
            .unwrap_err();
        assert_eq!(err.case, "19.83");
        let cp = s.pieces[&id].cp_spent;
        s.absorb_guns(&data, Side::Axis, &id, "5cm", 4).unwrap();
        let p = &s.pieces[&id];
        assert_eq!((p.toe, s.augmented_points(p)), (4, 4));
        assert_eq!(p.cp_spent, cp + cna_data::cp::Cp::whole(2));
        assert_eq!(s.gun_cpa(p), Some(15), "19.85");
        let err = s
            .absorb_guns(&data, Side::Axis, &id, "3.7cm", 1)
            .unwrap_err();
        assert_eq!(err.case, "19.86");
        let err = s
            .absorb_guns(&data, Side::Axis, &id, "5cm", 3)
            .unwrap_err();
        assert_eq!(err.case, "19.83");
        s.absorb_guns(&data, Side::Axis, &id, "5cm", 2).unwrap();
        let err = s
            .absorb_guns(&data, Side::Axis, &id, "5cm", 1)
            .unwrap_err();
        assert_eq!(err.case, "19.81");
        // All lost, the HQ stays and may begin again with another gun.
        s.take_loss(&id, 6, &mut Vec::new());
        assert_eq!(s.gun_cpa(&s.pieces[&id]), None);
        assert_eq!(s.gun_room(&data, &s.pieces[&id]).unwrap().weapon, None);
    }

    #[test]
    fn no_hq_takes_guns_while_an_axis_anti_tank_unit_is_short_19_82() {
        let (data, mut s) = organising("operation-crusader", Side::Axis);
        s.clock.game_turn = 75;
        s.fill_guns(&data);
        let gun = s
            .pieces
            .values()
            .find(|p| {
                p.side == Side::Axis
                    && p.hex().is_some()
                    && unit_type(&data, p).starts_with("Anti-tank")
            })
            .unwrap()
            .id
            .clone();
        s.pieces.get_mut(&gun).unwrap().toe = 1;
        let err = s.gun_room(&data, &s.pieces[&pid(HQ)]).unwrap_err();
        assert_eq!(err.case, "19.82");
    }

    #[test]
    fn a_marder_moves_at_25_4_49_as_corrected() {
        let data = Data::load("operation-crusader").unwrap();
        let cpa = |name| data.weapons.resolve(cna_data::oa::Nation::De, name).unwrap().cpa.as_ref().and_then(|c| c.value);
        assert_eq!(cpa("Marder III (SP)"), Some(25));
        assert_eq!(cpa("7.62cm Pak(R)"), Some(15));
    }

    #[test]
    fn a_tank_regiment_hq_and_a_division_hq_take_no_guns_19_81() {
        let (data, mut s) = organising("operation-crusader", Side::Axis);
        s.clock.game_turn = 75;
        s.fill_guns(&data);
        for id in ["unit:de:5-pz-regt-hq", "unit:de:90-le-div-hq"] {
            let err = s.gun_room(&data, &s.pieces[&pid(id)]).unwrap_err();
            assert_eq!(err.case, "19.81", "{id}");
        }
    }

    #[test]
    fn commonwealth_infantry_takes_one_or_two_points_from_turn_75_19_9() {
        let (data, mut s) = organising("the-last-chance", Side::Cw);
        s.fill_guns(&data);
        let mut seen = std::collections::BTreeSet::new();
        let ids: Vec<PieceId> = s.pieces.keys().cloned().collect();
        for id in ids {
            let p = &s.pieces[&id];
            if p.side != Side::Cw || p.hex().is_none() {
                continue;
            }
            let Ok(room) = s.gun_room(&data, p) else {
                continue;
            };
            let code = p.id_code.clone().unwrap();
            assert!(["k", "l", "m", "n", "p", "r", "s"].contains(&code.as_str()));
            assert_eq!(room.most, if ["l", "n"].contains(&code.as_str()) { 2 } else { 1 });
            let shell = s.is_shell(&data, &id);
            let (cpa, toe) = (s.cpa(p), p.toe);
            s.absorb_guns(&data, Side::Cw, &id, "2-pounder", room.most)
                .unwrap();
            let p = &s.pieces[&id];
            assert_eq!(p.toe, toe + room.most);
            assert_eq!(s.cpa(p), cpa, "19.97");
            assert_eq!(s.is_shell(&data, &id), shell, "19.98");
            assert_eq!(s.gun_room(&data, p).unwrap_err().case, "19.94");
            seen.insert(room.most);
        }
        assert_eq!(seen.len(), 2);
        s.clock.game_turn = 74;
        let bn = s
            .pieces
            .values()
            .find(|p| p.id_code.as_deref() == Some("k") && p.side == Side::Cw && p.toe > 0)
            .unwrap();
        assert_eq!(s.gun_room(&data, bn).unwrap_err().case, "19.91");
    }
}
