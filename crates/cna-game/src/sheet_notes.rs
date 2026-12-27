//! Notes printed under the unit sheets that no numbered case repeats: the
//! garrison headquarters of Mersa Matruh that becomes Selby Force, the
//! limits of single headquarters, the Central India Horse before its
//! training, the coastal guns of Tobruk, Bardia and Derna, and the refits
//! in Cairo.

use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::piece::{Location, Piece, PieceId, PieceKind};
use crate::state::GameState;
use cna_data::characteristics::Equivalent;
use cna_data::map::HexId;
use cna_data::oa::{Echelon, Nation, ReconVehicle, ToeEntry, Unit, UnitId};
use cna_data::organisation::Row;
use cna_data::scenario::Side;
use cna_data::weapons::WeaponClass;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

pub(crate) const MATRUH: &str = "unit:cw:selby-force-the-matruh-garrison";
const HORSE: &str = "unit:cw:1-cih";
const TRAINING_BRIGADE: &str = "unit:cw:1-armd-bde-hq";
const FREE_FRENCH: &str = "unit:cw:1-freefr-hq";
const GUARDS: [&str; 2] = ["unit:cw:22-gds", "unit:cw:200-gds"];
/// The brigade groups of the 10th Indian Division and their artillery.
const INDIAN_GUNS: [(&str, &str); 3] = [
    ("unit:cw:20-in-hq", "unit:cw:97-fld"),
    ("unit:cw:21-in-hq", "unit:cw:157-fld"),
    ("unit:cw:25-in-hq", "unit:cw:164-fld"),
];
const SCHUTZEN: &str = "unit:de:15-schutzen-bde-hq";
const ARKO: &str = "unit:de:arko-104-hq";
const AFRIKA: [&str; 2] = ["unit:de:1-afr-arty-regt-hq", "unit:de:2-afr-arty-regt-hq"];
const LEGIONS: [(&str, u32); 2] = [("unit:it:7th-ccnn-legion-hq", 2), ("unit:it:9th-ccnn-legion-hq", 1)];
const TOBRUK_FLAK: &str = "unit:it:tobruk-light-aa-bn";
const COASTAL_FLAK: u32 = 8;
const LAND_GUNS: [(&str, u32); 3] = [
    ("unit:it:2nd-tobruk-cd-arty-group", 4),
    ("unit:it:4th-tobruk-cd-arty-group", 2),
    ("unit:it:5th-tobruk-cd-arty-group", 2),
];
/// Reconnaissance upgrades begin in July 1941 (20.55).
const UPGRADES_FROM: u8 = 39;
const DEACONS: &str = "unit:cw:102-nh";
const BISHOP: &str = "SP 25-pounder Gun";
const DEACON: &str = "SP 6-pounder";
const REFITTED_RHA: [&str; 2] = ["unit:cw:11-rha", "unit:cw:11-rha-1-armd-div"];

/// A refit under way in Cairo: when it began, and the 25-pounders the
/// regiment then had.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Refit {
    pub since: u32,
    #[serde(default)]
    pub guns: u32,
}

/// What the sheets' notes keep of a game.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct SheetNotes {
    /// Garrisons close-assaulted before they became something else.
    #[serde(skip_serializing_if = "BTreeSet::is_empty")]
    pub assaulted: BTreeSet<PieceId>,
    /// Legions detached from the division they arrived with.
    #[serde(skip_serializing_if = "BTreeSet::is_empty")]
    pub parted: BTreeSet<PieceId>,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub refits: BTreeMap<PieceId, Refit>,
    /// Units changed before play at El Alamein, by the limit that counts
    /// them.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub started: BTreeMap<PieceId, Option<crate::start_upgrades::Limited>>,
    /// The one regiment with Bishops was refitted.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub bishops: bool,
}

impl SheetNotes {
    pub(crate) fn is_empty(&self) -> bool {
        self == &Self::default()
    }
}

/// A refit a unit may begin or end now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct RefitOption {
    /// Whether it ends the refit; else it begins one.
    pub ends: bool,
    /// The self-propelled gun it is refitted with.
    pub weapon: &'static str,
    /// The most points it takes.
    pub most: u32,
    /// The stage by which trained Deacons must have been in Cairo.
    pub since: u32,
}

const fn stage(turn: u32, stage: u32) -> u32 {
    (turn - 1) * 3 + stage
}

/// The recce vehicles of a unit: none for the Central India Horse until it
/// is trained.
pub fn recce_vehicle(data: &Data, p: &Piece) -> Option<ReconVehicle> {
    let unit = data.oa.unit(&p.id.unit()?)?;
    unit.vehicle.filter(|_| unit.id_code == p.id_code)
}

/// The Central India Horse has no equipment but trucks before its training
/// ends: motorized infantry of code `l`.
pub(crate) fn untrained_horse(data: &Data, p: &mut Piece) {
    let full = p.id.unit().and_then(|u| data.oa.morale(&u));
    if p.id.as_str() == HORSE && p.morale < full {
        horse_as(data, p, "l");
        p.toe = data.chars.row(Nation::Cw, "l").and_then(|r| r.max_toe.as_ref()?.value).map_or(p.toe, |n| n as u32);
    }
}

pub(crate) fn trained_horse(data: &Data, p: &mut Piece) {
    let sheet = p.id.unit().and_then(|u| data.oa.unit(&u)).and_then(|u| u.id_code.clone());
    if let Some(code) = sheet.filter(|c| p.id.as_str() == HORSE && Some(c) != p.id_code.as_ref()) {
        horse_as(data, p, &code);
    }
}

fn horse_as(data: &Data, p: &mut Piece, code: &str) {
    p.id_code = Some(code.to_owned());
    if let Some(row) = data.chars.row(Nation::Cw, code) {
        p.cpa = row.cpa.clone();
        p.equivalent = Some(row.equivalent);
    }
}

/// A legion that leaves the division it arrived with.
pub(crate) fn legion(p: &PieceId) -> Option<PieceId> {
    LEGIONS.iter().any(|(id, _)| *id == p.as_str()).then(|| p.clone())
}

/// The groups of coastal guns, whose artillery points are emplaced.
pub(crate) fn coastal(p: &Piece) -> bool {
    p.nation == Some(Nation::It) && p.id_code.as_deref() == Some("pp")
}

/// The most points a coastal group of Tobruk fires at land targets; at
/// ships it fires them all.
pub(crate) fn land_barrage_limit(p: &Piece) -> Option<u32> {
    LAND_GUNS.iter().find(|(id, _)| *id == p.id.as_str()).map(|(_, n)| *n)
}

/// The battalions of the Ramcke Brigade are infantry as targets of a
/// barrage or of bombs, although they hold guns.
pub(crate) fn infantry_target(p: &Piece) -> bool {
    p.kind == PieceKind::Combat && cna_data::oa::ramcke_battalion(p.id.as_str())
}

impl GameState {
    pub(crate) fn stage_number(&self) -> u32 {
        stage(u32::from(self.clock.game_turn), u32::from(self.clock.stage))
    }

    /// Whether the headquarters at Mersa Matruh is still its garrison: from
    /// the second stage of game-turn 12 it is Selby Force.
    pub(crate) fn matruh_garrison(&self) -> bool {
        self.stage_number() < stage(12, 2)
    }

    /// The turn whose row of chart 19.5 binds a parent.
    pub(crate) fn chart_turn(&self, to: &PieceId) -> u32 {
        let turn = u32::from(self.clock.game_turn);
        match to.as_str() == MATRUH {
            true if self.matruh_garrison() => turn.min(12),
            true => turn.max(13),
            false => turn,
        }
    }

    /// The garrison of Mersa Matruh stays until it is assaulted or becomes
    /// Selby Force.
    pub(crate) fn garrison_held(&self, p: &Piece) -> Result<(), Illegal> {
        if p.id.as_str() == MATRUH && self.matruh_garrison() && !self.sheet_notes.assaulted.contains(&p.id) {
            return Err(Illegal::new(
                "19.0",
                format!("{} does not move before it is assaulted or becomes Selby Force", p.id),
            ));
        }
        Ok(())
    }

    /// The units attached to the garrison are garrison units of its hex too
    /// (9.16).
    pub(crate) fn garrisons_matruh(&self, data: &Data, p: &Piece, hex: &HexId) -> bool {
        (p.id.as_str() == MATRUH || p.attached_to.as_ref().is_some_and(|u| u.as_str() == MATRUH))
            && self.matruh_garrison()
            && data.map.place("mersa-matruh").is_some_and(|m| &m.hex == hex)
    }

    /// Selby Force is disbanded in the organisation phase of the third
    /// stage of game-turn 21.
    pub(crate) fn disband_selby_force(&mut self, events: &mut Vec<Event>) {
        let id = PieceId::from(MATRUH.to_owned());
        if self.stage_number() < stage(21, 3) || !self.pieces.contains_key(&id) {
            return;
        }
        let unit = id.unit();
        let left = self.pieces.values().filter(|q| q.attached_to == unit).map(|q| q.id.clone());
        events.extend(left.map(|piece| Event::Detached { piece, from: id.clone() }));
        self.release_attached(&id);
        self.pieces.remove(&id);
        self.theatre.upgrades.remove(&id);
        self.theatre.motor_cpa.remove(&id);
        self.moved.remove(&id);
        self.split.retain(|piece, parent| piece != &id && parent != &id);
        events.push(Event::BattleGroupDisbanded { piece: id });
    }

    /// Whether the 1st Armoured Brigade is the training unit it came back
    /// from Greece as.
    pub(crate) fn training_brigade(&self, id: &PieceId) -> bool {
        id.as_str() == TRAINING_BRIGADE && (stage(31, 1)..stage(72, 1)).contains(&self.stage_number())
    }

    /// Why the notes of its sheet keep `piece` from `to`, assigned to it or
    /// not.
    pub(crate) fn sheet_refusal(&self, data: &Data, piece: &PieceId, to: &PieceId, assigned: bool) -> Option<String> {
        if self.training_brigade(to) {
            return Some(format!("{to} is a training unit until game-turn 72 and no headquarters"));
        }
        if to.as_str() == FREE_FRENCH && !assigned && self.over_organisation(data, &to.unit()?) {
            return Some(format!("{to} is over its organisation and attaches nothing"));
        }
        if to.as_str() == ARKO {
            let unit = to.unit()?;
            let held = self.pieces.values().filter(|q| q.attached_to.as_ref() == Some(&unit)).count();
            if held >= 5 || !self.artillery_unit(data, &self.pieces[piece]) {
                return Some(format!("{to} holds artillery units only, five at a time"));
            }
        }
        self.schutzen_refusal(data, piece, to)
    }

    /// The 15th Schutzen Brigade has six infantry battalions at most, three
    /// of them directly under it.
    fn schutzen_refusal(&self, data: &Data, piece: &PieceId, to: &PieceId) -> Option<String> {
        let brigade = UnitId::parse(SCHUTZEN).ok()?;
        let mut up = Some(to.clone());
        while up.as_ref().is_some_and(|u| u.as_str() != SCHUTZEN) {
            up = self.pieces.get(&up?).and_then(|p| p.attached_to.as_ref()).map(PieceId::from);
        }
        up?;
        let battalion = |q: &Piece| self.is_infantry(data, q) && q.equivalent == Some(Equivalent::Battalion);
        let new = &self.pieces[piece];
        let under = self.attached_under(&brigade);
        let brought = piece.unit().map_or(0, |u| self.attached_under(&u).into_iter().filter(|q| battalion(q)).count());
        let all = under.iter().filter(|q| battalion(q)).count() + brought + usize::from(battalion(new));
        let direct = under.iter().filter(|q| battalion(q) && q.attached_to.as_ref() == Some(&brigade)).count()
            + usize::from(battalion(new) && to.as_str() == SCHUTZEN);
        ((battalion(new) || brought > 0) && (all > 6 || direct > 3)).then(|| {
            format!("{SCHUTZEN} takes six infantry battalions at most, three of them directly under it")
        })
    }

    /// The infantry battalions that chart 19.5 does not count under `head`:
    /// the 7th Legion takes two more and the 9th one more while it is
    /// attached where it arrived.
    pub(crate) fn legion_battalions(&self, data: &Data, extra: &[&Piece], new: &PieceId, to: &PieceId) -> u32 {
        LEGIONS
            .iter()
            .filter(|(id, _)| {
                let id = PieceId::from((*id).to_owned());
                self.pieces.get(&id).is_some_and(|p| p.attached_to.is_some()) && !self.sheet_notes.parted.contains(&id)
            })
            .map(|(id, most)| {
                let under = |q: &&&Piece| match &q.attached_to {
                    _ if &q.id == new => to.as_str() == *id,
                    Some(on) => on.as_str() == *id,
                    None => false,
                };
                let n = extra
                    .iter()
                    .filter(under)
                    .filter(|q| self.is_infantry(data, q) && q.equivalent == Some(Equivalent::Battalion))
                    .count() as u32;
                n.min(*most)
            })
            .sum()
    }

    fn is_armoured_division(data: &Data, unit: &UnitId) -> bool {
        unit.nation() == Nation::Cw && data.oa.unit(unit).is_some_and(|u| u.organisation.as_deref() == Some("armoured-division"))
    }

    /// The Guards brigades among the holders under an armoured division,
    /// which count there as motor brigade groups; they leave `holders`.
    pub(crate) fn motor_brigades(data: &Data, parent: &UnitId, holders: &mut Vec<&Unit>) -> Vec<Unit> {
        if !Self::is_armoured_division(data, parent) {
            return Vec::new();
        }
        let guards = |u: &&Unit| GUARDS.contains(&u.id.as_str());
        let out = holders.iter().filter(|u| guards(u)).map(|u| {
            let mut motor = (*u).clone();
            motor.fills.push("support-group".to_owned());
            motor
        });
        let out = out.collect();
        holders.retain(|u| !guards(u));
        out
    }

    /// The row of a motor brigade group, which the Guards may follow while
    /// they are attached to an armoured division.
    pub(crate) fn motor_row<'d>(&self, data: &'d Data, parent: &UnitId) -> Option<&'d Row> {
        let on = self.pieces.get(&PieceId::from(parent))?.attached_to.as_ref()?;
        if !GUARDS.contains(&parent.as_str()) || !Self::is_armoured_division(data, on) {
            return None;
        }
        data.organisation.row(Nation::Cw, "support-group", u32::from(self.clock.game_turn))
    }

    /// Whether the Guards may be attached to an armoured division: it has
    /// a free place for a motor brigade group.
    pub(crate) fn joins_as_motor_brigade(&self, data: &Data, piece: &PieceId, to: &PieceId) -> bool {
        let (Some(unit), Some(to)) = (piece.unit(), to.unit()) else {
            return false;
        };
        if !GUARDS.contains(&unit.as_str()) || !Self::is_armoured_division(data, &to) {
            return false;
        }
        let Some(sheet) = data.oa.unit(&unit) else {
            return false;
        };
        let mut holders = self.slot_holders(data, &to);
        let before = self.filled(data, &to, &holders);
        holders.push(sheet);
        self.filled(data, &to, &holders) > before
    }

    /// The artillery of the 10th Indian Division's brigades, which counts
    /// against the three units of the Commonwealth division that has the
    /// brigades.
    pub(crate) fn brigade_guns<'d>(&self, data: &'d Data, parent: &UnitId, holders: &[&Unit]) -> Vec<&'d Unit> {
        let division = data.oa.unit(parent).is_some_and(|u| u.echelon == Some(Echelon::Division));
        if parent.nation() != Nation::Cw || !division {
            return Vec::new();
        }
        INDIAN_GUNS
            .iter()
            .filter(|(brigade, _)| holders.iter().any(|u| u.id.as_str() == *brigade))
            .filter_map(|(brigade, guns)| {
                let sheet = data.oa.unit(&UnitId::parse(guns).ok()?)?;
                let id = PieceId::from(&sheet.id);
                let held = match self.pieces.get(&id).or_else(|| self.withdrawn.get(&id)) {
                    Some(p) => p.location != Location::Eliminated && p.parent.as_ref().is_some_and(|b| b.as_str() == *brigade),
                    None => true,
                };
                held.then_some(sheet)
            })
            .collect()
    }

    /// The artillery units that may be assigned to a German artillery
    /// headquarters without a row of chart 19.3.
    pub(crate) fn artillery_slots(to: &UnitId) -> Option<usize> {
        match to.as_str() {
            ARKO => Some(5),
            id if AFRIKA.contains(&id) => Some(3),
            _ => None,
        }
    }

    /// Whether the coastal group or the anti-aircraft battalion of Tobruk
    /// takes the points: no artillery, one anti-aircraft point a stage.
    pub(crate) fn coastal_refusal(&self, data: &Data, p: &Piece, weapon: &str, points: u32) -> Result<(), Illegal> {
        if !coastal(p) && p.id.as_str() != TOBRUK_FLAK {
            return Ok(());
        }
        let flak = p.nation.and_then(|n| data.weapons.resolve(n, weapon)).is_some_and(|r| r.class == WeaponClass::AntiAir);
        if flak && points == 1 && !self.stage_record.flak_added.contains(&p.id) {
            return Ok(());
        }
        Err(Illegal::new(
            "19.61",
            format!("{} takes one anti-aircraft point in an OpStage and no artillery", p.id),
        ))
    }

    pub(crate) fn note_coastal_point(&mut self, id: &PieceId) {
        if coastal(&self.pieces[id]) || id.as_str() == TOBRUK_FLAK {
            self.stage_record.flak_added.insert(id.clone());
        }
    }

    /// The room for points as `coastal_refusal` leaves it.
    pub(crate) fn coastal_room(&self, p: &Piece, room: u32) -> u32 {
        match coastal(p) || p.id.as_str() == TOBRUK_FLAK {
            true if self.stage_record.flak_added.contains(&p.id) => 0,
            true => room.min(1),
            false => room,
        }
    }

    /// The most points of a coastal group: its emplaced guns and eight
    /// anti-aircraft points.
    pub(crate) fn coastal_ceiling(data: &Data, p: &Piece, sheet: &[ToeEntry]) -> Option<u32> {
        coastal(p).then(|| {
            let flak = |w: &&ToeEntry| data.weapons.resolve(Nation::It, &w.weapon).is_some_and(|r| r.class == WeaponClass::AntiAir);
            sheet.iter().filter(|w| !flak(w)).map(|w| w.points).sum::<u32>() + COASTAL_FLAK
        })
    }

    /// Note 3 of the reinforcement schedule: a unit the schedule brings back
    /// has all its strength points, the missing ones with its main weapon,
    /// and a recce unit has the upgrade of 20.55 if it may have it.
    pub(crate) fn restore(&mut self, data: &Data, p: &mut Piece) {
        if !matches!(p.kind, PieceKind::Combat | PieceKind::Hq) {
            return;
        }
        let short = self.toe_ceiling(data, p).saturating_sub(p.toe);
        let unlisted = p.toe.saturating_sub(p.weapons.iter().map(|w| w.points).sum());
        let sheet = p.id.unit().and_then(|u| data.oa.unit(&u)).map_or(&[][..], |u| &u.toe);
        if p.toe == 0 {
            p.weapons = sheet.to_vec();
        } else if let Some(main) = p.weapons.iter_mut().max_by_key(|w| w.points).filter(|w| w.points >= unlisted) {
            main.points += short;
        }
        p.toe += short;
        if self.clock.game_turn >= UPGRADES_FROM && self.recce_upgradable(data, p) {
            self.theatre.upgrades.entry(p.id.clone()).or_default().recce = p.toe;
        }
    }

    fn in_cairo(data: &Data, p: &Piece) -> bool {
        data.map.place("cairo").zip(p.hex()).is_some_and(|(c, h)| &c.hex == h || c.hexes.contains(h))
    }

    /// Horse artillery assigned to an armoured division.
    fn horse_artillery(&self, data: &Data, p: &Piece) -> bool {
        let sheet = |id: &UnitId| data.oa.unit(id);
        if !p.id.unit().is_some_and(|u| sheet(&u).is_some_and(|s| s.name.contains("Royal Horse Art"))) {
            return false;
        }
        let mut up = p.parent.clone();
        for _ in 0..16 {
            let Some(head) = up else { return false };
            if sheet(&head).is_some_and(|s| s.attachment_parent.iter().any(|k| k.starts_with("armour-division"))) {
                return true;
            }
            up = match self.pieces.get(&PieceId::from(&head)) {
                Some(q) => q.parent.clone(),
                None => sheet(&head).and_then(|s| s.parent.clone()),
            };
        }
        false
    }

    /// The refits that may begin or end now. Those of the 102nd also need
    /// trained Deacons in Cairo, which the production record knows.
    pub fn refit_options(&self, data: &Data) -> BTreeMap<PieceId, RefitOption> {
        if self.clock.phase != crate::clock::Phase::Organisation {
            return BTreeMap::new();
        }
        let now = self.stage_number();
        let of = |p: &Piece, own: bool| -> u32 {
            p.weapons.iter().filter(|w| if own { w.weapon.starts_with("25-pounder") } else { w.weapon != DEACON }).map(|w| w.points).sum()
        };
        let option = |p: &Piece| -> Option<RefitOption> {
            if p.side != Side::Cw || p.kind != PieceKind::Combat || p.toe == 0 || !Self::in_cairo(data, p) {
                return None;
            }
            let deacons = p.id.as_str() == DEACONS;
            if !deacons && (self.sheet_notes.bishops || !self.horse_artillery(data, p)) {
                return None;
            }
            let guns = if deacons { self.anti_tank_points(data, p) } else { of(p, true) };
            let weapon = if deacons { DEACON } else { BISHOP };
            let Some(refit) = self.sheet_notes.refits.get(&p.id) else {
                return (guns > 0).then_some(RefitOption { ends: false, weapon, most: guns, since: now });
            };
            let (length, first) = match (deacons, REFITTED_RHA.contains(&p.id.as_str())) {
                (true, _) => (6, 0),
                (_, true) => (12, stage(92, 3)),
                _ => (12, stage(94, 3)),
            };
            let most = if deacons { guns } else { refit.guns.min(6) };
            (now >= refit.since + length && now >= first && most > 0).then_some(RefitOption { ends: true, weapon, most, since: refit.since })
        };
        self.pieces.values().filter_map(|p| Some((p.id.clone(), option(p)?))).collect()
    }

    fn anti_tank_points(&self, data: &Data, p: &Piece) -> u32 {
        p.weapons.iter().filter(|w| Self::old_gun(data, w)).map(|w| w.points).sum()
    }

    fn old_gun(data: &Data, w: &ToeEntry) -> bool {
        w.weapon != DEACON && data.weapons.resolve(Nation::Cw, &w.weapon).is_some_and(|r| r.class == WeaponClass::AntiTank)
    }

    /// Begins or ends a refit: `points` Deacons for as many anti-tank
    /// points, or Bishops for all the 25-pounders.
    pub(crate) fn refit(&mut self, data: &Data, id: &PieceId, points: u32) -> Result<(), Illegal> {
        let bad = |why: String| Illegal::new("4.45", why);
        let option = self.refit_options(data).remove(id).ok_or_else(|| bad(format!("{id} has no refit to begin or end")))?;
        if !option.ends {
            let guns = if option.weapon == BISHOP { option.most } else { 0 };
            self.sheet_notes.refits.insert(id.clone(), Refit { since: self.stage_number(), guns });
            return Ok(());
        }
        if points == 0 || points > option.most {
            return Err(bad(format!("{id} is refitted with {} points at most", option.most)));
        }
        let p = self.pieces.get_mut(id).expect("listed");
        let mut left = points;
        for w in &mut p.weapons {
            let off = match option.weapon {
                BISHOP if w.weapon.starts_with("25-pounder") => w.points,
                DEACON if Self::old_gun(data, w) => w.points.min(left),
                _ => 0,
            };
            w.points -= off;
            left = left.saturating_sub(off);
            p.toe -= off;
        }
        p.weapons.retain(|w| w.points > 0);
        p.toe += points;
        match p.weapons.iter_mut().find(|w| w.weapon == option.weapon) {
            Some(w) => w.points += points,
            None => p.weapons.push(ToeEntry { weapon: option.weapon.to_owned(), points }),
        }
        self.sheet_notes.refits.remove(id);
        self.sheet_notes.bishops |= option.weapon == BISHOP;
        Ok(())
    }

    /// A refit ends without result when the regiment leaves Cairo.
    pub(crate) fn drop_refits(&mut self, data: &Data) {
        let pieces = &self.pieces;
        self.sheet_notes.refits.retain(|id, _| {
            pieces.get(id).is_some_and(|p| p.location != Location::Eliminated && Self::in_cairo(data, p))
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::clock::Phase;

    fn pid(id: &str) -> PieceId {
        PieceId::from(id.to_owned())
    }

    fn at(slug: &str, turn: u32, stage: u32) -> (Data, GameState) {
        let data = Data::load(slug).unwrap();
        let mut state = GameState::new(&data, 7).unwrap();
        state.clock.game_turn = turn.try_into().unwrap();
        state.clock.stage = stage.try_into().unwrap();
        state.clock.phase = Phase::Organisation;
        (data, state)
    }

    fn put_all(state: &mut GameState, ids: &[&str], place: &HexId) {
        for id in ids {
            let p = state.pieces.get_mut(&pid(id)).unwrap_or_else(|| panic!("{id}"));
            p.location = Location::Hex(place.clone());
            p.attached_to = None;
        }
    }

    #[test]
    fn matruh_s_garrison_stays_until_it_is_selby_force() {
        let (data, mut state) = at("campaign-game", 5, 1);
        let id = pid(MATRUH);
        let hex = data.map.place("mersa-matruh").unwrap().hex.clone();
        let p = state.pieces[&id].clone();
        assert_eq!(p.hex(), Some(&hex));
        assert!(state.garrison_held(&p).is_err() && state.garrisons_matruh(&data, &p, &hex));
        assert_eq!(state.chart_turn(&id), 5);
        state.sheet_notes.assaulted.insert(id.clone());
        assert!(state.garrison_held(&p).is_ok());
        state.sheet_notes.assaulted.clear();
        (state.clock.game_turn, state.clock.stage) = (12, 2);
        assert!(state.garrison_held(&p).is_ok() && !state.garrisons_matruh(&data, &p, &hex));
        assert_eq!(state.chart_turn(&id), 13);
        let mut events = Vec::new();
        (state.clock.game_turn, state.clock.stage) = (21, 2);
        state.disband_selby_force(&mut events);
        assert!(events.is_empty());
        state.clock.stage = 3;
        let units: Vec<PieceId> = state.pieces.values().filter(|q| q.attached_to == id.unit()).map(|q| q.id.clone()).collect();
        state.disband_selby_force(&mut events);
        assert!(!state.pieces.contains_key(&id));
        assert!(units.iter().all(|u| state.pieces[u].attached_to.is_none()));
        assert_eq!(events.len(), units.len() + 1);
    }

    #[test]
    fn the_central_india_horse_is_infantry_before_its_training() {
        let data = Data::load("campaign-game").unwrap();
        let state = GameState::new(&data, 7).unwrap();
        let mut p = state.pieces[&pid(HORSE)].clone();
        let sheet = data.oa.unit(&p.id.unit().unwrap()).unwrap().id_code.clone();
        p.id_code = sheet.clone();
        p.morale = data.oa.morale(&p.id.unit().unwrap()).map(|m| m - 1);
        untrained_horse(&data, &mut p);
        assert_eq!((p.id_code.as_deref(), recce_vehicle(&data, &p)), (Some("l"), None));
        trained_horse(&data, &mut p);
        assert_eq!(p.id_code, sheet);
        assert!(recce_vehicle(&data, &p).is_some());
    }

    #[test]
    fn a_coastal_group_takes_one_anti_aircraft_point_a_stage_19_61() {
        let (data, mut state) = at("campaign-game", 5, 1);
        let p = state.pieces.values().find(|p| coastal(p)).unwrap().clone();
        assert!(state.coastal_refusal(&data, &p, "Heavy AA", 1).is_ok());
        assert!(state.coastal_refusal(&data, &p, "Heavy AA", 2).is_err());
        assert!(state.coastal_refusal(&data, &p, "75/27 Gun", 1).is_err());
        state.note_coastal_point(&p.id);
        assert!(state.coastal_refusal(&data, &p, "Heavy AA", 1).is_err());
        assert_eq!(state.coastal_room(&p, 5), 0);
    }

    #[test]
    fn arko_takes_five_artillery_units_and_no_others() {
        let (data, mut state) = at("campaign-game", 60, 1);
        state.arrive_all(&data);
        let hex = data.map.place("tobruk").unwrap().hex.clone();
        put_all(&mut state, &[ARKO], &hex);
        let to = pid(ARKO);
        let guns: Vec<PieceId> = state.pieces.values().filter(|p| p.nation == Some(Nation::De) && p.kind == PieceKind::Combat && state.artillery_unit(&data, p)).map(|p| p.id.clone()).take(6).collect();
        assert_eq!(guns.len(), 6);
        for p in state.pieces.values_mut().filter(|p| p.attached_to == to.unit()) {
            p.attached_to = None;
        }
        for id in &guns[..5] {
            assert_eq!(state.sheet_refusal(&data, id, &to, false), None, "{id}");
            state.pieces.get_mut(id).unwrap().attached_to = to.unit();
        }
        assert!(state.sheet_refusal(&data, &guns[5], &to, false).is_some());
        state.pieces.get_mut(&guns[0]).unwrap().attached_to = None;
        let foot = state.pieces.values().find(|p| p.nation == Some(Nation::De) && p.kind == PieceKind::Combat && state.is_infantry(&data, p)).unwrap().id.clone();
        assert!(state.sheet_refusal(&data, &foot, &to, false).is_some());
    }

    #[test]
    fn the_training_brigade_is_no_headquarters_until_game_turn_72() {
        let (_, mut state) = at("campaign-game", 31, 1);
        let id = pid(TRAINING_BRIGADE);
        assert!(state.training_brigade(&id));
        state.clock.game_turn = 71;
        assert!(state.training_brigade(&id));
        state.clock.game_turn = 72;
        assert!(!state.training_brigade(&id));
    }

    #[test]
    fn deacons_take_six_stages_in_cairo_4_45() {
        let (data, mut state) = at("campaign-game", 60, 1);
        state.arrive_all(&data);
        let cairo = data.map.place("cairo").unwrap().hex.clone();
        put_all(&mut state, &[DEACONS], &cairo);
        let id = pid(DEACONS);
        let toe = state.pieces[&id].toe;
        let option = state.refit_options(&data).remove(&id).unwrap();
        assert!(!option.ends && option.weapon == DEACON);
        state.refit(&data, &id, 0).unwrap();
        state.clock.game_turn = 61;
        assert!(!state.refit_options(&data).contains_key(&id));
        state.clock.game_turn = 62;
        let option = state.refit_options(&data).remove(&id).unwrap();
        assert!(option.ends);
        assert!(state.refit(&data, &id, option.most + 1).is_err());
        state.refit(&data, &id, 2).unwrap();
        let p = &state.pieces[&id];
        assert_eq!(p.toe, toe);
        assert_eq!(p.weapons.iter().find(|w| w.weapon == DEACON).map(|w| w.points), Some(2));
    }

    #[test]
    fn a_refit_ends_without_result_outside_cairo_4_45() {
        let (data, mut state) = at("campaign-game", 60, 1);
        state.arrive_all(&data);
        let cairo = data.map.place("cairo").unwrap().hex.clone();
        put_all(&mut state, &[DEACONS], &cairo);
        state.refit(&data, &pid(DEACONS), 0).unwrap();
        state.drop_refits(&data);
        assert_eq!(state.sheet_notes.refits.len(), 1);
        put_all(&mut state, &[DEACONS], &data.map.place("tobruk").unwrap().hex);
        state.drop_refits(&data);
        assert!(state.sheet_notes.refits.is_empty());
    }

    #[test]
    fn ten_prisoners_and_their_guard_start_at_benghazi() {
        for slug in ["rommels-arrival", "short-campaign-game", "desert-fox-campaign"] {
            let data = Data::load(slug).unwrap();
            let state = GameState::new(&data, 7).unwrap();
            let hex = data.map.place("benghazi").unwrap().hex.clone();
            assert_eq!(state.prisoners[&Side::Cw][&hex], 10, "{slug}");
            assert!(state.pieces.values().any(|p| p.guard.is_some() && p.hex() == Some(&hex)), "{slug}");
        }
    }

    #[test]
    fn the_coastal_guns_of_tobruk_fire_fewer_points_at_the_land() {
        let (_, state) = at("campaign-game", 5, 1);
        for (id, n) in LAND_GUNS {
            let p = &state.pieces[&pid(id)];
            assert_eq!(land_barrage_limit(p), Some(n));
            assert!(p.toe > n, "{id}");
        }
        assert_eq!(land_barrage_limit(&state.pieces[&pid(TOBRUK_FLAK)]), None);
    }

    #[test]
    fn the_desert_patrols_move_as_trucks() {
        let (data, mut state) = at("campaign-game", 111, 1);
        state.arrive_all(&data);
        for id in ["unit:it:5th-desert-patrol", "unit:it:23rd-desert-patrol"] {
            assert_eq!(state.mobility(&data, &state.pieces[&pid(id)]), cna_rules::movement::Mobility::Vehicle, "{id}");
        }
    }

    #[test]
    fn ramcke_battalions_are_barraged_as_infantry() {
        let (data, mut state) = at("campaign-game", 99, 1);
        state.arrive_all(&data);
        let men: Vec<&Piece> = state.pieces.values().filter(|p| infantry_target(p)).collect();
        assert!(!men.is_empty());
        for p in men {
            assert_eq!(state.target_class(&data, p), crate::combat::strength::Class::Infantry, "{}", p.id);
            let mut orphan = p.clone();
            orphan.parent = None;
            assert!(infantry_target(&orphan));
            assert_eq!(state.target_class(&data, &orphan), crate::combat::strength::Class::Infantry);
        }
    }

    #[test]
    fn a_unit_the_schedule_brings_back_is_at_full_strength() {
        let (data, mut state) = at("campaign-game", 40, 1);
        state.arrive_all(&data);
        let most = |s: &GameState, p: &Piece| s.toe_ceiling(&data, p);
        let mut p = state.pieces.values().find(|p| p.side == Side::Cw && p.weapons.len() == 1 && p.weapons[0].points == p.toe && p.toe > 3).unwrap().clone();
        let full = most(&state, &p);
        p.toe = 2;
        p.weapons[0].points = 2;
        state.restore(&data, &mut p);
        assert_eq!((p.toe, p.weapons[0].points), (full, full));
        let recce = |s: &GameState| s.pieces.values().find(|p| p.side == Side::Cw && p.toe > 0 && s.recce_upgradable(&data, p)).unwrap().clone();
        let mut car = recce(&state);
        state.restore(&data, &mut car);
        assert_eq!(state.theatre.upgrades[&car.id].recce, car.toe);
        state.clock.game_turn = 38;
        let mut other = recce(&state);
        state.restore(&data, &mut other);
        assert!(!state.theatre.upgrades.contains_key(&other.id));
    }

    impl GameState {
        /// Every unit that is not yet in play, at its sheet's strength.
        fn arrive_all(&mut self, data: &Data) {
            let (turn, stage) = (self.clock.game_turn, self.clock.stage);
            for t in 1..=u32::from(turn) {
                for s in 1..=3u32 {
                    self.clock.game_turn = t.try_into().unwrap();
                    self.clock.stage = s.try_into().unwrap();
                    self.arrive(data, &mut Vec::new());
                }
            }
            (self.clock.game_turn, self.clock.stage) = (turn, stage);
        }
    }
}
