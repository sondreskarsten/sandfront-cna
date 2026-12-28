//! The R comparison key covers a catalogue, not the simulation state.
//! Preserve the native switches separately. An option with no mapping
//! has no comparable hash. Never use this metadata to resolve an order.

use cna_rules::ruleset::{R001, R015, R072, Ruleset};
use serde_json::{Value, json};
use std::sync::OnceLock;

/// Generated from the reference checkout by audit/2026-12-28-versions/catalogue.R.
pub fn reference(rules: Ruleset) -> Option<Value> {
    static CATALOGUE: OnceLock<Value> = OnceLock::new();
    let rail = match rules.r072 {
        R072::LegacyTruckConvoy => return None,
        R072::TruckConvoy => "A",
        R072::NavalConvoy => "B",
    };
    let fire = match rules.r015 {
        R015::OwnHexBoth => Some("A"),
        R015::HexAndHexsideBoth => Some("B"),
        R015::PhasingOnly => None,
    };
    let mut profile = CATALOGUE.get_or_init(|| {
        serde_json::from_str(include_str!("reading-profiles.json")).expect("checked reading profiles")
    }).clone();
    let hashes = profile.as_object_mut()?.remove("reference_hashes")?;
    let known = Ruleset {
        r001: rules.r001,
        r015: rules.r015,
        r072: rules.r072,
        ..Ruleset::default()
    };
    profile["rulings"]["F20"] = json!(if rules.r001 == R001::CohesionLevel { "A" } else { "B" });
    profile["rulings"]["F204"] = json!(fire);
    profile["rulings"]["F206"] = json!(rail);
    // F20 has effect "none" in R and therefore does not enter its hash.
    profile["rules_hash"] = fire.filter(|_| rules == known)
        .and_then(|f| hashes.get(format!("{f}{rail}")).cloned())
        .unwrap_or(Value::Null);
    Some(profile)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn supported_readings_and_unmapped_options_stay_distinct() {
        let mut rules = Ruleset::default();
        let base = reference(rules).unwrap();
        assert_eq!(base["version"], "spi-1979");
        assert_eq!(base["rulings"]["F206"], "B");
        assert_eq!(base["rules_hash"], "2b07ad8d746573ffcabffa9edb979fcf");
        rules.set("R-001", 2).unwrap();
        let other = reference(rules).unwrap();
        assert_eq!(other["rulings"]["F20"], "B");
        assert_eq!(other["rules_hash"], base["rules_hash"]);
        rules.set("R-072", 1).unwrap();
        assert_eq!(reference(rules).unwrap()["rules_hash"], "5d9a5394942d302db77befc823f1e240");
        rules.set("R-015", 2).unwrap();
        assert!(reference(rules).unwrap()["rules_hash"].is_null());
        rules.set("R-015", 3).unwrap();
        assert_eq!(reference(rules).unwrap()["rules_hash"], "476f2a35ba8a0e6221573b2a015fd675");
        rules.set("R-009", 2).unwrap();
        assert!(reference(rules).unwrap()["rules_hash"].is_null());
        rules.r072 = R072::LegacyTruckConvoy;
        assert!(reference(rules).is_none());
    }
}
