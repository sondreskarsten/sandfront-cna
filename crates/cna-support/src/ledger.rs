//! Each army's stocks, trucks, railway and workshops.
use crate::record::Dict;
use cna_data::scenario::Side;
use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Kind {
    Ammo,
    Fuel,
    Stores,
    Water,
}

pub const KINDS: [Kind; 4] = [Kind::Ammo, Kind::Fuel, Kind::Stores, Kind::Water];
pub const TYPES: [&str; 3] = ["light", "medium", "heavy"];

impl Kind {
    pub fn name(self) -> &'static str {
        match self {
            Kind::Ammo => "ammo",
            Kind::Fuel => "fuel",
            Kind::Stores => "stores",
            Kind::Water => "water",
        }
    }
    pub fn parse(name: &str) -> Option<Kind> {
        KINDS.into_iter().find(|k| k.name() == name)
    }
}

impl std::fmt::Display for Kind {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.name())
    }
}

/// Anything that holds the four commodities.
pub trait Lot {
    fn slot(&mut self, k: Kind) -> &mut f64;
    fn paid(&mut self, k: Kind, n: f64) -> f64 {
        let slot = self.slot(k);
        let paid = n.min(*slot);
        *slot -= paid;
        paid
    }
}

record!(Stock { ammo as "ammo": f64, fuel as "fuel": f64, stores as "stores": f64, water as "water": f64, ; });

impl Lot for Stock {
    fn slot(&mut self, k: Kind) -> &mut f64 {
        match k {
            Kind::Ammo => &mut self.ammo,
            Kind::Fuel => &mut self.fuel,
            Kind::Stores => &mut self.stores,
            Kind::Water => &mut self.water,
        }
    }
}

impl Stock {
    pub fn of(k: Kind, n: f64) -> Stock {
        let mut lot = Stock::default();
        *lot.slot(k) = n;
        lot
    }
    pub fn get(&self, k: Kind) -> f64 {
        match k {
            Kind::Ammo => self.ammo,
            Kind::Fuel => self.fuel,
            Kind::Stores => self.stores,
            Kind::Water => self.water,
        }
    }
    pub fn total(&self) -> f64 {
        self.ammo + self.fuel + self.stores + self.water
    }
    pub fn add(&mut self, lot: &Stock) {
        for k in KINDS {
            *self.slot(k) += lot.get(k);
        }
    }
}

record!(Receipt { from as "from": String, amount as "amount": f64, ; });

record!(Unit {
    fuel as "fuel": f64, ammo as "ammo": f64, water as "water": f64, stores as "stores": f64,
    dry as "dry": f64, short as "short": f64, half as "half": bool, pasta as "pasta": bool,
    cp as "cp": f64, issue as "issue": f64, ;
    used as "used": String, carrier as "carrier": String, water_receipt as "waterReceipt": Vec<Receipt>,
    engine_dry as "engineDry": bool, move_cp as "moveCP": f64, move_stage as "moveStage": String,
    issue_hex as "issueHex": String, own_first as "ownFirst": bool,
});

impl Lot for Unit {
    fn slot(&mut self, k: Kind) -> &mut f64 {
        match k {
            Kind::Ammo => &mut self.ammo,
            Kind::Fuel => &mut self.fuel,
            Kind::Stores => &mut self.stores,
            Kind::Water => &mut self.water,
        }
    }
}

impl Unit {
    pub fn get(&self, k: Kind) -> f64 {
        match k {
            Kind::Ammo => self.ammo,
            Kind::Fuel => self.fuel,
            Kind::Stores => self.stores,
            Kind::Water => self.water,
        }
    }
    pub fn thirsty(&self) -> bool {
        self.dry > 0. || self.engine_dry.yes()
    }
}

record!(Transit { ;
    left as "left": f64, to as "to": String, loaded as "loaded": String, length as "length": f64,
    elapsed as "elapsed": f64, budget as "budget": f64, personnel as "personnel": bool,
    hold as "hold": bool, returning as "returning": bool, unloading as "unloading": bool,
});

record!(Truck {
    id as "id": String, hex as "hex": String, class as "type": String, count as "count": f64,
    cp as "cp": f64, fuel as "fuel": f64, cargo as "cargo": Stock, attached as "attached": Option<String>,
    bp as "bp": f64, storm as "storm": f64, column as "column": f64, ;
    moved as "moved": bool, drive as "drive": f64, driving as "driving": String, staged as "staged": bool,
    rider as "rider": String, transit as "transit": Transit, abandoned as "abandoned": String, guns as "guns": String,
    phase as "phase": String, phase_cp as "phaseCP": f64,
    siphon_cp as "siphonCP": f64, siphoned as "siphoned": String,
});

impl Truck {
    pub fn with(&self, id: &str) -> bool {
        self.attached.as_deref() == Some(id)
    }
    pub fn parked(&self) -> bool {
        self.transit.is_none() && self.abandoned.is_none()
    }
    pub fn lose(&mut self, n: f64) {
        for k in KINDS {
            let slot = self.cargo.slot(k);
            *slot -= (*slot * n / self.count).ceil();
        }
        self.fuel -= (self.fuel * n / self.count).ceil();
        self.count -= n;
    }
}

record!(TowRoad { left as "left": f64, ; });

record!(Wreck {
    hex as "hex": String, class as "type": String, count as "count": f64, ;
    cargo as "cargo": Stock, fuel as "fuel": f64, origin as "origin": Side, captured as "captured": String,
    captured_from as "capturedFrom": String, relocated as "relocated": bool, tried as "tried": String,
    towed as "towed": String, tow_road as "towRoad": TowRoad, siphon_cp as "siphonCP": f64,
    siphoned as "siphoned": String,
});

record!(VehicleFuel {
    hex as "hex": String, weapon as "weapon": String, points as "points": f64, fuel as "fuel": f64,
    origin as "origin": Option<Side>, ;
    siphon_cp as "siphonCP": f64, siphoned as "siphoned": String,
});

record!(SiteProject {
    hex as "hex": String, builder as "builder": String, kind as "kind": String, left as "left": f64, ;
});

record!(Transfer { hex as "hex": String, unit as "unit": String, ; });

record!(Plot {
    id as "id": String, count as "count": f64, kind as "kind": String, amount as "amount": f64,
    keep as "keep": bool, path as "path": Vec<String>, listing as "listing": bool, ;
});

// A dump that the owner may place before play, with its part of the pool.
record!(Depot { pool as "pool": String, hex as "hex": String, lot as "lot": Stock, ; });

/// A sealed attack has already paid. Track what was actually removed,
/// including the shooter-specific fractional charges before rounding.
#[derive(Debug, Clone, Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AssaultBill {
    pub hex: String,
    pub rate: f64,
    pub anti: f64,
    pub targets: Dict<f64>,
    pub paid: Vec<(AmmoSource, f64)>,
    // Per lot: opening balance for the whole group, balance immediately
    // before this shooter, and balance after the outstanding debit.
    pub draws: Dict<(f64, f64, f64)>,
}

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AmmoSource {
    Unit,
    Dump,
    Truck(String),
}

impl AmmoSource {
    pub fn key(&self) -> &str {
        match self {
            Self::Unit => "unit",
            Self::Dump => "dump",
            Self::Truck(id) => id,
        }
    }
}

impl AssaultBill {
    pub fn due(&self) -> f64 {
        (self.anti + self.targets.values().sum::<f64>() * self.rate).ceil()
    }
}

record!(Army {
    dumps as "dumps": Dict<Stock>, units as "units": Dict<Unit>, trucks as "trucks": Vec<Truck>,
    serial as "serial": f64, dummies as "dummies": Vec<String>, pipe as "pipe": Dict<bool>,
    pipeline as "pipeline": Dict<bool>, rail as "rail": Dict<bool>, wrecks as "wrecks": Vec<Wreck>,
    applied as "applied": Dict<String>, blown as "blown": Dict<bool>, captured as "captured": Dict<String>,
    received as "received": Dict<Stock>, actions as "actions": Vec<String>, half as "half": Dict<bool>,
    stage as "stage": String, turn as "turn": f64, ;
    assault_bills as "assaultBills": Dict<AssaultBill>,
    loose as "loose": Dict<bool>, prisoners as "prisoners": String, hauled as "hauled": f64,
    freight as "freight": String, rail_loads as "railLoads": Dict<(String, f64)>, troops as "troops": Vec<String>, builders as "builders": Vec<String>,
    vehicle_fuel as "vehicleFuel": Vec<VehicleFuel>, site_hits as "siteHits": Dict<String>,
    site_projects as "siteProjects": Vec<SiteProject>, closed_sites as "closedSites": Vec<String>,
    site_kinds as "siteKinds": Dict<String>, temporary_sites as "temporarySites": Vec<String>,
    removed_sites as "removedSites": Vec<String>, rolling as "rolling": Dict<f64>,
    rail_pipe_cuts as "railPipeCuts": Dict<bool>, closed as "closed": f64, transfer as "transfer": Transfer,
    plot as "plot": Plot, pipe_built as "pipeBuilt": String, protect_trucks as "protectTrucks": String,
    watered as "watered": String, placed as "placed": Vec<Depot>, placing as "placing": String,
});

impl Army {
    pub fn truck(&self, id: &str) -> Option<usize> {
        self.trucks.iter().position(|t| t.id == id)
    }
    pub fn carrier(&self, unit: &str) -> Option<&Truck> {
        let id = self.units.get(unit)?.carrier.get()?;
        self.trucks.iter().find(|t| t.id == *id && t.rider.is(unit))
    }
    pub fn stock(&mut self, h: &str, lot: &Stock) {
        self.dumps.entry(h.into()).or_default().add(lot);
    }
    pub fn remember(&mut self, h: &str, lot: &Stock) {
        self.received.entry(h.into()).or_default().add(lot);
    }
    pub fn priority(&self) -> &str {
        self.protect_trucks.get().map_or("riders", |s| s)
    }
}

record!(Well { ;
    last as "last": String, depleted as "depleted": bool, poisoned as "poisoned": bool,
    secret_poison as "secretPoison": Side, secret_dry as "secretDry": Side, tried as "tried": String,
});

record!(Ledger {
    version as "version": f64, wells as "wells": Dict<Well>, axis as "axis": Army, cw as "cw": Army, ;
});

impl Ledger {
    pub fn army(&self, side: Side) -> &Army {
        match side {
            Side::Axis => &self.axis,
            Side::Cw => &self.cw,
        }
    }
    pub fn army_mut(&mut self, side: Side) -> &mut Army {
        match side {
            Side::Axis => &mut self.axis,
            Side::Cw => &mut self.cw,
        }
    }
}

/// A change the land board makes for the ledger.
#[derive(Debug, Clone, Serialize)]
pub struct Effect {
    pub kind: &'static str,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub piece: String,
    pub amount: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cpa: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub weapon: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hex: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub side: Option<Side>,
}

impl Effect {
    pub fn piece(kind: &'static str, piece: &str, amount: f64) -> Effect {
        Effect { kind, piece: piece.into(), amount, cpa: None, weapon: None, hex: None, side: None }
    }
    pub fn hex(kind: &'static str, hex: &str) -> Effect {
        Effect { hex: Some(hex.into()), ..Effect::piece(kind, "", 1.) }
    }
}
