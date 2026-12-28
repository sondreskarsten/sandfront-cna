//! Optional general truck allocations in Land (§§59.44, 59.63, 32.32).
//! These rows are separate from the scenario's deployment and arrival
//! pools. Only medium trucks share a budget with CreateStartingSupply.

use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::order::Order;
use crate::piece::PieceId;
use crate::state::{GameState, Pending};
use cna_data::map::HexId;
use cna_data::scenario::{Side, Trucks};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SupplyConvoy {
    pub pool: u32,
    pub hex: HexId,
    pub trucks: Trucks,
    /// §16.34 can eliminate a convoy. Spending its last point in
    /// organisation instead leaves a row to which points can return.
    #[serde(default)]
    pub eliminated: bool,
}

impl SupplyConvoy {
    pub(crate) fn total(&self) -> u32 {
        self.trucks.light + self.trucks.medium + self.trucks.heavy
    }

    /// §§32.57, 59.63: light trucks are physical patrol targets, but
    /// neither motorisation points nor substitutes for a monthly loss.
    pub(crate) fn motorisation(&self) -> u32 {
        self.trucks.medium + self.trucks.heavy
    }

    pub(crate) fn lose_monthly(&mut self, owed: u32) -> u32 {
        let mut left = owed;
        for n in [&mut self.trucks.medium, &mut self.trucks.heavy] {
            let take = left.min(*n);
            *n -= take;
            left -= take;
        }
        owed - left
    }

    /// A patrol hits the largest remaining class, first class on ties.
    pub(crate) fn lose_to_patrol(&mut self) {
        let t = &mut self.trucks;
        if t.light >= t.medium && t.light >= t.heavy {
            t.light = t.light.saturating_sub(1);
        } else if t.medium >= t.heavy {
            t.medium -= 1;
        } else {
            t.heavy -= 1;
        }
        self.eliminated = self.total() == 0;
    }
}

impl GameState {
    /// Reserve the original light and heavy quantities, never a live
    /// row's balance. The shared medium ledger also includes §59.66.
    fn trucks_left(&self, data: &Data, side: Side, pool: u32, medium: u32) -> Trucks {
        let mut left = data.scenario.side(side).trucks[(pool - 1) as usize].trucks;
        left.medium = medium;
        for entry in self.log.iter().filter(|e| e.player == side) {
            if let Order::PlaceStartingTrucks { pool: origin, trucks, .. } = &entry.order
                && *origin == pool
            {
                left.light = left.light.saturating_sub(trucks.light);
                left.heavy = left.heavy.saturating_sub(trucks.heavy);
            }
        }
        left
    }

    pub(crate) fn starting_truck_options(&self, data: &Data, side: Side) -> Vec<serde_json::Value> {
        if self.works_reopened || self.pending != Some(Pending::SetUp { side }) {
            return Vec::new();
        }
        (1..=data.scenario.side(side).trucks.len() as u32).filter_map(|pool| {
            let (_, medium, area) = self.starting_pool(data, side, pool)?;
            let remaining = self.trucks_left(data, side, pool, medium);
            if remaining == Trucks::default() {
                return None;
            }
            // Prefer a dump so there is something to carry once play starts.
            let sites = self.pieces.values().filter(|p| p.side == side)
                .filter_map(|p| Some((!p.kind.is_supply(), p.hex()?)))
                .collect::<std::collections::BTreeSet<_>>();
            let example = sites.into_iter().map(|(_, h)| h)
                .find(|h| self.starting_truck_site(data, side, pool, h).is_ok());
            Some(serde_json::json!({
                "pool": pool, "area": area, "remaining": remaining, "example": example,
            }))
        }).collect()
    }

    pub(crate) fn place_starting_trucks(
        &mut self, data: &Data, side: Side, pool: u32, hex: &HexId, trucks: Trucks,
    ) -> Result<Vec<Event>, Illegal> {
        if self.works_reopened {
            return Err(Illegal::new("59.2", "only works may be placed during reopened setup"));
        }
        let medium = self.starting_truck_site(data, side, pool, hex)?;
        let left = self.trucks_left(data, side, pool, medium);
        if trucks == Trucks::default() || trucks.light > left.light
            || trucks.medium > medium || trucks.heavy > left.heavy
        {
            return Err(Illegal::new(if side == Side::Axis { "60.33" } else { "60.43" },
                "choose a nonempty convoy within this row's remaining trucks"));
        }
        self.starting_pool_left.entry(side).or_default().insert(pool, medium - trucks.medium);
        self.supply_convoys.entry(side).or_default().push(SupplyConvoy {
            pool, hex: hex.clone(), trucks, eliminated: false,
        });
        Ok(Vec::new())
    }

    pub(crate) fn transfer_supply_transport(
        &mut self, side: Side, id: &PieceId, convoy: u32, points: i32,
    ) -> Result<Vec<Event>, Illegal> {
        let hex = self.organisable(side, id, "32.32")?;
        if self.combined {
            return Err(Illegal::new("32.32", "requires Land supply units"));
        }
        let here = || Illegal::new("32.32", "choose a friendly convoy at the supply unit");
        let short = || Illegal::new("32.32", "there are not that many motorisation points");
        let row = self.supply_convoys.get_mut(&side)
            .and_then(|rows| rows.get_mut(convoy.checked_sub(1)? as usize))
            .filter(|r| !r.eliminated && r.hex.as_str() == hex.as_str())
            .ok_or_else(here)?;
        let piece = self.pieces.get_mut(id).expect("organisable");
        let held = piece.motorised.checked_add_signed(points).ok_or_else(short)?;
        let n = points.unsigned_abs();
        let event = if points > 0 {
            let medium = n.min(row.trucks.medium);
            let heavy = row.trucks.heavy.checked_sub(n - medium).ok_or_else(short)?;
            row.trucks.medium -= medium;
            row.trucks.heavy = heavy;
            Event::MotorisationAttached { piece: id.clone(), points: n }
        } else if points < 0 {
            row.trucks.medium = row.trucks.medium.checked_add(n).ok_or_else(short)?;
            Event::MotorisationDetached { piece: id.clone(), points: n }
        } else {
            return Err(Illegal::new("32.32", "choose at least one point"));
        };
        piece.motorised = held;
        Ok(vec![event])
    }

    /// A single pass over the orders. Capture changes the side but
    /// keeps the same supply id and its attached points. An ordinary
    /// detachment moves everything to the general hex pool.
    fn check_supply_holdings(&self, data: &Data) -> anyhow::Result<()> {
        use crate::piece::Location;
        use anyhow::ensure;
        use cna_data::scenario::SupplyKind;

        let mut held = BTreeMap::<PieceId, u32>::new();
        // A §59.66 purchase takes the first unused real supply id
        // following the printed land-only blocks (setup.rs).
        let opening = data.scenario.land_only();
        let mut next = BTreeMap::new();
        for side in [Side::Axis, Side::Cw] {
            let printed: u32 = opening.side(side).supply.iter()
                .filter(|b| b.kind == Some(SupplyKind::SupplyUnit)).map(|b| b.count).sum();
            next.insert(side, printed);
        }
        for entry in &self.log {
            match &entry.order {
                Order::CreateStartingSupply { .. } => {
                    let n = next.get_mut(&entry.player).expect("known side");
                    *n += 1;
                    held.insert(PieceId::supply(entry.player, *n), 30);
                }
                Order::AttachMotorisation { piece } => {
                    if let Some(p) = self.pieces.get(piece).filter(|p| p.kind.is_supply()) {
                        let need = p.supply_transport_needed();
                        ensure!(held.insert(piece.clone(), need).unwrap_or(0) < need,
                            "supply transport already assigned");
                    }
                }
                Order::DetachMotorisation { piece } => {
                    held.remove(piece);
                }
                Order::TransferSupplyTransport { piece, points, .. } => {
                    ensure!(*points != 0 && self.pieces.get(piece).is_some_and(|p| p.kind.is_supply()),
                        "invalid supply transport receiver");
                    let n = held.entry(piece.clone()).or_default();
                    *n = n.checked_add_signed(*points)
                        .ok_or_else(|| anyhow::anyhow!("invalid supply transport transfer"))?;
                }
                _ => {}
            }
        }
        for p in self.pieces.values().filter(|p| p.kind.is_supply()) {
            let expected = held.get(&p.id).copied().unwrap_or(0);
            // Empty or destroyed supplies may have released their points
            // during another order. No live supply can shed them silently.
            ensure!(p.motorised == expected || (p.location == Location::Eliminated && p.motorised == 0),
                "invalid supply transport held by {}", p.id);
        }
        Ok(())
    }

    /// A row must be backed by a paid placement. Only transfers can
    /// increase medium stock. Monthly losses and patrols can reduce it.
    pub(crate) fn check_supply_convoys(&self, data: &Data) -> anyhow::Result<()> {
        use anyhow::ensure;
        if self.supply_convoys.is_empty() && !self.log.iter().any(|entry| matches!(
            &entry.order, Order::PlaceStartingTrucks { .. } | Order::TransferSupplyTransport { .. }
        )) {
            return Ok(());
        }
        self.check_supply_holdings(data)?;
        // Reopened works may follow genuine losses. It is never an
        // opportunity to purchase more general convoys.
        let purchasing = !self.works_reopened && matches!(self.pending, Some(Pending::SetUp { .. }));
        for side in [Side::Axis, Side::Cw] {
            let rows = self.supply_convoys.get(&side).map_or(&[][..], Vec::as_slice);
            let mut limits = Vec::<Trucks>::new();
            let mut spent = BTreeMap::<u32, Trucks>::new();
            for entry in self.log.iter().filter(|e| e.player == side) {
                match &entry.order {
                    Order::PlaceStartingTrucks { pool, hex, trucks } => {
                        let Some(row) = rows.get(limits.len()) else {
                            anyhow::bail!("missing paid supply convoy");
                        };
                        let Some((initial, _, _)) = self.general_truck_pool(data, side, *pool) else {
                            anyhow::bail!("invalid truck allocation");
                        };
                        let spec = &data.scenario.side(side).trucks[(*pool - 1) as usize];
                        ensure!(row.pool == *pool && row.hex == *hex && data.map.hex(hex).is_some()
                            && crate::place::allowed(data, &spec.placement, hex), "invalid convoy site");
                        let used = spent.entry(*pool).or_default();
                        used.light = used.light.saturating_add(trucks.light);
                        used.medium = used.medium.saturating_add(trucks.medium);
                        used.heavy = used.heavy.saturating_add(trucks.heavy);
                        ensure!(*trucks != Trucks::default() && used.light <= spec.trucks.light
                            && used.medium <= initial && used.heavy <= spec.trucks.heavy,
                            "truck allocation overspent");
                        if purchasing {
                            ensure!(row.trucks == *trucks && !row.eliminated, "unbalanced setup convoy");
                        }
                        limits.push(*trucks);
                    }
                    Order::CreateStartingSupply { pool, .. } => {
                        let used = spent.entry(*pool).or_default();
                        used.medium = used.medium.saturating_add(30);
                    }
                    Order::TransferSupplyTransport { convoy, points, .. } => {
                        let Some(limit) = convoy.checked_sub(1).and_then(|i| limits.get_mut(i as usize)) else {
                            anyhow::bail!("invalid supply convoy number");
                        };
                        // Losses can only lower each class. Applying the
                        // same medium-first debit to upper bounds preserves
                        // this property even if losses preceded the order.
                        let n = points.unsigned_abs();
                        if *points > 0 {
                            let medium = limit.medium.min(n);
                            limit.medium -= medium;
                            limit.heavy = limit.heavy.checked_sub(n - medium)
                                .ok_or_else(|| anyhow::anyhow!("convoy overspent"))?;
                        } else {
                            limit.medium = limit.medium.checked_add(n)
                                .ok_or_else(|| anyhow::anyhow!("invalid convoy return"))?;
                        }
                    }
                    _ => {}
                }
            }
            ensure!(rows.len() == limits.len(), "unpaid supply convoy");
            for (row, max) in rows.iter().zip(limits) {
                ensure!(row.trucks.light <= max.light && row.trucks.medium <= max.medium
                    && row.trucks.heavy <= max.heavy
                    && row.trucks.medium.checked_add(row.trucks.heavy)
                        .and_then(|n| n.checked_add(row.trucks.light)).is_some(), "invalid convoy balance");
                ensure!(!row.eliminated || row.total() == 0, "eliminated convoy has trucks");
                let (initial, remaining, _) = self.general_truck_pool(data, side, row.pool)
                    .expect("validated row");
                ensure!(initial.checked_sub(spent[&row.pool].medium) == Some(remaining),
                    "invalid setup truck balance");
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::piece::PieceKind;
    use crate::state::{Modules, test_support::auto_place};
    use crate::view::{Aliases, view_for};

    const AXIS: Side = Side::Axis;
    fn trucks(light: u32, medium: u32, heavy: u32) -> Trucks {
        Trucks { light, medium, heavy }
    }
    fn place(at: &str, trucks: Trucks) -> Order {
        Order::PlaceStartingTrucks { pool: 2, hex: HexId::parse(at).unwrap(), trucks }
    }
    fn transfer(convoy: u32, points: i32) -> Order {
        Order::TransferSupplyTransport { piece: PieceId::supply(AXIS, 1), convoy, points }
    }
    fn refuse(game: &mut GameState, data: &Data, order: Order) {
        let before = game.to_json().unwrap();
        assert!(game.apply(data, AXIS, order).is_err());
        assert_eq!(before, game.to_json().unwrap());
    }
    fn begin(game: &mut GameState, data: &Data) {
        auto_place(data, game);
        game.apply(data, AXIS, Order::DeclareInitiative { player_a: AXIS }).unwrap();
    }

    #[test]
    fn a_named_same_hex_convoy_spends_medium_first_and_returns_as_medium_59_63() {
        let data = Data::load("grazianis-offensive").unwrap();
        let mut game = GameState::with_modules(&data, 53, Modules::UNASKED).unwrap();
        let before = game.motorisation.clone();
        game.apply(&data, AXIS, place("C4807", trucks(5, 20, 12))).unwrap();
        assert_eq!(game.starting_pool_left[&AXIS][&2], 80);
        let stock = game.starting_truck_options(&data, AXIS);
        assert_eq!(stock[0]["remaining"], serde_json::json!(trucks(25, 80, 13)));
        refuse(&mut game, &data, place("C4807", trucks(0, 0, 14)));
        refuse(&mut game, &data, place("C4807", trucks(26, 0, 0)));
        refuse(&mut game, &data, place("C4807", trucks(0, 81, 0)));
        refuse(&mut game, &data, place("C4807", Trucks::default()));
        refuse(&mut game, &data, transfer(1, 30));
        game.apply(&data, AXIS, place("C4321", trucks(0, 30, 0))).unwrap();
        game.apply(&data, AXIS, Order::CreateStartingSupply {
            pool: 2, hex: HexId::parse("C3617").unwrap(),
        }).unwrap();
        assert_eq!(game.starting_pool_left[&AXIS][&2], 20);
        refuse(&mut game, &data, place("C4807", trucks(0, 21, 0)));
        assert_eq!(game.motorisation, before);
        let aliases = Aliases::new([9; 32]);
        let enemy = view_for(&game, &data, &aliases, Some(Side::Cw), false).unwrap();
        assert!(enemy.get("supply_convoys").is_none());
        assert!(enemy.get("starting_truck_options").is_none());
        let mut fake = game.clone();
        fake.starting_pool_left.get_mut(&AXIS).unwrap().insert(2, 100);
        assert!(GameState::from_json(&fake.to_json().unwrap(), &data).is_err());
        for tampered in [trucks(0, 20, 12), trucks(5, 19, 12), trucks(5, 20, 0)] {
            let mut fake = game.clone();
            fake.supply_convoys.get_mut(&AXIS).unwrap()[0].trucks = tampered;
            assert!(GameState::from_json(&fake.to_json().unwrap(), &data).is_err());
            let left = fake.trucks_left(&data, AXIS, 2, 20);
            assert_eq!(left, trucks(25, 20, 13));
            refuse(&mut fake, &data, place("C4807", trucks(0, 0, 14)));
        }
        let mut game = GameState::from_json(&game.to_json().unwrap(), &data).unwrap();
        begin(&mut game, &data);
        let deployment = game.motorisation.clone();
        let id = PieceId::supply(AXIS, 1);
        for bad in [transfer(0, 1), transfer(2, 30), transfer(3, 1), transfer(1, 33),
                    transfer(1, 0), transfer(1, i32::MIN), transfer(1, i32::MAX),
                    place("C4807", trucks(0, 1, 0)), Order::TransferSupplyTransport {
                        piece: PieceId::supply(Side::Cw, 1), convoy: 1, points: 1,
                    }] {
            refuse(&mut game, &data, bad);
        }
        game.apply(&data, AXIS, transfer(1, 30)).unwrap();
        assert_eq!(game.supply_convoys[&AXIS][0].trucks, trucks(5, 0, 2));
        assert_eq!(game.pieces[&id].motorised, 30);
        assert_eq!(game.cpa(&game.pieces[&id]), Some(15));
        let mut game = GameState::from_json(&game.to_json().unwrap(), &data).unwrap();
        let mut fake = game.clone();
        fake.pieces.get_mut(&id).unwrap().motorised = 90;
        assert!(GameState::from_json(&fake.to_json().unwrap(), &data).is_err());
        let mut fake = game.clone();
        fake.supply_convoys.get_mut(&AXIS).unwrap()[0].trucks = trucks(5, 2, 0);
        assert!(GameState::from_json(&fake.to_json().unwrap(), &data).is_err());
        let mut mixed = game.clone();
        mixed.apply(&data, AXIS, Order::DetachMotorisation { piece: id.clone() }).unwrap();
        mixed.apply(&data, AXIS, Order::AttachMotorisation { piece: id.clone() }).unwrap();
        mixed.apply(&data, AXIS, transfer(1, -10)).unwrap();
        mixed.supply_convoys.get_mut(&AXIS).unwrap()[0].lose_to_patrol();
        assert_eq!(mixed.supply_convoys[&AXIS][0].trucks, trucks(5, 9, 2));
        mixed.supply_convoys.get_mut(&AXIS).unwrap()[0].lose_monthly(6);
        assert_eq!(mixed.supply_convoys[&AXIS][0].trucks, trucks(5, 3, 2));
        GameState::from_json(&mixed.to_json().unwrap(), &data).unwrap();
        let mut reopened = mixed.clone();
        reopened.pending = Some(Pending::SetUp { side: AXIS });
        reopened.works_reopened = true;
        assert!(reopened.check_supply_convoys(&data).is_ok());
        assert!(reopened.starting_truck_options(&data, AXIS).is_empty());
        refuse(&mut reopened, &data, place("C4807", trucks(1, 1, 1)));
        mixed.pieces.get_mut(&id).unwrap().load = Some(crate::piece::Load { ammo: 0, fuel: 0 });
        mixed.retire_if_empty(&id, &mut Vec::new());
        assert_eq!(mixed.pieces[&id].motorised, 0);
        GameState::from_json(&mixed.to_json().unwrap(), &data).unwrap();
        refuse(&mut game, &data, transfer(1, -31));
        game.apply(&data, AXIS, transfer(1, -30)).unwrap();
        assert_eq!(game.supply_convoys[&AXIS][0].trucks, trucks(5, 30, 2));
        assert_eq!(game.supply_convoys[&AXIS][1].trucks, trucks(0, 30, 0));
        assert_eq!(game.pieces[&id].motorised, 0);
        assert_eq!(game.motorisation, deployment);
        let replayed = crate::log::replay(&data, &game.to_log()).unwrap();
        assert_eq!(replayed.supply_convoys, game.supply_convoys);
        assert_eq!(replayed.pieces[&id].motorised, 0);
        let mut fake = game.clone();
        fake.supply_convoys.get_mut(&AXIS).unwrap()[0].trucks.medium += 1;
        assert!(GameState::from_json(&fake.to_json().unwrap(), &data).is_err());
    }

    #[test]
    fn only_medium_and_heavy_count_and_partial_loads_do_not_move_32_32() {
        let data = Data::load("grazianis-offensive").unwrap();
        let mut game = GameState::with_modules(&data, 67, Modules::UNASKED).unwrap();
        for t in [trucks(30, 0, 0), trucks(0, 0, 25), trucks(0, 30, 0)] {
            game.apply(&data, AXIS, place("C4807", t)).unwrap();
        }
        begin(&mut game, &data);
        let id = PieceId::supply(AXIS, 1);
        refuse(&mut game, &data, transfer(1, 1));
        refuse(&mut game, &data, transfer(2, 26));
        game.apply(&data, AXIS, transfer(2, 25)).unwrap();
        game.apply(&data, AXIS, transfer(3, 4)).unwrap();
        assert_eq!(game.pieces[&id].motorised, 29);
        assert_eq!(game.cpa(&game.pieces[&id]), None);
        game.apply(&data, AXIS, transfer(3, 1)).unwrap();
        assert_eq!(game.cpa(&game.pieces[&id]), Some(15));
        game.apply(&data, AXIS, transfer(2, -30)).unwrap();
        assert_eq!(game.supply_convoys[&AXIS][1].trucks, trucks(0, 30, 0));
        game.apply(&data, AXIS, transfer(2, 30)).unwrap();
        assert_eq!(game.cpa(&game.pieces[&id]), Some(15));
        game.apply(&data, AXIS, transfer(2, -25)).unwrap();
        let mut dummy = game.pieces[&id].clone();
        dummy.kind = PieceKind::DummySupplyUnit;
        dummy.load = None;
        assert_eq!(game.cpa(&dummy), None);
        dummy.motorised += 1;
        assert_eq!(game.cpa(&dummy), Some(15));
        assert_eq!(game.supply_convoys[&AXIS][0].trucks, trucks(30, 0, 0));
    }

    #[test]
    fn a_partial_convoy_can_be_completed_from_the_hex_pool() {
        let data = Data::load("grazianis-offensive").unwrap();
        let mut game = GameState::with_modules(&data, 53, Modules::UNASKED).unwrap();
        let id = PieceId::supply(AXIS, 16);
        game.apply(&data, AXIS, Order::Place {
            piece: id.clone(), hex: HexId::parse("C4218").unwrap(),
        }).unwrap();
        game.apply(&data, AXIS, place("C4218", trucks(0, 0, 5))).unwrap();
        begin(&mut game, &data);
        let assign = |points| Order::TransferSupplyTransport {
            piece: id.clone(), convoy: 1, points,
        };
        let attach = Order::AttachMotorisation { piece: id.clone() };
        game.apply(&data, AXIS, assign(4)).unwrap();
        refuse(&mut game, &data, attach.clone());
        assert_eq!(game.motorisation[&AXIS]["C4218"], 25);
        game.apply(&data, AXIS, assign(1)).unwrap();
        let mut game = GameState::from_json(&game.to_json().unwrap(), &data).unwrap();
        let events = game.apply(&data, AXIS, attach.clone()).unwrap();
        assert_eq!(events, vec![Event::MotorisationAttached { piece: id.clone(), points: 25 }]);
        assert!(!game.motorisation[&AXIS].contains_key("C4218"));
        assert_eq!(game.pieces[&id].motorised, 30);
        refuse(&mut game, &data, attach);
        let mut game = GameState::from_json(&game.to_json().unwrap(), &data).unwrap();
        let mut forged = game.clone();
        forged.pieces.get_mut(&id).unwrap().motorised = 35;
        assert!(GameState::from_json(&forged.to_json().unwrap(), &data).is_err());
        game.apply(&data, AXIS, assign(-30)).unwrap();
        assert_eq!(game.supply_convoys[&AXIS][0].trucks, trucks(0, 30, 0));
        GameState::from_json(&game.to_json().unwrap(), &data).unwrap();
    }

    #[test]
    fn monthly_and_patrol_losses_use_different_class_orders() {
        let mut row = SupplyConvoy {
            pool: 2, hex: HexId::parse("A4827").unwrap(),
            trucks: trucks(5, 20, 12), eliminated: false,
        };
        row.lose_to_patrol();
        assert_eq!(row.trucks, trucks(5, 19, 12));
        assert_eq!(row.lose_monthly(25), 25);
        assert_eq!(row.trucks, trucks(5, 0, 6));
        assert_eq!(row.lose_monthly(50), 6);
        assert_eq!(row.motorisation(), 0);
        assert_eq!(row.total(), 5);
        row.lose_to_patrol();
        assert_eq!(row.trucks, trucks(4, 0, 0));
        row.trucks = trucks(0, 0, 1);
        row.lose_to_patrol();
        assert!(row.eliminated);
    }
}
