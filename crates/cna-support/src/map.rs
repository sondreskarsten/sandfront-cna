//! The printed map as truck and rail networks.
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

pub mod feature {
    pub const ROAD: u16 = 1;
    pub const TRACK: u16 = 2;
    pub const UNFINISHED: u16 = 4;
    pub const RAILROAD: u16 = 8;
    pub const WADI: u16 = 16;
    pub const ESCARPMENT: u16 = 32;
    pub const SLOPE: u16 = 64;
    pub const RIDGE: u16 = 128;
    pub const MINOR_RIVER: u16 = 256;
    pub const MAJOR_RIVER: u16 = 512;
    pub const COAST: u16 = 1024;
}
use feature::*;

#[derive(Debug, Clone)]
pub struct Edge {
    pub to: usize,
    pub features: u16,
    pub up: bool,
}

#[derive(Debug, Clone)]
pub struct Cell {
    pub terrain: String,
    pub settlement: Option<String>,
    pub adj: Vec<Edge>,
}

/// A hex as printed, sea included.
#[derive(Debug, Clone)]
pub struct Raw {
    pub terrain: String,
    pub settlement: Option<String>,
    pub coastal: bool,
}

pub struct Map {
    raw: Vec<Raw>,
    pub roads: HashSet<String>,
    pub railroads: HashSet<String>,
    /// Hexes with a road, a railway, a village, an oasis or a major city.
    pub features: HashSet<String>,
    pub ids: Vec<String>,
    index: HashMap<String, usize>,
    cells: Vec<Option<Cell>>,
    pub rail: Vec<usize>,
    pub unfinished: Vec<[String; 2]>,
}

#[derive(Deserialize)]
struct Hexes {
    hexes: Vec<HexRow>,
}

#[derive(Deserialize)]
struct HexRow {
    id: String,
    sheet: String,
    terrain: String,
    settlement: Option<String>,
    #[serde(default)]
    coastal: bool,
}

#[derive(Deserialize)]
struct Hexsides {
    hexsides: Vec<EdgeRow>,
}

#[derive(Deserialize)]
struct EdgeRow {
    key: String,
    a: String,
    b: Option<String>,
    side: Option<String>,
    features: Vec<String>,
    up: Option<String>,
}

fn bits(features: &[String]) -> u16 {
    features.iter().fold(0, |sum, f| {
        sum | match f.as_str() {
            "road" => ROAD,
            "track" => TRACK,
            "unfinished-road" => UNFINISHED,
            "railroad" => RAILROAD,
            "wadi" => WADI,
            "escarpment" => ESCARPMENT,
            "slope" => SLOPE,
            "ridge" => RIDGE,
            "minor-river" => MINOR_RIVER,
            "major-river" => MAJOR_RIVER,
            "coast" | "lake" | "sea" => COAST,
            _ => 0,
        }
    })
}

pub fn on_map(h: &str) -> bool {
    let b = h.as_bytes();
    b.len() == 5 && (matches!(b[0], b'A'..=b'E') || b[0] == b'M') && b[1..].iter().all(u8::is_ascii_digit)
}

/// Where trucks stand that are with a unit in transit or in a box without
/// a port (8.83, 8.98).
pub const OFF_MAP: &str = "Off map";

pub fn valid(h: &str) -> bool {
    on_map(h) || h == "Tripoli" || h == "Tunisia" || h == OFF_MAP
}

pub fn norm(h: &str) -> &str {
    if h == "Bizerta" || h == "Tunis" { "Tunisia" } else { h }
}

fn number(h: &str, range: std::ops::Range<usize>) -> i32 {
    h.get(range).and_then(|s| s.parse().ok()).unwrap_or(0)
}

fn xy(h: &str) -> (i32, i32) {
    let y = number(h, 1..3);
    (33 * (i32::from(h.as_bytes()[0]) - 65) + number(h, 3..5) - (y + 1) / 2, y)
}

pub fn distance(a: &str, b: &str) -> f64 {
    if a == b {
        return 0.;
    }
    if !on_map(a) || !on_map(b) || a.starts_with('M') != b.starts_with('M') {
        return 999.;
    }
    let ((x, y), (u, v)) = (xy(a), xy(b));
    f64::from((x - u).abs().max((y - v).abs()).max((x + y - u - v).abs()))
}

pub fn nearest<'a>(h: &str, others: impl IntoIterator<Item = &'a str>) -> Option<&'a str> {
    let mut best: Option<&str> = None;
    for x in others {
        if best.is_none_or(|b| distance(h, x) < distance(h, b)) {
            best = Some(x);
        }
    }
    best
}

pub fn longitude(h: &str) -> f64 {
    33. * f64::from(h.as_bytes()[0]) + f64::from(number(h, 3..5)) + if number(h, 1..3) % 2 == 1 { 0. } else { 0.5 }
}

pub fn column(h: &str) -> i32 {
    number(h, 3..5)
}

impl Map {
    pub fn id(&self, h: &str) -> Option<usize> {
        self.index.get(h).copied()
    }
    pub fn at(&self, i: usize) -> Option<&Cell> {
        self.cells[i].as_ref()
    }
    pub fn cell(&self, h: &str) -> Option<&Cell> {
        self.at(self.id(h)?)
    }
    pub fn raw(&self, h: &str) -> Option<&Raw> {
        Some(&self.raw[self.id(h)?])
    }
    pub fn settlement(&self, h: &str) -> Option<&str> {
        self.cell(h)?.settlement.as_deref()
    }
    pub fn city(&self, h: &str) -> bool {
        self.settlement(h) == Some("major-city")
    }
    pub fn cities(&self) -> impl Iterator<Item = &str> {
        self.ids.iter().map(String::as_str).filter(|h| self.city(h))
    }
    pub fn terrain(&self, h: &str) -> Option<&str> {
        self.cell(h).map(|c| c.terrain.as_str())
    }

    fn read() -> Map {
        let hexes: Hexes = serde_json::from_str(include_str!("../../../vendor/cna/data/map/hexes.json")).unwrap();
        let sides: Hexsides = serde_json::from_str(include_str!("../../../vendor/cna/data/map/hexsides.json")).unwrap();
        let mut bridges: HashMap<&str, u32> = HashMap::new();
        for e in &sides.hexsides {
            if let Some(b) = &e.b && bits(&e.features) & ROAD != 0 {
                *bridges.entry(&e.a).or_default() += 1;
                *bridges.entry(b).or_default() += 1;
            }
        }
        let ids: Vec<String> = hexes.hexes.iter().map(|h| h.id.clone()).collect();
        let index: HashMap<String, usize> = ids.iter().cloned().enumerate().map(|(i, h)| (h, i)).collect();
        let mut listed: HashMap<(bool, i32, i32), usize> = HashMap::new();
        let mut cells: Vec<Option<Cell>> = Vec::new();
        for (i, h) in hexes.hexes.iter().enumerate() {
            if h.terrain == "sea" && bridges.get(h.id.as_str()).copied().unwrap_or(0) <= 1 {
                cells.push(None);
                continue;
            }
            let (x, y) = xy(&h.id);
            listed.insert((h.sheet == "M", x, y), i);
            cells.push(Some(Cell { terrain: h.terrain.clone(), settlement: h.settlement.clone(), adj: vec![] }));
        }
        let mut edges: HashMap<(usize, usize), (u16, Option<String>)> = HashMap::new();
        let mut rail = Vec::new();
        let mut seen = HashSet::new();
        let mut unfinished = Vec::new();
        for e in &sides.hexsides {
            let a = index[&e.a];
            let mut link = (bits(&e.features), e.up.clone());
            let b = match &e.b {
                Some(b) => index[b],
                None => {
                    let (dx, dy) = match e.side.as_deref() {
                        Some("E") => (1, 0),
                        Some("NE") => (0, 1),
                        Some("NW") => (-1, 1),
                        Some("W") => (-1, 0),
                        Some("SW") => (0, -1),
                        Some("SE") => (1, -1),
                        _ => (0, 0),
                    };
                    let (x, y) = xy(&e.a);
                    let b = listed.get(&(false, x + dx, y + dy));
                    if link.0 & UNFINISHED != 0 && e.key == "C1833|NE" {
                        unfinished.push(["C1833".into(), "D1901".into()]);
                    }
                    match b {
                        Some(&b) if (dx, dy) != (0, 0) && !e.a.starts_with('M') && ids[b].as_bytes()[0] != e.a.as_bytes()[0] => {
                            if let Some(prior) = edges.get(&(a, b)) {
                                link = (link.0 | prior.0, link.1.or_else(|| prior.1.clone()));
                            }
                            b
                        }
                        _ => continue,
                    }
                }
            };
            if link.0 & UNFINISHED != 0 && let Some(b) = &e.b {
                unfinished.push([e.a.clone(), b.clone()]);
            }
            if link.0 & RAILROAD != 0 && matches!(e.a.as_bytes()[0], b'C'..=b'E') {
                for h in [a, b] {
                    if seen.insert(h) {
                        rail.push(h);
                    }
                }
            }
            edges.insert((a, b), link.clone());
            edges.insert((b, a), link);
        }
        for i in 0..ids.len() {
            if cells[i].is_none() {
                continue;
            }
            let (x, y) = xy(&ids[i]);
            let sea = |j: usize| cells[j].as_ref().is_some_and(|c| c.terrain == "sea");
            let mut adj = Vec::new();
            for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1), (-1, 1), (1, -1)] {
                let Some(&j) = listed.get(&(hexes.hexes[i].sheet == "M", x + dx, y + dy)) else { continue };
                let edge = edges.get(&(i, j));
                let features = edge.map_or(0, |e| e.0);
                if (sea(i) || sea(j)) && features & ROAD == 0 || features & COAST != 0 {
                    continue;
                }
                let up = edge.is_some_and(|e| e.1.as_deref() == Some(&ids[j]));
                adj.push(Edge { to: j, features, up });
            }
            cells[i].as_mut().unwrap().adj = adj;
        }
        let raw = hexes.hexes.iter().map(|h| Raw {
            terrain: h.terrain.clone(),
            settlement: h.settlement.clone(),
            coastal: h.coastal,
        }).collect();
        let (mut roads, mut railroads) = (HashSet::new(), HashSet::new());
        let mut features: HashSet<String> = hexes.hexes.iter()
            .filter(|h| h.sheet != "M" && matches!(h.settlement.as_deref(), Some("village" | "major-city" | "oasis")))
            .map(|h| h.id.clone()).collect();
        for e in &sides.hexsides {
            for kind in &e.features {
                let line = match kind.as_str() {
                    "road" => Some(&mut roads),
                    "railroad" => Some(&mut railroads),
                    "unfinished-road" | "unfinished-railroad" => None,
                    _ => continue,
                };
                let ends = || std::iter::once(&e.a).chain(&e.b).cloned();
                features.extend(ends());
                if let Some(line) = line {
                    line.extend(ends());
                }
            }
        }
        Map { raw, roads, railroads, features, ids, index, cells, rail, unfinished }
    }
}

/// Whether a hex of maps A to E lies in Egypt (the printed frontier).
pub fn egypt(h: &str) -> bool {
    #[derive(Deserialize)]
    struct Regions {
        split_sheet: Split,
    }
    #[derive(Deserialize)]
    struct Split {
        first_east_col: HashMap<String, i32>,
    }
    static ROWS: OnceLock<HashMap<String, i32>> = OnceLock::new();
    let rows = ROWS.get_or_init(|| {
        let r: Regions = serde_json::from_str(include_str!("../../../vendor/cna/data/map/regions.json")).unwrap();
        r.split_sheet.first_east_col
    });
    match h.as_bytes().first() {
        Some(b'D' | b'E') => true,
        Some(b'C') => rows.get(&number(h, 1..3).to_string()).is_some_and(|&n| number(h, 3..5) >= n),
        _ => false,
    }
}

pub fn map() -> &'static Map {
    static MAP: OnceLock<Map> = OnceLock::new();
    MAP.get_or_init(Map::read)
}
