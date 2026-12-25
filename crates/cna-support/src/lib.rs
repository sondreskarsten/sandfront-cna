//! Supply, transport and railways of a combined game: the ledger behind
//! the support windows, and the orders each side may give it.
#[macro_use]
pub mod record;
pub mod api;
pub mod data;
pub mod events;
pub mod ledger;
pub mod map;
pub mod orders;
pub mod rail;
pub mod routes;
pub mod run;
pub mod setup;
mod validate;
pub mod view;
pub mod works;

use std::sync::Arc;

/// The ledger inside a game. Forks share it until one of them changes it.
#[derive(Debug, Clone, Default)]
pub struct Support(pub Option<Arc<ledger::Ledger>>);

impl Support {
    pub fn read(json: &str) -> Result<Support, serde_json::Error> {
        serde_json::from_str(json).map(|l| Support(Some(Arc::new(l))))
    }
    pub fn json(&self) -> Option<String> {
        self.0.as_deref().map(record::json)
    }
}

impl PartialEq for Support {
    fn eq(&self, other: &Support) -> bool {
        match (&self.0, &other.0) {
            (Some(a), Some(b)) => Arc::ptr_eq(a, b) || record::json(&**a) == record::json(&**b),
            (a, b) => a.is_none() == b.is_none(),
        }
    }
}

impl Eq for Support {}
