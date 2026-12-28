//! F214 A. The Axis tows broken-down tanks from Nofilia to Tripoli in
//! six repair windows. Stage six is the box, never a map hex.
use crate::{clock::Phase, data::Data, event::{Event, Illegal}, order::Order, state::GameState};
use cna_data::{
    oa::Nation, off_map::OffMapPlace,
    scenario::{FacilityKind, Locator, OffMapBox, Side},
    weapons::WeaponClass,
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

const ARRIVAL: u8 = 6;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Lot {
    pub weapon: String,
    pub nation: Nation,
    pub stage: u8,
    pub points: u32,
    /// Of these points, how many advanced in this OpStage.
    pub towed: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Tripoli {
    pub lots: Vec<Lot>,
    pub repaired: BTreeMap<String, u32>,
    pub rolled: BTreeSet<String>,
}

impl Tripoli {
    pub(crate) fn empty(&self) -> bool {
        self.lots.is_empty() && self.repaired.is_empty() && self.rolled.is_empty()
    }

    pub(crate) fn start_stage(&mut self) {
        self.rolled.clear();
        for lot in &mut self.lots {
            lot.towed = 0;
        }
    }

    fn arrive(&mut self, weapon: &str, nation: Nation, stage: u8, n: u32) {
        if let Some(lot) = self.lots.iter_mut().find(|w| {
            w.weapon == weapon && w.stage == stage && w.nation == nation
        }) {
            lot.points += n;
            lot.towed += n;
        } else {
            self.lots.push(Lot { weapon: weapon.into(), nation, stage, points: n, towed: n });
        }
    }
}

#[derive(Serialize)]
pub(crate) struct TowOffer {
    weapon: String,
    stage: u8,
    points: u32,
}

#[derive(Serialize)]
pub(crate) struct RepairOffer {
    weapon: String,
    points: u32,
}

fn tank(data: &Data, nation: Nation, weapon: &str) -> bool {
    nation != Nation::Cw && data.weapons.resolve(nation, weapon)
        .is_some_and(|row| row.class == WeaponClass::Tank)
}

impl GameState {
    fn tripoli_available(&self, data: &Data) -> bool {
        let sites = &data.scenario.side(Side::Axis).repair;
        self.combined && self.modules.breakdown && self.modules.towing
            && !self.modules.abstract_supply
            && (sites.is_empty() || sites.iter().any(|s| {
                s.kind == FacilityKind::Major
                    && matches!(s.placement.sole(), Some(Locator::Box(OffMapBox::Tripoli)))
            }))
            && data.off_map.stages(OffMapPlace::Nofilia, OffMapPlace::Tripoli, 10) == Some(ARRIVAL)
    }

    pub(crate) fn tripoli_offers(&self, data: &Data) -> (Vec<TowOffer>, Vec<RepairOffer>) {
        if self.clock.phase != Phase::Repair || self.phasing() != Some(Side::Axis)
            || self.pending.is_some() || self.is_over() || !self.tripoli_available(data)
        {
            return (vec![], vec![]);
        }
        let mut groups = BTreeMap::<(u8, String), u32>::new();
        let gate = Self::western_exit();
        if let Some(wrecks) = self.broken_down.get(&gate)
            && self.repair_hold_bar(&gate).is_none()
            && !self.tow_zoc(data, Side::Axis, &gate)
        {
            for w in wrecks {
                // Unit-bound points (61.38) go back to their own unit.
                if w.side == Side::Axis && w.unit.is_none()
                    && w.nation.is_some_and(|n| tank(data, n, &w.weapon))
                    && !self.field_rolled.contains(&(Side::Axis, gate.clone(), w.weapon.clone()))
                {
                    let n = groups.entry((0, w.weapon.clone())).or_default();
                    *n = n.saturating_add(w.points.saturating_sub(w.towed));
                }
            }
        }
        for lot in &self.tripoli.lots {
            let n = groups.entry((lot.stage, lot.weapon.clone())).or_default();
            *n = n.saturating_add(lot.points.saturating_sub(lot.towed));
        }
        let mut tows = Vec::new();
        let mut repairs = Vec::new();
        for ((stage, weapon), points) in groups {
            if points == 0 { continue; }
            if stage < ARRIVAL {
                tows.push(TowOffer { stage, weapon, points });
            } else if !self.tripoli.rolled.contains(&weapon) {
                repairs.push(RepairOffer { weapon, points });
            }
        }
        (tows, repairs)
    }

    pub(crate) fn tripoli_to_try(&self, data: &Data) -> bool {
        let (tows, repairs) = self.tripoli_offers(data);
        !tows.is_empty() || !repairs.is_empty()
    }

    pub(crate) fn tow_tripoli(
        &mut self, data: &Data, player: Side, weapon: &str, stage: u8, points: u32,
    ) -> Result<Vec<Event>, Illegal> {
        self.tow_time(player)?;
        if player != Side::Axis || points == 0 || stage >= ARRIVAL
            || !self.tripoli_offers(data).0.iter().any(|o| {
                o.stage == stage && o.weapon == weapon && o.points >= points
            })
        {
            return Err(Illegal::new("21.63", "No such tank points can advance toward Tripoli this phase"));
        }
        let total = self.tripoli.lots.iter().filter(|w| w.weapon == weapon)
            .fold(u64::from(*self.tripoli.repaired.get(weapon).unwrap_or(&0)), |n, w| n + u64::from(w.points));
        if stage == 0 && total + u64::from(points) > u64::from(u32::MAX) {
            return Err(Illegal::new("21.63", "Too many tank points"));
        }
        let mut left = points;
        let mut moved = Vec::new();
        if stage == 0 {
            let gate = Self::western_exit();
            if let Some(wrecks) = self.broken_down.get_mut(&gate) {
                for w in wrecks.iter_mut().filter(|w| {
                    w.side == Side::Axis && w.unit.is_none() && w.weapon == weapon
                }) {
                    let Some(nation) = w.nation.filter(|&n| tank(data, n, weapon)) else { continue };
                    let n = left.min(w.points.saturating_sub(w.towed));
                    if n > 0 {
                        w.points -= n;
                        w.this_stage = w.this_stage.min(w.points);
                        left -= n;
                        moved.push((nation, n));
                    }
                }
                wrecks.retain(|w| w.points > 0);
                if wrecks.is_empty() {
                    self.broken_down.remove(&gate);
                }
            }
        } else {
            for w in self.tripoli.lots.iter_mut().filter(|w| w.stage == stage && w.weapon == weapon) {
                let n = left.min(w.points - w.towed);
                if n > 0 {
                    w.points -= n;
                    left -= n;
                    moved.push((w.nation, n));
                }
            }
            self.tripoli.lots.retain(|w| w.points > 0);
        }
        for (nation, n) in moved {
            self.tripoli.arrive(weapon, nation, stage + 1, n);
        }
        Ok(vec![Event::TowedTripoli { weapon: weapon.into(), stage: stage + 1, points }])
    }

    pub(crate) fn repair_tripoli(
        &mut self, data: &Data, player: Side, weapon: &str,
    ) -> Result<Vec<Event>, Illegal> {
        let Some(offer) = self.tripoli_offers(data).1.into_iter().find(|o| o.weapon == weapon) else {
            return Err(Illegal::new("22.31", "No eligible Tripoli facility roll for this type"));
        };
        if player != Side::Axis
            || !self.command_mut().is_ok_and(|c| c.support.pay_tripoli_repair(offer.points))
        {
            return Err(Illegal::new("22.13", "Tripoli repair requires fuel and stores for each point"));
        }
        self.tripoli.rolled.insert(weapon.into());
        let mut events = Vec::new();
        for w in self.tripoli.lots.iter_mut().filter(|w| w.weapon == weapon && w.stage == ARRIVAL) {
            let attempted = w.points - w.towed;
            if attempted == 0 { continue; }
            let die = self.rng.d6();
            let row = data.vehicle_repair.row(die).expect("major repair table covers each die");
            let percent = row.major_facility_percent.expect("major column");
            let starred = row.single_point_ignores_ten_percent.iter().any(|c| c == "major_facility_percent");
            let repaired = if attempted == 1 && starred {
                0
            } else {
                (u64::from(attempted) * u64::from(percent)).div_ceil(100) as u32
            };
            w.points -= repaired;
            if repaired > 0 {
                *self.tripoli.repaired.entry(weapon.into()).or_default() += repaired;
            }
            events.push(Event::RepairedTripoli { weapon: weapon.into(), attempted, die, repaired });
        }
        self.tripoli.lots.retain(|w| w.points > 0);
        Ok(events)
    }

    /// Each tow moves points between two bins. A repair never creates
    /// points, so the arrival bin includes the replacement pool too.
    pub(crate) fn check_tripoli(&self, data: &Data) -> anyhow::Result<()> {
        use anyhow::ensure;
        if self.tripoli.empty() {
            return Ok(());
        }
        ensure!(self.tripoli_available(data), "Tripoli workshop unavailable");
        let known = |w: &str| tank(data, Nation::It, w) || tank(data, Nation::De, w);
        let mut bins = BTreeMap::<(String, u8), u32>::new();
        let mut rolls = BTreeSet::new();
        for entry in &self.log {
            match &entry.order {
                Order::TowTripoli { weapon, stage, points } => {
                    ensure!(entry.player == Side::Axis && *stage < ARRIVAL && *points > 0 && known(weapon),
                        "Invalid Tripoli tow");
                    if *stage != 0 {
                        let n = bins.entry((weapon.clone(), *stage)).or_default();
                        ensure!(*n >= *points, "Too many points towed");
                        *n -= *points;
                    }
                    let n = bins.entry((weapon.clone(), *stage + 1)).or_default();
                    *n = n.checked_add(*points).ok_or_else(|| anyhow::anyhow!("Too many points at Tripoli"))?;
                }
                Order::RepairTripoli { weapon } => {
                    ensure!(entry.player == Side::Axis && bins.get(&(weapon.clone(), ARRIVAL)).copied().unwrap_or(0) > 0,
                        "Invalid Tripoli repair");
                    rolls.insert(weapon.clone());
                }
                _ => {}
            }
        }
        let mut seen = BTreeSet::new();
        for lot in &self.tripoli.lots {
            ensure!((1..=ARRIVAL).contains(&lot.stage) && lot.towed <= lot.points && lot.points > 0
                && tank(data, lot.nation, &lot.weapon)
                && seen.insert((&lot.weapon, lot.nation, lot.stage)), "Invalid Tripoli tank lot");
            let n = bins.entry((lot.weapon.clone(), lot.stage)).or_default();
            ensure!(*n >= lot.points, "Tripoli lot exceeds recorded tows");
            *n -= lot.points;
        }
        for (weapon, points) in &self.tripoli.repaired {
            let n = bins.entry((weapon.clone(), ARRIVAL)).or_default();
            ensure!(*points > 0 && *points == *n && rolls.contains(weapon), "Invalid Tripoli replacements");
            *n = 0;
        }
        ensure!(bins.values().all(|n| *n == 0) && self.tripoli.rolled.is_subset(&rolls),
            "Tripoli points do not match the recorded orders");
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        breakdown::Wreck,
        clock::Half,
        view::{Aliases, events_for, view_for},
    };
    use cna_support::ledger::{Ledger, Stock};

    #[test]
    fn six_tows_private_stage_locks_and_direct_payment() {
        let data = Data::load("grazianis-offensive").unwrap();
        let mut game = GameState::combined_game(&data, 7).unwrap();
        crate::state::test_support::auto_place(&data, &mut game);
        game.command_mut().unwrap().queue.clear();
        game.clock.phase = Phase::Repair;
        game.clock.half = Some(Half::A);
        game.player_a = Some(Side::Axis);
        let aliases = Aliases::new([1; 32]);
        let gate = GameState::western_exit();
        game.broken_down.insert(gate.clone(), vec![Wreck {
            weapon: "M13/40".into(), side: Side::Axis, points: 4, nation: Some(Nation::It),
            this_stage: 0, towed: 0, unit: None,
        }]);
        let tow = |stage| Order::TowTripoli { stage, weapon: "M13/40".into(), points: 4 };
        let repair = || Order::RepairTripoli { weapon: "M13/40".into() };
        for stage in 0..ARRIVAL {
            assert!(game.tripoli_to_try(&data));
            let events = game.apply(&data, Side::Axis, tow(stage)).unwrap();
            assert!(!game.broken_down.contains_key(&gate));
            assert!(!game.tripoli_to_try(&data));
            game.check_tripoli(&data).unwrap();
            assert_eq!(game.tripoli.lots[0].stage, stage + 1);
            for viewer in [Some(Side::Axis), Some(Side::Cw), None] {
                let own = viewer == Some(Side::Axis);
                let view = view_for(&game, &data, &aliases, viewer, false).unwrap();
                assert_eq!(view.get("tripoli").is_some(), own);
                for open in [false, true] {
                    let out = events_for(&game, &aliases, &events, viewer, open);
                    assert_eq!(out.iter().any(|e| e.get("towed-tripoli").is_some()), own);
                }
            }
            let before = game.clone();
            assert!(game.apply(&data, Side::Axis, tow(stage + 1)).is_err());
            assert!(game.apply(&data, Side::Axis, repair()).is_err());
            assert_eq!(game, before);
            game.clock.game_turn += u8::from(game.clock.stage == 3);
            game.clock.stage = game.clock.stage % 3 + 1;
            game.start_stage();
        }
        let mut ledger = Ledger::default();
        for (fuel, stores) in [(3., 4.), (4., 3.), (4., 4.)] {
            ledger.axis.dumps.insert("Tripoli".into(), Stock { fuel, stores, ..Stock::default() });
            game.command_mut().unwrap().support.ledger = Some(std::sync::Arc::new(ledger.clone()));
            let before = game.clone();
            let result = game.apply(&data, Side::Axis, repair());
            if fuel < 4. || stores < 4. {
                assert_eq!(result.unwrap_err().case, "22.13");
                assert_eq!(game, before);
                continue;
            }
            let events = result.unwrap();
            let Event::RepairedTripoli { attempted, repaired, die, .. } = events[0] else {
                panic!("missing Tripoli roll")
            };
            let pct = data.vehicle_repair.row(die).unwrap().major_facility_percent.unwrap();
            assert_eq!(attempted, 4);
            assert_eq!(repaired, (4 * pct).div_ceil(100));
            let after = &game.command().unwrap().support.ledger.as_ref().unwrap().axis.dumps["Tripoli"];
            assert_eq!((after.fuel, after.stores), (0., 0.));
            assert_eq!(game.tripoli.repaired.get("M13/40").copied().unwrap_or(0), repaired);
            assert_eq!(game.tripoli.lots.iter().map(|l| l.points).sum::<u32>(), 4 - repaired);
            game.check_tripoli(&data).unwrap();
            assert!(game.tripoli_offers(&data).1.is_empty());
            assert!(game.apply(&data, Side::Axis, repair()).is_err());
        }
    }
}
