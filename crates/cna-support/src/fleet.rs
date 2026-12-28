//! What each side holds beside its ledger: air forces, convoys, the
//! replacement pools and the training schools.
use crate::record::{self, Dict};
use cna_data::scenario::Side;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::Arc;

pub type Lanes<V> = BTreeMap<u32, V>;

record!(Base {
    hex as "hex": String, capacity as "capacity": f64, maximum as "maximum": f64, offmap as "offmap": bool,
    water as "water": bool, ;
    second as "second": Box<Base>, name as "name": String, aa as "aa": f64, aa_moved as "aaMoved": f64,
    upgrading as "upgrading": bool,
});

impl Base {
    pub fn open(&self) -> bool {
        self.capacity > 0. && !self.upgrading.yes()
    }
    pub fn sites(&self) -> impl Iterator<Item = &Base> {
        std::iter::once(self).chain(self.second.get().map(|b| &**b))
    }
    pub fn site(&self, second: bool) -> Option<&Base> {
        if second { self.second.get().map(|b| &**b) } else { Some(self) }
    }
    pub fn site_mut(&mut self, second: bool) -> Option<&mut Base> {
        if second { self.second.get_mut().map(|b| &mut **b) } else { Some(self) }
    }
}

record!(Squadron {
    id as "id": String, nation as "nation": String, model as "model": f64, base as "base": String,
    qty as "qty": f64, ready as "ready": f64, fuelled as "fuelled": f64, armed as "armed": f64,
    pilots as "pilots": Vec<f64>, flying as "flying": f64, strategic as "strategic": f64,
    tactical as "tactical": f64, fuel_debt as "fuelDebt": Vec<f64>, arm_debt as "armDebt": f64, ;
    relocated as "relocated": f64, rebased as "rebased": f64, served as "served": f64, service as "service": f64,
    make as "make": String, prize as "prize": f64, assigned as "assigned": f64, flown as "flown": f64,
    guns as "guns": bool, away as "away": f64, crew as "crew": String, crew_lost as "crewLost": f64,
    mate as "mate": String,
});

record!(Recall { condition as "condition": String, count as "count": f64, ; });

record!(Flight {
    id as "id": String, mission as "mission": String, h as "h": String, count as "count": f64,
    extra as "extra": f64, night as "night": bool, cargo as "cargo": f64, ;
    via as "via": String, strafe as "strafe": String, personnel as "personnel": String, abort as "abort": Recall,
    aim as "aim": String, jettison as "jettison": bool, bare as "bare": f64,
    stay as "stay": bool, up as "up": f64, met as "met": String,
});
impl Flight {
    /// The hex it fights in, once the counters are down (§§40.26, 40.33).
    pub fn over(&self) -> &str {
        self.met.get().unwrap_or(&self.h)
    }
    /// Whether it is in the air: a scramble may stay down or fail, and a
    /// patrol by night may not be there (§§40.33, 40.5).
    pub fn aloft(&self) -> bool {
        self.up.get().is_none_or(|&n| n > 0.)
    }
}
// What a side orders its fighters over one hex (§§45.23 to 45.33).
record!(Fight { h as "h": String, night as "night": bool, ; double as "double": String, reply as "reply": String, spare as "spare": String, });

record!(Repair { id as "id": String, plane as "plane": bool, pilot as "pilot": f64, due as "due": f64, ; crash as "crash": bool, });
record!(Held { name as "name": String, nation as "nation": String, qty as "qty": f64, ; });
record!(Freight { good as "good": String, h as "h": String, amount as "amount": f64, ; });
record!(Commitment { level as "level": f64, roll as "roll": f64, row as "row": Option<Vec<f64>>, ; });
record!(Suez { month as "month": f64, used as "used": f64, ; decision as "decision": f64, reserve as "reserve": bool, });
record!(Intake {
    month as "month": f64, stage as "stage": f64, quota as "quota": f64, sent as "sent": f64, planes as "planes": Dict<f64>, ;
});
record!(Posting { from as "from": String, to as "to": String, rating as "rating": f64, due as "due": f64, ; });
record!(PilotPick { ; from as "from": Option<String>, rating as "rating": f64, });
record!(AirProject {
    builder as "builder": String, crew as "crew": bool, hex as "hex": String, kind as "type": String,
    left as "left": f64, checked as "checked": f64, ;
});

record!(FlakPlan { groups as "groups": Vec<String>, only as "only": bool, ; });

record!(Wing {
    side as "side": Option<Side>, bases as "bases": Dict<Base>, squadrons as "squadrons": Vec<Squadron>,
    serial as "serial": f64, orders as "orders": Vec<Flight>, target as "target": Option<String>,
    queue as "queue": Vec<Repair>, waiting as "waiting": Vec<Held>, deliveries as "deliveries": Vec<Freight>,
    losses as "losses": f64, sorties as "sorties": f64, levels as "levels": Vec<f64>,
    commitment as "commitment": Option<Commitment>, last_arrival as "lastArrival": f64,
    last_maintenance as "lastMaintenance": f64, ;
    aa as "aa": f64, intake as "intake": Intake, aa_month as "aaMonth": Option<f64>, visited as "visited": Vec<String>,
    flight_size as "flightSize": Option<f64>, grid as "grid": Option<String>, via as "via": Option<String>,
    pilot_menu as "pilotMenu": Option<PilotPick>, abort_menu as "abortMenu": Option<f64>,
    training as "training": Option<Vec<Posting>>, construction as "construction": Option<Vec<AirProject>>,
    suez as "suez": Suez, last_drop as "lastDrop": Dict<f64>, hold_fire as "holdFire": bool,
    flak_menu as "flakMenu": String, fighter_reserve as "fighterReserve": Dict<f64>, concentrate as "concentrate": bool,
    scouted as "scouted": Vec<String>, stated as "stated": Dict<f64>,
    flak_order as "flakOrder": Dict<String>, double as "double": String, reply as "reply": String, prey as "prey": Dict<String>,
    fights as "fights": Vec<Fight>,
    mission_menu as "missionMenu": bool, flak_missions as "flakMissions": Dict<FlakPlan>,
});

record!(WorksHit { stage as "stage": f64, hexes as "hexes": Vec<String>, ; });
record!(Air { start as "start": f64, axis as "axis": Wing, cw as "cw": Wing, ; works_hit as "worksHit": WorksHit, placed as "placed": bool, crews as "crews": bool, single as "single": bool, joined as "joined": bool, });

impl Air {
    /// Whether the counters are down and a scramble is still to be decided
    /// (40.32).
    pub fn scrambling(&self) -> bool {
        self.placed.yes()
    }
    /// Whether the ground support units are counters on the board.
    pub fn counted(&self) -> bool {
        self.crews.yes()
    }
    /// The planes ordered to scramble that are still on the ground.
    pub fn scrambles(&self, side: Side) -> impl Iterator<Item = &Flight> {
        self.wing(side).orders.iter().filter(|o| o.mission == "scramble")
    }
    pub fn wing(&self, side: Side) -> &Wing {
        match side {
            Side::Axis => &self.axis,
            Side::Cw => &self.cw,
        }
    }
    /// Whether a side has something to decide with the counters down: a
    /// scramble (40.32), which raid a patrol meets (40.26), or what to tell
    /// enemy reconnaissance (42.24). After that, a battle over a hex (45.1).
    pub fn decides(&self, side: Side) -> bool {
        if self.joined.yes() {
            return !self.wing(side).fights.list().is_empty();
        }
        self.scrambles(side).next().is_some() || self.wing(side).prey.get().is_some_and(|d| !d.is_empty()) || !self.wing(side).scouted.list().is_empty()
    }
    pub fn wing_mut(&mut self, side: Side) -> &mut Wing {
        match side {
            Side::Axis => &mut self.axis,
            Side::Cw => &mut self.cw,
        }
    }
}

record!(Port {
    name as "name": String, hex as "hex": String, hexes as "hexes": Vec<String>, owner as "owner": Option<Side>,
    max as "max": f64, tons as "tons": f64, blocked as "blocked": f64, mines as "mines": f64,
    damage as "damage": f64, hit as "hit": f64, worked as "worked": f64, used as "used": f64,
    usage_stage as "usageStage": f64, ;
    workers as "workers": Vec<String>, stack as "stack": f64, landed as "landed": f64, supplied as "supplied": f64,
});
record!(Ship {
    id as "id": String, hex as "hex": String, cp as "cp": f64, kind as "kind": Option<String>, amount as "amount": f64, ;
    to as "to": String, travelled as "travelled": f64, remaining as "remaining": f64,
});
record!(Cargo { lane as "lane": u32, stage as "stage": f64, cargo as "cargo": Dict<f64>, ; });
record!(Plan {
    turn as "turn": f64, rate as "rate": String, die as "die": f64, tons as "tons": f64, orders as "orders": Vec<Cargo>,
    sealed as "sealed": bool, ; replies as "replies": Lanes<String>,
});
record!(Cover { id as "id": String, count as "count": f64, ; mission as "mission": String, });
record!(TruckOrder { kind as "kind": String, due as "due": f64, count as "count": f64, ; });
record!(SeaMenu { ;
    calendar as "calendar": bool, month as "month": f64, support as "support": u32, turn as "turn": f64,
    lane as "lane": u32, stage as "stage": f64, ship as "ship": String, transfer as "transfer": String,
    kind as "kind": String, qty as "qty": f64, port as "port": String,
});
record!(Passage { from as "from": String, to as "to": String, stage as "stage": f64, size as "size": f64, ; trucks as "trucks": f64, });
record!(Sea {
    ports as "ports": Vec<Port>, ships as "ships": Vec<Ship>, bizerta as "bizerta": bool,
    bizerta_roll as "bizertaRoll": f64, scheduled as "scheduled": Lanes<Plan>, sailing as "sailing": Vec<Cargo>,
    stamps as "stamps": Dict<f64>, reports as "reports": Lanes<String>, patrols as "patrols": Lanes<Vec<Cover>>,
    escorts as "escorts": Lanes<Vec<Cover>>, raids as "raids": Lanes<bool>, production as "production": Vec<TruckOrder>,
    truck_total as "truckTotal": Dict<f64>, menu as "menu": Option<SeaMenu>, last_unloaded as "lastUnloaded": Vec<String>, ;
    passages as "passages": Vec<Passage>, rates as "rates": Vec<String>, current_rate as "currentRate": Option<String>, recovered as "recovered": f64,
    replies as "replies": Lanes<String>,
});

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Pick {
    Text(String),
    Lot(f64),
}

record!(Draft {
    id as "id": String, n as "n": f64, due as "due": f64, ;
    lane as "lane": u32, hex as "hex": String, stage as "stage": f64,
});
record!(Recruits {
    uid as "uid": f64, id as "id": String, n as "n": f64, hex as "hex": String, ready as "ready": f64,
    recipient as "recipient": Option<String>, ;
    transit as "transit": bool, fed as "fed": f64, drills as "drills": f64,
    origin as "origin": String, way as "way": f64, carrier as "carrier": String,
});
record!(Draw {
    draws as "draws": Vec<f64>, infantry as "infantry": f64, due as "due": f64, ;
    stage_mix as "stageMix": Dict<[f64; 3]>,
});
record!(Pool {
    orders as "orders": Dict<Lanes<f64>>, incoming as "incoming": Vec<Draft>, stocks as "stocks": Vec<Recruits>,
    stamps as "stamps": Dict<f64>, serial as "serial": f64, menu as "menu": Option<Pick>, need as "need": Dict<f64>,
    lane as "lane": u32, stage as "stage": f64, hex as "hex": String, split as "split": bool, ;
    targets as "targets": Dict<f64>, roll as "roll": Draw, tiger as "tiger": bool,
    escaped as "escaped": f64, returning as "returning": Vec<Draft>,
    released as "released": Dict<f64>,
});
record!(Pools { scenario as "scenario": String, axis as "axis": Pool, cw as "cw": Pool, ; });

impl Pools {
    pub fn pool(&self, side: Side) -> &Pool {
        match side {
            Side::Axis => &self.axis,
            Side::Cw => &self.cw,
        }
    }
    pub fn pool_mut(&mut self, side: Side) -> &mut Pool {
        match side {
            Side::Axis => &mut self.axis,
            Side::Cw => &mut self.cw,
        }
    }
}

record!(Study { completed as "completed": f64, ; stage as "stage": f64, teacher as "teacher": String, hex as "hex": String, });
record!(Training { ;
    roster as "roster": Dict<Study>, closed as "closed": Option<f64>, arrivals_axis as "arrivals_axis": Option<f64>,
    arrivals_cw as "arrivals_cw": Option<f64>,
});

record!(Project {
    side as "side": Option<Side>, hex as "hex": String, kind as "kind": String, sites as "sites": Vec<String>,
    builders as "builders": Vec<String>, left as "left": f64, ;
});

record!(RaidEntry { piece as "piece": String, hex as "hex": String, kind as "kind": String, ; });
record!(Raids { ;
    sas as "sas": f64, stage as "stage": f64, used as "used": Vec<RaidEntry>, turn as "turn": f64, fields as "fields": Vec<String>,
    week as "week": f64, drew as "drew": Vec<String>, drank as "drank": Vec<String>,
    waits as "waits": Vec<String>, watch as "watch": Vec<String>, prey as "prey": Dict<String>,
});

/// The records beside the ledger. Forks share each until it changes.
#[derive(Debug, Clone, Default)]
pub struct Extra {
    pub air: Option<Arc<Air>>,
    pub sea: Option<Arc<Sea>>,
    pub pools: Option<Arc<Pools>>,
    pub training: Option<Arc<Training>>,
    pub works: Option<Arc<Vec<Project>>>,
    pub raids: Option<Arc<Raids>>,
}

impl Extra {
    pub fn is_empty(&self) -> bool {
        self.air.is_none() && self.sea.is_none() && self.pools.is_none() && self.training.is_none()
            && self.works.is_none() && self.raids.is_none()
    }
    pub fn json(&self, part: &str) -> Option<String> {
        match part {
            "air" => self.air.as_deref().map(record::json),
            "convoys" => self.sea.as_deref().map(record::json),
            "production" => self.pools.as_deref().map(record::json),
            "training" => self.training.as_deref().map(record::json),
            "works" => self.works.as_deref().map(record::json),
            _ => self.raids.as_deref().map(record::json),
        }
    }
    pub fn load(&mut self, part: &str, json: &str) -> Result<(), serde_json::Error> {
        match part {
            "air" => self.air = Some(Arc::new(serde_json::from_str(json)?)),
            "convoys" => self.sea = Some(Arc::new(serde_json::from_str(json)?)),
            "production" => self.pools = Some(Arc::new(serde_json::from_str(json)?)),
            "training" => self.training = Some(Arc::new(serde_json::from_str(json)?)),
            "works" => self.works = Some(Arc::new(serde_json::from_str(json)?)),
            _ => self.raids = Some(Arc::new(serde_json::from_str(json)?)),
        }
        Ok(())
    }
}
