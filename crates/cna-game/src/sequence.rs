//! Ordered checkpoints for a full game turn (§§5.2, 33, 48).
//! A checkpoint is a rules step, not necessarily a player prompt. Some
//! are automatic, while a movement segment may contain many decisions.
//! The live clock and hidden order queue stay separate from this query.

use serde::Serialize;

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Step {
    pub step: usize,
    /// 0 before operations, 1–3 during operations, 4 after operations.
    pub stage: u8,
    /// Half-turn assignment is independent of which side has initiative.
    pub player: Option<char>,
    pub key: &'static str,
}

/// Removing a module must not reorder the surviving steps. Naval
/// arrivals, tactical shipping and abstract supply remain in the Land Game.
pub fn turn(logistics: bool, air: bool) -> Vec<Step> {
    let mut steps = Vec::new();
    let mut append = |stage, player, keys: &[&'static str]| {
        for &key in keys {
            steps.push(Step { step: steps.len() + 1, stage, player, key });
        }
    };
    append(0, None, &["initiative"]);
    if air {
        append(0, None, &["air planning", "malta raid"]);
    }
    append(0, None, &["convoy schedule", "convoy resolution"]);
    if logistics {
        append(0, None, &["stores"]);
    }
    for stage in 1..=3 {
        append(stage, None, &["declaration", "weather"]);
        if logistics {
            append(stage, None, &["water"]);
        }
        append(stage, None, &[
            "reorganization", "construction", "training", "supply distribution",
            "tactical shipping", "arrival", "fleet",
        ]);
        if air {
            append(stage, None, &[
                "air assignment", "air combat", "flak", "air missions", "air maintenance",
            ]);
        }
        for player in ['A', 'B'] {
            append(stage, Some(player), &[
                "reserve", "movement", "breakdown", "position", "barrage", "retreat",
                "assignment", "anti-armor", "assault", "release", "truck convoy",
                "rail", "towing", "maintenance", "patrol",
            ]);
        }
        append(stage, None, &["stage end"]);
    }
    if air {
        append(4, None, &["strategic maintenance"]);
    }
    append(4, None, &["turn end"]);
    steps
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn optional_games_preserve_the_six_land_half_turns() {
        let base = turn(false, false);
        for (logistics, air, count) in [
            (false, false, 124), (false, true, 142), (true, false, 128), (true, true, 146),
        ] {
            let plan = turn(logistics, air);
            assert_eq!(plan.len(), count);
            assert!(plan.iter().enumerate().all(|(i, s)| s.step == i + 1));
            let halves = |p: &[Step]| p.iter().filter_map(|s| {
                s.player.map(|a| (s.stage, a, s.key))
            }).collect::<Vec<_>>();
            assert_eq!(halves(&plan), halves(&base));
            assert_eq!(halves(&plan).len(), 90);
        }
    }
}
