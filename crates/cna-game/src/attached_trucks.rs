//! Land first-line transport, §§59.42, 59.63 and 8.96–8.97.
//! A deployment is either attached to its named owner or paid into
//! the hex pool. No copy travels in the owner's riding points.

use crate::clock::Phase;
use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::order::Order;
use crate::piece::{Location, PieceId, PieceKind};
use crate::state::GameState;
use anyhow::ensure;
use cna_data::scenario::{Side, Trucks};

fn points(t: &Trucks) -> u32 {
    t.medium + t.heavy
}

impl GameState {
    // The order and the list of offers use exactly the same eligibility.
    fn release_stock(&self, side: Side, id: &PieceId, index: usize) -> Result<Trucks, Illegal> {
        if !self.modules.attached_trucks || !self.modules.abstract_supply || self.combined
            || self.clock.phase != Phase::Organisation || self.pending.is_some()
            || self.to_act() != Some(side)
        {
            return Err(Illegal::new("8.97", "release first-line trucks in your Land organisation"));
        }
        let bad = || Illegal::new("8.97", "choose your own headquarters and a live convoy in the same hex");
        let p = self.pieces.get(id).filter(|p| p.side == side && p.kind == PieceKind::Hq)
            .ok_or_else(bad)?;
        let here = p.hex().ok_or_else(bad)?;
        if p.attached_to.is_some() {
            return Err(Illegal::new("8.96", "detach the subordinate headquarters first"));
        }
        if p.cohesion.level <= -5 {
            return Err(Illegal::new("8.97", "cohesion must be above -5 to detach trucks"));
        }
        if self.starting_loads.contains_key(id) {
            return Err(Illegal::new("59.66", "these points still carry their starting supplies"));
        }
        self.supply_convoys.get(&side).and_then(|rows| rows.get(index))
            .filter(|row| !row.eliminated && &row.hex == here).ok_or_else(bad)?;
        self.attached_trucks.get(&side).and_then(|rows| rows.get(id)).copied()
            .filter(|t| *t != Trucks::default()).ok_or_else(bad)
    }

    pub(crate) fn truck_release_options(&self, side: Side) -> Vec<serde_json::Value> {
        let mut offers = Vec::new();
        if let (Some(owners), Some(rows)) =
            (self.attached_trucks.get(&side), self.supply_convoys.get(&side))
        {
            for id in owners.keys() {
                for (index, row) in rows.iter().enumerate() {
                    if let Ok(trucks) = self.release_stock(side, id, index) {
                        offers.push(serde_json::json!({
                            "piece": id, "convoy": index + 1, "hex": row.hex, "trucks": trucks,
                        }));
                    }
                }
            }
        }
        offers
    }

    /// Release to a named convoy only. Supplying a unit still requires
    /// its own ordinary §32.32 order against the credited convoy.
    pub(crate) fn release_attached_trucks(
        &mut self, side: Side, id: &PieceId, convoy: u32, trucks: Trucks,
    ) -> Result<Vec<Event>, Illegal> {
        let index = convoy.checked_sub(1).ok_or_else(|| Illegal::new("8.97", "choose a convoy"))? as usize;
        let stock = self.release_stock(side, id, index)?;
        if trucks == Trucks::default() || trucks.light > stock.light
            || trucks.medium > stock.medium || trucks.heavy > stock.heavy
        {
            return Err(Illegal::new("8.95", "choose a nonzero allocation within each truck class"));
        }
        // The eligible source and receiver are disjoint parts of the
        // finite scenario allocation. Neither can be credited twice.
        let dest = &mut self.supply_convoys.get_mut(&side).expect("checked")[index].trucks;
        dest.light += trucks.light;
        dest.medium += trucks.medium;
        dest.heavy += trucks.heavy;
        let left = self.attached_trucks.get_mut(&side).expect("checked").get_mut(id).expect("checked");
        left.light -= trucks.light;
        left.medium -= trucks.medium;
        left.heavy -= trucks.heavy;
        Ok(Vec::new())
    }

    /// Follow the owner by ID rather than caching a hex. An eliminated
    /// or withdrawn owner must not recreate its stock when it returns.
    pub(crate) fn retire_attached_trucks(&mut self) {
        if self.modules.attached_trucks {
            self.attached_trucks.retain(|side, rows| {
                rows.retain(|id, trucks| *trucks != Trucks::default() &&
                    self.pieces.get(id).is_some_and(|p| p.side == *side
                        && !matches!(p.location, Location::Eliminated))
                    && !self.withdrawn.contains_key(id));
                !rows.is_empty()
            });
        }
    }

    pub(crate) fn first_line_points(&self, side: Side) -> u32 {
        self.attached_trucks.get(&side).into_iter().flat_map(|rows| rows.iter())
            .filter(|(id, _)| self.pieces.get(*id).is_some_and(|p|
                matches!(p.location, Location::Hex(_) | Location::Box(_))))
            .map(|(_, t)| points(t)).sum()
    }

    pub(crate) fn attached_points(&self, id: &PieceId) -> u32 {
        self.attached_trucks.get(&self.pieces[id].side)
            .and_then(|rows| rows.get(id)).map_or(0, points)
    }

    /// Destroy from the one aggregate §17.56 quota before capture.
    pub(crate) fn destroy_attached(&mut self, id: &PieceId, limit: u32) -> u32 {
        let side = self.pieces[id].side;
        let Some(t) = self.attached_trucks.get_mut(&side).and_then(|rows| rows.get_mut(id)) else {
            return 0;
        };
        let medium = limit.min(t.medium);
        let heavy = (limit - medium).min(t.heavy);
        t.medium -= medium;
        t.heavy -= heavy;
        medium + heavy
    }

    pub(crate) fn take_attached_points(&mut self, id: &PieceId) -> u32 {
        let side = self.pieces[id].side;
        self.attached_trucks.get_mut(&side).and_then(|rows| rows.remove(id))
            .as_ref().map_or(0, points)
    }

    /// A new game has several interacting ledgers. Reproduce the paid
    /// allocations, releases, monthly losses and captures on load only.
    /// A nominal row cap alone cannot detect a duplicated hex credit.
    pub(crate) fn check_transport(&self, data: &Data) -> anyhow::Result<()> {
        if !self.modules.attached_trucks {
            ensure!(self.attached_trucks.is_empty() && !self.log.iter().any(|e|
                matches!(e.order, Order::ReleaseAttachedTrucks { .. })),
                "first-line trucks require the corresponding Land module");
            // The old transfer-only ledger cannot reconstruct monthly
            // losses taken directly from a supply counter. Replay them.
            if !self.modules.monthly_transport {
                return self.check_supply_convoys(data);
            }
        }
        ensure!(self.modules.abstract_supply && !self.combined,
            "first-line and monthly transport require abstract Land supply");
        let paid = crate::log::replay(data, &self.to_log())?;
        ensure!(self.attached_trucks == paid.attached_trucks
            && self.motorisation == paid.motorisation
            && self.pending_motorisation == paid.pending_motorisation
            && self.supply_convoys == paid.supply_convoys
            && self.starting_pool_left == paid.starting_pool_left
            && self.starting_loads == paid.starting_loads
            && self.withdrawn == paid.withdrawn
            && self.pieces == paid.pieces,
            "transport or owner does not match the recorded Land orders");
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::piece::Load;
    use crate::state::{Modules, test_support::auto_place};
    use crate::view::{Aliases, view_for};
    use cna_data::map::HexId;

    const AXIS: Side = Side::Axis;
    const CW: Side = Side::Cw;
    fn stock(light: u32, medium: u32, heavy: u32) -> Trucks {
        Trucks { light, medium, heavy }
    }
    fn owner() -> PieceId {
        PieceId::from("unit:it:1st-ccnn-div-hq".to_string())
    }
    fn modules() -> Modules {
        Modules { attached_trucks: true, ..Modules::UNASKED }
    }
    fn release(trucks: Trucks) -> Order {
        Order::ReleaseAttachedTrucks { piece: owner(), convoy: 1, trucks }
    }
    fn transfer(points: i32) -> Order {
        Order::TransferSupplyTransport { piece: PieceId::supply(AXIS, 16), convoy: 1, points }
    }
    fn begin(data: &Data) -> GameState {
        let mut g = GameState::with_modules(data, 53, modules()).unwrap();
        let hex = HexId::parse("C4218").unwrap();
        g.apply(data, AXIS, Order::Place { piece: PieceId::supply(AXIS, 16), hex: hex.clone() }).unwrap();
        g.apply(data, AXIS, Order::PlaceStartingTrucks { pool: 2, hex, trucks: stock(1,0,0) }).unwrap();
        refuse(&mut g, data, release(stock(0,25,5)), "59.2");
        auto_place(data, &mut g);
        g.apply(data, AXIS, Order::DeclareInitiative { player_a: AXIS }).unwrap();
        g
    }
    fn refuse(g: &mut GameState, data: &Data, order: Order, rule: &str) {
        let before = g.to_json().unwrap();
        assert_eq!(g.apply(data, AXIS, order).unwrap_err().case, rule);
        assert_eq!(g.to_json().unwrap(), before);
    }
    fn balance(g: &GameState) -> u32 {
        g.attached_points(&owner()) + g.supply_convoys[&AXIS][0].motorisation()
            + g.pieces[&PieceId::supply(AXIS, 16)].motorised
            + g.motorisation[&AXIS].get("C4218").copied().unwrap_or(0)
    }

    #[test]
    fn first_line_replaces_the_hex_credit_in_selected_land_games_only() {
        for slug in ["grazianis-offensive", "italian-campaign", "campaign-game"] {
            let data = Data::load(slug).unwrap();
            let g = GameState::with_modules(&data, 67, modules()).unwrap();
            let old = GameState::with_modules(&data, 67, Modules::UNASKED).unwrap();
            assert!(old.attached_trucks.is_empty());
            assert_eq!(old.motorisation[&AXIS]["C4218"], 25);
            assert_eq!(g.pending_motorisation, old.pending_motorisation);
            assert_eq!(g.pieces, old.pieces);
            assert_eq!(g.attached_trucks[&AXIS][&owner()], stock(10,25,10));
            for side in [AXIS,CW] {
                let total = |s: &GameState| s.motorisation[&side].values().sum::<u32>();
                let released = g.attached_trucks[&side].values().map(|t| t.medium).sum::<u32>();
                assert_eq!(total(&old), total(&g) + released);
            }
            assert!(!g.motorisation[&AXIS].contains_key("C4218"));
            assert!(g.truck_release_options(AXIS).is_empty());
        }
        let other = Data::load("short-campaign-game").unwrap();
        assert!(GameState::with_modules(&other, 53, modules()).is_err());
    }

    #[test]
    fn release_then_supply_conserves_balances_and_reloads() {
        let data = Data::load("grazianis-offensive").unwrap();
        let mut g = begin(&data);
        assert_eq!(balance(&g), 35);
        let aliases = Aliases::new([7;32]);
        let enemy = view_for(&g, &data, &aliases, Some(CW), false).unwrap();
        // The Commonwealth sees its own HQs but no Axis allocation.
        assert!(enemy["attached_trucks"].get("axis").is_none());
        assert!(enemy["attached_trucks"].get("cw").is_some());
        assert!(enemy.get("truck_release_options").is_none());
        assert_eq!(g.truck_release_options(AXIS).len(), 1);
        refuse(&mut g, &data, transfer(1), "32.32");
        for trucks in [stock(0,0,0), stock(11,0,0), stock(0,26,0), stock(0,0,11)] {
            refuse(&mut g, &data, release(trucks), "8.95");
        }
        g.apply(&data, AXIS, release(stock(0,25,5))).unwrap();
        assert_eq!(g.attached_trucks[&AXIS][&owner()], stock(10,0,5));
        assert_eq!(g.supply_convoys[&AXIS][0].trucks, stock(1,25,5));
        assert_eq!(balance(&g), 35);
        refuse(&mut g, &data, release(stock(0,25,5)), "8.95");
        g.apply(&data, AXIS, transfer(30)).unwrap();
        assert_eq!(g.supply_convoys[&AXIS][0].trucks, stock(1,0,0));
        assert_eq!(balance(&g), 35);
        let mut g = GameState::from_json(&g.to_json().unwrap(), &data).unwrap();
        g.apply(&data, AXIS, transfer(-30)).unwrap();
        assert_eq!(g.supply_convoys[&AXIS][0].trucks, stock(1,30,0));
        assert_eq!(balance(&g), 35);
        let reload = |s: &GameState| GameState::from_json(&s.to_json().unwrap(), &data);
        assert!(reload(&g).is_ok());
        let mut forged = g.clone();
        forged.motorisation.get_mut(&AXIS).unwrap().insert("C4218".into(),25);
        assert!(reload(&forged).is_err());
        let mut forged = g.clone();
        forged.attached_trucks.get_mut(&AXIS).unwrap().insert(owner(), stock(10,25,10));
        assert!(reload(&forged).is_err());
        let mut forged = g.clone();
        forged.supply_convoys.get_mut(&AXIS).unwrap()[0].trucks = stock(1,25,5);
        assert!(reload(&forged).is_err());
    }

    #[test]
    fn release_checks_owner_condition_and_location_at_execution() {
        let data = Data::load("grazianis-offensive").unwrap();
        let mut g = begin(&data);
        let order = release(stock(0,25,5));
        g.pieces.get_mut(&owner()).unwrap().cohesion.level = -5;
        refuse(&mut g, &data, order.clone(), "8.97");
        g.pieces.get_mut(&owner()).unwrap().cohesion.level = 0;
        g.starting_loads.insert(owner(), Load { ammo: 1, fuel: 0 });
        refuse(&mut g, &data, order.clone(), "59.66");
        g.starting_loads.remove(&owner());
        g.supply_convoys.get_mut(&AXIS).unwrap()[0].eliminated = true;
        refuse(&mut g, &data, order.clone(), "8.97");
        g.supply_convoys.get_mut(&AXIS).unwrap()[0].eliminated = false;
        for target in ["unit:cw:2-nz-hq","unit:it:4th-ccnn-div-hq","missing"] {
            refuse(&mut g, &data, Order::ReleaseAttachedTrucks {
                piece: PieceId::from(target.to_string()), convoy: 1, trucks: stock(0,1,0),
            }, "8.97");
        }
        g.pieces.get_mut(&owner()).unwrap().location = Location::Hex(HexId::parse("C4118").unwrap());
        assert!(g.truck_release_options(AXIS).is_empty());
        refuse(&mut g, &data, order, "8.97");
        assert_eq!(balance(&g),35);
        g.pieces.get_mut(&owner()).unwrap().location = Location::Eliminated;
        g.retire_attached_trucks();
        assert_eq!(g.attached_points(&owner()),0);
        assert_eq!(g.supply_convoys[&AXIS][0].trucks, stock(1,0,0));
    }
}
