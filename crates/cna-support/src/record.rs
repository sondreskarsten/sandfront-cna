//! JSON records that read and write like the v1 saves. Required fields come
//! first. Optional fields keep the order in which play added them.
use serde::Serialize;
use serde_json::ser::{Formatter, Serializer};
use std::cell::Cell;
use std::io::{Result, Write};

pub type Dict<V> = indexmap::IndexMap<String, V>;

thread_local!(static STAMP: Cell<u64> = const { Cell::new(0) });

fn stamp() -> u64 {
    STAMP.with(|s| {
        s.set(s.get() + 1);
        s.get()
    })
}

#[derive(Debug, Clone)]
pub struct Opt<T>(Option<T>, u64);

impl<T> Default for Opt<T> {
    fn default() -> Self {
        Opt(None, 0)
    }
}

impl<T> Opt<T> {
    pub fn set(&mut self, value: T) {
        if self.0.is_none() {
            self.1 = stamp();
        }
        self.0 = Some(value);
    }
    pub fn clear(&mut self) -> Option<T> {
        self.0.take()
    }
    pub fn get(&self) -> Option<&T> {
        self.0.as_ref()
    }
    pub fn get_mut(&mut self) -> Option<&mut T> {
        self.0.as_mut()
    }
    pub fn is_some(&self) -> bool {
        self.0.is_some()
    }
    pub fn is_none(&self) -> bool {
        self.0.is_none()
    }
    pub fn stamp(&self) -> u64 {
        if self.0.is_some() { self.1 } else { 0 }
    }
    pub fn or_set(&mut self, value: impl FnOnce() -> T) -> &mut T {
        if self.0.is_none() {
            self.set(value());
        }
        self.0.as_mut().unwrap()
    }
}

impl Opt<String> {
    pub fn is(&self, value: &str) -> bool {
        self.0.as_deref() == Some(value)
    }
    pub fn text(&self) -> &str {
        self.0.as_deref().unwrap_or("")
    }
}

impl Opt<bool> {
    pub fn yes(&self) -> bool {
        self.0 == Some(true)
    }
}

impl Opt<f64> {
    pub fn num(&self) -> f64 {
        self.0.unwrap_or(0.)
    }
}

impl<V> Opt<Vec<V>> {
    pub fn list(&self) -> &[V] {
        self.0.as_deref().unwrap_or(&[])
    }
}

impl<V> Opt<Dict<V>> {
    pub fn at(&self, key: &str) -> Option<&V> {
        self.0.as_ref()?.get(key)
    }
}

macro_rules! record {
    ($(#[$meta:meta])* $name:ident { $($field:ident as $key:literal : $ty:ty,)* ; $($opt:ident as $okey:literal : $oty:ty,)* }) => {
        $(#[$meta])*
        #[derive(Debug, Clone, Default)]
        pub struct $name {
            $(pub $field: $ty,)*
            $(pub $opt: $crate::record::Opt<$oty>,)*
            pub missing: bool,
        }
        impl serde::Serialize for $name {
            fn serialize<S: serde::Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
                use serde::ser::SerializeMap;
                let mut map = out.serialize_map(None)?;
                $(map.serialize_entry($key, &self.$field)?;)*
                let mut order: Vec<u64> = vec![$(self.$opt.stamp()),*];
                order.retain(|&n| n > 0);
                order.sort_unstable();
                #[allow(unused_variables)]
                for n in order {
                    $(if self.$opt.stamp() == n {
                        map.serialize_entry($okey, self.$opt.get().unwrap())?;
                    })*
                }
                map.end()
            }
        }
        impl<'de> serde::Deserialize<'de> for $name {
            fn deserialize<D: serde::Deserializer<'de>>(input: D) -> Result<Self, D::Error> {
                struct Fields;
                impl<'de> serde::de::Visitor<'de> for Fields {
                    type Value = $name;
                    fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                        f.write_str(stringify!($name))
                    }
                    #[allow(unused_assignments, unused_mut, unused_variables)]
                    fn visit_map<M: serde::de::MapAccess<'de>>(self, mut map: M) -> Result<$name, M::Error> {
                        let mut row = $name::default();
                        let mut need = 0 $(+ { let _ = $key; 1 })*;
                        while let Some(key) = map.next_key::<String>()? {
                            match key.as_str() {
                                $($key => { row.$field = map.next_value()?; need -= 1; })*
                                $($okey => row.$opt.set(map.next_value()?),)*
                                _ => return Err(serde::de::Error::custom(
                                    format!("Unknown field {key} in {}", stringify!($name)))),
                            }
                        }
                        row.missing = need != 0;
                        Ok(row)
                    }
                }
                input.deserialize_map(Fields)
            }
        }
    };
}

struct Plain;

impl Formatter for Plain {
    fn write_f64<W: ?Sized + Write>(&mut self, out: &mut W, value: f64) -> Result<()> {
        out.write_all(num(value).as_bytes())
    }
}

/// JSON with numbers written as JavaScript writes them.
pub fn json<T: Serialize + ?Sized>(value: &T) -> String {
    let mut out = Vec::new();
    value.serialize(&mut Serializer::with_formatter(&mut out, Plain)).expect("plain records");
    String::from_utf8(out).expect("UTF-8")
}

pub fn num(value: f64) -> String {
    if value.is_infinite() {
        return if value > 0. { "Infinity" } else { "-Infinity" }.into();
    }
    if value == 0. { "0".into() } else { format!("{value}") }
}
