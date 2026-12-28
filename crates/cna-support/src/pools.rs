//! Replacement production (§20, §64.74): orders, training, drafts on the
//! road and the rebuilding of units.
use crate::air::battlefield;
use crate::charts::{Arm, Period, PoolRow, charts};
use crate::choice::{Choice, distinct};
use crate::fleet::{Cargo, Draft, Draw, Lanes, Pick, Pool, Pools, Recruits, Sea};
use crate::ledger::{Effect, Kind, TYPES};
use crate::map::{distance, map, on_map};
use crate::record::{Dict, num};
use crate::run::{Res, Run, Window, ensure, plural, quantity};
use crate::sea::{Route, last_turn};
use crate::view::{Piece, word};
use cna_data::scenario::Side;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

const CAMPAIGNS: [&str; 3] = ["campaign-game", "short-campaign-game", "desert-fox-campaign"];
/// The row of weapons.json for each line of the equipment charts.
/// -1 is infantry and -2 reconnaissance.
const GERMAN: [i32; 23] = [-1, -2, 79, 80, 61, 62, 67, 66, 68, 71, 72, 64, 75, 73, 76, 78, 54, 55, 56, 57, 58, 59, 60];
const ITALIAN: [i32; 20] = [-1, -2, 48, 50, 52, 47, 37, 40, 38, 41, 42, 39, 43, 44, 45, 46, 32, 33, 35, 36];
const COMMONWEALTH: [i32; 24] = [-2, 30, 31, 16, 17, 18, 24, 26, 27, 29, 28, 8, 0, 1, 2, 4, 5, 6, 9, 12, 11, 7, 10, 3];
const REDUCTIONS: [(usize, &str); 9] = [
    (0, "Armored Car/Armored Recce"), (1, "Light AA"), (3, "25-pdr"), (7, "2-pdr AT"), (11, "Mk VI Light"),
    (12, "A9"), (13, "A10"), (14, "A13"), (18, "Matilda"),
];
const NATIVE_NAMES: [(i32, &str); 12] = [
    (29, "SP 6-pounder"), (32, "CV 33(L3/35)"), (36, "M14/41"), (39, "75/18 Gun"), (46, "155mm Rimhailo(Fr.)"),
    (57, "Pz III J(Special)"), (61, "7.5 cm(IG18) Light Infantry Gun"), (62, "10.5cm(K18) Medium Gun"),
    (67, "15cm(sFH18) Medium Field Howitzer"), (68, "15cm(K18) Gun"), (72, "21cm (mrs18) Howitzer"), (79, "Light (20mm & 37mm Flak)"),
];
/// The spelling of the order of appearance, which the land engine uses.
const ALIASES: [(&str, &str); 30] = [
    ("cw1", "Light AA"), ("cw2", "Heavy AA"), ("cw3", "25-pounder"), ("cw5", "5.5\" Gun-Howitzer"), ("cw15", "Crusader I"),
    ("cw16", "Crusader Mk II"), ("cw18", "Matilda"), ("cw19", "Valentine"), ("cw20", "Stuart"), ("cw21", "Grant"),
    ("de2", "Light AA"), ("de3", "Heavy AA"), ("de4", "7.5cm Lt Gun"), ("de5", "10.5cm Med Gun"), ("de6", "15cm Med Field Howitzer"),
    ("de7", "15cm Med Inf Gun"), ("de8", "15cm Gun"), ("de9", "17cm Gun"), ("de10", "21cm How"), ("de12", "5cm"),
    ("de16", "PzII"), ("de17", "PzIIIE"), ("de18", "PzIIIH"), ("de20", "PzIVD"), ("de21", "PzIVE"),
    ("it2", "Light AA"), ("it3", "75/46 AA Gun"), ("it5", "47/32"), ("it11", "75/18 SP Gun"), ("it14", "149mm Vichy French Gun"),
];
const TANKETTES: [(&str, &str); 2] = [("it16", "CV 33"), ("it17", "L6/40")];
/// The Tiger convoy. It uses no production, lift, port capacity or VP.
const TIGER: [(&str, f64); 4] = [("cw11", 4.), ("cw15", 13.), ("cw18", 27.), ("cw14", 3.)];
const CW_RECCE: [&str; 11] = ["hh", "jj", "kk", "ll", "mm", "nn", "pp", "qq", "rr", "ss", "tt"];

/// A line of the equipment charts.
#[derive(Serialize)]
pub struct Product {
    pub id: String,
    pub nation: &'static str,
    pub side: Side,
    pub name: String,
    pub kind: &'static str,
    pub train: f64,
    pub tons: f64,
    pub local: bool,
    total: f64,
    reduced: f64,
    periods: &'static [Period],
    weapon: Option<String>,
    stats: Option<&'static Arm>,
}

/// The replacements that escapees become.
fn escapee(side: Side) -> &'static str {
    let nation = if side == Side::Cw { "cw" } else { "it" };
    catalogue().values().find(|r| r.nation == nation && r.kind == "infantry").map_or("", |r| &r.id)
}

impl Product {
    fn class(&self) -> &str {
        self.stats.map_or("", |w| &w.class)
    }
    fn limit(&self, scenario: &str) -> f64 {
        match scenario {
            "short-campaign-game" | "desert-fox-campaign" => self.reduced,
            // 63.38 and 63.47.
            "the-long-retreat" if self.side == Side::Cw => (self.total * 0.1 - 1e-9).ceil(),
            "the-long-retreat" => (self.total * 0.05 + 1e-9).floor(),
            _ => self.total,
        }
    }
}

/// The scenarios that start with two Autoblinda 40 points at Tobruk (60.31).
const AUTOBLINDA: [&str; 3] = ["grazianis-offensive", "italian-campaign", "campaign-game"];

fn course(i: usize) -> f64 {
    charts().courses[i]
}

fn catalogue() -> &'static Dict<Product> {
    static ITEMS: OnceLock<Dict<Product>> = OnceLock::new();
    ITEMS.get_or_init(|| {
        let d = charts();
        let mut rows = Dict::new();
        rows.insert("cwInf".to_owned(), Product {
            id: "cwInf".into(), nation: "cw", side: Side::Cw, name: "Infantry".into(), kind: "infantry", train: course(0),
            tons: 0., local: false, total: 0., reduced: 0., periods: &[], weapon: None, stats: None,
        });
        let lists: [(&'static str, &'static [PoolRow], &[i32]); 3] =
            [("de", &d.german, &GERMAN), ("it", &d.italian, &ITALIAN), ("cw", &d.equipment, &COMMONWEALTH)];
        for (nation, list, models) in lists {
            for (i, (row, &model)) in list.iter().zip(models).enumerate() {
                let id = format!("{nation}{i}");
                let stats = usize::try_from(model).ok().map(|m| &d.arms[m]);
                let kind = match (model, stats) {
                    (-1, _) => "infantry",
                    (-2, _) => "recce",
                    (_, Some(w)) if w.class == "tank" => "tank",
                    _ => "gun",
                };
                let first = &row.periods[0];
                let total = row.periods.iter().fold(0., |n, p| n + p.number().filter(|&x| quantity(x)).unwrap_or(0.));
                let mut reduced = total;
                if nation == "cw" && let Some((_, name)) = REDUCTIONS.iter().find(|r| r.0 == i) {
                    reduced = d.short_equipment[*name];
                }
                if nation == "it" && first.first_turn <= 24. {
                    reduced = if i == 16 { 60. } else { total - (first.number().unwrap_or(0.) / 2.).ceil() };
                }
                let alias = ALIASES.iter().chain(&TANKETTES).find(|a| a.0 == id).map(|a| a.1);
                let named = alias.or_else(|| NATIVE_NAMES.iter().find(|n| n.0 == model).map(|n| n.1));
                rows.insert(id.clone(), Product {
                    nation,
                    side: if nation == "cw" { Side::Cw } else { Side::Axis },
                    name: if model == -2 { "Armoured recce".into() } else { row.item.clone() },
                    kind,
                    train: course(match kind { "gun" => 2, "infantry" => 0, _ => 1 }),
                    tons: row.tons,
                    local: nation == "it" && (i == 14 || i == 15),
                    total,
                    reduced,
                    periods: &row.periods,
                    weapon: named.map(str::to_owned).or_else(|| stats.map(|w| w.name.clone())),
                    stats,
                    id,
                });
            }
        }
        rows
    })
}

pub fn product(id: &str) -> Option<&'static Product> {
    catalogue().get(id)
}

fn check(ok: bool, text: &str) -> Res<()> {
    ensure(ok, format!("Replacement production · {text}"))
}

/// 63.47: The Last Chance has no replacements.
fn supported(scenario: &str) -> bool {
    scenario != "the-last-chance"
}

/// Whether Commonwealth points may arrive on this game-turn (60.47, 63.38).
/// The charts of the campaign begin with the first game-turn.
fn admits(scenario: &str, due: f64) -> bool {
    match scenario {
        "grazianis-offensive" | "italian-campaign" => due >= 7.,
        "the-long-retreat" => due >= 105.,
        _ => true,
    }
}

fn month(t: f64) -> f64 {
    ((t + 1.) / 4.).floor()
}

fn charged(orders: Option<&Lanes<f64>>) -> f64 {
    orders.map_or(0., |o| o.values().sum())
}

/// The points of a line that may still be ordered this game-turn.
fn allowance(scenario: &str, orders: Option<&Lanes<f64>>, r: &Product, t: f64) -> f64 {
    let Some(i) = r.periods.iter().position(|p| t >= p.first_turn && t <= p.last_turn.unwrap_or(111.)) else { return 0. };
    let p = &r.periods[i];
    let axis = r.side == Side::Axis;
    let delay = if r.local { 0. } else if axis { 2. } else { 4. };
    if t + delay > last_turn(scenario) || !axis && !admits(scenario, t + delay) || axis && !r.local && t > 108. {
        return 0.;
    }
    let mut cap = r.limit(scenario);
    if p.last_turn.is_some_and(|n| n != 0.) && i + 1 < r.periods.len() {
        cap = cap.min(r.periods[0].number().unwrap_or(f64::INFINITY));
    }
    let same = |u: f64| match p.max_per.as_deref() {
        Some("month") => month(u) == month(t),
        // §§20.66, 20.78C: GT1 is week three. Pair weeks 1–2 and 3–4
        // of each month by planning date, irrespective of the delivery delay.
        Some("two_weeks") => ((u + 1.) / 2.).floor() == ((t + 1.) / 2.).floor(),
        _ => u == t,
    };
    let booked = orders.map_or(0., |o| o.iter().filter(|(u, _)| same(f64::from(**u))).fold(0., |n, (_, v)| n + v));
    (cap - charged(orders)).min(p.max.unwrap_or(cap) - booked).max(0.)
}

type StageMix = Dict<[f64; 3]>;

// §20.74. Rotate through all types together. The earliest stages get
// any remainder, just as in the original automatic schedule.
fn shares(start: f64, n: f64) -> [f64; 3] {
    std::array::from_fn(|i| ((start + n + 2. - i as f64) / 3.).floor() - ((start + 2. - i as f64) / 3.).floor())
}

fn totals(mix: &StageMix) -> [f64; 3] {
    std::array::from_fn(|i| mix.values().map(|row| row[i]).sum())
}

// §62.47. November's opening points were booked before Crusader. There
// is no turn 57 sailing to load, redirect or attack in the scenario.
fn opening_draft(x: &Draft) -> bool {
    x.due == 57. && x.stage.num() == 3. && x.hex.is("Tripoli") && x.lane.is_none()
}

fn batch_name(id: &str, n: f64) -> String {
    product(id).map_or_else(|| format!("{id} truck{}", plural(n)), |r| r.name.clone())
}

impl Pool {
    // Each type can be booked at multiple destinations. Keep the planned
    // quantity at each city even when the owner changes the stage mix.
    fn batches(&self, roll: &Draw, custom: bool) -> (Vec<Draft>, StageMix) {
        let (cairo, alexandria) = (&charts().place("Cairo")[0], &charts().place("Alexandria")[0]);
        let mut list: Vec<_> = self.incoming.iter().filter(|x| x.due == roll.due && x.stage.num() == 0.).cloned().collect();
        let mut add = |id: &str, n: f64, h: &str| {
            let mut draft = Draft { id: id.into(), n, due: roll.due, ..Draft::default() };
            draft.hex.set(h.into());
            list.push(draft);
        };
        if roll.infantry != 0. {
            add("cwInf", roll.infantry, &self.hex);
        }
        for (class, &n) in TYPES.iter().zip(&roll.draws) {
            let sent = if self.split { (n * charts().truck_draws.max_share_arriving_at_alexandria).floor() } else { 0. };
            if sent != 0. {
                add(class, sent, alexandria);
            }
            if n > sent {
                add(class, n - sent, cairo);
            }
        }
        let mut remaining = if custom { roll.stage_mix.get().cloned().unwrap_or_default() } else { StageMix::new() };
        let (mut drafts, mut mix, mut next) = (vec![], StageMix::new(), 0.);
        for order in list {
            let mut counts = shares(next, order.n);
            next += order.n;
            if let Some(left) = remaining.get_mut(&order.id) {
                for i in 0..3 {
                    counts[i] = counts[i].min(left[i]);
                    left[i] -= counts[i];
                }
                let mut rest = order.n - counts.iter().sum::<f64>();
                for i in 0..3 {
                    let add = rest.min(left[i]);
                    counts[i] += add;
                    left[i] -= add;
                    rest -= add;
                }
            }
            for (i, n) in counts.into_iter().enumerate().filter(|(_, n)| *n != 0.) {
                mix.entry(order.id.clone()).or_default()[i] += n;
                let mut draft = Draft { n, ..order.clone() };
                draft.stage.set(i as f64 + 1.);
                drafts.push(draft);
            }
        }
        (drafts, mix)
    }

    fn batch_options(&self, roll: &Draw, out: &mut Orders) {
        let (drafts, mix) = self.batches(roll, true);
        if mix.len() < 2 {
            return;
        }
        let counts = totals(&mix);
        let label = format!("Turn {} · {} points in stages 1/2/3", num(roll.due), slashed(&counts));
        let menu = |id: &str| Some(Pick::Text(id.into()));
        let Some(Pick::Text(active)) = &self.menu else {
            out.add(Order::new("stages", "Choose arrival stages", label, move |_, p| {
                p.cw.menu = menu("stages");
                Ok(())
            }).section("Arrival stages"), "");
            return;
        };
        let source = mix.keys().find_map(|id| (0..3).find_map(|i| {
            (active == &format!("stage-{id}-{}", i + 1)).then_some((id,i))
        }));
        if source.is_some() {
            out.add(Order::new("stages", "Choose another type", label, move |_, p| {
                p.cw.menu = menu("stages");
                Ok(())
            }), "");
        } else if roll.stage_mix.is_some() {
            out.add(Order::new("stages-reset", "Restore automatic stages", "Keep all purchases and destinations.", |_, p| {
                if let Some(roll) = p.cw.roll.get_mut() {
                    roll.stage_mix.clear();
                }
                Ok(())
            }), "");
        }
        for (id, row) in &mix {
            for (i, &n) in row.iter().enumerate().filter(|(_, n)| **n != 0.) {
                let stage = i + 1;
                let site = drafts.iter().find(|d| &d.id == id && d.stage.num() == stage as f64).map_or("", |d| d.hex.text());
                let section = format!("Stage {stage}");
                let Some((first, j)) = source else {
                    let key = format!("stage-{id}-{stage}");
                    let name = batch_name(id, n);
                    out.add(Order::new(key.clone(), format!("Stage {stage} · {} {name}", num(n)),
                        format!("{} in stages 1/2/3 · choose a type to exchange", slashed(row)), move |_, p| {
                            p.cw.menu = menu(&key);
                            Ok(())
                        }).section(section), site);
                    continue;
                };
                if id == first || i == j {
                    continue;
                }
                for amount in distinct([1., n.min(mix[first][j])]) {
                    let (name, other) = (batch_name(id, amount), batch_name(first, amount));
                    let mut changed = mix.clone();
                    changed[first][j] -= amount;
                    changed[first][i] += amount;
                    changed[id][i] -= amount;
                    changed[id][j] += amount;
                    let title = format!("{} {other} to stage {stage}", num(amount));
                    let detail = format!("Exchange for {} {name} to stage {} · {}", num(amount), j + 1, slashed(&counts));
                    out.add(Order::new(format!("swap-{id}-{stage}-{}", num(amount)), title, detail, move |_, p| {
                        let draw = p.cw.roll.get_mut().ok_or("No Commonwealth draw.")?;
                        draw.stage_mix.set(changed);
                        p.cw.menu = menu("stages");
                        Ok(())
                    }).section(section.clone()), site);
                }
            }
        }
    }
    fn room_for(&self, scenario: &str, r: &Product, t: f64) -> f64 {
        allowance(scenario, self.orders.get(&r.id), r, t)
    }
    fn lot(&mut self, uid: f64) -> Res<&mut Recruits> {
        self.stocks.iter_mut().find(|x| x.uid == uid).ok_or("Replacement production · Unknown draft.".into())
    }
    fn picked(&self) -> Option<f64> {
        match &self.menu {
            Some(Pick::Lot(uid)) => Some(*uid),
            _ => None,
        }
    }
    fn wants(&self, p: &Piece) -> bool {
        self.targets.at(&p.id).is_some_and(|&n| n != 0.)
    }
    fn stock_at(&self, id: &str, p: &Piece, now: f64, waive: bool) -> f64 {
        self.stocks.iter().filter(|x| x.issuable(id, p, now, waive)).fold(0., |n, x| n + x.n)
    }
    fn issue(&mut self, id: &str, p: &Piece, mut n: f64, now: f64, waive: bool) -> Res<()> {
        for x in self.stocks.iter_mut().filter(|x| x.issuable(id, p, now, waive)) {
            let taken = n.min(x.n);
            n -= taken;
            x.n -= taken;
        }
        check(n == 0., "Insufficient trained personnel.")?;
        self.stocks.retain(|x| x.n != 0.);
        Ok(())
    }
}

/// Whether a lot is on the off-map road and may still change its way.
fn off_map_way(lot: &Recruits, now: f64) -> bool {
    lot.transit.yes() && lot.ready > now && lot.origin.is_some()
}

impl Recruits {
    fn issuable(&self, id: &str, p: &Piece, now: f64, waive: bool) -> bool {
        self.id == id && self.hex == p.at() && self.recipient.as_deref() == Some(&p.id) && (self.ready <= now || waive && !self.transit.yes())
            && (id != "cwInf" || !commando(p) || self.drills.num() == course(3))
    }
}

/// A name without cruisers, punctuation or a plural.
fn plain(s: &str) -> String {
    let text = s.to_lowercase();
    let mut out: String = text.split(|c: char| !c.is_ascii_alphanumeric() && c != '_').filter(|w| *w != "cruiser" && *w != "cruisers")
        .flat_map(|w| w.chars()).filter(|c| *c != '_').collect();
    if out.ends_with('s') {
        out.pop();
    }
    out
}

fn same_model<'p>(p: &'p Piece, r: &Product) -> Option<&'p str> {
    let names = [plain(r.weapon.as_deref()?), plain(&r.name)];
    p.weapons.iter().find(|w| names.contains(&plain(&w.weapon))).map(|w| w.weapon.as_str())
}

fn matching_weapon(p: &Piece, r: &Product) -> Option<String> {
    Some(same_model(p, r).map_or_else(|| r.weapon.clone(), |w| Some(w.to_owned()))?).filter(|_| r.weapon.is_some())
}

fn armoured_car(text: &str) -> bool {
    text.contains("armored car") || text.contains("armoured car")
}

fn is_recce(p: &Piece) -> bool {
    let u = p.unit_type.to_lowercase();
    u.contains("recce") || u.contains("reconnaissance") || armoured_car(&u)
}

fn armoured(p: &Piece) -> bool {
    is_recce(p) && !matches!(p.vehicle.as_str(), "none" | "truck")
        && !(p.nation == "it" && matches!(p.id_code.as_str(), "xx" | "yy" | "zz" | "aaa"))
}

/// §20.3 uses the original two Axis sheets, even after HQ loss.
/// Standalone counter records without OA identifiers use the unit labels.
fn airborne(p: &Piece) -> bool {
    if p.id.starts_with("unit:") {
        use cna_data::oa::Airborne;
        return matches!(cna_data::oa::airborne(&p.id), Some(Airborne::Folgore | Airborne::Ramcke));
    }
    let text = || format!("{} {}", p.name, p.parent.as_deref().unwrap_or("")).to_lowercase();
    match p.nation.as_str() {
        "it" => {
            let text = text();
            text.contains("folgore") || ["186th airborne", "186th-airborne", "187th airborne", "187th-airborne"].iter().any(|w| text.contains(w))
        }
        "de" => text().contains("ramcke"),
        _ => false,
    }
}

fn heavy_weapons(p: &Piece) -> bool {
    let name = p.name.to_lowercase();
    (name.contains("heavy weapons") || name.contains("heavy wpn")) && !airborne(p)
}

pub fn commando(p: &Piece) -> bool {
    if p.nation != "cw" {
        return false;
    }
    let text = format!("{} {}", p.name, p.abbreviation).to_lowercase();
    ["commando", "layforce", "lay force", "special air service"].iter().any(|w| text.contains(w)) || word(&text, "sas")
}

fn drilling(r: &Run, x: &Recruits) -> bool {
    x.id == "cwInf" && x.drills.num() < course(3) && x.recipient.as_ref().and_then(|id| r.v.piece(id)).is_some_and(commando)
}

fn label(p: &Piece) -> &str {
    if p.abbreviation.is_empty() { &p.name } else { &p.abbreviation }
}

/// Whether a weapon of `class` belongs on a line of the unit chart (4.46).
fn on_line(line: &str, class: &str, name: &str) -> bool {
    let heavy = name.to_lowercase().contains("heavy");
    match line {
        "light anti-air" => class == "anti-air" && !heavy,
        "heavy anti-air" => class == "anti-air" && heavy,
        "reconnaissance" => class == "recce",
        l if l.contains("anti-air") => class == "anti-air",
        l => l == class,
    }
}

/// The points of `r` that the unit chart leaves room for, where it lists
/// the weapons of the unit's ID code (4.46).
fn chart_room(p: &Piece, r: &Product) -> Option<f64> {
    let lines = &charts().counters.get(&format!("{}/{}", crate::charts::nation(&p.nation), p.id_code))?.lines;
    if lines.is_empty() || r.kind == "infantry" || airborne(p) {
        return None;
    }
    let class = if r.kind == "recce" { "recce" } else { r.class() };
    let name = r.stats.map_or("", |w| w.name.as_str());
    let Some((line, most)) = lines.iter().find(|l| on_line(&l.0, class, name)) else { return Some(0.) };
    let held = p.weapons.iter().filter(|w| {
        same_model(p, r) == Some(w.weapon.as_str())
            || crate::air::combat::arm(&p.nation, w.weapon.trim_end_matches('s')).is_some_and(|a| on_line(line, &a.class, &a.name))
    });
    Some((most - held.fold(0., |n, w| n + w.points)).max(0.))
}

fn compatible(p: &Piece, r: &Product) -> bool {
    if p.nation != r.nation || p.hex().is_none() {
        return false;
    }
    let u = p.unit_type.to_lowercase();
    let has = |s: &str| u.contains(s);
    let hq = p.kind == "hq";
    // Coastal groups take anti-aircraft points only (notes of their sheets).
    if p.nation == "it" && p.id_code == "pp" {
        return r.class() == "anti-air";
    }
    match r.kind {
        "infantry" => return hq || ["infantry", "engineer", "motorcycle", "camel"].iter().any(|s| has(s)) || is_recce(p) && !armoured(p),
        "recce" if !hq => return armoured(p),
        "gun" if airborne(p) => {
            if hq {
                return r.id == if p.nation == "de" { "de13" } else { "it5" };
            }
            if p.nation == "it" && has("artillery") {
                return r.id == "it13" || r.id == "it3";
            }
            if p.nation == "de" && has("infantry") {
                let light = |w: &str| w.find("7.5").is_some_and(|i| w[i + 3..].contains("gun"));
                return r.id == "de4" && !p.weapons.iter().any(|w| w.points > 0. && light(&w.weapon.to_lowercase()));
            }
        }
        _ => {}
    }
    if let Some(room) = chart_room(p, r) {
        return room > 0.;
    }
    if hq {
        return false;
    }
    if r.kind == "tank" {
        return u.starts_with("tank");
    }
    let name = r.name.to_lowercase();
    match r.class() {
        "anti-air" => has("anti-air") && (!has("heavy") || name.contains("heavy")) && (!has("light") || name.contains("light")),
        "anti-tank" => has("anti-tank"),
        _ => has("artillery"),
    }
}

fn division(text: &str) -> bool {
    text.match_indices("div").any(|(i, _)| {
        let rest = &text[i + 3..];
        [rest, rest.strip_prefix("ision").unwrap_or("x")].iter().any(|s| !s.starts_with(|c: char| c.is_ascii_alphanumeric() || c == '_'))
    })
}

fn australian_eighteenth(text: &str) -> bool {
    text.match_indices("18").any(|(i, _)| {
        let gap = |s: &'static str, t: &str| t.strip_prefix(s).unwrap_or(t).trim_start_matches([' ', '-']).to_owned();
        let rest = gap("th", &text[i + 2..]);
        let brigade = gap("infantry", &rest);
        rest.starts_with("aus") || (brigade.starts_with("bde") || brigade.starts_with("brigade")) && brigade.contains("aus")
    })
}

type Order = Choice<Pools>;

#[derive(Default)]
struct Orders(Dict<Order>);

impl Orders {
    fn add(&mut self, c: Order, h: &str) {
        let c = if battlefield(h) { c.hex(h) } else { c };
        let section = match c.id.split_once('-') {
            Some(("buy", rest)) => match rest.get(..2) {
                Some("it") => "Italy",
                Some("de") => "Germany",
                _ => "Commonwealth",
            },
            Some(("upgrade", _)) => "Upgrades",
            Some(("assign", _)) => "Earmarking",
            Some(("train", _)) => "Rail transport",
            _ => "",
        };
        let c = if section.is_empty() { c } else { c.section(section) };
        self.0.insert(c.id.clone(), c);
    }
}

/// A trained anti-aircraft lot that may go to Malta (§44.18).
#[derive(Serialize)]
pub struct MaltaLot {
    pub uid: f64,
    pub id: &'static str,
    pub name: &'static str,
    pub points: f64,
}

impl<'a> Run<'a> {
    pub fn with_pools<T>(&mut self, f: impl FnOnce(&mut Self, &mut Pools) -> Res<T>) -> Res<T> {
        let mut pools = self.x.pools.take().ok_or("No production record.")?;
        let out = f(self, std::sync::Arc::make_mut(&mut pools));
        self.x.pools = Some(pools);
        out
    }
    pub fn step(&self) -> f64 {
        (self.w.turn - 1.) * 3. + self.w.stage
    }
    fn space(&self, p: &Piece) -> f64 {
        self.v.replacement_room.as_ref().and_then(|r| r.get(&p.id)).copied().unwrap_or(0.)
    }
    fn active(&self, a: &Pool, p: &Piece) -> bool {
        let lost = || self.v.replacement_room.as_ref().and_then(|r| r.get(&p.id)).or_else(|| a.targets.at(&p.id)).is_some_and(|&n| n > 0.);
        p.side == self.side && p.fights() && (p.toe > 0. || p.kind == "combat" && p.toe == 0. && lost() || self.v.gun_room.contains_key(&p.id))
    }
    fn recruits(&self, a: &Pool) -> Vec<&'a Piece> {
        let v = self.v;
        v.pieces.values().filter(|p| self.active(a, p)).collect()
    }
    /// No enemy combat unit holds the hex.
    pub fn open(&self, h: &str) -> bool {
        self.open_to(self.side, h)
    }
    fn open_to(&self, side: Side, h: &str) -> bool {
        !self.v.pieces.values().any(|p| p.side != side && p.land() == Some(h))
    }

    pub fn create_pools(&self) -> Pools {
        let pool = || Pool { lane: 2, stage: 1., hex: charts().place("Cairo")[0].clone(), ..Pool::default() };
        let mut axis = pool();
        // 60.31: the two Autoblinda 40 points in Tobruk.
        if AUTOBLINDA.contains(&self.w.scenario.as_str()) {
            axis.serial = 1.;
            axis.stocks.push(Recruits { uid: 1., id: "it1".into(), n: 2., hex: "C4807".into(), ..Recruits::default() });
        }
        Pools { scenario: self.w.scenario.clone(), axis, cw: pool(), ..Pools::default() }
    }
    pub fn score(&self, p: &Pools) -> f64 {
        if !CAMPAIGNS.contains(&self.w.scenario.as_str()) {
            return 0.;
        }
        let a = p.pool(self.side);
        catalogue().values().filter(|r| r.side == self.side && r.total != 0.)
            .fold(0., |n, r| n + r.limit(&self.w.scenario) - charged(a.orders.get(&r.id)))
    }

    fn infantry_target(&self, p: &Piece) -> bool {
        if p.toe == 0. || self.w.turn < 87. || p.nation != "cw" || commando(p) || !p.unit_type.to_lowercase().starts_with("infantry")
            || self.v.campaign_upgrades.get(&p.id).is_some_and(|u| u.infantry)
        {
            return false;
        }
        charts().counters.get(&format!("Commonwealth/{}", p.id_code)).is_some_and(|c| c.attack == 1. && c.defence == 2.)
    }
    fn infantry_division(&self, p: &'a Piece) -> bool {
        fn above(p: Option<&Piece>) -> Option<&str> {
            let p = p?;
            p.attached_to.as_deref().filter(|s| !s.is_empty()).or(p.parent.as_deref()).filter(|s| !s.is_empty())
        }
        let mut seen = HashSet::new();
        let mut next = above(Some(p));
        while let Some(id) = next.filter(|id| seen.insert(*id)) {
            let hq = self.v.piece(id);
            let text = format!("{id} {} {}", hq.map_or("", |p| &p.name), hq.map_or("", |p| &p.abbreviation)).to_lowercase();
            if australian_eighteenth(&text) {
                return true;
            }
            if division(&text) {
                return !["armored", "armoured", "armd", "ar-div", "ar div", "arm-div", "arm div"].iter().any(|w| text.contains(w));
            }
            next = above(hq);
        }
        false
    }
    fn recce_target(&self, p: &'a Piece, r: &Product) -> bool {
        // No upgrade before July 1941 (20.55).
        if self.w.turn < 39. || p.nation != r.nation || !armoured(p) || self.v.campaign_upgrades.get(&p.id).map_or(0., |u| u.recce) >= p.toe + self.space(p) {
            return false;
        }
        let code = p.id_code.as_str();
        // The counter gg is an engineer. ff is the reconnaissance unit
        // without anti-tank value, in the rosters and on its counter.
        let eligible = match p.nation.as_str() {
            "cw" => r.id == "cw20" && CW_RECCE.contains(&code),
            "de" => r.id == "de16" && code == "ff",
            _ => code == "ww" && matches!(r.id.as_str(), "it1" | "it17"),
        };
        if !eligible || p.nation == "cw" && self.infantry_division(p) {
            return false;
        }
        charts().counters.get(&format!("{}/{code}", crate::charts::nation(&p.nation))).is_some_and(|c| !c.anti_armor)
    }
    fn conversion(&self, p: &Piece, r: &Product) -> f64 {
        let text = format!("{} {} {}", p.name, p.unit_type, p.abbreviation).to_lowercase();
        if r.kind == "recce" {
            return if p.vehicle == "armoured-car" || armoured_car(&text) || word(&text, "ac") { 2. } else { 1. };
        }
        if r.kind != "infantry" || self.v.campaign_upgrades.get(&p.id).is_some_and(|u| u.infantry) {
            return 1.;
        }
        if commando(p) {
            return 3.;
        }
        let has = |list: &[&str]| list.iter().any(|w| text.contains(w));
        let machine_gun = || text.match_indices("machine").any(|(i, _)| {
            let mut rest = text[i + 7..].chars();
            rest.as_str().starts_with("gun") || rest.next().is_some() && rest.as_str().starts_with("gun")
        });
        if p.kind == "hq" || is_recce(p) || airborne(p) || has(&["bersaglieri", "motorcycle", "camel"]) || machine_gun() || word(&text, "mg")
            || p.equivalent == "battalion" && has(&["engineer", "pioneer"])
        {
            return 2.;
        }
        1.
    }
    fn augments(&self, p: &Piece, r: &Product) -> bool {
        r.kind == "gun" && r.class() == "anti-tank" && p.nation == r.nation
            && self.v.gun_room.get(&p.id).is_some_and(|g| g.weapon.as_ref().is_none_or(|w| w.is_empty() || Some(w) == matching_weapon(p, r).as_ref()))
    }
    fn fits(&self, p: &'a Piece, r: &Product) -> bool {
        p.nation == r.nation && (self.augments(p, r) || compatible(p, r) || self.recce_target(p, r) || r.kind == "gun" && heavy_weapons(p))
    }
    fn choose_recipient(&self, a: &Pool, r: &Product, h: &str) -> Option<String> {
        let mut best = None;
        let mut rating = -1.;
        for p in self.recruits(a) {
            if !self.fits(p, r) {
                continue;
            }
            let some = |yes: bool, n: f64| if yes { n } else { 0. };
            let value = some(self.space(p) != 0. || a.wants(p), 16.) + some(p.at() == h, 4.) + some(same_model(p, r).is_some(), 8.)
                + some(!(r.kind == "infantry" && p.kind == "hq"), 2.) + some(compatible(p, r), 1.);
            if value > rating {
                rating = value;
                best = Some(p.id.clone());
            }
        }
        best
    }

    fn intake(&self, a: &mut Pool, r: &Product, n: f64, h: &str, ready: f64, source: Option<&Recruits>) {
        if n == 0. {
            return;
        }
        let recipient = source.and_then(|s| s.recipient.clone()).filter(|s| !s.is_empty()).or_else(|| self.choose_recipient(a, r, h));
        let transit = source.is_some();
        let (fed, drills) = source.map_or((0., 0.), |s| (self.w.turn, s.drills.num()));
        let same = |x: &&mut Recruits| x.id == r.id && x.hex == h && x.ready == ready && x.recipient == recipient && x.transit.yes() == transit
            && x.fed.get() == Some(&fed) && x.drills.num() == drills && x.origin.is_none();
        if let Some(lot) = a.stocks.iter_mut().find(same) {
            lot.n += n;
            return;
        }
        a.serial += 1.;
        let mut lot = Recruits { uid: a.serial, id: r.id.clone(), n, hex: h.into(), ready, recipient, ..Recruits::default() };
        lot.transit.set(transit);
        lot.fed.set(fed);
        lot.drills.set(drills);
        a.stocks.push(lot);
    }
    pub fn land_drafts(&mut self, p: &mut Pools, h: &str, cargo: &Dict<f64>) -> Res<()> {
        for (id, &n) in cargo.iter().filter(|(_, n)| **n != 0.) {
            let r = product(id).ok_or("Unknown replacement.")?;
            self.intake(p.pool_mut(self.side), r, n, h, self.step() + r.train, None);
            self.emit(format!("{h} · {} {} arrive · {} qualifying {} needed.", num(n), r.name, num(r.train),
                if r.train == 1. { "stage" } else { "stages" }));
        }
        Ok(())
    }

    /// The drafts that sail, taken off the lift before other cargo.
    pub fn reserve_lift(&mut self, p: &mut Pools, turn: f64, mut tons: f64) -> Vec<Cargo> {
        let mut orders = vec![];
        for o in p.axis.incoming.iter().filter(|x| x.due == turn) {
            let Some(r) = product(&o.id) else { continue };
            let n = o.n.min((tons / r.tons).floor());
            if n != 0. {
                orders.push(Cargo {
                    lane: o.lane.get().copied().unwrap_or(2), stage: o.stage.num(), cargo: [(r.id.clone(), n)].into_iter().collect(), ..Cargo::default()
                });
            }
            tons -= n * r.tons;
            if n < o.n {
                self.emit(format!("Insufficient lift for {} {} points.", num(o.n - n), r.name));
            }
        }
        p.axis.incoming.retain(|x| x.due != turn);
        orders
    }

    fn roll_automatic(&mut self, a: &mut Pool) -> Res<()> {
        let t = self.w.turn;
        if t > 107. || !admits(&self.w.scenario, t + charts().truck_draws.delay_turns) || t + charts().truck_draws.delay_turns > last_turn(&self.w.scenario) {
            return Ok(());
        }
        let (tr, inf) = (&charts().truck_draws, &charts().infantry_draws);
        let row = if t <= 30. { &tr.turns_1_30 } else { &tr.turns_31_107 };
        let band = match t {
            _ if t < 3. => None,
            _ if t <= 30. => Some(&inf.turns_3_30),
            _ if t <= 46. => Some(&inf.turns_31_46),
            _ if t <= 102. => Some(&inf.turns_47_102),
            _ => Some(&inf.turns_103_107),
        };
        let mut draws = vec![];
        for i in 0..3 {
            draws.push(row[self.roll()? as usize - 1][i]);
        }
        let infantry = match band {
            Some(band) => band[(self.roll()? + self.roll()?) as usize - 2],
            None => 0.,
        };
        let due = t + tr.delay_turns;
        self.emit(format!("Turn {} · {} infantry · {} light, medium, heavy trucks.", num(due), num(infantry), slashed(&draws)));
        a.roll.set(Draw { draws, infantry, due, ..Draw::default() });
        Ok(())
    }
    fn distribute(&self, a: &mut Pool) {
        let Some(roll) = a.roll.clear() else { return };
        let (drafts, _) = a.batches(&roll, true);
        a.incoming.retain(|x| x.due != roll.due || x.stage.num() != 0.);
        a.incoming.extend(drafts);
    }
    fn stamp(&self, a: &mut Pool, name: String) -> bool {
        let now = self.step();
        a.stamps.insert(name, now) != Some(now)
    }

    pub fn arrivals(&mut self) -> Res<()> {
        self.scheduled()?;
        if self.x.pools.is_none() || !supported(&self.w.scenario) {
            return Ok(());
        }
        self.with_pools(|r, p| {
            let a = p.pool_mut(r.side);
            if !r.stamp(a, "arrivals".into()) {
                return Ok(());
            }
            r.escapees(a);
            if r.side != Side::Cw {
                if r.w.scenario == "operation-crusader" && r.w.turn == 57. && r.w.stage == 3. {
                    let mut cargo = Dict::new();
                    for x in a.incoming.iter().filter(|x| opening_draft(x)) {
                        *cargo.entry(x.id.clone()).or_insert(0.) += x.n;
                    }
                    a.incoming.retain(|x| !opening_draft(x));
                    r.land_drafts(p, "Tripoli", &cargo)?;
                }
                return Ok(());
            }
            let (turn, stage) = (r.w.turn, r.w.stage);
            let due = |x: &Draft| x.due == turn && x.stage.num() == stage;
            let now: Vec<Draft> = a.incoming.iter().filter(|x| due(x)).cloned().collect();
            for x in &now {
                let h = x.hex.text();
                if !r.open(h) {
                    r.emit(format!("{h} held by the enemy · {} arrivals lost.", num(x.n)));
                } else if TYPES.contains(&x.id.as_str()) {
                    r.deposit(h, &Dict::new(), &[(x.id.clone(), x.n)].into_iter().collect())?;
                } else if let Some(row) = product(&x.id) {
                    r.intake(a, row, x.n, h, r.step() + row.train, None);
                }
            }
            if !now.is_empty() {
                let list: Vec<String> = now.iter().map(|x| {
                    let name = batch_name(&x.id, x.n);
                    format!("{} {name} at {}", num(x.n), x.hex.text())
                }).collect();
                r.emit(format!("Commonwealth arrivals · {}", list.join(" · ")));
            }
            a.incoming.retain(|x| !due(x));
            Ok(())
        })
    }

    /// §28.24. Escapees who reach friends come back a month later as
    /// untrained infantry.
    fn escapees(&mut self, a: &mut Pool) {
        let cw = self.side == Side::Cw;
        let (id, now) = (escapee(self.side), self.step());
        let total = self.v.escaped.get(self.side).copied().unwrap_or(0.);
        let fresh = total - a.escaped.num();
        if fresh > 0. {
            a.escaped.set(total);
            let mut draft = Draft { id: id.into(), n: fresh, due: self.w.turn + 4., ..Draft::default() };
            draft.stage.set(self.w.stage);
            a.returning.or_set(Vec::new).push(draft);
            self.emit(format!("{} escapees rejoin their side · back as replacements on turn {} (§28.24).", num(fresh), num(self.w.turn + 4.)));
        }
        let due = |x: &Draft| (x.due - 1.) * 3. + x.stage.num() <= now;
        let n = a.returning.list().iter().filter(|x| due(x)).fold(0., |n, x| n + x.n);
        if n == 0. {
            return;
        }
        let rear: Vec<&str> = if cw {
            ["Cairo", "Alexandria"].iter().flat_map(|p| charts().place(p)).map(String::as_str).collect()
        } else {
            vec!["Tripoli"]
        };
        let Some(h) = rear.into_iter().find(|h| self.open(h)) else { return };
        let Some(r) = product(id) else { return };
        a.returning.or_set(Vec::new).retain(|x| !due(x));
        self.intake(a, r, n, h, now + r.train, None);
        self.emit(format!("{h} · {} returned {} points begin training (§28.24).", num(n), r.name));
    }

    /// Trucks of the reinforcement track have no land counters of their own.
    fn scheduled(&mut self) -> Res<()> {
        let now = self.step();
        let cw = self.side == Side::Cw;
        if self.w.scenario == "the-last-chance" {
            return Ok(());
        }
        let Some(training) = &mut self.x.training else { return Ok(()) };
        let mark = if cw { &training.arrivals_cw } else { &training.arrivals_axis };
        if mark.get().copied().flatten() == Some(now) {
            return Ok(());
        }
        let training = std::sync::Arc::make_mut(training);
        if cw { &mut training.arrivals_cw } else { &mut training.arrivals_axis }.set(Some(now));
        let d = charts();
        let track = if cw { &d.reinforcements.commonwealth } else { &d.reinforcements.axis };
        let due: Vec<_> = track.iter().filter(|t| t.turn == self.w.turn && t.stage == self.w.stage && t.action != "withdraw").collect();
        for trucks in due.iter().filter_map(|t| t.trucks.as_ref()) {
            let h = if cw { d.place("Cairo").iter().find(|h| self.open(h)).map(String::as_str) } else { Some("Tripoli") };
            let Some(h) = h else {
                self.emit("Cairo occupied · scheduled truck park unavailable.".into());
                continue;
            };
            self.deposit(h, &Dict::new(), trucks)?;
            let list: Vec<String> = TYPES.iter().map(|k| trucks.get(*k).map_or(String::new(), |&n| num(n))).collect();
            self.emit(format!("{h} · reinforcement track · {} light, medium, heavy trucks.", list.join("/")));
        }
        if !cw || self.x.pools.is_none() || !due.iter().any(|t| t.names("Tiger Convoy")) {
            return Ok(());
        }
        let Some(h) = d.place("Alexandria").iter().find(|h| self.open(h)) else {
            self.emit("Alexandria occupied · Tiger convoy cannot unload.".into());
            return Ok(());
        };
        self.with_pools(|r, p| {
            if p.cw.tiger.yes() {
                return Ok(());
            }
            p.cw.tiger.set(true);
            r.land_drafts(p, h, &TIGER.iter().map(|(k, n)| ((*k).to_owned(), *n)).collect())?;
            r.emit("Tiger convoy · 47 tank points landed at Alexandria. Six stages of training.".into());
            Ok(())
        })
    }

    fn landing_lanes(&self, sea: &Sea) -> Vec<Route> {
        self.lanes(sea, self.w.turn + 2.).into_iter().filter(|l| sea.port(&l.hex).is_some_and(|p| {
            p.owner == Some(Side::Axis) && p.level() > 0. && (p.name == "Tripoli" || !self.held_in_tripoli() && matches!(p.name.as_str(), "Benghazi" | "Tobruk"))
        })).collect()
    }

    fn booking(&self, a: &Pool, out: &mut Orders) {
        let (axis, side) = (self.side == Side::Axis, self.side);
        let turn = self.w.turn;
        let due = turn + if axis { 2. } else { 4. };
        let sea = self.x.sea.as_deref();
        let opening = axis && self.w.scenario == "operation-crusader" && turn == 55. && self.w.stage == 3.;
        let lanes = sea.filter(|_| axis && !opening).map_or(vec![], |s| self.landing_lanes(s));
        let cairo = charts().place("Cairo");
        if !axis && let Some(roll) = a.roll.get() && !matches!(&a.menu, Some(Pick::Text(key)) if key == "destination") {
            a.batch_options(roll, out);
            if a.menu.is_some() {
                return;
            }
        }
        if a.menu.is_some() {
            for lane in &lanes {
                for stage in [1., 2., 3.] {
                    let n = lane.lane;
                    out.add(Order::new(format!("port-{n}-{}", num(stage)), format!("{} · stage {}", lane.port, num(stage)),
                        format!("Lane {n} · {}", lane.origin), move |_, p| {
                            let a = p.pool_mut(side);
                            (a.lane, a.stage, a.menu) = (n, stage, None);
                            Ok(())
                        }), &lane.hex);
                }
            }
            for h in charts().rear().into_iter().filter(|h| !axis && self.open(h)) {
                let to = h.clone();
                out.add(Order::new(format!("city-{h}"), format!("{} · {h}", if cairo.contains(&h) { "Cairo" } else { "Alexandria" }),
                    "Infantry and new equipment orders", move |_, p| {
                        let a = p.pool_mut(side);
                        (a.hex, a.menu) = (to, None);
                        Ok(())
                    }), &h);
            }
            return;
        }
        let scenario = &self.w.scenario;
        let campaign = CAMPAIGNS.contains(&scenario.as_str());
        let rows = || catalogue().values().filter(|r| r.side == side && r.total != 0.);
        if !opening && (a.roll.get().is_some_and(|r| r.infantry != 0.) || rows().any(|r| !r.local && a.room_for(scenario, r, turn) > 0.)) {
            out.add(Order::new("destination", if axis { "Change landing port" } else { "Change training city" },
                if axis { format!("Lane {} · stage {}", a.lane, num(a.stage)) } else { a.hex.clone() }, move |_, p| {
                    p.pool_mut(side).menu = Some(Pick::Text("destination".into()));
                    Ok(())
                }), "");
        }
        if !axis && a.roll.is_some() {
            out.add(Order::new("trucks", if a.split { "Route trucks to Cairo" } else { "Split truck arrivals" },
                if a.split { "Cancel the Alexandria share." } else { "Up to a quarter of each type to Alexandria." }, move |_, p| {
                    let a = p.pool_mut(side);
                    a.split = !a.split;
                    Ok(())
                }), "");
        }
        // Advice is for at most six points a turn, bought by hand or not,
        // and leaves half the least Axis lift for general supplies.
        let budget = (6. - a.orders.values().fold(0., |n, o| n + o.get(&(turn as u32)).copied().unwrap_or(0.))).max(0.);
        let coming = || a.incoming.iter().filter(|x| x.due == due);
        let estimate = sea.filter(|_| axis).map(|s| self.forecast(s, due));
        let free = estimate.as_ref().map_or(f64::INFINITY, |e| {
            e.minimum / 2. - e.truck_tons - coming().fold(0., |n, x| n + x.n * product(&x.id).map_or(0., |r| r.tons))
        });
        for r in rows() {
            let mut max = a.room_for(scenario, r, turn);
            if max <= 0. || opening && r.local {
                continue;
            }
            // Keep the additional pre-play opportunity optional for staff.
            let mut staff = if opening { 0. } else { budget };
            let to = if opening { "Tripoli · stage 3".into() } else if r.local { "Tunisia".into() }
                else if axis { format!("lane {} · stage {}", a.lane, num(a.stage)) } else { a.hex.clone() };
            if axis && !r.local && !opening {
                let Some(port) = lanes.iter().find(|l| l.lane == a.lane).and_then(|l| sea?.port(&l.hex)) else { continue };
                let capacity = (charts().ports[&port.name].inbound * port.level() / port.max).ceil() * 5.;
                let there = |x: &&Draft| x.stage.num() == a.stage
                    && lanes.iter().find(|l| Some(&l.lane) == x.lane.get()).is_some_and(|l| l.port == port.name);
                max = max.min(capacity - coming().filter(there).fold(0., |n, x| n + x.n));
                let trucks = estimate.as_ref().filter(|_| port.name == "Tripoli" && a.stage == 1.).map_or(0., |e| (e.truck_count / 2.).ceil());
                staff = staff.min(max - trucks).min((free / r.tons).floor());
            }
            let coming_in = a.incoming.iter().filter(|x| x.id == r.id).fold(0., |n, x| n + x.n);
            let need = max.min(a.need.get(&r.id).copied().unwrap_or(0.) - coming_in);
            let ready = (due - 1.) * 3. + if axis { a.stage } else { 3. } + r.train;
            let advice = if !r.local && ready <= 333. && (axis || self.open(&a.hex)) { staff.min(need) } else { 0. };
            let nation = match r.nation {
                "de" => "German ",
                "it" => "Italian ",
                _ => "",
            };
            let left = r.limit(scenario) - charged(a.orders.get(&r.id));
            for n in distinct([advice, need, max, 1.]).into_iter().filter(|&n| n > 0. && n <= max) {
                let lift = if axis && !r.local { format!("{} t · ", num(n * r.tons)) } else { String::new() };
                let when = if r.local { "Now".into() } else { format!("Turn {}", num(due)) };
                let to = to.clone();
                let cost = if campaign { format!("{} VP · ", num(n)) } else { String::new() };
                out.add(Order::new(format!("buy-{}-{}", r.id, num(n)), format!("{} × {nation}{}", num(n), r.name),
                    format!("{when} · {to} · {lift}{cost}{} left{}", num(left), if n == advice { " · requested for losses" } else { "" }),
                    move |run, p| {
                        let a = p.pool_mut(side);
                        *a.orders.entry(r.id.clone()).or_default().entry(turn as u32).or_default() += n;
                        if r.local {
                            run.intake(a, r, n, "Tunisia", run.step() + r.train, None);
                        } else {
                            let mut draft = Draft { id: r.id.clone(), n, due, ..Draft::default() };
                            if opening {
                                draft.hex.set("Tripoli".into());
                                draft.stage.set(3.);
                            } else if axis {
                                draft.lane.set(a.lane);
                                draft.stage.set(a.stage);
                            } else {
                                draft.hex.set(a.hex.clone());
                                // Extend an edited plan without undoing earlier exchanges.
                                if let Some(mix) = a.roll.get_mut().and_then(|d| d.stage_mix.get_mut()) {
                                    let extra = shares(totals(mix).iter().sum(), n);
                                    let row = mix.entry(r.id.clone()).or_default();
                                    for i in 0..3 {
                                        row[i] += extra[i];
                                    }
                                }
                            }
                            a.incoming.push(draft);
                        }
                        let remaining = if campaign { format!("{} fewer unused replacement VP", num(n)) }
                            else { format!("{} left in the pool", num(left - n)) };
                        run.emit(format!("{} × {} committed · {to} · {remaining}.", num(n), r.name));
                        Ok(())
                    }).priority(if n == advice { 2. } else { 0. }), "");
            }
        }
    }

    fn earmarks(&self, a: &Pool, out: &mut Orders) {
        let (now, side) = (self.step(), self.side);
        let units = self.recruits(a);
        for x in a.stocks.iter().filter(|x| !x.transit.yes() || x.ready <= now) {
            let Some(r) = product(&x.id) else { continue };
            let uid = x.uid;
            let assigned = x.recipient.as_ref().and_then(|id| self.v.piece(id));
            // Advise only a transfer that a unit here can take in at once.
            let use_now = |p: &Piece| p.at() == x.hex && self.space(p) > 0. && compatible(p, r) && !heavy_weapons(p) && !commando(p)
                && x.ready <= now && self.conversion(p, r) <= x.n;
            let transfer = if assigned.is_some_and(|p| commando(p) || use_now(p)) { None } else { units.iter().find(|p| use_now(p)) };
            let other = |p: &&&'a Piece| x.recipient.as_deref() != Some(&p.id) && self.fits(p, r);
            if a.menu.is_none() {
                if units.iter().any(|p| other(&p)) {
                    let state = if drilling(self, x) { format!("{}/12 commando stages", num(x.drills.num())) }
                        else if x.ready <= now { "trained".into() }
                        else { format!("{} stages left", num(x.ready - now)) };
                    let name = assigned.map(label).filter(|s| !s.is_empty()).unwrap_or("Awaiting unit");
                    out.add(Order::new(format!("assign-{}", num(uid)), format!("Earmark {} {} · {}", num(x.n), r.name, x.hex),
                        format!("{name} · {state}"), move |_, p| {
                            p.pool_mut(side).menu = Some(Pick::Lot(uid));
                            Ok(())
                        }).priority(if transfer.is_some() { 2. } else { 0. }), &x.hex);
                }
                continue;
            }
            if a.picked() != Some(uid) {
                continue;
            }
            for p in units.iter().filter(other) {
                let normal = compatible(p, r);
                let upgrade = !normal && self.recce_target(p, r);
                let guns = self.v.gun_room.get(&p.id).filter(|_| !normal && self.augments(p, r));
                let wanted = match guns {
                    Some(g) => g.most,
                    None if self.infantry_target(p) && x.id == "cwInf" => p.toe,
                    None if upgrade => 1.,
                    None => self.space(p).max(1.) * self.conversion(p, r),
                };
                let state = match guns {
                    Some(g) => format!("anti-tank guns, {} to {} points", num(g.least), num(g.most)),
                    None if upgrade => "recce upgrade".into(),
                    None => format!("{} TOE below strength", num(self.space(p))),
                };
                for n in distinct([wanted.min(x.n), x.n, 1.]) {
                    let p: &Piece = p;
                    let (id, note) = (p.id.clone(), format!("{} {} points assigned to {} at {}.", num(n), r.name, p.name, p.at()));
                    let advised = transfer.is_some_and(|t| t.id == p.id) && n == wanted.min(x.n);
                    out.add(Order::new(format!("assign-{}-{id}-{}", num(uid), num(n)), format!("{} → {}", num(n), label(p)),
                        format!("{} · {state}{}", p.at(), if p.at() == x.hex { " · same hex" } else { "" }), move |run, pools| {
                            let a = pools.pool_mut(side);
                            let x = a.lot(uid)?;
                            if n == x.n {
                                x.recipient = Some(id);
                                x.drills.set(0.);
                            } else {
                                x.n -= n;
                                let mut lot = Recruits { n, recipient: Some(id), ..x.clone() };
                                lot.drills.set(0.);
                                a.serial += 1.;
                                lot.uid = a.serial;
                                a.stocks.push(lot);
                            }
                            a.menu = None;
                            run.emit(note);
                            Ok(())
                        }).priority(if advised { 3. } else { 0. }), p.at());
                }
            }
        }
    }

    /// Refits in Cairo: Bishops for one regiment of horse artillery, and
    /// trained Deacons for the 102nd, whose own guns become replacements.
    fn refits(&self, a: &Pool, out: &mut Orders) {
        if a.menu.is_some() {
            return;
        }
        let side = self.side;
        for (id, refit) in &self.v.refits {
            let Some(p) = self.v.piece(id).filter(|p| p.side == side) else { continue };
            let (name, h) = (label(p), p.at());
            let pool = catalogue().values().find(|r| r.nation == p.nation && refit.weapon == "SP 6-pounder" && r.weapon.as_ref() == Some(&refit.weapon));
            let most = pool.map_or(refit.most, |r| refit.most.min(a.stock_at(&r.id, p, refit.since, false)));
            if most == 0. {
                continue;
            }
            let unit = p.clone();
            if !refit.ends {
                let time = if pool.is_some() { "two" } else { "four" };
                out.add(Order::new(format!("refit-{id}"), format!("Begin refit of {name} · {}", refit.weapon),
                    format!("{h} · {time} game-turns in Cairo"), move |run, _| {
                        run.effect("refit", &unit.id, 0.);
                        run.emit(format!("{} begins its refit in Cairo.", label(&unit)));
                        Ok(())
                    }), h);
                continue;
            }
            for n in if pool.is_some() { distinct([most, 1.]) } else { distinct([most]) } {
                let (unit, refit) = (unit.clone(), refit.clone());
                out.add(Order::new(format!("refitted-{id}-{}", num(n)), format!("Refit {name} · {} {}", num(n), refit.weapon),
                    format!("{h} · ends the refit"), move |run, pools| {
                        run.effect("refit", &unit.id, n);
                        run.emit(format!("{} is refitted with {} points of {}.", label(&unit), num(n), refit.weapon));
                        let Some(r) = pool else { return Ok(()) };
                        let a = pools.pool_mut(side);
                        a.issue(&r.id, &unit, n, refit.since, false)?;
                        let mut left = n;
                        for w in unit.weapons.iter().filter(|w| w.weapon != refit.weapon) {
                            let old = catalogue().values().find(|o| o.kind == "gun" && o.class() == "anti-tank" && o.nation == unit.nation
                                && o.id != r.id && same_model(&unit, o) == Some(w.weapon.as_str()));
                            let back = left.min(w.points);
                            if let Some(old) = old.filter(|_| back > 0.) {
                                left -= back;
                                run.intake(a, old, back, unit.at(), run.step(), None);
                            }
                        }
                        Ok(())
                    }), h);
            }
        }
    }

    /// Lost engineers and units of at most two points, rebuilt from trained
    /// points where these stand; a headquarters for two infantry points.
    fn rebuilds(&self, a: &Pool, out: &mut Orders) {
        if a.menu.is_some() {
            return;
        }
        let (now, side) = (self.step(), self.side);
        for (id, lost) in &self.v.rebuilds {
            let Some(unit) = self.v.piece(id).filter(|p| p.side == side) else { continue };
            for x in a.stocks.iter().filter(|x| x.ready <= now && on_map(&x.hex) && !lost.full.contains(&x.hex)) {
                let Some(r) = product(&x.id) else { continue };
                let p = unit.placed(&x.hex);
                let trained = x.id != "cwInf" || !commando(&p) || x.drills.num() == course(3);
                if !compatible(&p, r) || !trained || lost.most == 0. && r.kind != "infantry" {
                    continue;
                }
                let extra = r.kind == "infantry" && lost.most > 0. && heavy_weapons(&p);
                let gun = a.stocks.iter().find(|g| {
                    extra && g.hex == x.hex && g.ready <= now && product(&g.id).is_some_and(|g| g.kind == "gun" && g.nation == p.nation)
                });
                let guns = if extra { gun.map_or(0., |g| g.n) } else { f64::INFINITY };
                let cost = if lost.most == 0. { 2. } else { self.conversion(&p, r) };
                let n = lost.most.min(chart_room(&p, r).unwrap_or(f64::INFINITY)).min((x.n / cost).floor()).min(guns);
                if x.n < cost || lost.most > 0. && n <= 0. {
                    continue;
                }
                let taken = if lost.most == 0. { cost } else { n * cost };
                let (uid, gun, h) = (x.uid, gun.map(|g| g.uid), x.hex.clone());
                let effect = Effect { weapon: matching_weapon(&p, r), hex: Some(h.clone()), ..Effect::piece("rebuild", id, n) };
                let what = if lost.most == 0. { "cadre".to_owned() } else { format!("+{} TOE", num(n)) };
                out.add(Order::new(format!("rebuild-{}-{id}", num(uid)), format!("Raise {} again · {what}", label(&p)),
                    format!("{h} · {} {}{}", num(taken), r.name, if gun.is_some() { format!(" + {} gun", num(n)) } else { String::new() }), move |run, pools| {
                        run.host.effect(effect);
                        let a = pools.pool_mut(side);
                        a.lot(uid)?.n -= taken;
                        if let Some(gun) = gun {
                            a.lot(gun)?.n -= n;
                        }
                        a.stocks.retain(|x| x.n != 0.);
                        run.emit(format!("{} is raised again in {h} from trained {}.", p.name, r.name));
                        Ok(())
                    }).priority(2.), &x.hex);
            }
        }
    }

    fn replacements(&self, a: &Pool, out: &mut Orders) {
        if a.stocks.is_empty() {
            return;
        }
        if a.menu.is_some() {
            return self.earmarks(a, out);
        }
        let (now, side) = (self.step(), self.side);
        for p in self.recruits(a) {
            let (h, space) = (p.at(), self.space(p));
            let name = label(p);
            if self.infantry_target(p) && a.stock_at("cwInf", p, now, true) >= p.toe {
                out.add(Order::new(format!("upgrade-infantry-{}", p.id), format!("Upgrade {name} · 2/2"),
                    format!("{h} · {} infantry points · all TOE · no training required", num(p.toe)), {
                        let p = p.clone();
                        move |run, pools| {
                            run.effect("infantry-upgrade", &p.id, p.toe);
                            pools.pool_mut(side).issue("cwInf", &p, p.toe, now, true)?;
                            run.emit(format!("{} now fights at 2/2. Strength unchanged.", p.name));
                            Ok(())
                        }
                    }), h);
            }
            let mut held: Vec<&str> = vec![];
            for x in a.stocks.iter().filter(|x| x.hex == h && x.ready <= now && x.recipient.as_deref() == Some(&p.id)) {
                if !held.contains(&x.id.as_str()) {
                    held.push(&x.id);
                }
            }
            for id in held {
                let Some(r) = product(id) else { continue };
                if self.recce_target(p, r) {
                    let unit = p.clone();
                    out.add(Order::new(format!("upgrade-recce-{id}-{}", p.id), format!("Upgrade {name} · {}", r.name),
                        format!("{h} · 1 point · anti-armour 1 · assault 3 · {}", if space != 0. { "+1 TOE" } else { "full strength" }), move |run, pools| {
                            run.effect("recce-upgrade", &unit.id, 1.);
                            pools.pool_mut(side).issue(&r.id, &unit, 1., now, false)?;
                            run.emit(format!("{} received one upgraded recce point from {}.", unit.name, r.name));
                            Ok(())
                        }), h);
                }
                let arm = |kind: &'static str, p: &Piece, n: f64| Effect { weapon: matching_weapon(p, r), ..Effect::piece(kind, &p.id, n) };
                if let Some(g) = self.v.gun_room.get(&p.id).filter(|_| self.augments(p, r)) {
                    let most = g.most.min(a.stock_at(id, p, now, false));
                    for n in distinct([most, g.least]).into_iter().filter(|&n| n >= g.least && n <= most) {
                        let (unit, effect) = (p.clone(), arm("anti-tank-guns", p, n));
                        out.add(Order::new(format!("guns-{id}-{}-{}", p.id, num(n)), format!("Add guns to {name} · +{}", num(n)),
                            format!("{h} · {} {} · {} CP", num(n), r.name, num((n / 2.).ceil())), move |run, pools| {
                                run.host.effect(effect);
                                pools.pool_mut(side).issue(&r.id, &unit, n, now, false)?;
                                run.emit(format!("{} received {} points of {}.", label(&unit), num(n), r.name));
                                Ok(())
                            }), h);
                    }
                }
                if space == 0. || !compatible(p, r) {
                    continue;
                }
                let cost = self.conversion(p, r);
                let extra = r.kind == "infantry" && heavy_weapons(p);
                let gun = a.stocks.iter().find(|x| {
                    extra && x.hex == h && x.recipient.as_deref() == Some(&p.id) && x.ready <= now
                        && product(&x.id).is_some_and(|g| g.kind == "gun" && g.nation == p.nation)
                });
                let guns = if extra { gun.map_or(0., |x| x.n) } else { f64::INFINITY };
                let max = space.min(chart_room(p, r).unwrap_or(f64::INFINITY)).min((a.stock_at(id, p, now, false) / cost).floor()).min(guns);
                for n in distinct([max, 1.]).into_iter().filter(|&n| n > 0. && n <= max) {
                    let (unit, effect, gun) = (p.clone(), arm("replacement", p, n), gun.map(|x| x.id.clone()));
                    let more = if gun.is_some() { format!(" + {} gun", num(n)) } else { String::new() };
                    out.add(Order::new(format!("attach-{id}-{}-{}", p.id, num(n)), format!("Rebuild {name} · +{} TOE", num(n)),
                        format!("{h} · {} {}{more} · {} CP", num(n * cost), r.name, num((n / 2.).ceil())), move |run, pools| {
                            run.host.effect(effect);
                            let a = pools.pool_mut(side);
                            a.issue(&r.id, &unit, n * cost, now, false)?;
                            if let Some(gun) = gun {
                                a.issue(&gun, &unit, n, now, false)?;
                            }
                            run.emit(format!("{} · {} TOE restored from trained {}.", label(&unit), num(n), r.name));
                            Ok(())
                        }).priority(if n == max { 6. } else { 0. }), h);
                }
            }
        }
        self.earmarks(a, out);
    }

    fn needs(&self, a: &mut Pool) {
        a.need.clear();
        a.targets.set(Dict::new());
        for p in self.recruits(a) {
            let n = self.space(p);
            if n == 0. {
                continue;
            }
            if let Some(t) = a.targets.get_mut() {
                t.insert(p.id.clone(), n);
            }
            let fits: Vec<&Product> = catalogue().values().filter(|r| compatible(p, r)).collect();
            let r = fits.iter().find(|r| same_model(p, r).is_some())
                .or_else(|| fits.iter().find(|r| r.total != 0. && a.room_for(&self.w.scenario, r, self.w.turn) > 0.)).or(fits.first());
            if let Some(r) = r {
                *a.need.entry(r.id.clone()).or_default() += n * self.conversion(p, r);
            }
        }
        let need = &mut a.need;
        let mut met = |id: &str, n: f64| {
            if let Some(slot) = need.get_mut(id) {
                *slot = (*slot - n).max(0.);
            }
        };
        a.stocks.iter().for_each(|x| met(&x.id, x.n));
        if self.side == Side::Axis && let Some(sea) = self.x.sea.as_deref() {
            for (id, &n) in sea.scheduled.values().flat_map(|p| &p.orders).flat_map(|o| &o.cargo) {
                met(id, n);
            }
        }
    }

    fn declared(&self) -> &'a [String] {
        match &self.w.zones {
            Some(list) if self.w.side == Some(self.side) => list,
            _ => self.v.declared_zones(self.side),
        }
    }
    /// §§10.26, 10.29, 20.42. Friendly combat units open their own hexes
    /// to the drafts.
    fn draft_zones<T>(&mut self, f: impl FnOnce(&mut Run) -> T) -> T {
        let friendly: HashSet<&str> = self.v.pieces.values().filter(|p| p.side == self.side).filter_map(Piece::land).collect();
        let zones = self.declared();
        if !zones.iter().any(|h| friendly.contains(h.as_str())) {
            return f(self);
        }
        let zones = zones.iter().filter(|h| !friendly.contains(h.as_str())).cloned().collect();
        let w = Window { side: Some(self.side), zones: Some(zones), ..self.w.clone() };
        f(&mut Run {
            w: &w, v: self.v, side: self.side, ledger: &mut *self.ledger, x: &mut *self.x, host: &mut *self.host, quiet: self.quiet,
        })
    }

    /// 63.47: Axis points of The Long Retreat stay in Tripoli until a share
    /// of them is released.
    fn held_in_tripoli(&self) -> bool {
        self.side == Side::Axis && self.w.scenario == "the-long-retreat"
    }
    /// A quarter of the points in Tripoli on the stage after game-turn 105 if
    /// the Axis then holds Tobruk, Bardia or Mersa Matruh, and a quarter of all
    /// points, each type rounded up, on the first stage of game-turn 108.
    fn release(&mut self, a: &mut Pool) {
        let late = match (self.w.turn, self.w.stage) {
            (106., 1.) => false,
            (108., 1.) => true,
            _ => return,
        };
        let port = |p: &str| charts().place(p).iter().any(|h| self.v.pieces.values().any(|x| x.side == Side::Axis && x.fights() && x.land() == Some(h)));
        if !self.held_in_tripoli() || !late && !["Tobruk", "Bardia", "Mersa Matruh"].into_iter().any(port) {
            return;
        }
        let mut held: Dict<f64> = Dict::new();
        for x in a.stocks.iter().filter(|x| x.hex == "Tripoli") {
            *held.entry(x.id.clone()).or_default() += x.n;
        }
        for (id, n) in held {
            let free = if late { (n * 0.25 - 1e-9).ceil() } else { (n * 0.25 + 1e-9).floor() };
            if free > 0. {
                self.emit(format!("Tripoli · {} {} points released (§63.47).", num(free), product(&id).map_or("", |r| &r.name)));
                *a.released.or_set(Dict::new).entry(id).or_default() += free;
            }
        }
    }

    /// Stock and truck capacity are checked again when the order is carried
    /// out. A leg takes its whole stage, even where a shorter path exists.
    fn drafts(&mut self, a: &Pool, out: &mut Orders) -> Res<()> {
        let (now, side) = (self.step(), self.side);
        let units = self.recruits(a);
        let mut stops: indexmap::IndexSet<String> = self.me().dumps.keys().cloned().collect();
        stops.extend(units.iter().map(|p| p.at().to_owned()));
        let blocked: HashSet<String> = self.declared().iter().cloned().collect();
        for lot in &a.stocks {
            if off_map_way(lot, now) && a.menu.is_none() {
                self.column_orders(lot, out);
            }
            if lot.ready > now || a.menu.is_some() && a.picked() != Some(lot.uid) {
                continue;
            }
            let Some(r) = product(&lot.id) else { continue };
            let (h, uid) = (lot.hex.as_str(), lot.uid);
            let off = h == "Tripoli" || h == "Tunisia";
            let stock = if h == "Tripoli" && self.held_in_tripoli() { lot.n.min(a.released.at(&lot.id).copied().unwrap_or(0.)) } else { lot.n };
            if stock == 0. {
                continue;
            }
            let Some(receiver) = lot.recipient.as_ref().and_then(|id| self.v.piece(id)).filter(|p| p.hex().is_some_and(|h| !h.is_empty())) else { continue };
            let goal = receiver.at();
            let receives = a.wants(receiver) && self.active(a, receiver) && self.fits(receiver, r) || self.augments(receiver, r);
            let inf = r.kind == "infantry";
            let carriers: Vec<Option<(String, String, f64)>> = if inf {
                self.me().trucks.iter().filter(|t| t.hex == h && t.attached.is_none() && t.transit.is_none() && t.count != 0.)
                    .map(|t| Some((t.id.clone(), t.class.clone(), t.count))).collect()
            } else {
                vec![None]
            };
            if carriers.is_empty() {
                continue;
            }
            let landing = [String::from("A2703")];
            let mut list: Vec<&str> = if off { landing.iter().map(String::as_str).collect() } else { stops.iter().map(String::as_str).collect() };
            list.retain(|k| *k != h && !blocked.contains(*k) && battlefield(k));
            let ration = if lot.fed.get() == Some(&self.w.turn) { 0. } else { 4. };
            let fed = if ration != 0. { (self.available(h, Kind::Stores, &[]) / ration).floor() } else { f64::INFINITY };
            if fed < 1. {
                continue;
            }
            // The nearest stop on the way must shorten the march and hold
            // stocks for the next leg. A unit that has recovered gets no
            // more staff orders, even while its old draft is here.
            let mut via: HashSet<&str> = HashSet::new();
            if a.menu.is_none() && receives && h != goal {
                let left = if off { f64::INFINITY } else { distance(h, goal) };
                via.extend(list.iter().copied().filter(|to| *to != goal && distance(to, goal) < left && self.available(to, Kind::Stores, &[]) >= 4.
                    && self.available(to, Kind::Fuel, &[]) > 0. && self.available(to, Kind::Water, &[]) > 0.));
                list.sort_by(|x, y| distance(x, goal).total_cmp(&distance(y, goal)));
            }
            let there = |to: &str| receives && to == goal;
            // §20.44 uses the Commonwealth troop train.
            if !inf && side == Side::Cw && self.me().pipe.contains_key(h) {
                let n = lot.n.min(10.).min(fed);
                for &to in &list {
                    if !self.me().pipe.contains_key(to) || a.menu.is_none() && !there(to) || !self.open(to) {
                        continue;
                    }
                    let Some(fare) = self.rail_hop(h, to, n, false) else { continue };
                    let (from, dest) = (h.to_owned(), to.to_owned());
                    out.add(Order::new(format!("train-{}-{to}", num(uid)), format!("Rail · {} {} → {to}", num(n), r.name),
                        format!("{h} · {} stacking · {} stores", num(fare.stacking), num(ration * n)), move |run, pools| {
                            check(run.rail_hop(&from, &dest, n, true).is_some(), "Rail route is unavailable.")?;
                            if ration != 0. {
                                run.consume(&from, Kind::Stores, ration * n, &[])?;
                            }
                            run.forward(pools.pool_mut(side), uid, n, &dest, now + 1.)
                        }).priority(if there(to) { 5. } else { 0. }), to);
                }
            }
            let mut shown: HashSet<&str> = HashSet::new();
            let mut staged = false;
            for t in &carriers {
                let class = t.as_ref().map_or("medium", |t| &t.1);
                let reach = if off { None } else { self.reach_draft(h, class) };
                for &to in &list {
                    let halfway = a.menu.is_none() && via.contains(to);
                    let leg = reach.as_ref().and_then(|p| p.leg(map().id(to)?));
                    if a.menu.is_none() && !there(to) && (!halfway || staged) || !off && leg.is_none() || shown.contains(to) || !self.open(to) {
                        continue;
                    }
                    let row = crate::data::data().load(class);
                    let cp = leg.map_or(if h == "Tripoli" { 50. } else { 100. }, |l| l.cp);
                    let cpa = receiver.cp_limit();
                    let pace = if inf { row.cpa_infantry } else { r.stats.map_or(0., |w| w.cpa) };
                    let pace = if pace == 0. { 30. } else { pace };
                    if !off && !pace.is_nan() && cp > pace.min(cpa) {
                        continue;
                    }
                    let seats = if inf { row.toe_infantry } else { 1. };
                    let rate = r.stats.map_or(0., |w| w.fuel_rate);
                    let fuel = if inf { 0. } else { (cp / 5.).ceil() * if rate == 0. || rate.is_nan() { 1. } else { rate } };
                    let n = stock.min(fed).min(match t {
                        Some(t) => (t.2 * seats).floor(),
                        None => (self.available(h, Kind::Fuel, &[]) / fuel).floor(),
                    }).min(if inf || off { f64::INFINITY } else { self.available(h, Kind::Water, &[]) });
                    if !quantity(n) || n == 0. {
                        continue;
                    }
                    let count = (n / seats).ceil();
                    let hop = match t {
                        Some(t) => self.truck_hop(&t.0, to, count, false)?,
                        None => None,
                    };
                    if inf && hop.as_ref().is_none_or(|q| !off && q.cp > cpa) {
                        continue;
                    }
                    shown.insert(to);
                    staged |= halfway;
                    let some = |x: f64, other: f64| if x == 0. { other } else { x };
                    let delay = if off { some(hop.as_ref().map_or(0., |q| q.stages), if h == "Tripoli" { 2. } else { 4. }) } else { 0. };
                    let time = if delay != 0. { format!("{} stages", num(delay)) } else { format!("{} CP", num(some(hop.as_ref().map_or(0., |q| q.cp), cp))) };
                    let ride = if inf { format!("{} {class} trucks · ", num(count)) } else { String::new() };
                    let spent = hop.as_ref().map_or(n * fuel, |q| q.cost);
                    let onward = if halfway { format!(" · onward to {goal}") } else { String::new() };
                    let (from, dest, truck) = (h.to_owned(), to.to_owned(), t.as_ref().map(|t| t.0.clone()));
                    out.add(Order::new(format!("move-{}-{to}", num(uid)), format!("{} {} · {h} → {to}", num(n), r.name),
                        format!("{time} · {ride}{} fuel · {} stores{onward}", num(spent), num(ration * n)), move |run, pools| {
                            let mut delivered = n;
                            let walks = truck.is_none();
                            if let Some(id) = truck {
                                let hop = run.truck_hop(&id, &dest, count, true)?;
                                let hop = hop.ok_or("Replacement production · Truck park is no longer available.")?;
                                delivered = n.min((hop.arrived * seats).floor());
                            } else {
                                run.consume(&from, Kind::Fuel, n * fuel, &[])?;
                                if !off {
                                    run.consume(&from, Kind::Water, n, &[])?;
                                }
                            }
                            if ration != 0. && delivered != 0. {
                                run.consume(&from, Kind::Stores, ration * delivered, &[])?;
                            }
                            run.forward(pools.pool_mut(side), uid, delivered, &dest, now + delay.max(1.))?;
                            if off && delivered != 0. {
                                let carrier = run.me().trucks.iter().rev().find(|t| !walks && t.hex == from
                                    && t.transit.get().is_some_and(|q| q.personnel.yes() && q.to.is(&dest) && q.elapsed.num() == 0.)).map(|t| t.id.clone());
                                let a = pools.pool_mut(side);
                                let serial = a.serial;
                                if let Some(lot) = a.stocks.iter_mut().find(|x| x.uid == serial) {
                                    lot.origin.set(from.clone());
                                    lot.way.set(delay.max(1.));
                                    if let Some(id) = carrier {
                                        lot.carrier.set(id);
                                    }
                                }
                            }
                            run.emit(format!("{} {} dispatched to {dest}.", num(delivered), r.name));
                            Ok(())
                        }).priority(if there(to) { 4. } else if halfway { 2. } else { 0. }), to);
                }
            }
            if a.menu.is_none() && (!off || shown.is_empty()) {
                out.add(Order::new(format!("route-{}", num(uid)), format!("{} {} · {h}", num(lot.n), r.name),
                    format!("For {} · {goal} · select a friendly stop.", label(receiver)), move |_, p| {
                        p.pool_mut(side).menu = Some(Pick::Lot(uid));
                        Ok(())
                    }), h);
            }
        }
        Ok(())
    }
    /// 8.84. A column of replacements on the road from Tripoli or Tunis may
    /// pause in transit, or turn back to where it came from.
    fn column_orders(&self, lot: &Recruits, out: &mut Orders) {
        let (uid, side, now) = (lot.uid, self.side, self.step());
        let name = product(&lot.id).map_or("", |r| &r.name);
        let from = lot.origin.text().to_owned();
        let left = lot.ready - now;
        let column = format!("{} {name} on the road from {from}", num(lot.n));
        out.add(Order::new(format!("pause-lot-{}", num(uid)), format!("{column} · wait"), format!("{} stages left · one stage more", num(left)),
            move |run, pools| {
                let lot = pools.pool_mut(side).lot(uid)?;
                lot.ready += 1.;
                if let Some(id) = lot.carrier.get() {
                    let t = run.truck_mut(id)?;
                    let unit = t.count * crate::data::data().load(&t.class).fuel_capacity;
                    if let Some(q) = t.transit.get_mut() {
                        q.left.set(q.left.num() + 1.);
                        q.budget.set(q.budget.num() + unit);
                    }
                }
                run.emit(format!("{column} · waits a stage."));
                Ok(())
            }).priority(-2.), "");
        let done = lot.way.num() - left;
        // The fuel for the way was paid at the start and must last for the way back.
        if done <= 0. || done > left {
            return;
        }
        let column = format!("{} {name} on the road from {from}", num(lot.n));
        out.add(Order::new(format!("return-lot-{}", num(uid)), format!("{column} · turn back"), format!("{} stages back", num(done)),
            move |run, pools| {
                let lot = pools.pool_mut(side).lot(uid)?;
                lot.hex.clone_from(&from);
                lot.ready = now + done;
                lot.origin.clear();
                if let Some(id) = lot.carrier.clear() && let Some(q) = run.truck_mut(&id)?.transit.get_mut() {
                    q.returning.set(true);
                    q.left.set(done);
                    q.to.set(from.clone());
                }
                run.emit(format!("{column} · turns back."));
                Ok(())
            }).priority(-2.), "");
    }
    fn forward(&mut self, a: &mut Pool, uid: f64, n: f64, to: &str, ready: f64) -> Res<()> {
        let lot = a.lot(uid)?;
        lot.n -= n;
        let source = lot.clone();
        if source.hex == "Tripoli" && self.held_in_tripoli() {
            *a.released.or_set(Dict::new).entry(source.id.clone()).or_default() -= n;
        }
        a.stocks.retain(|x| x.n != 0.);
        let r = product(&source.id).ok_or("Unknown replacement.")?;
        self.intake(a, r, n, to, ready, Some(&source));
        a.menu = None;
        Ok(())
    }

    pub fn begin_pools(&mut self, p: &mut Pools) -> Res<()> {
        let a = p.pool_mut(self.side);
        if !supported(&self.w.scenario) || !self.stamp(a, self.w.phase.clone()) {
            return Ok(());
        }
        a.menu = None;
        if self.w.phase == "replacement" {
            self.release(a);
        }
        if self.w.phase == "production" {
            // A new campaign has had no organisation phase. The land engine's
            // ceiling already leaves out points that await repair.
            if self.v.replacement_room.as_ref().is_some_and(|r| !r.is_empty()) {
                self.needs(a);
            }
            if self.side == Side::Cw {
                self.roll_automatic(a)?;
            } else if !self.x.sea.as_deref().is_some_and(|s| self.landing_lanes(s).iter().any(|l| l.lane == a.lane)) {
                a.lane = 2;
            }
        }
        if !matches!(self.w.phase.as_str(), "replacement" | "drafts") {
            return Ok(());
        }
        let now = self.step();
        let mut merged: HashMap<(String, String, Option<String>, bool, u64), usize> = HashMap::new();
        for i in 0..a.stocks.len() {
            let x = &a.stocks[i];
            let Some(r) = product(&x.id) else { continue };
            let unit = x.recipient.as_ref().and_then(|id| self.v.piece(id));
            if !unit.is_some_and(|p| self.active(a, p) && self.fits(p, r)) {
                let next = self.choose_recipient(a, r, &x.hex);
                if let Some(to) = next.as_ref().filter(|_| x.recipient != next).and_then(|id| self.v.piece(id)) {
                    self.emit(format!("{} {} points assigned to {}.", num(x.n), r.name, to.name));
                }
                a.stocks[i].recipient = next;
                a.stocks[i].drills.set(0.);
            }
            let x = &mut a.stocks[i];
            if x.transit.yes() && x.ready > now {
                continue;
            }
            x.transit.set(false);
            x.origin.clear();
            x.way.clear();
            x.carrier.clear();
            if !self.open(&x.hex) {
                self.emit(format!("{} · {} replacement points captured.", x.hex, num(x.n)));
                x.n = 0.;
                continue;
            }
            if x.ready > now {
                continue;
            }
            let key = (x.id.clone(), x.hex.clone(), x.recipient.clone(), x.fed.get() == Some(&self.w.turn), x.drills.num() as u64);
            match merged.get(&key) {
                Some(&first) => {
                    let n = std::mem::take(&mut a.stocks[i].n);
                    a.stocks[first].n += n;
                }
                None => {
                    merged.insert(key, i);
                }
            }
        }
        a.stocks.retain(|x| x.n != 0.);
        Ok(())
    }
    pub fn finish_pools(&mut self, p: &mut Pools) {
        let a = p.pool_mut(self.side);
        if !supported(&self.w.scenario) || !self.stamp(a, format!("end-{}", self.w.phase)) {
            return;
        }
        a.menu = None;
        if self.w.phase == "production" && self.side == Side::Cw {
            self.distribute(a);
        }
        if self.w.phase == "replacement" {
            self.needs(a);
        }
    }

    fn list_pool_orders(&mut self, p: &Pools) -> Res<Dict<Order>> {
        let mut out = Orders::default();
        if !supported(&self.w.scenario) {
            return Ok(out.0);
        }
        let (a, side) = (p.pool(self.side), self.side);
        if a.menu.is_some() {
            out.add(Order::new("back", "Back", "Keep all confirmed orders.", move |_, p| {
                p.pool_mut(side).menu = None;
                Ok(())
            }), "");
        }
        match self.w.phase.as_str() {
            "production" => self.booking(a, &mut out),
            "replacement" => {
                self.replacements(a, &mut out);
                self.refits(a, &mut out);
                self.rebuilds(a, &mut out);
            }
            "drafts" if !a.stocks.is_empty() => self.drafts(a, &mut out)?,
            _ => {}
        }
        Ok(out.0)
    }
    pub fn pool_orders(&mut self, p: &Pools) -> Res<Dict<Order>> {
        if self.w.phase == "drafts" { self.draft_zones(|r| r.list_pool_orders(p)) } else { self.list_pool_orders(p) }
    }
    pub fn act_pools(&mut self, id: &str) -> Res<()> {
        fn act(r: &mut Run, id: &str) -> Res<()> {
            r.with_pools(|r, p| {
                let order = r.list_pool_orders(p)?.swap_remove(id).and_then(|c| c.run);
                order.ok_or("Replacement production · Choose a currently legal replacement order.")?(r, p)
            })
        }
        if self.w.phase == "drafts" { self.draft_zones(|r| act(r, id)) } else { act(self, id) }
    }

    pub fn pool_summary(&self, p: &Pools) -> Vec<String> {
        let (a, now) = (p.pool(self.side), self.step());
        let mut lines = vec![];
        if CAMPAIGNS.contains(&self.w.scenario.as_str()) {
            lines.push(format!("{} unused production points · 1 VP each at campaign end", num(self.score(p))));
        }
        if let Some(roll) = a.roll.get() {
            lines.push(format!("Turn {} · {} infantry at {} · {} light/medium/heavy trucks", num(roll.due), num(roll.infantry), a.hex, slashed(&roll.draws)));
        }
        let ready = a.stocks.iter().filter(|x| x.ready <= now && !drilling(self, x)).fold(0., |n, x| n + x.n);
        let all = a.stocks.iter().fold(0., |n, x| n + x.n);
        lines.push(format!("{} scheduled · {} in training or transit · {} trained", num(a.incoming.iter().fold(0., |n, x| n + x.n)), num(all - ready), num(ready)));
        let mut reported = HashSet::new();
        for lot in &a.stocks {
            if !drilling(self, lot) && let Some(need) = self.training_hold(lot, now) && reported.insert((&lot.hex, need)) {
                lines.push(format!("{} · training paused · {need} (§20.43).", lot.hex));
            }
        }
        if a.menu.is_some() {
            if self.w.phase == "drafts" {
                lines.push("A landing needs a clear route, stores, water and fuel. Infantry also needs empty trucks.".into());
            }
            if self.w.phase == "replacement" && let Some(x) = a.stocks.iter().find(|x| Some(x.uid) == a.picked()) {
                lines.push(format!("{} {} · {} · split or assign the whole group", num(x.n), product(&x.id).map_or("", |r| &r.name), x.hex));
            }
        }
        lines
    }

    pub fn malta_aa(&self) -> Vec<MaltaLot> {
        self.x.pools.as_deref().map_or(vec![], |p| self.malta_lots(p))
    }
    fn malta_lots(&self, p: &Pools) -> Vec<MaltaLot> {
        let now = self.step();
        p.cw.stocks.iter().filter(|x| matches!(x.id.as_str(), "cw1" | "cw2") && x.n > 0. && x.ready <= now && self.open_to(Side::Cw, &x.hex))
            .filter_map(|x| Some(MaltaLot { uid: x.uid, id: &product(&x.id)?.id, name: &product(&x.id)?.name, points: if x.id == "cw1" { 1. } else { 4. } })).collect()
    }
    pub fn send_malta_aa(&mut self, p: &mut Pools, uid: f64) -> Res<f64> {
        let points = self.malta_lots(p).iter().find(|x| x.uid == uid).map(|x| x.points);
        let points = points.ok_or("Replacement production · No trained anti-aircraft replacements available.")?;
        let lot = p.cw.lot(uid)?;
        lot.n -= 1.;
        if lot.n == 0. {
            p.cw.stocks.retain(|x| x.uid != uid);
            if p.cw.picked() == Some(uid) {
                p.cw.menu = None;
            }
        }
        Ok(points)
    }
    /// §§17.35, 20.43. Only tank points need an armoured instructor.
    /// Reconnaissance and armoured cars share the infantry instructor,
    /// but retain their own six-stage course. Guns are simply uncrated.
    fn training_hold(&self, lot: &Recruits, now: f64) -> Option<&'static str> {
        if lot.transit.yes() || lot.ready <= now {
            return None;
        }
        let row = product(&lot.id)?;
        let site = match row.side {
            Side::Cw => crate::training::schools().contains(&lot.hex),
            // The two French gun lines are issued locally in Tunisia.
            Side::Axis => lot.hex == "Tripoli" || map().city(&lot.hex) || row.local && lot.hex == "Tunisia",
        };
        if !site {
            return Some("outside a training area");
        }
        let armour = row.kind == "tank";
        if row.kind == "gun" || self.v.pieces.values().any(|u| {
            if u.side != row.side || u.hex().or_else(|| u.depot()) != Some(lot.hex.as_str()) {
                return false;
            }
            let ratings = if u.max_morale.is_none() || u.toe_max.is_none() { self.host.instructor_ratings(&u.id) } else { None };
            crate::training::can_teach(u, armour, ratings)
        }) {
            return None;
        }
        Some(if armour { "needs a trained tank battalion" } else { "needs a trained infantry battalion" })
    }
    /// close_schools holds a single stage receipt for both armies. Keep
    /// the existing save format by deferring the earliest usable stage
    /// once for each missed class. A transit date is never a course date.
    pub(crate) fn train_replacements(&self, p: &mut Pools) {
        let now = self.step();
        for lot in p.axis.stocks.iter_mut().chain(&mut p.cw.stocks) {
            if self.training_hold(lot, now).is_some() {
                lot.ready += 1.;
            }
        }
    }
    /// §20.43. A commando unit drills its own recruits.
    pub fn drill_commandos(&mut self, p: &mut Pools) {
        let rear = crate::training::schools();
        for x in &mut p.cw.stocks {
            if x.transit.yes() || !drilling(self, x) {
                continue;
            }
            let Some(trainer) = x.recipient.as_ref().and_then(|id| self.v.piece(id)) else { continue };
            if trainer.hex() != Some(&x.hex) || !rear.contains(&x.hex) || trainer.cp_spent != 0. || trainer.toe <= 0. {
                continue;
            }
            let drills = x.drills.num() + 1.;
            x.drills.set(drills);
            if drills == course(3) {
                // Twelve specialist stages suffice even without an ordinary
                // infantry instructor. Reassigning earlier cannot bypass one.
                x.ready = x.ready.min(self.step() + 1.);
                self.emit(format!("{} replacements completed commando training with {}.", num(x.n), trainer.name));
            }
        }
    }
}

fn slashed(list: &[f64]) -> String {
    list.iter().map(|&n| num(n)).collect::<Vec<_>>().join("/")
}

pub fn validate_pools(s: &Pools) -> Res<()> {
    check(!s.missing && supported(&s.scenario), "Unsupported campaign.")?;
    let rear = charts().rear();
    let lane = |n: u32| (2..=6).contains(&n);
    let stage = |n: f64| [1., 2., 3.].contains(&n);
    for side in [Side::Axis, Side::Cw] {
        let a = s.pool(side);
        let axis = side == Side::Axis;
        check(!a.missing && quantity(a.serial), "Invalid production state.")?;
        check(rear.contains(&a.hex) && lane(a.lane) && stage(a.stage), "Invalid destination.")?;
        for (id, orders) in &a.orders {
            let r = product(id).filter(|r| r.side == side && r.total != 0.);
            let r = r.ok_or("Replacement production · Invalid production row.")?;
            let mut log = Lanes::new();
            for (&t, &n) in orders {
                let turn = f64::from(t);
                check(t > 0 && t <= 111 && quantity(n) && n > 0. && n <= allowance(&s.scenario, Some(&log), r, turn), "Invalid production order.")?;
                log.insert(t, n);
            }
        }
        let mut held: Dict<f64> = Dict::new();
        let mut opening: Dict<f64> = Dict::new();
        for x in &a.incoming {
            check(!x.missing && quantity(x.due) && x.due > 0. && x.due <= 111. && quantity(x.n) && x.n > 0., "Invalid arrival.")?;
            let of = product(&x.id).map(|r| r.side);
            check(if axis && s.scenario == "operation-crusader" && x.lane.is_none() {
                let n = opening.entry(x.id.clone()).or_default();
                *n += x.n;
                of == Some(side) && opening_draft(x) && a.orders.get(&x.id).and_then(|o| o.get(&55)).is_some_and(|paid| *n <= *paid)
            } else if axis {
                of == Some(side) && x.lane.get().is_some_and(|&n| lane(n)) && stage(x.stage.num())
            } else {
                (of == Some(side) || TYPES.contains(&x.id.as_str())) && x.hex.get().is_some_and(|h| rear.contains(h)) && (x.stage.num() == 0. || stage(x.stage.num()))
            }, "Invalid arrival type.")?;
            *held.entry(x.id.clone()).or_default() += x.n;
        }
        let mut tags: Vec<f64> = vec![];
        for x in &a.stocks {
            check(product(&x.id).is_some_and(|r| r.side == side) && quantity(x.n) && x.n > 0. && quantity(x.ready) && quantity(x.uid)
                && x.uid <= a.serial && !tags.contains(&x.uid) && quantity(x.drills.num()) && x.drills.num() <= course(3) && quantity(x.fed.num()) && x.fed.num() <= 111.
                && (battlefield(&x.hex) || x.hex == "Tripoli" || x.hex == "Tunisia"), "Invalid training stock.")?;
            tags.push(x.uid);
            *held.entry(x.id.clone()).or_default() += x.n;
        }
        check(quantity(a.escaped.num()) && a.returning.list().iter().all(|x| {
            x.id == escapee(side) && quantity(x.n) && x.n > 0. && quantity(x.due) && stage(x.stage.num())
        }), "Invalid escapees.")?;
        check(a.tiger.is_none() || !axis && a.tiger.yes(), "Invalid Tiger convoy.")?;
        for (id, n) in held.iter().filter(|(id, _)| product(id).is_some_and(|r| r.total != 0.)) {
            let gift = TIGER.iter().find(|t| a.tiger.yes() && t.0 == id).map_or(0., |t| t.1);
            let back = if id == escapee(side) { a.escaped.num() } else { 0. };
            let start = if id == "it1" && AUTOBLINDA.contains(&s.scenario.as_str()) { 2. } else { 0. };
            check(*n <= charged(a.orders.get(id)) + gift + back + start, "Unpaid replacement stock.")?;
        }
        if let Some(roll) = a.roll.get() {
            check(!axis && !roll.missing && quantity(roll.infantry) && quantity(roll.due) && roll.draws.len() == 3
                && roll.draws.iter().all(|&n| quantity(n)), "Invalid production roll.")?;
            if let Some(mix) = roll.stage_mix.get() {
                let (_, default) = a.batches(roll, false);
                check(mix.len() == default.len() && totals(mix) == totals(&default) && default.iter().all(|(id, row)| {
                    mix.get(id).is_some_and(|x| x.iter().all(|&n| quantity(n)) && x.iter().sum::<f64>() == row.iter().sum::<f64>())
                }), "Invalid Commonwealth stage mix.")?;
            }
        }
        check(match &a.menu {
            None => true,
            Some(Pick::Text(t)) => t == "destination" || a.roll.get().is_some_and(|roll| {
                let (_, mix) = a.batches(roll, true);
                mix.len() > 1 && (t == "stages" || mix.iter().any(|(id,row)| {
                    row.iter().enumerate().any(|(i, &n)| n > 0. && t == &format!("stage-{id}-{}", i + 1))
                }))
            }),
            Some(Pick::Lot(uid)) => tags.contains(uid),
        }, "Invalid production selection.")?
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_week_orders_share_only_their_half_of_the_month() {
        // GT47–50 are weeks 1–4. Both halves and the next month have fresh caps.
        let row = product("de1").unwrap();
        let room = |orders, turn| allowance("campaign-game", Some(orders), row, turn);
        let orders = Lanes::from([(47, 1.), (48, 1.), (49, 1.)]);
        assert_eq!(room(&orders, 48.), 0.);
        assert_eq!(room(&orders, 49.), 1.);
        assert_eq!(room(&orders, 50.), 1.);
        assert_eq!(room(&orders, 51.), 2.);
        // A half-month reset cannot replenish the 18-point campaign quota.
        let cw = product("cw17").unwrap();
        let spent = Lanes::from([(88, 6.), (89, 6.), (91, 6.)]);
        assert_eq!(allowance("campaign-game", Some(&spent), cw, 93.), 0.);
    }
}
