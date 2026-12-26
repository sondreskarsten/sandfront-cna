//! `Order::UpgradeAtStart`: the changes of guns and vehicles that The Last
//! Chance and The Long Retreat allow during set-up without replacement
//! points (63.31 for the Commonwealth, 63.48 for the Axis). The artillery
//! of 63.31 is every unit with such guns, since the set-up gives
//! 18-pounders to anti-tank regiments only.

use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::{Location, Piece, PieceId, PieceKind};
use crate::state::{GameState, Pending};
use cna_data::characteristics::Equivalent;
use cna_data::oa::{Nation, ReconVehicle, ToeEntry, Unit, UnitId};
use cna_data::scenario::Side;
use serde::Serialize;
use std::collections::BTreeMap;

const SCENARIOS: [&str; 2] = ["the-last-chance", "the-long-retreat"];
const CW_RECCE: [&str; 11] = ["hh", "jj", "kk", "ll", "mm", "nn", "pp", "qq", "rr", "ss", "tt"];
const TWO_POUNDER: &str = "weapon:cw:2-pounder";
const SIX_POUNDER: &str = "weapon:cw:6-pounder";
const OLD_FIELD: [&str; 2] = ["weapon:cw:18-pounder-gun", "weapon:cw:18-25-pounder-gun"];
const FIELD: &str = "weapon:cw:25-pounder-gun";
const HEAVY_AA: &str = "weapon:it:heavy-75-46-mod-34";
const HEAVY_90: &str = "weapon:it:heavy-90-53";
const HOWITZER: &str = "weapon:it:75-18-gun-howitzer";
const GUN_27: &str = "weapon:it:75-27-gun";
const SEMOVENTE: &str = "weapon:it:75-18-gun";
const ITALIAN_AT: &str = "weapon:it:47-32-mod-37";
const PAK_28: &str = "weapon:de:2-8cm-s-pz-b-41-or-28-20-pak";
const PAK_37: &str = "weapon:de:3-7cm-pak-35-36";
const PAK_50: &str = "weapon:de:5cm-pak-38";
const PAK_76: &str = "weapon:de:7-62cm-pak-r";
const MARDER: &str = "weapon:de:marder-iii-sp";
/// Units given fixed guns: the unit, and each gun with its points.
const FIXED: [(&str, &[(&str, u32)]); 6] = [
    ("unit:de:605-sp-pzjg-bn", &[(MARDER, 6)]),
    ("unit:de:iii-220-arty-bn", &[("weapon:de:15cm-k18-gun", 3), ("weapon:de:15cm-sfh18-medium-field-howitzer", 3)]),
    ("unit:de:iv-220-arty-bn", &[("weapon:de:15cm-k18-gun", 3), ("weapon:de:15cm-sfh18-medium-field-howitzer", 3)]),
    ("unit:de:149-coastal-arty-bn", &[("weapon:de:15cm-sig33-medium-infantry-gun", 3)]),
    ("unit:de:526-coastal-arty-bn", &[("weapon:de:17cm-k18-gun", 3)]),
    ("unit:de:533-coastal-arty-bn", &[("weapon:de:21cm-mrs18-howitzer", 3)]),
];
const HEAVY_AA_DIVISIONS: [&str; 4] = ["pistoia", "pavia", "bologna", "brescia"];

/// The kinds of change with a limit on the units that make them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, serde::Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Limited {
    AntiTankUnits,
    HeavyAntiAir,
    ItalianHeadquarters,
    GermanHeadquarters,
}

/// The guns a unit starts with after its change.
struct Change {
    limit: Option<(Limited, u32)>,
    kind: Kind,
}

enum Kind {
    /// The whole list of its guns.
    Guns(Vec<(String, u32)>),
    /// Its strength printed anew, guns and all.
    Fixed(Vec<(String, u32)>),
    /// Guns beyond its own points (19.8, 19.9).
    Extra(&'static str, u32),
    Recce,
}

/// A change a unit may make now, in words for the player.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct StartUpgrade {
    pub piece: PieceId,
    pub text: String,
}

impl GameState {
    fn case_of(side: Side) -> &'static str {
        if side == Side::Cw { "63.31" } else { "63.48" }
    }

    /// The changes `side` may make while it sets up.
    pub fn start_upgrades(&self, data: &Data, side: Side) -> Vec<StartUpgrade> {
        if self.pending != Some(Pending::SetUp { side }) || !SCENARIOS.contains(&data.slug()) {
            return Vec::new();
        }
        self.pieces
            .values()
            .filter(|p| p.side == side)
            .filter_map(|p| {
                let change = self.start_change(data, p)?;
                let name = |id: &str| data.weapons.row(id).map_or(id.to_owned(), |r| r.weapon.clone());
                let text = match &change.kind {
                    Kind::Guns(guns) | Kind::Fixed(guns) => guns.iter().map(|(id, n)| format!("{n} {}", name(id))).collect::<Vec<_>>().join(", "),
                    Kind::Extra(id, n) => format!("+{n} {}", name(id)),
                    Kind::Recce => "upgraded reconnaissance vehicles".to_owned(),
                };
                Some(StartUpgrade { piece: p.id.clone(), text })
            })
            .collect()
    }

    /// `Order::UpgradeAtStart`.
    pub(crate) fn upgrade_at_start(&mut self, data: &Data, player: Side, id: &PieceId) -> Result<Vec<Event>, Illegal> {
        let bad = |why: String| Illegal::new(Self::case_of(player), why);
        if self.pending != Some(Pending::SetUp { side: player }) || !SCENARIOS.contains(&data.slug()) {
            return Err(bad("units change their guns during set-up at El Alamein only".to_owned()));
        }
        let change = self
            .pieces
            .get(id)
            .filter(|p| p.side == player)
            .and_then(|p| self.start_change(data, p))
            .ok_or_else(|| bad(format!("{id} has no change to make")))?;
        let before = self.augmented(&self.pieces[id]);
        let entry = |weapon: &str, points: u32| ToeEntry { weapon: self.start_name(data, &self.pieces[id], weapon), points };
        let fixed = matches!(change.kind, Kind::Fixed(_));
        match change.kind {
            Kind::Guns(guns) | Kind::Fixed(guns) => {
                let list: Vec<ToeEntry> = guns.iter().map(|(w, n)| entry(w, *n)).collect();
                let p = self.pieces.get_mut(id).expect("checked");
                let listed: u32 = p.weapons.iter().map(|w| w.points).sum();
                let other = if fixed { 0 } else { p.toe.saturating_sub(listed) };
                p.toe = other + list.iter().map(|w| w.points).sum::<u32>();
                p.weapons = list;
            }
            Kind::Extra(weapon, points) => {
                let guns = entry(weapon, points);
                let name = guns.weapon.clone();
                let p = self.pieces.get_mut(id).expect("checked");
                p.toe += points;
                p.weapons.push(guns);
                self.note_guns(data, id, &name, points, before);
            }
            Kind::Recce => {
                let room = self.toe_ceiling(data, &self.pieces[id]).saturating_sub(self.pieces[id].toe);
                let p = self.pieces.get_mut(id).expect("checked");
                p.toe += room.min(1);
                self.theatre.upgrades.entry(id.clone()).or_default().recce = p.toe;
            }
        }
        self.sheet_notes.started.insert(id.clone(), change.limit.map(|(kind, _)| kind));
        Ok(vec![Event::UpgradedAtStart { piece: id.clone() }])
    }

    /// The name a piece gives a weapon, or the chart's.
    fn start_name(&self, data: &Data, p: &Piece, id: &str) -> String {
        let own = p.weapons.iter().find(|w| Self::start_id(data, p, w) == Some(id)).map(|w| w.weapon.clone());
        own.or_else(|| data.weapons.row(id).map(|r| r.weapon.clone())).unwrap_or_else(|| id.to_owned())
    }

    fn start_id<'d>(data: &'d Data, p: &Piece, w: &ToeEntry) -> Option<&'d str> {
        data.weapons.resolve(p.nation?, &w.weapon).map(|r| r.id.as_str())
    }

    fn start_change(&self, data: &Data, p: &Piece) -> Option<Change> {
        if p.location == Location::Eliminated || p.toe == 0 && p.kind == PieceKind::Combat || self.sheet_notes.started.contains_key(&p.id) {
            return None;
        }
        let change = match (p.kind, p.side) {
            (PieceKind::Hq, Side::Axis) => self.headquarters_change(data, p),
            (PieceKind::Combat, _) if crate::sheet_notes::recce_vehicle(data, p).is_some() => self.recce_change(data, p),
            (PieceKind::Combat, Side::Cw) => self.commonwealth_change(data, p),
            (PieceKind::Combat, Side::Axis) => self.axis_change(data, p),
            _ => None,
        }?;
        let used = |kind: Limited| self.sheet_notes.started.values().filter(|k| **k == Some(kind)).count() as u32;
        change.limit.is_none_or(|(kind, most)| used(kind) < most).then_some(change)
    }

    /// Its guns by the chart's row, with `swap` in place of `from`.
    fn swapped(&self, data: &Data, p: &Piece, pairs: &[(&str, &str)]) -> Option<Vec<(String, u32)>> {
        let mut out: BTreeMap<String, u32> = BTreeMap::new();
        let mut any = false;
        for w in &p.weapons {
            let id = Self::start_id(data, p, w)?;
            let to = pairs.iter().find(|(from, _)| *from == id).map(|(_, to)| *to);
            any |= to.is_some() && w.points > 0;
            *out.entry(to.unwrap_or(id).to_owned()).or_default() += w.points;
        }
        any.then(|| out.into_iter().collect())
    }

    fn commonwealth_change(&self, data: &Data, p: &Piece) -> Option<Change> {
        let row = data.chars.row(Nation::Cw, p.id_code.as_deref()?)?;
        if row.unit_type.starts_with("Infantry") && p.equivalent == Some(Equivalent::Battalion) {
            let motorized = p.cpa.as_ref()?.value? > 10;
            return Some(Change { limit: None, kind: Kind::Extra(SIX_POUNDER, if motorized { 2 } else { 1 }) });
        }
        let anti_tank = |q: &Piece| {
            q.side == Side::Cw
                && q.kind == PieceKind::Combat
                && q.location != Location::Eliminated
                && q.id_code.as_deref().and_then(|c| data.chars.row(Nation::Cw, c)).is_some_and(|r| r.unit_type.starts_with("Anti-tank"))
        };
        if anti_tank(p) && let Some(guns) = self.swapped(data, p, &[(TWO_POUNDER, SIX_POUNDER)]) {
            let units = self.pieces.values().filter(|q| anti_tank(q)).count() as u32;
            return Some(Change { limit: Some((Limited::AntiTankUnits, (units * 2).div_ceil(5))), kind: Kind::Guns(guns) });
        }
        let guns = self.swapped(data, p, &OLD_FIELD.map(|old| (old, FIELD)))?;
        Some(Change { limit: None, kind: Kind::Guns(guns) })
    }

    fn axis_change(&self, data: &Data, p: &Piece) -> Option<Change> {
        let plain = |guns: Vec<(String, u32)>| Some(Change { limit: None, kind: Kind::Guns(guns) });
        if let Some((_, guns)) = FIXED.iter().find(|(id, _)| *id == p.id.as_str()) {
            let guns = guns.iter().map(|(id, n)| ((*id).to_owned(), *n)).collect();
            return Some(Change { limit: None, kind: Kind::Fixed(guns) });
        }
        let division = self.division_of(data, p)?;
        let name = division.name.to_lowercase();
        if p.nation == Some(Nation::De) {
            let panzer = ["15th panzer", "21st panzer"].iter().any(|n| name.contains(n)) || division.id.as_str() == "unit:de:21-pz-div-hq";
            if !panzer && !name.contains("90th light") {
                return None;
            }
            let mut pairs = vec![(PAK_50, PAK_76)];
            if panzer {
                pairs.push((PAK_37, PAK_50));
            }
            return plain(self.swapped(data, p, &pairs)?);
        }
        if name.contains("littorio") || name.contains("ariete") {
            let own = p.weapons.iter().any(|w| Self::start_id(data, p, w) == Some(SEMOVENTE));
            if own {
                return Some(Change { limit: None, kind: Kind::Fixed(vec![(SEMOVENTE.to_owned(), 4)]) });
            }
        }
        let limit = Some((Limited::HeavyAntiAir, 2));
        let used = self.sheet_notes.started.values().filter(|k| **k == Some(Limited::HeavyAntiAir)).count();
        if used < 2 && HEAVY_AA_DIVISIONS.iter().any(|d| name.contains(d)) {
            if let Some(mut guns) = self.swapped(data, p, &[(HEAVY_AA, HEAVY_90), (HOWITZER, GUN_27)])
                && let Some(heavy) = guns.iter_mut().find(|(id, _)| id == HEAVY_90)
            {
                heavy.1 = 2;
                return Some(Change { limit, kind: Kind::Guns(guns) });
            }
        }
        plain(self.swapped(data, p, &[(HOWITZER, GUN_27)])?)
    }

    /// Ad hoc anti-tank batteries of brigade headquarters.
    fn headquarters_change(&self, data: &Data, p: &Piece) -> Option<Change> {
        if !self.infantry_headquarters(data, &p.id) || self.augmented_points(p) > 0 {
            return None;
        }
        Some(match p.nation? {
            Nation::It => Change { limit: Some((Limited::ItalianHeadquarters, 4)), kind: Kind::Extra(ITALIAN_AT, 4) },
            _ => Change { limit: Some((Limited::GermanHeadquarters, 2)), kind: Kind::Extra(PAK_28, 4) },
        })
    }

    /// The upgrade by replacement points of 20.55, here free: every point
    /// of an armoured car unit, or of an Axis reconnaissance unit.
    fn recce_change(&self, data: &Data, p: &Piece) -> Option<Change> {
        self.recce_upgradable(data, p).then_some(Change { limit: None, kind: Kind::Recce })
    }

    pub(crate) fn recce_upgradable(&self, data: &Data, p: &Piece) -> bool {
        let (Some(code), Some(nation)) = (p.id_code.as_deref(), p.nation) else { return false };
        let eligible = match nation {
            Nation::Cw => {
                crate::sheet_notes::recce_vehicle(data, p) == Some(ReconVehicle::ArmouredCar)
                    && CW_RECCE.contains(&code)
                    && !self.heads(data, p).iter().any(|u| u.attachment_parent.iter().any(|k| k == "infantry-division"))
            }
            Nation::De => code == "ff",
            Nation::It => code == "ww",
        };
        let armed = data.chars.row(nation, code).and_then(|r| r.anti_armour.as_ref()?.value).unwrap_or(0) > 0;
        let done = self.theatre.upgrades.get(&p.id).is_some_and(|u| u.recce > 0);
        eligible && !armed && !done
    }

    /// The sheets of the formations above a unit, the nearest first.
    fn heads<'d>(&self, data: &'d Data, p: &Piece) -> Vec<&'d Unit> {
        let mut out = Vec::new();
        let mut up: Option<UnitId> = p.parent.clone();
        while let Some(sheet) = up.as_ref().and_then(|u| data.oa.unit(u)).filter(|_| out.len() < 16) {
            out.push(sheet);
            up = match self.pieces.get(&PieceId::from(&sheet.id)) {
                Some(q) => q.parent.clone(),
                None => sheet.parent.clone(),
            };
        }
        out
    }

    fn division_of<'d>(&self, data: &'d Data, p: &Piece) -> Option<&'d Unit> {
        self.heads(data, p).into_iter().find(|u| u.name.contains("Div"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at_alamein(side: Side) -> (Data, GameState) {
        let data = Data::load("the-last-chance").unwrap();
        let mut state = GameState::new(&data, 7).unwrap();
        state.pending = Some(Pending::SetUp { side });
        (data, state)
    }

    fn pid(id: &str) -> PieceId {
        PieceId::from(id.to_owned())
    }

    fn guns(p: &Piece) -> Vec<(&str, u32)> {
        p.weapons.iter().map(|w| (w.weapon.as_str(), w.points)).collect()
    }

    #[test]
    fn two_fifths_of_the_anti_tank_units_take_six_pounders_63_31() {
        let (data, mut state) = at_alamein(Side::Cw);
        let offered = |s: &GameState| -> Vec<PieceId> {
            s.start_upgrades(&data, Side::Cw).into_iter().filter(|u| s.pieces[&u.piece].weapons.iter().any(|w| w.weapon.starts_with("2-pounder"))).map(|u| u.piece).collect()
        };
        let mut done = 0;
        while let Some(id) = offered(&state).first().cloned() {
            let toe = state.pieces[&id].toe;
            state.upgrade_at_start(&data, Side::Cw, &id).unwrap();
            assert_eq!(state.pieces[&id].toe, toe, "{id}");
            assert!(state.upgrade_at_start(&data, Side::Cw, &id).is_err(), "{id} changes once");
            done += 1;
        }
        let units = state.pieces.values().filter(|p| p.side == Side::Cw && p.location != Location::Eliminated && p.id_code.as_deref().and_then(|c| data.chars.row(Nation::Cw, c)).is_some_and(|r| r.unit_type.starts_with("Anti-tank"))).count();
        assert_eq!(done, (units * 2).div_ceil(5));
    }

    #[test]
    fn a_battalion_starts_with_one_or_two_six_pounders_63_31() {
        let (data, mut state) = at_alamein(Side::Cw);
        let id = pid("unit:cw:1-6-qns");
        let toe = state.pieces[&id].toe;
        state.upgrade_at_start(&data, Side::Cw, &id).unwrap();
        assert_eq!((state.pieces[&id].toe, guns(&state.pieces[&id])), (toe + 1, vec![("6-pounder", 1)]));
    }

    #[test]
    fn fixed_guns_and_two_italian_divisions_63_48() {
        let (data, mut state) = at_alamein(Side::Axis);
        for (unit, toe, first) in [
            ("unit:de:605-sp-pzjg-bn", 6, "Marder III (SP)"),
            ("unit:de:533-coastal-arty-bn", 3, "21cm (mrs18) Howitzer"),
            ("unit:de:iii-220-arty-bn", 6, "15cm(K18) Gun"),
            ("unit:it:dlvi-articelere-bn", 4, "75/18 SP Gun"),
        ] {
            state.upgrade_at_start(&data, Side::Axis, &pid(unit)).unwrap();
            let p = &state.pieces[&pid(unit)];
            assert_eq!((p.toe, p.weapons[0].weapon.as_str()), (toe, first), "{unit}");
        }
        let heavy = |s: &GameState| s.start_upgrades(&data, Side::Axis).iter().filter(|u| u.text.contains("90/53")).count();
        assert_eq!(heavy(&state), 4);
        for left in ["unit:it:10th-artillery-regt", "unit:it:26th-artillery-regt"] {
            state.upgrade_at_start(&data, Side::Axis, &pid(left)).unwrap();
        }
        assert_eq!(heavy(&state), 0);
    }

    #[test]
    fn four_italian_and_two_german_headquarters_get_batteries_63_48() {
        let (data, mut state) = at_alamein(Side::Axis);
        for (nation, most) in [(Nation::It, 4), (Nation::De, 2)] {
            let next = |s: &GameState| {
                s.start_upgrades(&data, Side::Axis).into_iter().map(|u| u.piece).find(|id| s.pieces[id].kind == PieceKind::Hq && s.pieces[id].nation == Some(nation))
            };
            let mut done = 0;
            while let Some(id) = next(&state) {
                let toe = state.pieces[&id].toe;
                state.upgrade_at_start(&data, Side::Axis, &id).unwrap();
                assert_eq!(state.pieces[&id].toe, toe + 4);
                done += 1;
            }
            assert_eq!(done, most);
        }
    }

    #[test]
    fn no_other_time_and_no_other_scenario_63_31() {
        let (data, mut state) = at_alamein(Side::Cw);
        assert!(state.upgrade_at_start(&data, Side::Axis, &pid("unit:de:605-sp-pzjg-bn")).is_err());
        state.pending = None;
        assert!(state.start_upgrades(&data, Side::Cw).is_empty());
        let data = Data::load("operation-crusader").unwrap();
        let mut state = GameState::new(&data, 7).unwrap();
        state.pending = Some(Pending::SetUp { side: Side::Cw });
        assert!(state.start_upgrades(&data, Side::Cw).is_empty());
    }
}
