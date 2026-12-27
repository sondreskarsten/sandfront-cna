//! Starting stocks and trucks for each scenario group.
use crate::charts::charts;
use crate::data::{Dumps, Hexes, Pool, Trucks, data, unique};
use crate::ledger::{Kind, KINDS, Ledger, Lot, Stock, TYPES};
use crate::map::{column, distance, nearest, on_map};
use crate::run::{Res, Run, unit_for};
use cna_data::scenario::Side;

/// The tank battalions that start with an Italian infantry division.
const MEDIUM_TANKS: [&str; 2] = ["unit:it:iiim-tank-bn", "unit:it:liim-tank-bn"];

/// The German units that lead the trucks of the reinforcement track in
/// before game-turn 27, by turn and stage.
const GERMAN_LEADS: [(f64, f64, &str); 5] = [
    (21., 1., "unit:de:3-aufkl-bn"),
    (22., 2., "unit:de:i-5-pz-bn"),
    (24., 2., "unit:de:ii-5-pz-bn"),
    (25., 3., "unit:de:2-mg-bn"),
    (26., 1., "unit:de:8-mg-bn"),
];

/// The hex a scenario label names.
pub fn place(label: &str) -> Option<String> {
    let lower = label.to_lowercase();
    if lower.contains("tripoli") {
        return Some("Tripoli".into());
    }
    let b = label.as_bytes();
    if let Some(i) = (0..b.len().saturating_sub(4)).find(|&i| matches!(b[i], b'A'..=b'E') && b[i + 1..i + 5].iter().all(u8::is_ascii_digit)) {
        return Some(label[i..i + 5].into());
    }
    if label.starts_with("2501") {
        return Some("E2501".into());
    }
    if lower.contains("mechili") {
        return Some("B4921".into());
    }
    data().places.iter().find(|(name, _)| label.contains(name.as_str())).map(|(_, h)| h.clone())
}

pub(crate) fn share(total: f64, n: usize, i: usize) -> f64 {
    let n = n as f64;
    (total / n).floor() + if (i as f64) < total % n { 1. } else { 0. }
}

impl<'a> Run<'a> {
    fn divide(&mut self, hexes: &[String], cargo: &Stock) {
        for (i, h) in hexes.iter().enumerate() {
            let mut batch = Stock::default();
            for k in KINDS {
                *batch.slot(k) = share(cargo.get(k), hexes.len(), i);
            }
            self.mine().stock(h, &batch);
        }
    }
    fn first_line(&mut self, at: &str, counts: &Trucks, priorities: &[String], spare: &mut usize) -> Res<()> {
        let units = self.stacks();
        let h = match place(at) {
            Some(h) if units.contains_key(&h) => Some(h),
            Some(h) if on_map(&h) => nearest(&h, units.keys().map(String::as_str)).map(str::to_owned),
            _ if priorities.is_empty() => None,
            _ => {
                *spare += 1;
                Some(priorities[(*spare - 1) % priorities.len()].clone())
            }
        };
        let Some(h) = h else { return Ok(()) };
        let list = &units[&h];
        let parent = list.iter().find(|p| p.kind == "hq").unwrap_or(&list[0]);
        for class in TYPES {
            self.park(&h, class, counts.get(class), Some(parent.id.clone()))?;
        }
        Ok(())
    }
    pub fn set_up(&mut self) -> Res<()> {
        let d = data();
        let g = self.w.group;
        let axis = self.side == Side::Axis;
        let source = d.groups.get(g.wrapping_sub(1)).map(|x| if axis { &x.axis } else { &x.commonwealth }).ok_or("Unknown scenario group.")?;
        let units = self.stacks();
        let locations: Vec<String> = units.keys().cloned().collect();
        let enemy = self.enemy_hexes();
        let hexes = |list: &[&str]| -> Vec<String> { list.iter().map(|h| (*h).to_owned()).collect() };
        let air = self.w.air.as_ref();
        let fields: Vec<_> = air.map(|a| if axis { &a.axis } else { &a.cw }).into_iter().flatten()
            .filter(|b| !b.offmap && on_map(&b.hex)).collect();
        let bases: Vec<String> = fields.iter().map(|b| b.hex.clone()).collect();
        let fallback = if axis { ["C4807", "A1816", "B4432", "D3328"] } else { ["C4131", "A2021", "C3532", "E3002"] }[g - 1];
        if g == 3 {
            self.mine().temporary_sites.set(hexes(&[if axis { "B4921" } else { "C4131" }]));
        }
        let start = &source.supply;
        let mut priorities = locations.clone();
        priorities.sort_by_key(|h| std::cmp::Reverse(units[h].len()));
        let forward = priorities.iter().filter(|h| h.starts_with(if axis { 'D' } else { 'E' })).cloned();
        let line = if axis { ["D2931", "D3032", "D2833", "D3131", "D3327"] } else { ["E3002", "E2805", "E2403", "E3101", "E3001"] };
        let front = unique(forward.chain(hexes(&line)));
        if let Dumps::List(rows) = &start.dumps {
            for row in rows {
                let cargo = row.cargo.stock();
                if let Some(h) = place(&row.at) {
                    self.mine().stock(&h, &cargo);
                } else if g == 1 {
                    let libya = priorities.iter().find(|x| x.starts_with('C') && column(x) <= 20
                        && !enemy.iter().any(|y| distance(x, y) <= 4.) && !self.me().dumps.contains_key(*x));
                    let h = match libya {
                        Some(h) if axis => h.clone(),
                        _ if axis => if row.at == "Dump 1" { "C4707" } else { "C4507" }.into(),
                        _ => "C3922".into(),
                    };
                    self.divide_pool(&row.at, &[h], &cargo);
                } else if g == 4 {
                    let list = if row.at == "map D dumps" { front[..4].to_vec() } else {
                        hexes(&["B4933", "B4432", "C4504"])
                    };
                    self.divide_pool(&row.at, &list, &cargo);
                }
            }
        }
        let Pool { active_dumps, at, cargo } = &start.pool;
        let (stocked, dummies) = match (g, axis) {
            (1, true) => (vec![], hexes(&["C4308", "C4706"])),
            (1, false) => (vec![], hexes(&["D3701"])),
            (2, _) => {
                let mut list = match at {
                    Hexes::List(list) if !axis => list.iter().filter_map(|h| place(h)).collect(),
                    _ => hexes(&["A1716", "A2109", "A2006"]),
                };
                let rest = list.split_off((active_dumps.unwrap_or(f64::INFINITY) as usize).min(list.len()));
                (list, if axis { hexes(&["A2207", "A2206"]) } else { rest })
            }
            (3, true) => (hexes(&["B4933", "B4432", "B4730"]), hexes(&["B5501", "B4104"])),
            (3, false) => (hexes(&["C3532", "C3419", "C3721", "D3612"]), hexes(&["D3701", "C3823"])),
            (4, true) => (vec![], hexes(&["B4903", "A2308", "D3405"])),
            _ => {
                let abstracted = start.air_abstracted.as_ref().filter(|_| air.is_none());
                let (near, rest) = abstracted.map_or((&start.front_line_total, &start.other_total), |a| (&a.front_line_total, &a.other_total));
                self.divide_pool("front line dumps", &hexes(&["E3002", "E2805", "E2403", "E3001", "E3101"]), &near.stock());
                self.divide_pool("other dumps", &hexes(&["E3005", "E3007", "E3109", "E2212", "E2904"]), &rest.stock());
                (vec![], hexes(&["E2208", "E2417", "E3012"]))
            }
        };
        self.divide_pool("dumps", &stocked, &cargo.stock());
        let s = self.mine();
        s.dummies = dummies.into_iter().filter(|h| !s.dumps.contains_key(h)).collect();
        if !axis {
            for h in &d.bases {
                s.stock(h, &Stock::default());
            }
        }
        if !bases.is_empty() {
            let total = start.airfields_total.as_ref().or(start.air_facilities_total.as_ref()).cloned().unwrap_or_default();
            self.divide(&bases, &total.stock());
            for b in &fields {
                let name = b.kind.as_deref().filter(|k| !k.is_empty()).or(b.class.as_deref()).unwrap_or("").to_lowercase();
                let small = b.maximum <= 3. || ["strip", "basin", "alighting"].iter().any(|w| name.contains(w));
                let batch = if small { &start.each_strip_basin_area } else { &start.each_airfield };
                self.mine().stock(&b.hex, &batch.as_ref().map(|b| b.stock()).unwrap_or_default());
            }
        }
        for p in self.own() {
            self.mine().units.insert(p.id.clone(), unit_for(p));
        }
        let mut spare = 0;
        for row in &source.land {
            // 62.41: the III(M) and LII(M) bring two light and six medium trucks each.
            let tanks: Vec<(String, String)> = if row.at.starts_with("attached to") {
                self.own().filter(|p| MEDIUM_TANKS.contains(&p.id.as_str())).filter_map(|p| Some((p.id.clone(), p.hex()?.to_owned()))).collect()
            } else {
                vec![]
            };
            if !tanks.is_empty() {
                let counts = row.first_line_trucks.clone().unwrap_or_default();
                for (i, (id, h)) in tanks.iter().enumerate() {
                    for class in TYPES {
                        self.park(h, class, share(counts.get(class), tanks.len(), i), Some(id.clone()))?;
                    }
                }
                continue;
            }
            self.first_line(&row.at, &row.first_line_trucks.unwrap_or_default(), &priorities, &mut spare)?;
        }
        if let Some(pool) = &source.trucks_first_line_italian_pool {
            let list: Vec<&String> = locations.iter().filter(|h| units[*h].iter().any(|p| p.nation == "it")).collect();
            for (i, h) in list.iter().enumerate() {
                let part = |n: f64| share(n, list.len(), i);
                let counts = Trucks { light: part(pool.light), medium: part(pool.medium), heavy: part(pool.heavy) };
                let mut italian = units[*h].iter().filter(|p| p.nation == "it");
                let parent = italian.clone().find(|p| p.kind == "hq").or(italian.next()).map(|p| p.id.clone());
                for class in TYPES {
                    self.park(h, class, counts.get(class), parent.clone())?;
                }
            }
            // 61.43: the trucks of the Germans that have arrived are those of the reinforcement track.
            for (turn, stage, id) in GERMAN_LEADS {
                let Some((h, trucks)) = self.v.piece(id).and_then(|p| Some(p.hex()?.to_owned()))
                    .zip(charts().reinforcements.axis.iter()
                        .find(|r| r.turn == turn && r.stage == stage && r.trucks.is_some() && r.nation == "German")
                        .and_then(|r| r.trucks.as_ref()))
                else { continue };
                for class in TYPES {
                    self.park(&h, class, trucks.get(class).copied().unwrap_or(0.), Some(id.to_owned()))?;
                }
            }
        }
        // One convoy counter per truck type at each selected source. §59.44.
        let sources: Vec<String> = self.me().dumps.keys().filter(|h| on_map(h) && !bases.contains(h) && !d.base(h)).cloned().collect();
        for (at, count) in &source.trucks_2nd_3rd_line {
            if at.starts_with("max_") {
                continue;
            }
            let airfield = at.to_lowercase().contains("air facilit");
            if airfield && bases.is_empty() {
                continue;
            }
            let fit = |list: &[String], n: usize| -> Vec<String> {
                list.iter().filter(|h| !(g == 3 && !axis && distance(h, "C4807") <= 5.)).take(n).cloned().collect()
            };
            let mut picks = if airfield { fit(&bases, 3) } else if let Some(h) = place(at) { vec![h] } else { fit(&sources, 5) };
            if picks.is_empty() {
                picks.push(fallback.into());
            }
            for class in TYPES {
                for (i, h) in picks.iter().enumerate() {
                    self.park(h, class, share(count.get(class), picks.len(), i), None)?;
                }
            }
        }
        if self.w.scenario == "short-campaign-game" && axis {
            for class in TYPES {
                let actual = self.me().trucks.iter().filter(|t| t.class == class).fold(0., |n, t| n + t.count);
                self.park("Tripoli", class, (d.short_trucks.get(class) - actual).max(0.), None)?;
            }
        }
        // §59.45 permits extra starting cargo. Allocate starter rations and
        // water within the printed lift of the first-line vehicles.
        for (h, list) in &units {
            let mut stores = (list.iter().fold(0., |n, p| n + p.stores_need()) - self.held(h, Kind::Stores)).max(0.);
            let mut water = list.iter().fold(0., |n, p| n + 6. * self.water_need(p) + if p.pasta() { 1. } else { 0. });
            for t in self.mine().trucks.iter_mut().filter(|t| t.hex == *h && t.attached.is_some()) {
                let row = d.load(&t.class);
                let w = water.min((row.water * t.count / 3.).ceil());
                t.cargo.water = w;
                water -= w;
                let meals = stores.min(((t.count - w / row.water) * row.stores).floor());
                t.cargo.stores = meals;
                stores -= meals;
            }
        }
        Ok(())
    }
    pub fn create(&mut self) -> Res<()> {
        *self.ledger = Ledger { version: 1., ..Ledger::default() };
        for side in [Side::Axis, Side::Cw] {
            self.on(side, Self::set_up)?;
        }
        // §62.5. The printed extension follows the straight track from the
        // Crusader railhead to Bir Khamsa. The railhead itself is a rail hex.
        if self.w.group == 3 {
            for h in ["C3330", "C3229", "C3130", "C3029"] {
                self.ledger.cw.pipeline.insert(h.into(), true);
            }
        }
        self.refresh();
        Ok(())
    }
}
