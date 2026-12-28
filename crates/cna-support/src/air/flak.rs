//! Standing §46.0 orders. The menu is built from the owner's plan alone,
//! before either side is entitled to see the other side's flight orders.
use super::fields::Order;
use super::*;
use crate::fleet::FlakPlan;
use crate::record::Dict;

const MISSIONS: [(&str, &str); 5] = [
    ("bomb", "Bombing"),
    ("mine", "Harbour mining"),
    ("recon", "Reconnaissance"),
    ("transport", "Air transport"),
    ("airdrop", "Airdrops"),
];

impl FlakPlan {
    pub(super) fn valid(&self) -> bool {
        !self.missing && !self.groups.is_empty() && self.groups.len() <= MISSIONS.len()
            && self.groups.iter().enumerate().all(|(i, key)| {
                MISSIONS.iter().any(|(id, _)| key.as_str() == *id) && !self.groups[..i].contains(key)
            })
    }

    fn summary(&self) -> String {
        let names = self.groups.iter().filter_map(|key| {
            MISSIONS.iter().find(|(id, _)| key.as_str() == *id).map(|(_, name)| *name)
        }).collect::<Vec<_>>().join(" → ");
        if self.only { format!("Only: {names}") } else { format!("First: {names} · then remaining missions") }
    }

    /// R fire_flak distinguishes missions, not bomb aims or cargo types.
    /// This key is for AA only. The flights keep their actual strike orders.
    pub(super) fn mission(key: &str) -> &str {
        match key {
            "mine" => "mine",
            "airlift" | "carry-fuel" | "carry-ammo" | "carry-water" | "carry-stores" => "transport",
            "airdrop" | "drop-stores" | "drop-ammo" => "airdrop",
            _ if bombs(key) => "bomb",
            _ => key,
        }
    }

    /// Preserve the positions of fighter and low groups, including a class
    /// priority set separately. Unlisted missions keep their relative order.
    pub(super) fn rank(&self, groups: &mut [(String, Vec<usize>)]) {
        let slots: Vec<_> = groups.iter().enumerate()
            .filter_map(|(i, (key, _))| Self::other(key).then_some(i)).collect();
        let mut raids: Vec<_> = slots.iter().map(|&i| std::mem::take(&mut groups[i])).collect();
        raids.sort_by_key(|(key, _)| self.groups.iter().position(|x| x == key).unwrap_or(self.groups.len()));
        for (i, raid) in slots.into_iter().zip(raids) {
            groups[i] = raid;
        }
    }

    fn other(key: &str) -> bool {
        !matches!(key, "fighter" | "low")
    }

    pub(super) fn skips(&self, key: &str) -> bool {
        self.only && Self::other(key) && !self.groups.iter().any(|x| x == key)
    }
}

pub(super) fn editor(side: Side, h: &str, plan: Option<&FlakPlan>) -> Vec<Order> {
    let saved = plan.map_or_else(|| "No mission priority".to_owned(), FlakPlan::summary);
    let mut out = vec![Order::new("aa.done", "Return to gun position", format!("{h} · {saved}"), move |_, air| {
        air.wing_mut(side).mission_menu.clear();
        Ok(())
    }).hex(h).section("Bomber missions")];
    let mut add = |id: String, title: String, next: FlakPlan| {
        let site = h.to_owned();
        out.push(Order::new(id, title, format!("{h} · {saved}"), move |_, air| {
            let a = air.wing_mut(side);
            let plans = a.flak_missions.or_set(Dict::new);
            if next.groups.is_empty() {
                plans.shift_remove(&site);
                if plans.is_empty() { a.flak_missions.clear(); }
            } else {
                plans.insert(site, next);
            }
            Ok(())
        }).hex(h).section("Bomber missions"));
    };
    for (id, label) in MISSIONS {
        let mut next = plan.cloned().unwrap_or_default();
        if next.groups.iter().any(|x| x == id) { continue; }
        next.groups.push(id.into());
        add(format!("aa.pick.{id}"), format!("{}. {label}", next.groups.len()), next);
    }
    if let Some(plan) = plan {
        let mut next = plan.clone();
        next.only = !plan.only;
        if next.only {
            add("aa.only".into(), "Fire only at listed bomber missions".into(), next);
        } else {
            add("aa.prefer".into(), "Include unlisted bomber missions last".into(), next);
        }
        let mut shorter = plan.clone();
        shorter.groups.pop();
        add("aa.undo".into(), "Remove last mission".into(), shorter);
        add("aa.reset".into(), "Clear bomber mission orders".into(), FlakPlan::default());
    }
    out
}

pub(super) fn open(side: Side, h: &str, plan: Option<&FlakPlan>) -> Order {
    let detail = plan.map_or_else(|| "Choose an order before raids are revealed · all bomb aims form one group".to_owned(), FlakPlan::summary);
    Order::new("aa.missions", "Set bomber mission priority", format!("{h} · {detail}"), move |_, air| {
        air.wing_mut(side).mission_menu.set(true);
        Ok(())
    }).hex(h).section("Anti-aircraft")
}
