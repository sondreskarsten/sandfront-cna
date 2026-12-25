//! An order a side may give, with what it does to one of the records.
use crate::run::{Res, Run};
use serde::Serialize;
use std::borrow::Cow;

pub type Act<S> = Box<dyn FnOnce(&mut Run, &mut S) -> Res<()>>;

#[derive(Serialize)]
#[serde(bound = "")]
pub struct Choice<S> {
    pub id: String,
    pub title: String,
    pub detail: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hex: Option<String>,
    pub priority: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub section: Option<Cow<'static, str>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub piece: Option<String>,
    #[serde(skip)]
    pub run: Option<Act<S>>,
}

impl<S> Choice<S> {
    pub fn new(id: impl Into<String>, title: impl Into<String>, detail: impl Into<String>,
        run: impl FnOnce(&mut Run, &mut S) -> Res<()> + 'static) -> Choice<S> {
        Choice { id: id.into(), title: title.into(), detail: detail.into(), hex: None, priority: 0., section: None, piece: None, run: Some(Box::new(run)) }
    }
    pub fn hex(mut self, hex: &str) -> Self {
        self.hex = Some(hex.into());
        self
    }
    pub fn priority(mut self, n: f64) -> Self {
        self.priority = n;
        self
    }
    pub fn section(mut self, name: impl Into<Cow<'static, str>>) -> Self {
        self.section = Some(name.into());
        self
    }
    pub fn piece(mut self, id: &str) -> Self {
        self.piece = Some(id.into());
        self
    }
}

pub fn take<S>(list: Vec<Choice<S>>, id: &str) -> Option<Act<S>> {
    list.into_iter().find(|c| c.id == id)?.run
}

/// The numbers of a list, each once, in order.
pub fn distinct(list: impl IntoIterator<Item = f64>) -> Vec<f64> {
    let mut out = vec![];
    for n in list {
        if !out.contains(&n) {
            out.push(n);
        }
    }
    out
}
