//! A ruleset: the printed rules plus one chosen option per ruling. Variant
//! numbers are the option numbers in `vendor/cna/rulings/R-nnn.md`; each
//! default is the option cna's ruling accepted (its `## Decision`), so a
//! game plays the decided rules unless a group switches one. JSON is
//! `{"R-001": 1, ...}`.

use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use std::collections::BTreeMap;

/// R-001: what the −26 collapse threshold counts (SPI 6.26, 17.5).
#[repr(u8)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum R001 {
    /// The cohesion level.
    #[default]
    CohesionLevel = 1,
    /// Disorganisation points accumulated.
    DpTally = 2,
}

/// R-009: whose barrages the target's terrain shifts (SPI 12.33, 14.0).
#[repr(u8)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum R009 {
    /// Every barrage, whichever side fires.
    #[default]
    EitherSide = 1,
    /// Only barrages fired by the phasing player.
    PhasingFireOnly = 2,
}

/// R-011: whose raw points form the percentage-loss base (SPI 15.83b).
#[repr(u8)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum R011 {
    /// Each side's own raw points (the printed example).
    #[default]
    OwnRaw = 1,
    /// Both sides' raw points combined.
    CombinedRaw = 2,
}

/// R-012: a defender who commits nothing (SPI 15.29, 15.82).
#[repr(u8)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum R012 {
    /// Only with a three-hex path, retreated in full; no buy-out.
    MustRetreat = 1,
    /// 15.82 applies: stop short and pay 10 % per hex not retreated.
    #[default]
    BuyOut = 2,
    /// As 2 when a path exists; withholding forbidden when none does.
    NoPathNoWithhold = 3,
}

/// R-015: which side's anti-armour fire terrain weakens (SPI 14.0, 14.32,
/// 14.33). Phasing fire is always shifted by the defended hex and the
/// hexside crossed; the options differ on non-phasing fire at the
/// assaulting armour. The notes to chart 14.6 shift for the hex of the
/// target, whoever fires, and for a hexside only where the attackers
/// cross it, so the default is the first.
#[repr(u8)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum R015 {
    /// Shifted by the assaulting armour's own hex, not the hexside.
    #[default]
    OwnHexBoth = 1,
    /// Not shifted (the literal 14.32).
    PhasingOnly = 2,
    /// Shifted by the assaulting armour's own hex and the hexside.
    HexAndHexsideBoth = 3,
}

/// R-018: what a supply dump costs (SPI 24.9 text against the 24.17 and
/// 6.3 charts). cna decided for the charts.
#[repr(u8)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum R018 {
    /// The text: real 3 CP + 20 stores, dummy 3 CP.
    Text = 1,
    /// The charts: real 3 CP + 10 stores, dummy 2 CP.
    #[default]
    Charts = 2,
    /// CP from the charts, stores from the text.
    CpChartsStoresText = 3,
}

/// R-072 / F206 (54.43). New games follow the naval Convoy Stage.
/// Saves made before this switch ran trains every operations stage.
#[repr(u8)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum R072 {
    /// Land-only games and saves that predate the timing choice have no wire key.
    LegacyTruckConvoy = 0,
    TruckConvoy = 1,
    #[default]
    NavalConvoy = 2,
}

/// F75 (§63.82). Earlier logs predate the expanded catalogue. B would
/// require sixteen mandatory counters to share a quota of four.
#[repr(u8)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum F75 {
    #[default]
    Legacy = 0,
    SeparateDumps = 1,
}

#[repr(u8)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum F118 {
    #[default]
    Additional = 1,
    Included = 2,
}

#[repr(u8)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum F122 {
    #[default]
    ByUnit = 1,
    ByHex = 2,
}

/// F136 (§31.0). The Axis may optionally name another unit while Rommel is away.
#[repr(u8)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum F136 {
    #[default]
    LeftHex = 1,
    NamedUnit = 2,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Ruleset {
    pub r001: R001,
    pub r009: R009,
    pub r011: R011,
    pub r012: R012,
    pub r015: R015,
    pub r018: R018,
    pub r072: R072,
    pub f75: F75,
    pub f118: F118,
    pub f122: F122,
    pub f136: F136,
}

/// The switches as (ruling id, read, write), so the JSON form and the
/// list of switched rulings cannot drift apart.
macro_rules! switches {
    ($($id:literal => $field:ident: $ty:ident [$($variant:ident),+]),+ $(,)?) => {
        /// Rulings with a switch. Every other ruling is listed in `NOT_SIMULATED.md`.
        pub const SWITCHED: &[&str] = &[$($id),+];

        $(impl TryFrom<u8> for $ty {
            type Error = String;
            fn try_from(n: u8) -> Result<$ty, String> {
                $(if n == $ty::$variant as u8 { return Ok($ty::$variant); })+
                Err(format!("{}: no option {n}", $id))
            }
        })+

        impl Ruleset {
            /// Only campaigns created with readings pin the full set of F choices.
            pub fn options(&self) -> Vec<(&'static str, u8)> {
                vec![$(($id, self.$field as u8)),+].into_iter()
                    .filter(|&(id, n)| n != 0 && !(id.starts_with('F') && self.f75 == F75::Legacy && n == 1))
                    .collect()
            }

            /// Sets one switch by ruling id and option number.
            pub fn set(&mut self, id: &str, option: u8) -> Result<(), String> {
                if id == "F75" && option == 2 {
                    return Err("F75 B would leave 16 required supply markers competing for 4 slots. Use separate dumps.".into());
                }
                match id {
                    $($id => self.$field = $ty::try_from(option)?,)+
                    _ => return Err(format!("{id}: no such switch")),
                }
                if id.starts_with('F') {
                    self.f75 = F75::SeparateDumps;
                }
                Ok(())
            }
        }
    };
}

switches! {
    "R-001" => r001: R001 [CohesionLevel, DpTally],
    "R-009" => r009: R009 [EitherSide, PhasingFireOnly],
    "R-011" => r011: R011 [OwnRaw, CombinedRaw],
    "R-012" => r012: R012 [MustRetreat, BuyOut, NoPathNoWithhold],
    "R-015" => r015: R015 [OwnHexBoth, PhasingOnly, HexAndHexsideBoth],
    "R-018" => r018: R018 [Text, Charts, CpChartsStoresText],
    "R-072" => r072: R072 [TruckConvoy, NavalConvoy],
    "F75" => f75: F75 [SeparateDumps],
    "F118" => f118: F118 [Additional, Included],
    "F122" => f122: F122 [ByUnit, ByHex],
    "F136" => f136: F136 [LeftHex, NamedUnit],
}

impl Serialize for Ruleset {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let map: BTreeMap<&str, u8> = self.options().into_iter().collect();
        map.serialize(s)
    }
}

impl<'de> Deserialize<'de> for Ruleset {
    /// Fill omitted switches from the current defaults. A complete historical
    /// six-switch record predates R-072 and retains operations-stage trains.
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Ruleset, D::Error> {
        let map = BTreeMap::<String, u8>::deserialize(d)?;
        let mut rules = Ruleset::default();
        for (id, option) in &map {
            rules.set(id, *option).map_err(D::Error::custom)?;
        }
        if !map.contains_key("R-072") && ["R-001","R-009","R-011","R-012","R-015","R-018"]
            .iter().all(|id| map.contains_key(*id))
        {
            rules.r072 = R072::LegacyTruckConvoy;
        }
        Ok(rules)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_ruling_is_switched_or_listed() {
        let dir = cna_data::cna_root().join("rulings");
        let listed =
            std::fs::read_to_string(cna_data::repo_root().join("NOT_SIMULATED.md")).unwrap();
        let mut missing = vec![];
        for e in std::fs::read_dir(dir).unwrap() {
            let name = e.unwrap().file_name().into_string().unwrap();
            let Some(id) = name.strip_suffix(".md").filter(|s| s.starts_with("R-")) else {
                continue;
            };
            if !SWITCHED.contains(&id) && !listed.contains(&format!("| {id} |")) {
                missing.push(id.to_string());
            }
        }
        missing.sort();
        assert!(
            missing.is_empty(),
            "no switch and not in NOT_SIMULATED.md: {missing:?}"
        );
    }
}

#[cfg(test)]
mod serde_tests {
    use super::*;

    /// The option number a ruling's `## Decision` section opens with.
    fn decided_option(id: &str) -> u8 {
        let path = cna_data::cna_root().join(format!("rulings/{id}.md"));
        let text = std::fs::read_to_string(&path).unwrap();
        let decision = text
            .split("\n## Decision")
            .nth(1)
            .unwrap_or_else(|| panic!("{id}: no `## Decision` section"));
        let body = decision.split("\n## ").next().unwrap().trim();
        let rest = body
            .strip_prefix("Option ")
            .unwrap_or_else(|| panic!("{id}: Decision does not open with `Option n.`: {body:?}"));
        let digits: String = rest.chars().take_while(char::is_ascii_digit).collect();
        digits.parse().unwrap()
    }

    /// Rulings on which this repository goes by the printed chart and not by
    /// cna's Decision, with the option it takes.
    const DEPARTURES: [(&str, u8); 2] = [("R-015", 1), ("R-072", 2)];

    #[test]
    fn every_default_is_the_option_cna_decided() {
        for (id, option) in Ruleset::default().options() {
            if let Some((_, ours)) = DEPARTURES.iter().find(|(r, _)| *r == id) {
                assert_eq!(option, *ours, "{id}");
                assert_ne!(option, decided_option(id), "{id} is no departure any more");
                continue;
            }
            assert_eq!(
                option,
                decided_option(id),
                "{id}: default option {option} is not cna's Decision"
            );
        }
    }

    #[test]
    fn f136_is_opt_in_and_round_trips() {
        let mut rules = Ruleset::default();
        let original = serde_json::to_string(&rules).unwrap();
        assert!(!original.contains("F136"));
        rules.set("F136", 2).unwrap();
        assert_eq!(rules.f136, F136::NamedUnit);
        let json = serde_json::to_string(&rules).unwrap();
        assert!(json.contains(r#""F136":2"#));
        assert_eq!(serde_json::from_str::<Ruleset>(&json).unwrap(), rules);
        assert!(rules.set("F136", 3).is_err());
        rules.set("F136", 1).unwrap();
        let pinned = serde_json::to_value(rules).unwrap();
        for key in ["F75", "F118", "F122", "F136"] {
            assert_eq!(pinned[key], 1);
        }
        assert!(rules.set("F75", 2).is_err());
        assert_eq!(serde_json::to_value(rules).unwrap(), pinned);
    }

    #[test]
    fn ruleset_json_is_a_map_of_ruling_to_option() {
        let rules = Ruleset {
            r012: R012::MustRetreat,
            r018: R018::Charts,
            ..Ruleset::default()
        };
        let json = serde_json::to_string(&rules).unwrap();
        assert_eq!(
            json,
            r#"{"R-001":1,"R-009":1,"R-011":1,"R-012":1,"R-015":1,"R-018":2,"R-072":2}"#
        );
        let back: Ruleset = serde_json::from_str(&json).unwrap();
        assert_eq!(back, rules);
        let legacy = json.replace(r#","R-072":2"#, "");
        let old = serde_json::from_str::<Ruleset>(&legacy).unwrap();
        assert_eq!(old.r072, R072::LegacyTruckConvoy);
        assert_eq!(serde_json::to_string(&old).unwrap(), legacy);
        let partial = serde_json::from_str::<Ruleset>(r#"{"R-072":1}"#).unwrap();
        assert_eq!(partial, Ruleset { r072: R072::TruckConvoy, ..Ruleset::default() });
        assert_eq!(serde_json::from_str::<Ruleset>("{}").unwrap(), Ruleset::default());
        assert!(serde_json::from_str::<Ruleset>(r#"{"R-072":0}"#).is_err());
        assert!(serde_json::from_str::<Ruleset>(&json.replace("072\":2", "072\":3")).is_err());
        assert!(serde_json::from_str::<Ruleset>(r#"{"R-001":9}"#).is_err());
        assert!(serde_json::from_str::<Ruleset>(r#"{"R-999":1}"#).is_err());
    }
}
