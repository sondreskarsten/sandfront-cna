//! Supply calls from the page. A combined game keeps its ledger in Rust.
//! The library tests and the piece reader bring a ledger of their own.
use cna_data::scenario::Side;
use cna_support::ledger::{Effect, Ledger};
use cna_support::record::json;
use cna_support::run::{Host, Window};
use cna_support::view::View;
use cna_support::api;
use std::cell::{OnceCell, RefCell};
use std::rc::Rc;

/// What the page answers during a call.
pub trait Page {
    fn roll(&self) -> Result<f64, String>;
    fn emit(&self, text: &str);
    fn effect(&self, json: &str);
    fn allowed(&self, hex: &str, side: &str) -> Result<Option<bool>, String>;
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

pub fn attached(ledger: &mut Ledger, name: &str, args: &str, raw: &str, views: (u32, u32), host: &mut dyn Host) -> Result<String, String> {
    let now = board(views.0).ok_or("Unknown land board.")?;
    let after = board(views.1);
    let after = after.as_ref().map(|b| b.read()).transpose()?;
    api::call(ledger, now.read()?, after, &window(raw)?, host, name, args)
}

struct Remote<'a>(&'a dyn Page);

impl Host for Remote<'_> {
    fn roll(&mut self) -> Result<f64, String> {
        self.0.roll()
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
}

/// `{"value", "before", "after"}`: the ledger as read and as left.
pub fn detached(ledger: &str, name: &str, args: &str, raw: &str, now: &str, after: &str, page: &dyn Page) -> Result<String, String> {
    let mut ledger: Ledger = serde_json::from_str(ledger).map_err(|e| e.to_string())?;
    let now = view(now)?;
    let after = if after.is_empty() { None } else { Some(view(after)?) };
    let before = if api::reads(name) { String::new() } else { json(&ledger) };
    let value = api::call(&mut ledger, &now, after.as_ref(), &window(raw)?, &mut Remote(page), name, args)?;
    Ok(if before.is_empty() { format!("{{\"value\":{value}}}") } else {
        format!("{{\"value\":{value},\"before\":{before},\"after\":{}}}", json(&ledger))
    })
}
