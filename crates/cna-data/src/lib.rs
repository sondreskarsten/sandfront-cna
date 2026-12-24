use std::path::PathBuf;

pub mod anti_armour;
pub mod assault_size;
pub mod barrage;
pub mod breakdown;
pub mod calendar;
pub mod characteristics;
pub mod chariot;
pub mod close_assault;
pub mod construction;
pub mod convoy;
pub mod cp;
pub mod errata;
pub mod fleet;
pub mod initiative;
pub mod map;
pub mod max_attachments;
pub mod morale;
pub mod oa;
pub mod off_map;
pub mod organisation;
pub mod patrol;
pub mod prisoners;
pub mod raid;
pub mod repair;
pub mod scenario;
pub mod schedule;
pub mod source;
pub mod stacking;
pub mod terrain;
pub mod time;
pub mod weapons;
pub mod weather;

pub fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()
        .expect("workspace root")
}

pub fn cna_root() -> PathBuf {
    repo_root().join("vendor/cna")
}

/// Sandfront vendors data files, not a nested Git repository.
pub fn rules_commit() -> anyhow::Result<String> {
    Ok(include_str!("../../../vendor/cna/REVISION").trim().to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vendored_data_is_present() {
        assert!(
            cna_root()
                .join("data/tables/close-assault-results.json")
                .is_file(),
            "check vendor/cna/data"
        );
    }
}
