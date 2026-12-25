//! Support calls from the page. A combined game keeps its records in Rust.
//! The library tests and the piece reader bring records of their own.
use cna_data::scenario::Side;
use cna_support::ledger::Effect;
use cna_support::record::{Dict, json};
use cna_support::run::{Host, Window};
use cna_support::view::View;
use cna_support::{PARTS, Support, api};
use serde_json::value::RawValue;
use std::cell::{OnceCell, RefCell};
use std::rc::Rc;

/// What the page answers during a call.
pub trait Page {
    fn roll(&self) -> Result<f64, String>;
    fn pick(&self, count: f64) -> Result<f64, String>;
    fn emit(&self, text: &str);
    fn effect(&self, json: &str);
    fn allowed(&self, hex: &str, side: &str) -> Result<Option<bool>, String>;
    fn landable(&self, piece: &str, hex: &str, drop: bool) -> Result<bool, String>;
    fn raider(&self, piece: &str, cp: f64) -> Result<bool, String>;
    fn way(&self, piece: &str, hex: &str) -> Result<f64, String>;
    fn watched(&self, piece: &str, hex: &str) -> Result<bool, String>;
    fn patrols(&self, side: &str) -> Result<String, String>;
    fn guard(&self, hex: &str, side: &str) -> Result<f64, String>;
    fn seaborne(&self, piece: &str, hex: &str) -> Result<f64, String>;
    fn ashore(&self, piece: &str, hex: &str) -> Result<f64, String>;
}

struct Board {
    token: u32,
    text: String,
    view: OnceCell<Result<View, String>>,
}

impl Board {
    fn read(&self) -> Result<&View, String> {
        self.view.get_or_init(|| view(&self.text)).as_ref().map_err(Clone::clone)
    }
}

const BOARDS: usize = 8;

thread_local!(static KEPT: RefCell<(u32, Vec<Rc<Board>>)> = const { RefCell::new((0, vec![])) });

pub fn keep(text: String) -> u32 {
    KEPT.with(|kept| {
        let (next, boards) = &mut *kept.borrow_mut();
        *next += 1;
        if boards.len() == BOARDS {
            boards.remove(0);
        }
        boards.push(Rc::new(Board { token: *next, text, view: OnceCell::new() }));
        *next
    })
}

fn board(token: u32) -> Option<Rc<Board>> {
    KEPT.with(|kept| {
        let boards = &mut kept.borrow_mut().1;
        let i = boards.iter().position(|b| b.token == token)?;
        let board = boards.remove(i);
        boards.push(board.clone());
        Some(board)
    })
}

pub fn kept(token: u32) -> bool {
    board(token).is_some()
}

fn view(text: &str) -> Result<View, String> {
    View::read(&mut serde_json::Deserializer::from_str(text)).map_err(|e| e.to_string())
}

fn window(text: &str) -> Result<Window, String> {
    serde_json::from_str(text).map_err(|e| e.to_string())
}

pub fn attached(records: &mut Support, name: &str, args: &str, raw: &str, views: (u32, u32), host: &mut dyn Host) -> Result<String, String> {
    let now = board(views.0).ok_or("Unknown land board.")?;
    let after = board(views.1);
    let after = after.as_ref().map(|b| b.read()).transpose()?;
    let (now, mut window) = (now.read()?, window(raw)?);
    if window.busy.is_empty() && matches!(window.phase.as_str(), "logistics" | "works" | "harbour" | "organisation") {
        window.busy = api::busy(records, now, &window, host);
    }
    api::call(records, now, after, &window, host, name, args)
}

struct Remote<'a>(&'a dyn Page);

impl Host for Remote<'_> {
    fn roll(&mut self) -> Result<f64, String> {
        self.0.roll()
    }
    fn pick(&mut self, count: f64) -> Result<f64, String> {
        self.0.pick(count)
    }
    fn emit(&mut self, text: String) {
        self.0.emit(&text);
    }
    fn effect(&mut self, effect: Effect) {
        self.0.effect(&json(&effect));
    }
    fn works_allowed(&self, hex: &str, side: Side) -> Result<Option<bool>, String> {
        self.0.allowed(hex, &side.to_string())
    }
    fn air_landable(&self, piece: &str, hex: &str, drop: bool) -> Result<bool, String> {
        self.0.landable(piece, hex, drop)
    }
    fn raid_allowed(&self, piece: &str, cp: f64) -> Result<bool, String> {
        self.0.raider(piece, cp)
    }
    fn raider_way(&self, piece: &str, hex: &str) -> Result<f64, String> {
        self.0.way(piece, hex)
    }
    fn raider_watched(&self, piece: &str, hex: &str) -> Result<bool, String> {
        self.0.watched(piece, hex)
    }
    fn patrols(&self, side: Side) -> Result<Vec<(String, String)>, String> {
        serde_json::from_str(&self.0.patrols(&side.to_string())?).map_err(|e| e.to_string())
    }
    fn raid_guard(&self, hex: &str, side: Side) -> Result<f64, String> {
        self.0.guard(hex, &side.to_string())
    }
    fn sea_landable(&self, piece: &str, hex: &str) -> Result<f64, String> {
        self.0.seaborne(piece, hex)
    }
    fn commando_landing(&self, piece: &str, hex: &str) -> Result<f64, String> {
        self.0.ashore(piece, hex)
    }
}

/// `{"value", "changed"}`, where `changed` has each record the call changed,
/// as read and as left.
pub fn detached(records: &str, name: &str, args: &str, raw: &str, now: &str, after: &str, page: &dyn Page) -> Result<String, String> {
    let text = |e: serde_json::Error| e.to_string();
    let parts: Dict<&RawValue> = serde_json::from_str(records).map_err(text)?;
    let mut records = Support::default();
    for (part, record) in &parts {
        records.load(part, record.get()).map_err(text)?;
    }
    let now = view(now)?;
    let after = if after.is_empty() { None } else { Some(view(after)?) };
    let before = if api::reads(name) { None } else { Some(records.clone()) };
    let value = api::call(&mut records, &now, after.as_ref(), &window(raw)?, &mut Remote(page), name, args)?;
    let mut changed = vec![];
    for part in before.iter().flat_map(|_| PARTS).filter(|&p| parts.contains_key(p)) {
        let (a, b) = (before.as_ref().and_then(|r| r.json(part)), records.json(part));
        if a != b {
            changed.push(format!("\"{part}\":[{},{}]", a.unwrap_or("null".into()), b.unwrap_or("null".into())));
        }
    }
    Ok(format!("{{\"value\":{value},\"changed\":{{{}}}}}", changed.join(",")))
}
