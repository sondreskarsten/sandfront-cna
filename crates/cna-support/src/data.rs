//! The printed charts and scenario stocks from `sandfront-rules`.
use crate::ledger::Stock;
use crate::record::Dict;
use serde::Deserialize;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

macro_rules! file {
    ($name:literal) => {
        include_str!(concat!("../../../sandfront-rules/", $name, ".json"))
    };
}

pub(crate) static TABLES: &str = file!("tables_01");
pub(crate) static SCENARIOS: &str = file!("scenarios");

pub(crate) fn number(v: &Value) -> f64 {
    match v {
        Value::Number(n) => n.as_f64().unwrap_or(0.),
        Value::String(s) => s.parse().unwrap_or(0.),
        _ => 0.,
    }
}

#[derive(Debug, Clone, Copy)]
pub struct Load {
    pub cpa_infantry: f64,
    pub cpa_guns: f64,
    pub cpa_convoy: f64,
    pub toe_infantry: f64,
    pub ammo: f64,
    pub fuel: f64,
    pub stores: f64,
    pub water: f64,
    pub fuel_capacity: f64,
    pub fuel_rate: f64,
}

impl Load {
    pub fn get(&self, k: crate::ledger::Kind) -> f64 {
        use crate::ledger::Kind::*;
        match k {
            Ammo => self.ammo,
            Fuel => self.fuel,
            Stores => self.stores,
            Water => self.water,
        }
    }
    /// Truck points a load fills.
    pub fn space(&self, cargo: &Stock) -> f64 {
        crate::ledger::KINDS.into_iter().fold(0., |sum, k| sum + cargo.get(k) / self.get(k))
    }
}

#[derive(Debug, Clone, Copy)]
pub struct Ground {
    pub cp: f64,
    pub breakdown: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UnitType {
    nation: String,
    id_code: String,
    pub barrage: Option<f64>,
    anti_armor: Value,
    max_toe: Value,
}

impl UnitType {
    pub fn staff(&self) -> bool {
        self.max_toe["parenthesized"] == Value::Bool(true)
    }
    pub fn anti_armor(&self) -> bool {
        match &self.anti_armor {
            Value::Null => false,
            Value::Number(n) => n.as_f64() != Some(0.),
            _ => true,
        }
    }
}

#[derive(Debug, Clone, Copy, Default, Deserialize)]
pub struct Trucks {
    #[serde(default)]
    pub light: f64,
    #[serde(default)]
    pub medium: f64,
    #[serde(default)]
    pub heavy: f64,
}

impl Trucks {
    pub fn get(&self, class: &str) -> f64 {
        match class {
            "light" => self.light,
            "medium" => self.medium,
            _ => self.heavy,
        }
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Batch {
    ammo: f64,
    fuel: f64,
    stores: f64,
    water: f64,
}

impl Batch {
    pub fn stock(&self) -> Stock {
        Stock { ammo: self.ammo, fuel: self.fuel, stores: self.stores, water: self.water, ..Stock::default() }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct DumpRow {
    pub at: String,
    #[serde(flatten)]
    pub cargo: Batch,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(untagged)]
pub enum Dumps {
    List(Vec<DumpRow>),
    Count(f64),
}

#[derive(Debug, Clone, Deserialize)]
#[serde(untagged)]
pub enum Hexes {
    List(Vec<String>),
    Text(String),
}

impl Default for Hexes {
    fn default() -> Self {
        Hexes::List(vec![])
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Pool {
    pub active_dumps: Option<f64>,
    pub at: Hexes,
    #[serde(flatten)]
    pub cargo: Batch,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AirStocks {
    pub front_line_total: Batch,
    pub other_total: Batch,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Supply {
    pub dumps: Dumps,
    #[serde(default)]
    pub pool: Pool,
    #[serde(default)]
    pub front_line_total: Batch,
    #[serde(default)]
    pub other_total: Batch,
    pub air_abstracted: Option<AirStocks>,
    pub airfields_total: Option<Batch>,
    pub air_facilities_total: Option<Batch>,
    pub each_airfield: Option<Batch>,
    pub each_strip_basin_area: Option<Batch>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LandRow {
    pub at: String,
    pub first_line_trucks: Option<Trucks>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Shops {
    pub major: Vec<String>,
    pub temporary: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Source {
    pub supply: Supply,
    pub repair_facilities: Option<Shops>,
    pub trucks_first_line_italian_pool: Option<Trucks>,
    pub trucks_2nd_3rd_line: Dict<Trucks>,
    pub land: Vec<LandRow>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Adjust {
    pub axis_trucks: Trucks,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Group {
    pub axis: Source,
    pub commonwealth: Source,
}

/// Results that name a die range, such as `"11-42"`.
type Ranges = Vec<(f64, f64, f64)>;

pub struct Data {
    pub load: HashMap<&'static str, Load>,
    pub ground: HashMap<String, Ground>,
    pub ammo: HashMap<String, f64>,
    rates: HashMap<String, f64>,
    speeds: HashMap<String, f64>,
    shots: HashMap<String, f64>,
    units: HashMap<String, UnitType>,
    pub places: Dict<String>,
    pub bases: Vec<String>,
    pub groups: Vec<Group>,
    pub short_trucks: Trucks,
    pub cp_step: f64,
    pub siphon_cp: f64,
    pub village: [f64; 4],
    pub open: [f64; 4],
    pub field: [f64; 4],
    pub barrage: Vec<Ranges>,
    pub breakdown: Vec<(Option<f64>, Ranges)>,
    pub town_well: Vec<f64>,
    pub bir_well: Vec<f64>,
    pub town_dry: Vec<f64>,
    pub bir_dry: Vec<f64>,
    pub tons: [f64; 3],
    pub demolition: HashMap<i64, f64>,
    pub shops: Vec<(String, String)>,
    pub road_stages: HashMap<&'static str, f64>,
    off_map: Vec<([String; 2], Vec<f64>)>,
}

fn ranges(row: &Dict<String>) -> Ranges {
    row.iter()
        .map(|(result, range)| {
            let (lo, hi) = range.split_once('-').unwrap_or((range, range));
            (lo.parse().unwrap(), hi.parse().unwrap(), result.parse().unwrap_or(0.))
        })
        .collect()
}

pub fn result(rows: &Ranges, roll: f64) -> f64 {
    rows.iter().find(|(lo, hi, _)| roll >= *lo && roll <= *hi).map_or(0., |r| r.2)
}

fn weapon(name: &str) -> String {
    let name = name.to_lowercase();
    let mut rest = name.as_str();
    let mut out = String::new();
    let dotted = |s: &str| s.strip_prefix('.').unwrap_or(s).trim_start().to_owned();
    'text: while let Some(c) = rest.chars().next() {
        for word in ["cruisers", "cruiser", "special"] {
            if let Some(tail) = rest.strip_prefix(word) {
                rest = tail;
                continue 'text;
            }
        }
        if let Some(tail) = rest.strip_prefix("mk") {
            rest = &rest[rest.len() - dotted(tail).len()..];
            continue;
        }
        if let Some(tail) = rest.strip_prefix("mod") {
            let tail = dotted(tail);
            if tail.starts_with("37") {
                rest = &rest[rest.len() - tail.len() + 2..];
                continue;
            }
        }
        if c == '(' && let Some(end) = rest.find(')') {
            rest = &rest[end + 1..];
            continue;
        }
        for word in ["gun", "armoured", "armored"] {
            if let Some(tail) = rest.strip_prefix(word) {
                rest = tail;
                continue 'text;
            }
        }
        if c.is_ascii_lowercase() || c.is_ascii_digit() {
            out.push(c);
        }
        rest = &rest[c.len_utf8()..];
    }
    if out.ends_with('s') {
        out.pop();
    }
    out
}

fn alias(name: &str) -> Option<&'static str> {
    Some(match name {
        "matilda" => "matildaii",
        "stuart" => "stuartm3",
        "grant" => "grantm3",
        "valentine" => "valentineii",
        "105mmhowitzer" => "105mmsphowitzer",
        "semovente7518sp" => "7518sp",
        "105cmsp" => "105cmspk18",
        _ => return None,
    })
}

fn nation(name: &str) -> &'static str {
    match name {
        "Italian" => "it",
        "German" => "de",
        _ => "cw",
    }
}

impl Data {
    /// Chart 8.89. The stages between two places off the map.
    pub fn journey(&self, a: &str, b: &str, cpa: f64) -> f64 {
        let column = if cpa >= 25. { 0 } else if cpa >= 15. { 1 } else { 2 };
        self.off_map.iter().find(|(ends, _)| ends.iter().all(|e| e == a || e == b)).map_or(0., |(_, stages)| stages[column])
    }
    pub fn fuel_rate(&self, nation: &str, name: &str) -> f64 {
        let name = weapon(name);
        let find = |n: &str| self.rates.get(&format!("{nation}:{n}")).copied();
        find(&name).or_else(|| find(alias(&name)?)).unwrap_or(1.)
    }
    /// Ammunition for one shot of a gun (50.2).
    pub fn weapon_shot(&self, nation: &str, name: &str) -> Option<f64> {
        let name = weapon(name);
        let find = |n: &str| self.shots.get(&format!("{nation}:{n}")).copied();
        find(&name).or_else(|| find(alias(&name)?))
    }
    pub fn weapon_cpa(&self, nation: &str, name: &str) -> Option<f64> {
        let name = weapon(name);
        let find = |n: &str| self.speeds.get(&format!("{nation}:{n}")).copied();
        find(&name).or_else(|| find(alias(&name)?))
    }
    pub fn unit(&self, nation: &str, code: &str) -> Option<&UnitType> {
        self.units.get(&format!("{nation}:{code}"))
    }
    pub fn load(&self, class: &str) -> &Load {
        self.load.get(class).unwrap_or(&self.load["medium"])
    }
    pub fn base(&self, h: &str) -> bool {
        self.bases.iter().any(|b| b == h)
    }

    fn read() -> Data {
        #[derive(Deserialize)]
        struct Tables {
            tables: Vec<Value>,
        }
        let tables: Tables = serde_json::from_str(TABLES).unwrap();
        let chart = |id: &str| tables.tables.iter().find(|t| t["id"] == id).unwrap();
        let list = |v: &Value| -> Vec<f64> { v.as_array().unwrap().iter().map(number).collect() };
        let four = |v: &Value| -> [f64; 4] { list(v).try_into().unwrap() };
        let dict = |v: &Value| -> Dict<String> { serde_json::from_value(v.clone()).unwrap() };

        let truck = chart("54.2");
        let column = |row: &str, name: &str| {
            let i = truck["columns"].as_array().unwrap().iter().position(|c| c == name).unwrap();
            number(&truck["rows"][row][i])
        };
        let load = crate::ledger::TYPES.map(|t| {
            (t, Load {
                cpa_infantry: column(t, "cpa_infantry"),
                cpa_guns: column(t, "cpa_guns"),
                cpa_convoy: column(t, "cpa_supply_convoy"),
                toe_infantry: column(t, "toe_infantry"),
                ammo: column(t, "ammunition"),
                fuel: column(t, "fuel"),
                stores: column(t, "stores"),
                water: column(t, "water"),
                fuel_capacity: column(t, "fuel_capacity"),
                fuel_rate: column(t, "fuel_rate"),
            })
        });
        let ground = chart("8.37")["rows"].as_array().unwrap().iter().map(|r| {
            let cp = number(&r["cp_motorized"]);
            (r["terrain"].as_str().unwrap().replace(' ', "-"),
                Ground { cp: if cp == 0. { 2. } else { cp }, breakdown: number(&r["breakdown"]) })
        });
        let weapons: Value = serde_json::from_str(file!("weapons")).unwrap();
        let rates = weapons["weapons"].as_array().unwrap().iter().map(|w| {
            let rate = number(&w["fuel_rate"]);
            (format!("{}:{}", nation(w["nation"].as_str().unwrap()), weapon(w["name"].as_str().unwrap())),
                if rate == 0. { 1. } else { rate })
        });
        // 50.2: the dearest fire of which each weapon is capable.
        let shots = weapons["weapons"].as_array().unwrap().iter().filter(|w| w["class"] != "tank").map(|w| {
            let rate = if number(&w["barrage"]) != 0. { 4. } else if w["anti_armor"].as_f64().unwrap_or(0.) > 0. { 3. } else { 2. };
            (format!("{}:{}", nation(w["nation"].as_str().unwrap()), weapon(w["name"].as_str().unwrap())), rate)
        }).collect();
        let speeds = weapons["weapons"].as_array().unwrap().iter()
            .filter_map(|w| Some((format!("{}:{}", nation(w["nation"].as_str().unwrap()), weapon(w["name"].as_str().unwrap())), w["cpa"].as_f64()?)))
            .collect();
        #[derive(Deserialize)]
        struct UnitTypes {
            unit_types: Vec<UnitType>,
        }
        let units: UnitTypes = serde_json::from_str(file!("unit_types")).unwrap();
        let locations: Value = serde_json::from_str(file!("locations")).unwrap();
        let mut places = Dict::new();
        let mut bases = Vec::new();
        for row in locations["rows"].as_array().unwrap() {
            let name = row[0].as_str().unwrap();
            if let Some(h) = row[1][0].as_str() {
                places.insert(name.to_owned(), h.to_owned());
            }
            if name == "Cairo" || name == "Alexandria" {
                bases.extend(row[1].as_array().unwrap().iter().map(|h| h.as_str().unwrap().to_owned()));
            }
        }
        #[derive(Deserialize)]
        struct Scenarios {
            groups: Vec<Box<serde_json::value::RawValue>>,
        }
        let scenarios: Scenarios = serde_json::from_str(SCENARIOS).unwrap();
        let groups = scenarios.groups[..4].iter().map(|g| serde_json::from_str(g.get()).unwrap()).collect();
        #[derive(Deserialize)]
        struct Campaigns {
            short_campaign_adjustments: Adjust,
        }
        let campaigns: Campaigns = serde_json::from_str(scenarios.groups[4].get()).unwrap();
        let rules: Value = serde_json::from_str(file!("sandfront_rules_48-58")).unwrap();
        let rule = |id: &str| &rules["rules"].as_array().unwrap().iter().find(|r| r["id"] == id).unwrap()["params"];

        let barrage = ["1-2", "3-4", "5-6", "7-8", "9-10", "11-12", "13-14", "15-16", "17+"]
            .map(|c| ranges(&dict(&chart("12.6")["results"]["truck"][c]))).into();
        let breakdown = ["0-3", "4-10", "11-20", "21-30", "31-40", "41-50", "51-60", "61-70", "71+"]
            .map(|c| (c.split_once('-').map(|b| b.1.parse().unwrap()), ranges(&dict(&chart("21.38")["results_percent"][c])))).into();
        let cell = |v: &Value| v.as_str().map_or_else(|| v.to_string(), str::to_owned);
        let stages = |origin: &str| {
            chart("8.89")["rows"].as_array().unwrap().iter().find(|r| r[0] == origin && r[1] == "Nofilia")
                .map(|r| number(&r[2][0])).unwrap()
        };
        let tons = &chart("54.5")["tons"];
        Data {
            load: load.into(),
            ground: ground.collect(),
            ammo: chart("50.2")["logistics_played"].as_object().unwrap().iter()
                .map(|(k, v)| (k.clone(), number(v))).collect(),
            rates: rates.collect(),
            speeds,
            shots,
            units: units.unit_types.into_iter()
                .map(|u| (format!("{}:{}", nation(&u.nation), u.id_code), u)).collect(),
            places,
            bases,
            groups,
            short_trucks: campaigns.short_campaign_adjustments.axis_trucks,
            cp_step: number(&rule("49.13")["cp_per_step"]),
            siphon_cp: number(&rule("49.17")["cp"]),
            village: four(&chart("54.12")["rows"]["village"]),
            open: four(&chart("54.12")["rows"]["other terrain"]),
            field: four(&chart("54.12")["rows"]["not a dump"]),
            barrage,
            breakdown,
            town_well: list(&chart("52.7")["town"]),
            bir_well: list(&chart("52.7")["bir"]),
            town_dry: list(&chart("52.7")["depletion_check"]["town"]),
            bir_dry: list(&chart("52.7")["depletion_check"]["bir"]),
            tons: ["fuel point", "ammunition point", "stores point"].map(|k| number(&tons[k])),
            demolition: chart("54.17")["percent_destroyed"].as_object().unwrap().iter()
                .map(|(k, v)| (k.parse().unwrap(), number(v))).collect(),
            shops: chart("22.8")["rows"].as_array().unwrap().iter().map(|r| (cell(&r[4]), cell(&r[5]))).collect(),
            road_stages: [("Tripoli", stages("Tripoli")), ("Tunis", stages("Tunis"))].into(),
            off_map: chart("8.89")["rows"].as_array().unwrap().iter()
                .map(|r| ([cell(&r[0]).to_lowercase(), cell(&r[1]).to_lowercase()], list(&r[2]))).collect(),
        }
    }
}

pub fn data() -> &'static Data {
    static DATA: OnceLock<Data> = OnceLock::new();
    DATA.get_or_init(Data::read)
}

pub fn unique(list: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut seen = HashSet::new();
    list.into_iter().filter(|x| seen.insert(x.clone())).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn weapon_names_match_the_v1_keys() {
        for (name, key) in [
            ("A9 Cruiser", "a9"), ("Crusader Mk II", "crusaderii"), ("Pz III J(Special)", "pziiij"),
            ("7.5cm Lt Inf Gun", "75cmltinf"), ("Armoured Cars", "car"), ("47mm mod. 37", "47mm"),
        ] {
            assert_eq!(weapon(name), key, "{name}");
        }
    }

    #[test]
    fn charts_load() {
        let d = data();
        assert_eq!(d.load("light").toe_infantry, 0.5);
        assert_eq!(d.breakdown.last().unwrap().0, None);
        assert_eq!(d.road_stages["Tunis"], 4.);
        assert_eq!(d.tons, [0.125, 4., 1.]);
    }
}
