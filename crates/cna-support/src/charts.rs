//! The printed charts of the air, convoy and replacement rules.
use crate::data::{SCENARIOS, TABLES, number};
use crate::record::Dict;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use serde_json::value::RawValue;
use std::collections::{BTreeMap, HashMap};
use std::sync::OnceLock;

/// An inclusive range of a chart, such as `"11-42"`, `"66"` or `"46+"`.
pub type Band = Option<(f64, f64)>;

fn band(text: Option<&str>) -> Band {
    let text = text?;
    if let Some(low) = text.strip_suffix('+') {
        return Some((low.parse().ok()?, f64::INFINITY));
    }
    match text.split_once('-') {
        Some((low, high)) => Some((low.parse().ok()?, high.parse().ok()?)),
        None => text.parse().ok().map(|n| (n, n)),
    }
}

fn bands(list: &Value) -> Vec<Band> {
    list.as_array().into_iter().flatten().map(|v| band(v.as_str())).collect()
}

/// The column a value falls in, or -1.
pub fn column(columns: &[Band], value: f64) -> f64 {
    columns.iter().position(|b| b.is_some_and(|(low, high)| value >= low && value <= high)).map_or(-1., |i| i as f64)
}

/// Each result of a chart with its die range in every column.
#[derive(Debug, Clone, Default)]
pub struct Results(Vec<(f64, Vec<Band>)>);

impl Results {
    fn read(rows: &Value) -> Results {
        Results(rows.as_object().unwrap().iter().map(|(k, row)| {
            let n = match k.as_str() {
                "no effect" => 0.,
                "destroyed" | "reduced to track" | "reduced one level" => 1.,
                text => text[..text.find(|c: char| !c.is_ascii_digit()).unwrap_or(text.len())].parse().unwrap(),
            };
            (n, bands(row))
        }).collect())
    }
    pub fn at(&self, column: f64, roll: f64) -> f64 {
        if column < 0. {
            return 0.;
        }
        let i = column as usize;
        self.0.iter().find(|(_, row)| row.get(i).copied().flatten().is_some_and(|(low, high)| roll >= low && roll <= high))
            .map_or(0., |r| r.0)
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Missions {
    pub cap_or_strafe: Option<String>,
    pub scramble: Option<String>,
    pub bomb: Option<String>,
    pub strafe_or_bomb: Option<String>,
    pub reconnaissance: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Lift {
    pub toe_points: f64,
    pub supply_tons: f64,
    pub troops: Option<String>,
}

/// One line of an aircraft's characteristics, with its errata.
#[derive(Debug, Clone)]
pub struct Fit {
    pub range: f64,
    pub transfer_only: bool,
    pub tacair: f64,
    pub fights: bool,
    pub maneuver: f64,
    pub bombload: f64,
    pub torpedo: f64,
    pub fuel: f64,
    pub missions: Missions,
    pub transport: Option<Lift>,
}

#[derive(Debug, Clone)]
pub struct Plane {
    pub name: String,
    pub fighter: bool,
    pub boat: bool,
    pub dive: bool,
    pub level_bomber: bool,
    pub day_maneuver: Option<f64>,
    pub fits: Vec<Fit>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Withdrawal {
    pub number: usize,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub condition: String,
}

fn counts<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Dict<f64>, D::Error> {
    Ok(Dict::<Option<f64>>::deserialize(d)?.into_iter().map(|(k, n)| (k, n.unwrap_or(0.))).collect())
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Arrival {
    pub turns: [f64; 2],
    pub planes: Dict<f64>,
    /// A blank entry brings no aircraft.
    #[serde(deserialize_with = "counts")]
    pub italian: Dict<f64>,
    pub german: Dict<f64>,
    pub withdraw_squadrons: Vec<Withdrawal>,
}

pub struct OffMap {
    pub entry: String,
    pub name: String,
    pub distance: f64,
    pub maximum: f64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct AirForce {
    pub planes_total_refitted: Dict<[f64; 2]>,
    pub planes_refitted: Dict<f64>,
    pub crete_total_refitted: Dict<[f64; 2]>,
    pub squadrons: Vec<Station>,
    pub bases: Vec<Station>,
    pub pilots: Option<Dict<f64>>,
    pub pilots_italian: Option<Dict<f64>>,
    pub italian: Option<Box<AirForce>>,
    pub german: Option<Box<AirForce>>,
    /// The main wing lists a total, Malta a breakdown by aircraft.
    pub sgsu: Value,
    pub capacity_sgsu: Option<f64>,
    pub capacity_squadrons: Option<f64>,
    pub capacity: Value,
    pub aa_points: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Station {
    pub at: String,
    pub planes: Dict<f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct AirSide {
    pub air: AirForce,
    pub malta: AirForce,
    pub air_facilities: Value,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AirGroup {
    pub axis: AirSide,
    pub commonwealth: AirSide,
    #[serde(default)]
    pub air_facilities: Value,
}

pub struct Lane {
    pub origin: String,
    pub port: String,
    pub distances: Vec<Option<f64>>,
}

fn troops(v: &Value) -> Option<f64> {
    if v.is_string() { Some(0.) } else { v.as_f64() }
}

#[derive(Debug, Clone)]
pub struct PortRow {
    pub level: f64,
    pub inbound: f64,
    /// Stacking points of troops a port ships or takes in a stage (55.3),
    /// with 0 for one unit without stacking points.
    pub ships: Option<f64>,
    pub lands: Option<f64>,
    pub tons: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Period {
    number: Value,
    pub max: Option<f64>,
    pub max_per: Option<String>,
    pub first_turn: f64,
    pub last_turn: Option<f64>,
}

impl Period {
    pub fn number(&self) -> Option<f64> {
        self.number.as_f64()
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct PoolRow {
    pub item: String,
    pub periods: Vec<Period>,
    #[serde(default)]
    pub tons: f64,
}

#[derive(Debug, Clone, Deserialize)]
struct AxisPool {
    trucks: Vec<PoolRow>,
    german: Vec<PoolRow>,
    italian: Vec<PoolRow>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct TruckDraws {
    pub turns_1_30: Vec<[f64; 3]>,
    pub turns_31_107: Vec<[f64; 3]>,
    pub delay_turns: f64,
    pub max_share_arriving_at_alexandria: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct InfantryDraws {
    pub turns_3_30: Vec<f64>,
    pub turns_31_46: Vec<f64>,
    pub turns_47_102: Vec<f64>,
    pub turns_103_107: Vec<f64>,
}

#[derive(Debug, Clone, Deserialize)]
#[allow(non_snake_case)]
struct CommonwealthPool {
    A_trucks: TruckDraws,
    B_infantry: InfantryDraws,
    C_equipment: Vec<PoolRow>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Reinforcement {
    pub turn: f64,
    pub stage: f64,
    #[serde(default)]
    pub nation: String,
    #[serde(default)]
    pub action: String,
    #[serde(default)]
    pub trucks: Option<Dict<f64>>,
    pub units: Value,
}

impl Reinforcement {
    pub fn names(&self, unit: &str) -> bool {
        self.units.as_array().is_some_and(|list| list.iter().any(|u| u["unit"] == unit))
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct Reinforcements {
    pub axis: Vec<Reinforcement>,
    pub commonwealth: Vec<Reinforcement>,
}

/// A model of the 4.48 weapon charts.
#[derive(Debug, Clone, Serialize)]
pub struct Arm {
    pub name: String,
    pub nation: String,
    pub class: String,
    pub cpa: f64,
    pub fuel_rate: f64,
    pub anti_air: f64,
    pub armor: f64,
}

pub struct Counter {
    pub anti_air: f64,
    pub armor: f64,
    pub anti_armor: bool,
    pub attack: f64,
    pub defence: f64,
    /// The weapons the chart lets the unit hold, with the most points of
    /// each (4.46).
    pub lines: Vec<(String, f64)>,
}

/// One kind of desert raid (§§27.52–27.58).
#[derive(Debug, Clone)]
pub struct Raid {
    pub cp: f64,
    pub success: Vec<f64>,
    pub eliminated: Vec<f64>,
    pub loss: f64,
}

#[derive(Debug, Clone)]
pub struct RaidRules {
    pub pipe: Raid,
    pub field: Raid,
    pub planes: Raid,
    pub dump: Raid,
    pub convoy: Raid,
    pub sas_cp: f64,
    pub sas_rest: f64,
}

pub struct Charts {
    pub planes: Vec<Plane>,
    pub squadrons: [[f64; 2]; 4],
    pub off_map: Vec<OffMap>,
    pub africa: Vec<(String, String, f64)>,
    pub sea_columns: Vec<String>,
    pub sea_rows: Vec<(String, Vec<Option<f64>>)>,
    pub refit: Vec<(Band, f64)>,
    pub scramble: (Vec<Band>, Vec<f64>),
    pub strafe: (Vec<Band>, Results),
    pub bomb_columns: Vec<Band>,
    pub torpedo_columns: Vec<Band>,
    pub barrage_columns: Vec<Band>,
    pub targets: HashMap<String, Results>,
    pub convoy_loss: Results,
    pub mining: (Vec<Band>, Vec<f64>),
    pub scouting: (Vec<Band>, Vec<f64>),
    pub search: Vec<f64>,
    pub convoy_sizes: Vec<(String, f64, f64)>,
    pub malta_levels: (Vec<String>, Vec<Vec<Value>>),
    pub malta_rolls: HashMap<i64, Vec<Option<Vec<f64>>>>,
    pub malta_repair: Vec<f64>,
    pub maneuver: (Vec<Band>, Vec<f64>),
    pub kill: Vec<f64>,
    pub flak_columns: Vec<Band>,
    pub flak_bombers: (Results, Results),
    pub flak_fighters: Results,
    pub cw_pilots: HashMap<i64, [f64; 4]>,
    pub it_pilots: HashMap<i64, [f64; 4]>,
    pub de_pilots: HashMap<i64, [f64; 4]>,
    pub cw_planes: Vec<Arrival>,
    pub axis_planes: Vec<Arrival>,
    pub groups: Vec<AirGroup>,
    pub ports: HashMap<String, PortRow>,
    pub port_places: Vec<(String, Vec<String>)>,
    pub cities: HashMap<&'static str, Vec<String>>,
    pub rates: Vec<String>,
    pub levels: HashMap<String, [f64; 2]>,
    pub lanes: Vec<Lane>,
    pub sas: Vec<f64>,
    pub raids: RaidRules,
    pub courses: Vec<f64>,
    pub axis_trucks: Vec<PoolRow>,
    pub german: Vec<PoolRow>,
    pub italian: Vec<PoolRow>,
    pub equipment: Vec<PoolRow>,
    pub truck_draws: TruckDraws,
    pub infantry_draws: InfantryDraws,
    pub short_equipment: Dict<f64>,
    pub short_trucks: Dict<f64>,
    pub reinforcements: Reinforcements,
    pub arms: Vec<Arm>,
    pub counters: HashMap<String, Counter>,
    pub flak_ammo: f64,
}

pub const MONTHS: [&str; 12] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

fn value_of(v: &Value) -> f64 {
    match v {
        Value::Object(o) => number(&o["value"]),
        Value::String(_) => 0.,
        v => number(v),
    }
}

fn plane(row: &Value) -> Plane {
    let fix = &row["erratum"];
    let name = row["name"].as_str().unwrap().to_owned();
    let has = |list: &[&str]| list.iter().any(|x| name.contains(x));
    let fits = row["configurations"].as_array().unwrap().iter().map(|c| {
        let mut missions: Missions = serde_json::from_value(c["missions"].clone()).unwrap();
        if fix["remove_mission"] == "strafe_or_bomb" {
            missions.strafe_or_bomb = None;
        }
        let fixed = |k: &str| if fix[k].is_null() { number(&c[k]) } else { number(&fix[k]) };
        Fit {
            range: fixed("range"),
            transfer_only: !c["range_use"].is_null(),
            tacair: number(&c["tacair"]),
            fights: c["may_initiate_air_combat"] == Value::Bool(true),
            maneuver: number(&c["maneuver"]),
            bombload: number(&c["bombload"]),
            torpedo: number(&c["torpedo"]),
            fuel: fixed("fuel"),
            missions,
            transport: c.get("transport").map(|t| serde_json::from_value(t.clone()).unwrap()),
        }
    }).collect();
    Plane {
        fighter: row["class"] == "fighter",
        boat: has(&["Sunderland", "Ar. 196", "Cant Z. 50"]),
        dive: has(&["Skua", "Ju. 87"]),
        level_bomber: has(&["He. 111", "Ju. 88D", "Fw. 200"]),
        day_maneuver: fix["maneuver_day"].as_f64(),
        fits,
        name,
    }
}

impl Charts {
    pub fn place(&self, name: &str) -> &[String] {
        self.cities.get(name).map_or(&[], Vec::as_slice)
    }
    pub fn rear(&self) -> Vec<String> {
        [self.place("Cairo"), self.place("Alexandria")].concat()
    }

    fn read() -> Charts {
        #[derive(Deserialize)]
        struct Tables {
            tables: Vec<Box<RawValue>>,
        }
        #[derive(Deserialize)]
        struct Id {
            id: String,
        }
        let list: Tables = serde_json::from_str(TABLES).unwrap();
        let tables: HashMap<String, &str> = list.tables.iter()
            .map(|t| (serde_json::from_str::<Id>(t.get()).unwrap().id, t.get())).collect();
        let raw = |id: &str| -> Value { serde_json::from_str(tables[id]).unwrap() };
        fn list_of(v: &Value) -> Vec<f64> {
            v.as_array().unwrap().iter().map(number).collect()
        }
        let rules: Value = typed(include_str!("../../../sandfront-rules/sandfront_rules_25-32.json"));
        let rule = |id: &str| &rules["rules"].as_array().unwrap().iter().find(|r| r["id"] == id).unwrap()["params"];
        let raid = |id: &str| {
            let r = rule(id);
            let faces = |v: &Value| if v.is_null() { vec![] } else { list_of(v) };
            Raid {
                cp: number(&r["cp"]),
                success: faces(&r["success_on"]),
                eliminated: ["raider_eliminated_on", "guarded_eliminated_on"].iter().flat_map(|k| faces(&r[*k])).collect(),
                loss: ["loss_pct", "loss_pct_min"].iter().map(|k| number(&r[*k])).sum(),
            }
        };
        let texts = |v: &Value| -> Vec<String> { v.as_array().unwrap().iter().map(|x| x.as_str().unwrap_or("").to_owned()).collect() };
        fn typed<T: DeserializeOwned>(text: &str) -> T {
            serde_json::from_str(text).unwrap()
        }
        let rolls = |v: &Value| -> HashMap<i64, [f64; 4]> {
            v.as_object().unwrap().iter().map(|(k, row)| (k.parse().unwrap(), list_of(row).try_into().unwrap())).collect()
        };

        let aircraft: Value = typed(include_str!("../../../sandfront-rules/aircraft.json"));
        let sizes = raw("35.23");
        let off_map = raw("36.53");
        let med = raw("37.4");
        let refit = raw("38.37");
        let scramble = raw("40.4");
        let strafe = raw("40.8");
        let bombs = raw("41.5");
        let mining = raw("41.52");
        let scouting = raw("42.27");
        let search = raw("42.53");
        let commitment = raw("44.41");
        let malta = raw("44.42");
        let maneuver = raw("45.4");
        let flak = raw("46.3");
        let axis_pilots = raw("34.89");
        let ports = raw("55.3");
        let rates = raw("56.4");
        #[derive(Deserialize)]
        struct Arrivals {
            arrivals: Vec<Arrival>,
        }
        #[derive(Deserialize)]
        struct Levels {
            rows: Dict<Vec<Value>>,
        }
        #[derive(Deserialize)]
        struct Sizes {
            size_answers_tons: Dict<(f64, Option<f64>)>,
        }
        #[derive(Deserialize)]
        struct Scenarios {
            groups: Vec<Box<RawValue>>,
        }
        #[derive(Deserialize)]
        struct Short {
            commonwealth_production_reduced_to: Dict<f64>,
            axis_trucks: Dict<f64>,
        }
        #[derive(Deserialize)]
        struct Campaigns {
            short_campaign_adjustments: Short,
        }
        let scenarios: Scenarios = typed(SCENARIOS);
        let campaigns: Campaigns = typed(scenarios.groups[4].get());
        let pool: AxisPool = typed(tables["20.66"]);
        let cw: CommonwealthPool = typed(tables["20.78"]);
        let locations: Value = typed(include_str!("../../../sandfront-rules/locations.json"));
        let weapons: Value = typed(include_str!("../../../sandfront-rules/weapons.json"));
        let units: Value = typed(include_str!("../../../sandfront-rules/unit_types.json"));
        let rows = locations["rows"].as_array().unwrap();
        let hexes = |name: &str| rows.iter().find(|r| r[0] == name).map(|r| texts(&r[1])).unwrap();
        let mut port_places: Vec<(String, Vec<String>)> = rows.iter().filter(|r| r[3] == Value::Bool(true))
            .map(|r| (r[0].as_str().unwrap().to_owned(), texts(&r[1]))).collect();
        port_places.push(("Tripoli".into(), vec![]));
        let mut months: Vec<String> = Vec::new();
        for year in ["1940", "1941", "1942"] {
            months.extend(MONTHS.iter().filter_map(|m| rates["months"][year][m].as_str().map(str::to_owned)));
        }
        let ammunition = raw("50.2");
        Charts {
            planes: aircraft["aircraft"].as_array().unwrap().iter().map(plane).collect(),
            squadrons: [0, 1, 2, 3].map(|i| [number(&sizes["rows"][i][1]), number(&sizes["rows"][i][3])]),
            off_map: off_map["rows"].as_array().unwrap().iter().map(|r| OffMap {
                entry: r[0].as_str().unwrap().into(),
                name: r[1].as_str().unwrap().into(),
                distance: number(&r[2]),
                maximum: r[3].as_f64().unwrap_or(999.),
            }).collect(),
            africa: med["axis_north_africa"].as_array().unwrap().iter()
                .map(|r| (r[0].as_str().unwrap().into(), r[1].as_str().unwrap().into(), number(&r[2]))).collect(),
            sea_columns: texts(&med["mediterranean"]["columns"]),
            sea_rows: med["mediterranean"]["rows"].as_array().unwrap().iter()
                .map(|r| (r[0].as_str().unwrap().into(), r.as_array().unwrap().iter().map(Value::as_f64).collect())).collect(),
            refit: refit["by_squadron"]["percent"].as_object().unwrap().iter()
                .map(|(k, v)| (band(Some(k)), number(v))).collect(),
            scramble: (bands(&scramble["distance_hexes"]), list_of(&scramble["scramble"])),
            strafe: (bands(&strafe["columns"]), Results::read(&strafe["results"])),
            bomb_columns: bands(&bombs["columns"]),
            torpedo_columns: bands(&bombs["torpedo_points_columns"]),
            barrage_columns: bands(&bombs["barrage_points_columns"]),
            convoy_loss: Results::read(&bombs["targets"]["Axis naval convoy"]),
            targets: bombs["targets"].as_object().unwrap().iter().map(|(k, v)| (k.clone(), Results::read(v))).collect(),
            mining: (bands(&mining["average_bombload_of_six_planes"]), list_of(&mining["mined"])),
            scouting: (bands(&scouting["roll"]), scouting["battalion_equivalents_revealed"].as_array().unwrap().iter()
                .map(|n| n.as_f64().unwrap_or(f64::INFINITY)).collect()),
            search: list_of(&search["success"]),
            convoy_sizes: typed::<Sizes>(tables["42.53"]).size_answers_tons.into_iter()
                .map(|(k, (low, high))| (k, low, high.unwrap_or(f64::INFINITY))).collect(),
            malta_levels: (texts(&commitment["columns"]), typed::<Levels>(tables["44.41"]).rows.into_values().collect()),
            malta_rolls: malta["rows"].as_object().unwrap().iter()
                .map(|(k, row)| (k.parse().unwrap(), serde_json::from_value(row.clone()).unwrap())).collect(),
            malta_repair: list_of(&raw("44.5")["levels_built_or_repaired"]),
            maneuver: (bands(&maneuver["maneuver_difference"]), list_of(&maneuver["adjustment"])),
            kill: list_of(&raw("45.5")["kill"]),
            flak_columns: bands(&flak["columns"]),
            flak_bombers: (Results::read(&flak["other_missions"]["destroyed"]), Results::read(&flak["other_missions"]["aborted"])),
            flak_fighters: Results::read(&flak["fighter_missions"]["destroyed"]),
            cw_pilots: rolls(&raw("34.88")["rows"]),
            it_pilots: rolls(&axis_pilots["italian"]["rows"]),
            de_pilots: rolls(&axis_pilots["german"]["rows"]),
            cw_planes: typed::<Arrivals>(tables["34.86"]).arrivals,
            axis_planes: typed::<Arrivals>(tables["34.87"]).arrivals,
            groups: scenarios.groups[..4].iter().map(|g| typed(g.get())).collect(),
            ports: ports["rows"].as_object().unwrap().iter().map(|(k, r)| (k.clone(), PortRow {
                level: number(&r[0]),
                inbound: r[1].as_f64().unwrap_or(0.),
                ships: troops(&r[2]),
                lands: troops(&r[1]),
                tons: number(&r[3]),
            })).collect(),
            port_places,
            cities: [("Cairo", hexes("Cairo")), ("Alexandria", hexes("Alexandria"))].into(),
            rates: months,
            levels: raw("56.5")["levels"].as_object().unwrap().iter()
                .map(|(k, v)| (k.clone(), list_of(v).try_into().unwrap())).collect(),
            lanes: raw("56.18")["rows"].as_array().unwrap().iter().map(|r| {
                let (origin, port) = r[1].as_str().unwrap().split_once(" to ").unwrap();
                Lane {
                    origin: origin.into(),
                    port: port.into(),
                    distances: r.as_array().unwrap().iter().map(Value::as_f64).collect(),
                }
            }).collect(),
            sas: raw("27.93")["rows"].as_array().unwrap().iter().map(|r| number(&r[1])).collect(),
            raids: RaidRules {
                pipe: raid("27.52"), field: raid("27.53"), planes: raid("27.54"), dump: raid("27.55"), convoy: raid("27.58"),
                sas_cp: number(&rule("27.87")["cp"]), sas_rest: number(&rule("27.87")["min_stages_between"]),
            },
            courses: raw("17.6")["rows"].as_array().unwrap().iter().map(|r| number(&r[1])).collect(),
            axis_trucks: pool.trucks,
            german: pool.german,
            italian: pool.italian,
            equipment: cw.C_equipment,
            truck_draws: cw.A_trucks,
            infantry_draws: cw.B_infantry,
            short_equipment: campaigns.short_campaign_adjustments.commonwealth_production_reduced_to,
            short_trucks: campaigns.short_campaign_adjustments.axis_trucks,
            reinforcements: typed(include_str!("../../../sandfront-rules/reinforcements.json")),
            arms: weapons["weapons"].as_array().unwrap().iter().map(|w| Arm {
                name: w["name"].as_str().unwrap().into(),
                nation: w["nation"].as_str().unwrap().into(),
                class: w["class"].as_str().unwrap().into(),
                cpa: if w["cpa"].is_string() { f64::NAN } else { number(&w["cpa"]) },
                fuel_rate: number(&w["fuel_rate"]),
                anti_air: value_of(&w["anti_air"]),
                armor: value_of(&w["armor_protection"]),
            }).collect(),
            counters: units["unit_types"].as_array().unwrap().iter().map(|u| {
                (format!("{}/{}", u["nation"].as_str().unwrap(), u["id_code"].as_str().unwrap()), Counter {
                    anti_air: value_of(&u["anti_air"]),
                    armor: value_of(&u["armor_protection"]),
                    anti_armor: !u["anti_armor"].is_null() && u["anti_armor"] != 0,
                    attack: u["close_assault_attack"].as_f64().unwrap_or(0.),
                    defence: u["close_assault_defense"].as_f64().unwrap_or(0.),
                    lines: u["assignable_toe"].as_array().into_iter().flatten()
                        .map(|l| (l["class"].as_str().unwrap().into(), l["max"].as_f64().unwrap_or(0.))).collect(),
                })
            }).rev().collect(),
            flak_ammo: number(&ammunition["logistics_played"]["anti-aircraft fire at one target group"]),
        }
    }
}

pub fn charts() -> &'static Charts {
    static CHARTS: OnceLock<Charts> = OnceLock::new();
    CHARTS.get_or_init(Charts::read)
}

/// The full name of a nation in the charts.
pub fn nation(code: &str) -> &'static str {
    match code {
        "it" => "Italian",
        "de" => "German",
        "cw" => "Commonwealth",
        _ => "",
    }
}

pub type Turns = BTreeMap<u32, f64>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_chart_reads() {
        let d = charts();
        assert_eq!((d.german.len(), d.italian.len(), d.equipment.len()), (23, 20, 24));
        assert_eq!((d.lanes.len(), d.rates.len(), d.groups.len()), (6, 28, 4));
        assert_eq!(d.convoy_loss.at(column(&d.bomb_columns, 25.), 55.), 5.);
        assert_eq!(d.targets.len(), 7);
        let opening = &d.groups[0];
        assert_eq!((opening.axis.air.sgsu.as_u64(), opening.commonwealth.air.sgsu.as_u64()), (Some(39), Some(14)));
        assert!(opening.commonwealth.malta.sgsu.is_object());
        assert!(d.groups[1..].iter().all(|g| g.axis.air.sgsu.is_null() && g.commonwealth.air.sgsu.is_null()));
    }
}
