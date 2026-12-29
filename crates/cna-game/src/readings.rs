//! The R comparison key covers a catalogue, not the simulation state.
//! Preserve the native switches separately. An option with no mapping
//! has no comparable hash. Never use this metadata to resolve an order.

use cna_rules::ruleset::{F75, F118, F122, F136, R001, R015, R072, Ruleset};
use serde_json::{Value, json};
use std::sync::OnceLock;

impl crate::state::GameState {
    pub(crate) fn rule_reference(&self) -> Option<Value> {
        reference_for(self.ruleset, self.modules.catalogue_155)
    }

    pub fn hunger_by_hex(&self) -> bool {
        self.ruleset.f122 == F122::ByHex
    }
}

/// Generated from the reference checkout by audit/2026-12-28-versions/catalogue.R.
pub fn reference(rules: Ruleset) -> Option<Value> {
    reference_for(rules, false)
}

// Keep the earlier comparison keys for saved positions using the old
// catalogue. Neither the key nor external metadata is an input to play.
fn reference_for(rules: Ruleset, latest: bool) -> Option<Value> {
    static CATALOGUE_155: OnceLock<Value> = OnceLock::new();
    static CATALOGUE: OnceLock<Value> = OnceLock::new();
    static LEGACY: OnceLock<Value> = OnceLock::new();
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
    let current = rules.f75 == F75::SeparateDumps;
    let (catalogue, source) = if latest && current {
        (&CATALOGUE_155, include_str!("reading-profiles-155.json"))
    } else if current {
        (&CATALOGUE, include_str!("reading-profiles.json"))
    } else {
        (&LEGACY, include_str!("reading-profiles-legacy.json"))
    };
    let mut profile = catalogue.get_or_init(|| {
        serde_json::from_str(source).expect("checked reading profiles")
    }).clone();
    let hashes = profile.as_object_mut()?.remove("reference_hashes")?;
    let known = Ruleset {
        r001: rules.r001,
        r015: rules.r015,
        r072: rules.r072,
        f75: rules.f75,
        f118: rules.f118,
        f122: rules.f122,
        f136: rules.f136,
        ..Ruleset::default()
    };
    profile["rulings"]["F20"] = json!(if rules.r001 == R001::CohesionLevel { "A" } else { "B" });
    profile["rulings"]["F204"] = json!(fire);
    profile["rulings"]["F206"] = json!(rail);
    let mut suffix = String::new();
    if current {
        for (id, alt) in [
            ("F75", false),
            ("F118", rules.f118 == F118::Included),
            ("F122", rules.f122 == F122::ByHex),
            ("F136", rules.f136 == F136::NamedUnit),
        ] {
            let choice = if alt { 'B' } else { 'A' };
            suffix.push(choice);
            profile["rulings"][id] = json!(choice);
        }
    }
    // F20 has effect "none" in R and therefore does not enter its hash.
    profile["rules_hash"] = fire.filter(|_| rules == known)
        .and_then(|f| hashes.get(format!("{f}{rail}{suffix}")).cloned())
        .unwrap_or(Value::Null);
    Some(profile)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_campaign_pins_the_catalogue_including_unchanged_choices() {
        let mut rules = Ruleset::default();
        rules.set("F75", 1).unwrap();
        let profile = reference(rules).unwrap();
        assert_eq!(profile["reference_points"], 98);
        assert_eq!(profile["rules_hash"], "e3db1fdad9de0f68323d506213568030");
        for id in ["F118", "F122", "F136"] {
            assert_eq!(profile["rulings"][id], "A");
            rules.set(id, 2).unwrap();
        }
        let profile = reference(serde_json::from_value(serde_json::to_value(rules).unwrap()).unwrap()).unwrap();
        assert_eq!(profile["rules_hash"], "9e6cc758cfb84d176344de1dfc124631");
        rules.set("R-009", 2).unwrap();
        assert!(reference(rules).unwrap()["rules_hash"].is_null());
    }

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
