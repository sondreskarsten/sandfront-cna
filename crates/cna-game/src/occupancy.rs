//! Who stands in each hex. Most rules ask it of one hex at a time, and
//! a scan of every piece answers well enough; a search that asks it of
//! thousands of hexes (`reachable`) indexes the pieces once for its
//! length, since the state cannot change under it.

use crate::piece::{Piece, PieceId};
use crate::state::GameState;
use cna_data::map::HexId;
use cna_data::oa::UnitId;
use std::collections::{BTreeMap, HashMap};
use std::sync::{Arc, Mutex};

/// The pieces by hex, by the counter they are attached to and by the
/// counter they are assigned to.
#[derive(Default)]
struct Index {
    hexes: BTreeMap<HexId, Vec<PieceId>>,
    attached: HashMap<UnitId, Vec<PieceId>>,
    assigned: HashMap<UnitId, Vec<PieceId>>,
}

/// The index a search installs; empty otherwise. It holds nothing the
/// pieces do not, so a copy starts empty and any two compare equal.
#[derive(Default)]
pub struct HexIndex(Mutex<Option<Arc<Index>>>);

impl Clone for HexIndex {
    fn clone(&self) -> Self {
        HexIndex::default()
    }
}

impl PartialEq for HexIndex {
    fn eq(&self, _: &Self) -> bool {
        true
    }
}

impl Eq for HexIndex {}

impl std::fmt::Debug for HexIndex {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("HexIndex")
    }
}

/// Removes the index when the search that installed it ends.
pub struct Indexed<'a> {
    state: &'a GameState,
    installed: bool,
}

impl Drop for Indexed<'_> {
    fn drop(&mut self) {
        if self.installed {
            *self.state.hex_index.0.lock().expect("unpoisoned") = None;
        }
    }
}

impl GameState {
    /// The pieces in `hex`, in piece order.
    pub(crate) fn pieces_at(&self, hex: &HexId) -> Vec<&Piece> {
        self.listed(|index| index.hexes.get(hex), |p| p.hex() == Some(hex))
    }

    /// The pieces attached to a counter, in piece order.
    pub(crate) fn attached_to(&self, unit: &UnitId) -> Vec<&Piece> {
        self.listed(|index| index.attached.get(unit), |p| p.attached_to.as_ref() == Some(unit))
    }

    /// The pieces assigned to a counter, in piece order.
    pub(crate) fn assigned_to(&self, unit: &UnitId) -> Vec<&Piece> {
        self.listed(|index| index.assigned.get(unit), |p| p.parent.as_ref() == Some(unit))
    }

    fn listed(&self, find: impl Fn(&Index) -> Option<&Vec<PieceId>>, holds: impl Fn(&Piece) -> bool) -> Vec<&Piece> {
        let index = self.hex_index.0.lock().expect("unpoisoned").clone();
        match index {
            Some(index) => find(&index)
                .map(|ids| ids.iter().map(|id| &self.pieces[id]).collect())
                .unwrap_or_default(),
            None => self.pieces.values().filter(|p| holds(p)).collect(),
        }
    }

    /// Indexes the pieces until the guard drops; a search inside
    /// another keeps the outer one's index.
    pub fn index_hexes(&self) -> Indexed<'_> {
        let mut slot = self.hex_index.0.lock().expect("unpoisoned");
        if slot.is_some() {
            return Indexed {
                state: self,
                installed: false,
            };
        }
        let mut index = Index::default();
        for p in self.pieces.values() {
            if let Some(h) = p.hex() {
                index.hexes.entry(h.clone()).or_default().push(p.id.clone());
            }
            if let Some(unit) = &p.attached_to {
                index.attached.entry(unit.clone()).or_default().push(p.id.clone());
            }
            if let Some(unit) = &p.parent {
                index.assigned.entry(unit.clone()).or_default().push(p.id.clone());
            }
        }
        *slot = Some(Arc::new(index));
        Indexed {
            state: self,
            installed: true,
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::data::Data;
    use crate::movement::test_support::moving;
    use cna_data::scenario::Side;

    #[test]
    fn the_index_answers_as_the_scan_does_and_goes_with_its_guard() {
        let data = Data::load("grazianis-offensive").unwrap();
        let state = moving(&data, 3, Side::Cw);
        let hexes: Vec<_> = data.map.hexes().map(|h| h.id.clone()).collect();
        let scan: Vec<Vec<_>> = hexes
            .iter()
            .map(|h| state.pieces_at(h).iter().map(|p| p.id.clone()).collect())
            .collect();
        assert!(scan.iter().any(|v| v.len() > 1), "some stack");
        {
            let _indexed = state.index_hexes();
            let _nested = state.index_hexes();
            for (h, want) in hexes.iter().zip(&scan) {
                let got: Vec<_> = state.pieces_at(h).iter().map(|p| p.id.clone()).collect();
                assert_eq!(&got, want, "{h}");
            }
        }
        assert!(state.hex_index.0.lock().unwrap().is_none());
        let units: Vec<_> = state.pieces.keys().filter_map(|id| id.unit()).collect();
        let links = || -> Vec<Vec<_>> {
            let ids = |list: Vec<&crate::piece::Piece>| list.iter().map(|p| p.id.clone()).collect();
            units.iter().flat_map(|u| [ids(state.attached_to(u)), ids(state.assigned_to(u))]).collect()
        };
        let want = links();
        assert!(want.iter().any(|v| v.len() > 1), "some formation");
        let _indexed = state.index_hexes();
        assert_eq!(links(), want);
        drop(_indexed);
        let after: Vec<Vec<_>> = hexes
            .iter()
            .map(|h| state.pieces_at(h).iter().map(|p| p.id.clone()).collect())
            .collect();
        assert_eq!(after, scan);
    }
}
