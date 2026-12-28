//! Supply, transport and railways of a combined game: the ledger behind
//! the support windows, and the orders each side may give it.
#[macro_use]
pub mod record;
pub mod air;
pub mod api;
pub mod charts;
pub mod choice;
pub mod data;
pub mod engineering;
pub mod events;
pub mod fleet;
pub mod land;
pub mod ledger;
pub mod map;
pub mod orders;
pub mod placing;
pub mod pools;
pub mod raids;
pub mod rail;
pub mod routes;
pub mod run;
pub mod sea;
pub mod setup;
pub mod training;
mod validate;
pub mod view;
pub mod works;

use std::sync::Arc;

use fleet::Extra;
use record::json;

/// The support records inside a game. Forks share each of them until one
/// of the forks changes it.
#[derive(Debug, Clone, Default)]
pub struct Support {
    pub ledger: Option<Arc<ledger::Ledger>>,
    pub extra: Extra,
}

/// The names of the records in a saved game.
pub const PARTS: [&str; 7] = ["logistics", "air", "convoys", "production", "training", "works", "raids"];

impl Support {
    /// Only the Axis depot at Tripoli can pay the off-map workshop.
    /// Debit before rolling, on the same copy as the wrecks and die.
    pub fn pay_tripoli_repair(&mut self, points: u32) -> bool {
        let Some(ledger) = self.ledger.as_mut() else { return false };
        let n = f64::from(points);
        let Some(stock) = Arc::make_mut(ledger).axis.dumps.get_mut("Tripoli") else {
            return false;
        };
        if points == 0 || !(stock.fuel >= n && stock.stores >= n) {
            return false;
        }
        stock.fuel -= n;
        stock.stores -= n;
        true
    }

    pub fn load(&mut self, part: &str, text: &str) -> Result<(), serde_json::Error> {
        if part != PARTS[0] {
            return self.extra.load(part, text);
        }
        self.ledger = Some(Arc::new(serde_json::from_str(text)?));
        Ok(())
    }
    pub fn json(&self, part: &str) -> Option<String> {
        if part == PARTS[0] { self.ledger.as_deref().map(json) } else { self.extra.json(part) }
    }
    pub fn is_empty(&self) -> bool {
        self.ledger.is_none() && self.extra.is_empty()
    }
}

fn same<T: serde::Serialize>(a: &Option<Arc<T>>, b: &Option<Arc<T>>) -> bool {
    match (a, b) {
        (Some(a), Some(b)) => Arc::ptr_eq(a, b) || json(&**a) == json(&**b),
        (a, b) => a.is_none() == b.is_none(),
    }
}

impl PartialEq for Support {
    fn eq(&self, other: &Support) -> bool {
        let (a, b) = (&self.extra, &other.extra);
        same(&self.ledger, &other.ledger) && same(&a.air, &b.air) && same(&a.sea, &b.sea) && same(&a.pools, &b.pools)
            && same(&a.training, &b.training) && same(&a.works, &b.works) && same(&a.raids, &b.raids)
    }
}

impl Eq for Support {}
