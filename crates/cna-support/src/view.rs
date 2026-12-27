//! The land board as the support ledger reads it.
use crate::data::{Data, data};
use crate::record::Dict;
use cna_data::scenario::Side;
use serde::de::IgnoredAny;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use std::sync::atomic::{AtomicU32, Ordering};

static SERIAL: AtomicU32 = AtomicU32::new(1);

fn or_default<'de, D: Deserializer<'de>, T: Deserialize<'de> + Default>(d: D) -> Result<T, D::Error> {
    Ok(Option::<T>::deserialize(d)?.unwrap_or_default())
}

#[derive(Debug, Clone, Deserialize)]
#[serde(untagged)]
enum Place {
    Hex { hex: String },
    Port { port: String },
    Box { r#box: String },
    Transit { transit: Road },
    Other(IgnoredAny),
}

/// A journey between the off-map boxes and the map, `done` stages old.
#[derive(Debug, Clone, Deserialize)]
pub struct Road {
    pub from: String,
    pub to: String,
    pub done: f64,
}

/// What JavaScript takes for true.
fn truth<'de, D: Deserializer<'de>>(d: D) -> Result<bool, D::Error> {
    Ok(match Value::deserialize(d)? {
        Value::Null => false,
        Value::Bool(b) => b,
        Value::Number(n) => n.as_f64() != Some(0.),
        Value::String(s) => !s.is_empty(),
        _ => true,
    })
}

#[derive(Debug, Clone, Deserialize)]
pub struct Weapon {
    pub weapon: String,
    pub points: f64,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Cohesion {
    #[serde(default)]
    pub level: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Piece {
    pub id: String,
    pub side: Side,
    #[serde(default, deserialize_with = "or_default")]
    pub name: String,
    #[serde(default, deserialize_with = "or_default")]
    pub kind: String,
    #[serde(default, deserialize_with = "or_default")]
    pub unit_type: String,
    #[serde(default, deserialize_with = "or_default")]
    pub nation: String,
    #[serde(default, deserialize_with = "or_default")]
    pub id_code: String,
    #[serde(default, deserialize_with = "or_default")]
    pub equivalent: String,
    #[serde(default)]
    location: Option<Place>,
    #[serde(default, deserialize_with = "or_default")]
    pub toe: f64,
    #[serde(default, deserialize_with = "or_default")]
    pub cp_spent: f64,
    #[serde(default)]
    cpa: Value,
    /// The CPA of its slowest weapon, where the counter's is another (4.46).
    #[serde(default)]
    pace: Value,
    #[serde(default, deserialize_with = "or_default")]
    pub motorised: f64,
    #[serde(default, deserialize_with = "or_default")]
    pub carriable: String,
    #[serde(default, deserialize_with = "or_default")]
    pub weapons: Vec<Weapon>,
    #[serde(default, deserialize_with = "or_default")]
    pub cohesion: Cohesion,
    #[serde(default)]
    pub attached_to: Option<String>,
    #[serde(default)]
    pub parent: Option<String>,
    #[serde(default)]
    guard: Option<String>,
    #[serde(default, deserialize_with = "or_default")]
    pub shell: bool,
    #[serde(default, deserialize_with = "or_default")]
    pub abbreviation: String,
    #[serde(default, deserialize_with = "or_default")]
    pub vehicle: String,
    #[serde(default, deserialize_with = "or_default")]
    pub status: String,
    #[serde(default)]
    pub morale: Option<f64>,
    #[serde(default)]
    pub max_morale: Option<f64>,
    #[serde(default)]
    pub toe_max: Option<f64>,
    #[serde(default, deserialize_with = "truth")]
    pub engineer: bool,
    #[serde(default, deserialize_with = "truth")]
    pub engineering: bool,
    #[serde(default, deserialize_with = "truth")]
    pub engaged: bool,
    #[serde(default, deserialize_with = "truth")]
    pub contact: bool,
    #[serde(default, deserialize_with = "truth")]
    pub infantry_work: bool,
    #[serde(skip)]
    pub face: Face,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Minefield {
    pub side: Side,
}

/// What follows from the counter, worked out once for each board.
#[derive(Debug, Clone, Default)]
pub struct Face {
    pub cpa: f64,
    pub infantry: bool,
    pub engineer: bool,
    /// An engineer or construction unit by its type.
    pub crew: bool,
    pub fuel_rate: f64,
    /// What its tanks hold: each weapon's rate for its own allowance (49.14).
    pub fuel_tank: f64,
    pub shot: f64,
    pub max_shot: f64,
    /// One shot of every weapon it has (63.92, 64.73).
    pub full_shot: f64,
}

impl Piece {
    /// The unit as it would stand in `hex`.
    pub fn placed(&self, hex: &str) -> Piece {
        Piece { location: Some(Place::Hex { hex: hex.into() }), ..self.clone() }
    }
    pub fn hex(&self) -> Option<&str> {
        match &self.location {
            Some(Place::Hex { hex }) => Some(hex),
            _ => None,
        }
    }
    pub fn port(&self) -> Option<&str> {
        match &self.location {
            Some(Place::Port { port }) => Some(port),
            _ => None,
        }
    }
    /// Whether the counter is off the board, eliminated.
    pub fn lost(&self) -> bool {
        matches!(self.location, None | Some(Place::Other(_)))
    }
    /// Its journey off the map (8.84).
    pub fn road(&self) -> Option<&Road> {
        match &self.location {
            Some(Place::Transit { transit }) => Some(transit),
            _ => None,
        }
    }
    /// The off-map box it stands in, by its name on chart 8.89.
    pub fn off_map_box(&self) -> Option<&str> {
        match &self.location {
            Some(Place::Box { r#box }) => Some(if r#box == "tunisia" { "tunis" } else { r#box }),
            _ => None,
        }
    }
    /// The supply dump of the off-map box it stands in (8.88).
    pub fn depot(&self) -> Option<&'static str> {
        match &self.location {
            Some(Place::Box { r#box }) if self.kind == "combat" || self.kind == "hq" => match r#box.as_str() {
                "tripoli" => Some("Tripoli"),
                "tunisia" => Some("Tunisia"),
                _ => None,
            },
            _ => None,
        }
    }
    /// The hex of a combat unit with strength left.
    pub fn land(&self) -> Option<&str> {
        self.hex().filter(|_| self.kind == "combat" && self.toe > 0.)
    }
    pub fn weapon_points(&self) -> f64 {
        self.weapons.iter().fold(0., |n, w| n + w.points)
    }
    /// The most CP it may spend, or infinity when none is printed.
    pub fn cp_limit(&self) -> f64 {
        match self.allowance() {
            Value::Number(n) => n.as_f64().unwrap_or(f64::INFINITY),
            Value::String(s) if s.starts_with(|c: char| c.is_ascii_digit()) => leading(self.allowance()),
            _ => f64::INFINITY,
        }
    }
    pub fn at(&self) -> &str {
        self.hex().unwrap_or("")
    }
    /// Where the trucks attached to it stand (8.98).
    pub fn lorry_park(&self) -> Option<&str> {
        let unit = matches!(self.kind.as_str(), "combat" | "hq" | "ground-support");
        self.hex().or_else(|| self.depot()).or_else(|| (self.road().is_some() || self.off_map_box().is_some()).then_some(crate::map::OFF_MAP)).filter(|_| unit)
    }
    pub fn fights(&self) -> bool {
        (self.kind == "combat" || self.kind == "hq") && self.hex().is_some()
    }
    pub fn pasta(&self) -> bool {
        self.nation == "it" && self.equivalent == "battalion"
    }
    pub fn vehicle(&self) -> bool {
        self.kind == "hq" || !self.face.infantry || self.motorised > 0.
    }
    /// Engineers that lead others through a minefield (26.24), not a
    /// company, or a battalion with six Scorpion points.
    pub fn leads_through_mines(&self) -> bool {
        let flails = self.weapons.iter().filter(|w| w.weapon == "Scorpion").fold(0., |n, w| n + w.points);
        self.face.engineer && self.equivalent != "company" || flails >= 6.
    }
    /// A prisoners' guard, whose stores are given with the prisoners' (51.17).
    pub fn is_guard(&self) -> bool {
        self.guard.is_some()
    }
    pub fn stores_need(&self) -> f64 {
        if self.kind == "hq" || self.face.crew { 1. } else { 4. * self.toe }
    }
    pub fn fuel_issue(&self) -> f64 {
        self.face.fuel_tank
    }
    fn allowance(&self) -> &Value {
        if self.pace.is_null() { &self.cpa } else { &self.pace }
    }

    fn face(&self, d: &Data) -> Face {
        let kind = self.unit_type.to_lowercase();
        let crew = kind.contains("engineer") || kind.contains("construction");
        let infantry = crew || kind.contains("infantry");
        // Construction companies build roads and railways only (24.61); of
        // the headquarters only the Commonwealth's build like a battalion.
        let engineer = kind.contains("engineer") || self.engineer && self.kind != "hq"
            || self.kind == "hq" && self.side == Side::Cw && self.name.contains("^E");
        let shot = self.shot(d, infantry);
        let mut face = Face { cpa: leading(self.allowance()), infantry, engineer, crew, shot, ..Face::default() };
        let speed = leading(&self.cpa);
        face.fuel_rate = self.fuel_rate(d, infantry, |_| 1., 1.);
        face.fuel_tank = self.fuel_rate(d, infantry, |w| (d.weapon_cpa(&self.nation, w).unwrap_or(speed) / 5.).ceil(), (speed / 5.).ceil());
        face.max_shot = self.max_shot(d, shot);
        let mut rest = self.toe;
        for w in &self.weapons {
            let n = rest.min(w.points);
            face.full_shot += n * d.weapon_shot(&self.nation, &w.weapon).unwrap_or(face.max_shot);
            rest -= n;
        }
        face.full_shot += rest * face.max_shot;
        face
    }
    /// Fuel for its points, each weapon's rate times `steps`; `other` for points without a listed weapon.
    fn fuel_rate(&self, d: &Data, infantry: bool, steps: impl Fn(&str) -> f64, other: f64) -> f64 {
        let name = self.name.to_lowercase();
        if self.toe == 0. || self.kind == "raider" || cna_data::oa::motorcycle(&self.id) || name.contains("camel")
            || !self.carriable.is_empty() && self.motorised > 0.
        {
            return 0.;
        }
        let (mut cost, mut rest) = (0., self.toe);
        for w in &self.weapons {
            let n = rest.min(w.points);
            cost += n * d.fuel_rate(&self.nation, &w.weapon) * steps(&w.weapon);
            rest -= n;
        }
        if self.kind == "hq" && d.unit(&self.nation, &self.id_code).is_some_and(|u| u.staff()) {
            return cost;
        }
        cost + other * if infantry { self.motorised.max(0.) } else { rest }
    }
    fn shot(&self, d: &Data, infantry: bool) -> f64 {
        let name = self.name.to_lowercase();
        // A headquarters whose strength consists of guns (e.g. the
        // Libyan regimental 65/17) pays for the weapons firing, §50.2.
        let guns = self.kind == "hq" && self.toe > 0. && self.weapon_points() == self.toe
            && self.weapons.iter().all(|w| d.weapon_shot(&self.nation, &w.weapon).is_some());
        if !infantry && self.kind != "hq" || guns {
            d.ammo["close assault, armor"]
        } else if word(&name, "mg") || ["machinegun", "machine gun", "machine-gun", "heavy weapons"].iter().any(|w| name.contains(w)) {
            d.ammo["close assault, machinegun infantry"]
        } else {
            d.ammo["close assault, other infantry"]
        }
    }
    fn max_shot(&self, d: &Data, shot: f64) -> f64 {
        let text = format!("{} {}", self.unit_type, self.name).to_lowercase();
        if text.contains("artillery") || text.contains("howitzer") || word(&text, "arty") || text.contains("field regt") {
            return 4.;
        }
        if anti(&text, "tank") || word(&text, "at") {
            return 3.;
        }
        let Some(u) = d.unit(&self.nation, &self.id_code) else { return shot };
        let barrage = if u.barrage.unwrap_or(0.) != 0. { 4. } else { 0. };
        let armor = if u.anti_armor() { 3. } else { 0. };
        shot.max(barrage).max(armor)
    }
}

/// `anti`, one more character, then `what`, in lower-case text.
pub fn anti(text: &str, what: &str) -> bool {
    text.match_indices("anti").any(|(i, _)| {
        let mut rest = text[i + 4..].chars();
        rest.next().is_some() && rest.as_str().starts_with(what)
    })
}

/// A whole word in lower-case text.
pub fn word(text: &str, what: &str) -> bool {
    let inner = |c: char| c.is_ascii_alphanumeric() || c == '_';
    text.match_indices(what).any(|(i, _)| {
        !text[..i].chars().next_back().is_some_and(inner) && !text[i + what.len()..].chars().next().is_some_and(inner)
    })
}

fn leading(cpa: &Value) -> f64 {
    match cpa {
        Value::Number(n) => n.as_f64().unwrap_or(0.),
        Value::String(s) => {
            let end = s.find(|c: char| !c.is_ascii_digit() && c != '.').unwrap_or(s.len());
            s[..end].parse().unwrap_or(0.)
        }
        _ => 0.,
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Sheets {
    #[serde(default, deserialize_with = "or_default")]
    pub sheets: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(untagged)]
pub enum Weather {
    Name(String),
    Storm {
        #[serde(default)]
        rainstorm: Option<Sheets>,
        #[serde(default)]
        sandstorm: Option<Sheets>,
    },
}

impl Default for Weather {
    fn default() -> Self {
        Weather::Name(String::new())
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Built {
    #[serde(default)]
    pub roads: Vec<[String; 2]>,
    #[serde(default)]
    pub railroads: Vec<[String; 2]>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Wrecked {
    pub side: Side,
    pub weapon: String,
    pub points: f64,
    #[serde(default)]
    pub towed: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Sides<T> {
    #[serde(default = "none")]
    pub axis: Option<T>,
    #[serde(default = "none")]
    pub cw: Option<T>,
}

fn none<T>() -> Option<T> {
    None
}

impl<T> Default for Sides<T> {
    fn default() -> Self {
        Sides { axis: None, cw: None }
    }
}

impl<T> Sides<T> {
    pub fn get(&self, side: Side) -> Option<&T> {
        match side {
            Side::Axis => self.axis.as_ref(),
            Side::Cw => self.cw.as_ref(),
        }
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Warship {
    #[serde(deserialize_with = "or_default")]
    pub guns: f64,
    #[serde(deserialize_with = "or_default")]
    pub aa: f64,
}

/// Anti-tank guns a unit may take beyond its own points (§§19.8, 19.9).
#[derive(Debug, Clone, Deserialize)]
pub struct GunRoom {
    pub least: f64,
    pub most: f64,
    #[serde(default)]
    pub weapon: Option<String>,
}

/// A lost unit that replacement points may bring back (19.62, 19.63, 23.12).
#[derive(Debug, Clone, Deserialize)]
pub struct Rebuild {
    /// No TOE points: a headquarters, for two infantry points.
    pub most: f64,
    /// Hexes without stacking room for it.
    pub full: Vec<String>,
}

/// A refit in Cairo that a unit may begin or end (notes of its sheet).
#[derive(Debug, Clone, Deserialize)]
pub struct Refit {
    pub ends: bool,
    pub weapon: String,
    pub most: f64,
    /// The stage by which its guns must have been trained.
    pub since: f64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Upgrade {
    #[serde(deserialize_with = "truth")]
    pub infantry: bool,
    #[serde(deserialize_with = "or_default")]
    pub recce: f64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Clock {
    #[serde(deserialize_with = "or_default")]
    pub phase: String,
    #[serde(deserialize_with = "or_default")]
    pub segment: String,
    #[serde(deserialize_with = "or_default")]
    pub half: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct View {
    #[serde(deserialize_with = "or_default")]
    pub clock: Clock,
    #[serde(deserialize_with = "truth")]
    pub over: bool,
    #[serde(deserialize_with = "truth")]
    pub pending: bool,
    /// The next hex of the desert railway, then the railhead.
    pub rail_extension: Option<[String; 2]>,
    pub pieces: Dict<Piece>,
    #[serde(deserialize_with = "or_default")]
    pub weather: Weather,
    #[serde(deserialize_with = "or_default")]
    zoc: Dict<Value>,
    #[serde(deserialize_with = "or_default")]
    campaign_zoc: Sides<Vec<String>>,
    #[serde(deserialize_with = "or_default")]
    pub built_hexsides: Built,
    #[serde(deserialize_with = "or_default")]
    pub destroyed_roads: Vec<String>,
    #[serde(deserialize_with = "or_default")]
    pub destroyed_railroads: Vec<String>,
    #[serde(deserialize_with = "or_default")]
    completed_roads: Vec<String>,
    #[serde(deserialize_with = "or_default")]
    completed_railroads: Vec<[String; 2]>,
    #[serde(deserialize_with = "or_default")]
    pub broken_down: Dict<Vec<Wrecked>>,
    #[serde(deserialize_with = "or_default")]
    pub destroyed_tanks: Dict<Vec<Wrecked>>,
    #[serde(deserialize_with = "or_default")]
    pub prisoners: Sides<Dict<f64>>,
    #[serde(deserialize_with = "or_default")]
    pub guards: Sides<Dict<f64>>,
    #[serde(deserialize_with = "or_default")]
    pub escaped: Sides<f64>,
    /// Hexes that prisoners reached this phase: they go no further (28.13).
    #[serde(deserialize_with = "or_default")]
    pub marched: Vec<String>,
    #[serde(deserialize_with = "or_default")]
    pub workers_rested: Vec<String>,
    /// Withdrawn units back in Cairo this stage (20.14).
    #[serde(deserialize_with = "or_default")]
    pub returned: Vec<String>,
    #[serde(deserialize_with = "or_default")]
    pub repair_sites: Sides<Dict<String>>,
    #[serde(deserialize_with = "or_default")]
    pub fortifications: Dict<f64>,
    #[serde(deserialize_with = "or_default")]
    pub minefields: Dict<Minefield>,
    #[serde(deserialize_with = "or_default")]
    pub projects: Dict<Value>,
    pub initiative: Option<Side>,
    pub to_act: Option<Side>,
    pub player_a: Option<Side>,
    /// The game-turn and stage of a flight, and whether it ended in a drop.
    #[serde(deserialize_with = "or_default")]
    pub campaign_flights: Dict<(f64, f64, bool)>,
    /// The game-turn and stage of a transfer by sea.
    #[serde(deserialize_with = "or_default")]
    pub campaign_sailings: Dict<(f64, f64)>,
    /// The game-turn and stage of a commando landing.
    #[serde(deserialize_with = "or_default")]
    pub campaign_landings: Dict<(f64, f64)>,
    #[serde(deserialize_with = "or_default")]
    pub dummy_tanks: Sides<Vec<String>>,
    #[serde(deserialize_with = "or_default")]
    pub fleet: Dict<Warship>,
    pub replacement_room: Option<Dict<f64>>,
    #[serde(deserialize_with = "or_default")]
    pub gun_room: Dict<GunRoom>,
    #[serde(deserialize_with = "or_default")]
    pub refits: Dict<Refit>,
    #[serde(deserialize_with = "or_default")]
    pub rebuilds: Dict<Rebuild>,
    #[serde(deserialize_with = "or_default")]
    pub campaign_upgrades: Dict<Upgrade>,
    #[serde(skip)]
    pub serial: u32,
}

/// Add what field engineers finished to the hexsides built before the game.
pub fn connect(built: &mut Built, roads: &[String], railroads: &[[String; 2]]) {
    fn add(list: &mut Vec<[String; 2]>, pair: &[String; 2]) {
        if !list.iter().any(|e| e.contains(&pair[0]) && e.contains(&pair[1])) {
            list.push(pair.clone());
        }
    }
    if !roads.is_empty() {
        for pair in &crate::map::map().unfinished {
            if pair.iter().any(|h| roads.contains(h)) {
                add(&mut built.roads, pair);
            }
        }
    }
    for pair in railroads {
        add(&mut built.railroads, pair);
    }
}

impl View {
    pub fn read<'de, D: Deserializer<'de>>(input: D) -> Result<View, D::Error> {
        let mut v = View::deserialize(input)?;
        let d = data();
        for p in v.pieces.values_mut() {
            p.face = p.face(d);
        }
        v.connect();
        v.serial = SERIAL.fetch_add(1, Ordering::Relaxed);
        Ok(v)
    }

    fn connect(&mut self) {
        connect(&mut self.built_hexsides, &self.completed_roads, &self.completed_railroads);
    }

    pub fn piece(&self, id: &str) -> Option<&Piece> {
        self.pieces.get(id)
    }
    pub fn side(&self, side: Side) -> impl Iterator<Item = &Piece> {
        self.pieces.values().filter(move |p| p.fights() && p.side == side)
    }
    pub fn hexes(&self, side: Side) -> Vec<&str> {
        self.side(side).map(Piece::at).collect()
    }
    pub fn stacks(&self, side: Side) -> Dict<Vec<&Piece>> {
        let mut out: Dict<Vec<&Piece>> = Dict::new();
        for p in self.side(side) {
            match out.get_mut(p.at()) {
                Some(list) => list.push(p),
                None => {
                    out.insert(p.at().into(), vec![p]);
                }
            }
        }
        out
    }
    /// The stacks on the map and the units in the Tripoli and Tunisia boxes.
    pub fn messes(&self, side: Side) -> Dict<Vec<&Piece>> {
        let mut out = self.stacks(side);
        for p in self.pieces.values().filter(|p| p.side == side ) {
            if let Some(h) = p.depot() {
                match out.get_mut(h) {
                    Some(list) => list.push(p),
                    None => {
                        out.insert(h.into(), vec![p]);
                    }
                }
            }
        }
        out
    }
    pub fn zones(&self, side: Side) -> Vec<String> {
        match self.campaign_zoc.get(side) {
            Some(list) => list.clone(),
            None => self.zoc.iter().filter(|(_, v)| **v == Value::Bool(true)).map(|(h, _)| h.clone()).collect(),
        }
    }
    /// The hexes a declaration affects, as the land engine lists them.
    pub fn declared_zones(&self, side: Side) -> &[String] {
        self.campaign_zoc.get(side).map_or(&[], Vec::as_slice)
    }
    pub fn hot(&self) -> bool {
        matches!(&self.weather, Weather::Name(n) if n == "hot")
    }
    pub fn daily(&self) -> f64 {
        if self.hot() { 2. } else { 1. }
    }
    pub fn rain(&self, h: &str) -> bool {
        matches!(&self.weather, Weather::Storm { rainstorm: Some(s), .. } if s.sheets.iter().any(|x| h.starts_with(x.as_str())))
    }
    pub fn storm(&self) -> Option<&[String]> {
        match &self.weather {
            Weather::Storm { sandstorm: Some(s), .. } | Weather::Storm { rainstorm: Some(s), .. } => Some(&s.sheets),
            _ => None,
        }
    }
    /// A zone of control the acting player sees at a hex.
    pub fn zoned(&self, h: &str) -> bool {
        self.zoc.get(h).is_some_and(|v| !matches!(v, Value::Null | Value::Bool(false)))
    }
    /// A sandstorm spares the delta and the sea (§29.41, §29.46).
    pub fn sand(&self, h: &str) -> bool {
        !crate::map::map().raw(h).is_some_and(|c| c.terrain == "delta" || c.terrain == "sea") && matches!(&self.weather, Weather::Storm { sandstorm: Some(s), .. } if s.sheets.iter().any(|x| h.starts_with(x.as_str())))
    }
}
