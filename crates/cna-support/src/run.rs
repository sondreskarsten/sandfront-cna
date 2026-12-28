//! One support transaction: the board, the ledger it changes and its host.
use crate::data::{data, unique};
use crate::fleet::Extra;
use crate::ledger::{Army, Effect, KINDS, Kind, Ledger, Lot, Receipt, Stock, Truck, Unit, TYPES};
use crate::map::{distance, longitude, map, norm, on_map, valid};
use crate::record::{Dict, num};
use crate::view::{Piece, View};
use cna_data::scenario::Side;
use serde::Deserialize;

pub type Res<T> = Result<T, String>;

/// What the caller supplies: dice, the field log and the land board.
pub trait Host {
    /// Basic morale and assigned strength for §17.35 when the public
    /// board omits either rating, including the Tripoli box.
    fn instructor_ratings(&self, _piece: &str) -> Option<(f64, f64)> {
        None
    }
    fn roll(&mut self) -> Res<f64>;
    fn pick(&mut self, count: f64) -> Res<f64>;
    fn emit(&mut self, text: String);
    fn effect(&mut self, effect: Effect);
    fn works_allowed(&self, hex: &str, side: Side) -> Res<Option<bool>>;
    fn air_landable(&self, piece: &str, hex: &str, drop: bool) -> Res<bool>;
    /// Whether a patrol may spend these CP on a raid now.
    fn raid_allowed(&self, piece: &str, cp: f64) -> Res<bool>;
    /// The CP of a patrol's way into a hex, five at most, or -1.
    fn raider_way(&self, piece: &str, hex: &str) -> Res<f64>;
    /// Whether a patrol may be spotted as it enters the hex.
    fn raider_watched(&self, piece: &str, hex: &str) -> Res<bool>;
    /// The patrols of a side and their hexes, also those the other side
    /// does not see (§27.31).
    fn patrols(&self, side: Side) -> Res<Vec<(String, String)>>;
    /// The raw defence of a hex, or -1 without guards.
    fn raid_guard(&self, hex: &str, side: Side) -> Res<f64>;
    /// The stacking points of a unit and all attached to it that may land
    /// from the sea in a hex, or -1 if it may not go.
    fn sea_landable(&self, piece: &str, hex: &str) -> Res<f64>;
    /// The CP of a commando landing in a hex, or with no hex 0 when a ship
    /// may take the unit back to Alexandria; -1 if it may not go.
    fn commando_landing(&self, piece: &str, hex: &str) -> Res<f64>;
    /// How far a ground support unit gets in this phase on its way to each
    /// of these hexes, empty when no nearer. Only the way to `home` may
    /// take more than this phase.
    fn crew_ways(&self, _piece: &str, _home: Option<&str>, to: &[String]) -> Vec<String> {
        vec![String::new(); to.len()]
    }
    /// The CP and the hexes of the way it takes to a goal in this phase.
    fn crew_path(&self, _piece: &str, _to: &str) -> (f64, Vec<String>) {
        (0., vec![])
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct Field {
    #[serde(default)]
    pub hex: String,
    #[serde(default)]
    pub maximum: f64,
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(default, rename = "type")]
    pub class: Option<String>,
    #[serde(default)]
    pub offmap: bool,
}

/// The support window an order belongs to.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Window {
    pub scenario: String,
    pub group: usize,
    pub phase: String,
    pub side: Option<Side>,
    pub turn: f64,
    pub stage: f64,
    pub busy: Vec<String>,
    pub zones: Option<Vec<String>>,
    pub air: Option<Fields>,
    pub last_side: bool,
    /// Harbour and coastal orders have windows of their own.
    pub shipping_windows: bool,
    /// R-072 option 2, selected by the combined game.
    pub naval_rail: bool,
    /// §51.22, F122 B. Each side rounds starvation once per hex.
    pub hunger_by_hex: bool,
    /// Ground support units are counters of the land board (§35.1).
    pub crews: bool,
    /// Troops may be flown.
    pub landable: bool,
    /// The caller keeps no ledger.
    pub bare: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Fields {
    pub axis: Vec<Field>,
    pub cw: Vec<Field>,
}

pub struct Run<'a> {
    pub w: &'a Window,
    pub v: &'a View,
    pub side: Side,
    pub ledger: &'a mut Ledger,
    pub x: &'a mut Extra,
    pub host: &'a mut dyn Host,
    pub quiet: bool,
}

pub fn ensure(ok: bool, text: impl Into<String>) -> Res<()> {
    if ok { Ok(()) } else { Err(text.into()) }
}

pub fn quantity(n: f64) -> bool {
    n >= 0. && n.fract() == 0. && n <= 9007199254740991.
}

pub fn plural(n: f64) -> &'static str {
    if n == 1. { "" } else { "s" }
}

pub fn parts(cargo: &Stock) -> String {
    let list: Vec<String> = KINDS.into_iter().filter(|&k| cargo.get(k) != 0.)
        .map(|k| format!("{} {k}", num(cargo.get(k)))).collect();
    list.join(", ")
}

pub fn unit_for(p: &Piece) -> Unit {
    Unit { fuel: p.fuel_issue(), ammo: p.face.full_shot, ..Unit::default() }
}

/// What a hex can issue: parked trucks first, then the local dump.
pub struct Office {
    pub hex: String,
    trucks: Vec<usize>,
    dump: bool,
}

impl<'a> Run<'a> {
    pub fn on<T>(&mut self, side: Side, f: impl FnOnce(&mut Self) -> T) -> T {
        let before = std::mem::replace(&mut self.side, side);
        let out = f(self);
        self.side = before;
        out
    }
    pub fn seen<T>(&mut self, view: &'a View, f: impl FnOnce(&mut Self) -> T) -> T {
        let before = std::mem::replace(&mut self.v, view);
        let out = f(self);
        self.v = before;
        out
    }
    pub fn me(&self) -> &Army {
        self.ledger.army(self.side)
    }
    pub fn mine(&mut self) -> &mut Army {
        self.ledger.army_mut(self.side)
    }
    pub fn unit(&self, id: &str) -> Res<&Unit> {
        self.me().units.get(id).ok_or_else(|| format!("No supply record for {id}."))
    }
    pub fn unit_mut(&mut self, id: &str) -> Res<&mut Unit> {
        self.mine().units.get_mut(id).ok_or_else(|| format!("No supply record for {id}."))
    }
    pub fn truck(&self, id: &str) -> Res<&Truck> {
        self.me().trucks.iter().find(|t| t.id == id).ok_or_else(|| format!("No truck group {id}."))
    }
    pub fn truck_mut(&mut self, id: &str) -> Res<&mut Truck> {
        self.mine().trucks.iter_mut().find(|t| t.id == id).ok_or_else(|| format!("No truck group {id}."))
    }
    pub fn status(&self) -> String {
        format!("{}.{}", num(self.w.turn), num(self.w.stage))
    }
    pub fn mark(&self) -> String {
        format!("{}/{}", self.w.phase, self.status())
    }
    pub fn emit(&mut self, text: String) {
        if !self.quiet {
            self.host.emit(text);
        }
    }
    pub fn effect(&mut self, kind: &'static str, piece: &str, amount: f64) {
        self.host.effect(Effect::piece(kind, piece, amount));
    }
    pub fn roll(&mut self) -> Res<f64> {
        self.host.roll()
    }
    /// A number from 1 to `count`.
    pub fn pick(&mut self, count: f64) -> Res<f64> {
        self.host.pick(count)
    }
    pub fn own(&self) -> impl Iterator<Item = &'a Piece> + use<'a> {
        self.v.side(self.side)
    }
    pub fn enemy_hexes(&self) -> Vec<&'a str> {
        self.v.hexes(self.side.other())
    }
    pub fn stacks(&self) -> Dict<Vec<&'a Piece>> {
        self.v.stacks(self.side)
    }
    pub fn zones(&self) -> Vec<String> {
        match &self.w.zones {
            Some(list) if self.w.side == Some(self.side) => list.clone(),
            _ => self.v.zones(self.side),
        }
    }
    pub fn driven(&self, u: Option<&Unit>) -> f64 {
        let now = self.status();
        u.filter(|u| u.move_stage.is(&now)).map_or(0., |u| u.move_cp.num())
    }
    pub fn cp_used(&self, p: &Piece) -> f64 {
        p.cp_spent.max(self.me().units.get(&p.id).map_or(0., |u| u.cp))
    }
    pub fn water_need(&self, p: &Piece) -> f64 {
        let infantry = f64::from(u8::from(p.face.infantry));
        match self.me().carrier(&p.id) {
            Some(t) => t.count + infantry,
            None if p.face.infantry => 1. + p.motorised,
            None => p.toe,
        }
    }

    /// §§27.74, 27.84: Layforce landed by a ship, and the SAS brought by sea
    /// or air, are in supply for three stages, counting that of the trip.
    pub fn carried(&self, p: &Piece) -> bool {
        let fresh = |turn: f64, stage: f64| 3. * (self.w.turn - turn) + self.w.stage - stage < 3.;
        self.v.campaign_landings.get(&p.id).is_some_and(|f| fresh(f.0, f.1))
            || crate::raids::commandos(p) && (self.v.campaign_flights.get(&p.id).is_some_and(|f| fresh(f.0, f.1))
                || self.v.campaign_sailings.get(&p.id).is_some_and(|f| fresh(f.0, f.1)))
    }

    pub fn water_source(&self, h: &str) -> bool {
        !on_map(h) || matches!(map().settlement(h), Some("major-city" | "oasis")) || self.me().pipe.contains_key(h)
    }
    pub fn unlimited(&self, h: &str, k: Kind) -> bool {
        valid(h) && (self.side == Side::Cw && data().base(h) || k == Kind::Water && self.water_source(h))
    }
    pub fn capacity(&self, h: &str, k: Kind) -> f64 {
        if !on_map(h) || map().city(h) {
            return f64::INFINITY;
        }
        let d = data();
        if map().settlement(h) == Some("village") { d.village[k as usize] } else { d.open[k as usize] }
    }
    pub fn has_dump(&self, h: &str) -> bool {
        !on_map(h) || map().city(h) || self.me().dumps.contains_key(h) && self.me().loose.at(h).is_none()
    }
    pub fn yard(&self, h: &str, k: Kind) -> f64 {
        if self.has_dump(h) { self.capacity(h, k) } else { data().field[k as usize] }
    }
    pub fn held(&self, h: &str, k: Kind) -> f64 {
        self.me().dumps.get(h).map_or(0., |d| d.get(k))
    }
    pub fn mark_loose(&mut self, h: &str) {
        if !self.has_dump(h) {
            self.mine().loose.or_set(Dict::new).insert(h.into(), true);
        }
    }

    pub fn park(&mut self, h: &str, class: &str, count: f64, attached: Option<String>) -> Res<Option<String>> {
        if count == 0. {
            return Ok(None);
        }
        ensure(TYPES.contains(&class) && quantity(count), "Invalid truck count.")?;
        let s = self.mine();
        s.serial += 1.;
        let id = format!("T{}", num(s.serial));
        s.trucks.push(Truck {
            id: id.clone(),
            hex: h.into(),
            class: class.into(),
            count,
            fuel: count * data().load(class).fuel_capacity,
            attached,
            ..Truck::default()
        });
        Ok(Some(id))
    }

    pub fn deposit(&mut self, hex: &str, cargo: &Dict<f64>, trucks: &Dict<f64>) -> Res<Stock> {
        let h = norm(hex);
        ensure(valid(h), "Invalid delivery hex.")?;
        let mut lot = Stock::default();
        for (k, &n) in cargo {
            let k = Kind::parse(k).filter(|_| quantity(n)).ok_or("Invalid supply quantity or type.")?;
            *lot.slot(k) = n;
        }
        for (class, &n) in trucks {
            ensure(TYPES.contains(&class.as_str()) && quantity(n), "Invalid truck delivery.")?;
        }
        let s = self.mine();
        s.stock(h, &lot);
        if let Some(loose) = s.loose.get_mut() {
            loose.shift_remove(h);
        }
        for class in TYPES {
            self.park(h, class, trucks.get(class).copied().unwrap_or(0.), None)?;
        }
        Ok(self.me().dumps[h].clone())
    }

    fn attached_cargo(&self, h: &str, ids: &[String]) -> Vec<usize> {
        if ids.is_empty() {
            return vec![];
        }
        self.me().trucks.iter().enumerate().filter(|(_, t)| {
            t.transit.is_none() && t.attached.as_ref().is_some_and(|a|
                ids.contains(a) && self.v.piece(a).and_then(Piece::hex) == Some(h))
        }).map(|(i, _)| i).collect()
    }
    // §§49.16, 50.15: a friendly first-line truck here can supply fuel or ammunition.
    // Personal loads stay with their holders. A convoy must unload first.
    pub(crate) fn first_line_cargo(&self, h: &str) -> Vec<usize> {
        self.me().trucks.iter().enumerate().filter(|(_, t)| {
            t.parked() && t.count > 0. && t.hex == h && t.attached.as_ref()
                .and_then(|id| self.v.piece(id))
                .is_some_and(|p| p.side == self.side && p.fights() && p.hex() == Some(h))
        }).map(|(i, _)| i).collect()
    }
    fn supply_cargo(&self, h: &str, k: Kind, ids: &[String]) -> Vec<usize> {
        if !matches!(k, Kind::Ammo | Kind::Fuel) {
            return self.attached_cargo(h, ids);
        }
        // Empty ids query the dump alone (transport reserves, raids, etc).
        if ids.iter().any(|id| self.v.piece(id).is_some_and(|p| p.side == self.side && p.fights() && p.hex() == Some(h))) {
            let mut trucks = self.first_line_cargo(h);
            if k == Kind::Fuel {
                // Keep the moving stack’s own cargo ahead of neighbouring trucks.
                trucks.sort_by_key(|&i| !self.me().trucks[i].attached.as_ref().is_some_and(|id| ids.contains(id)));
            }
            trucks
        } else {
            self.attached_cargo(h, ids)
        }
    }
    fn carriers_here(&self, h: &str, ids: &[String]) -> Vec<String> {
        unique(ids.iter().cloned()).into_iter()
            .filter(|id| self.v.piece(id).is_some_and(|p| p.side == self.side && p.hex() == Some(h))).collect()
    }
    pub fn available(&self, hex: &str, k: Kind, ids: &[String]) -> f64 {
        let h = norm(hex);
        if self.unlimited(h, k) {
            return f64::INFINITY;
        }
        let s = self.me();
        let mut n = self.held(h, k);
        for i in self.supply_cargo(h, k, ids) {
            n += s.trucks[i].cargo.get(k);
        }
        for id in self.carriers_here(h, ids) {
            n += s.units.get(&id).map_or(0., |u| u.get(k));
        }
        n
    }
    pub fn stocked(&self, h: &str, k: Kind) -> f64 {
        self.available(h, k, &[])
    }
    pub fn consume(&mut self, hex: &str, k: Kind, amount: f64, ids: &[String]) -> Res<()> {
        let h = norm(hex);
        ensure(quantity(amount), "Invalid supply quantity or type.")?;
        if amount == 0. || self.unlimited(h, k) {
            return Ok(());
        }
        let n = self.available(h, k, ids);
        let case = match k {
            Kind::Fuel => 49,
            Kind::Ammo => 50,
            Kind::Stores => 51,
            Kind::Water => 52,
        };
        ensure(n >= amount, format!("§{case}. {h} needs {} {k} and has {}.", num(amount), num(n)))?;
        let (trucks, units) = (self.supply_cargo(h, k, ids), self.carriers_here(h, ids));
        let first: Vec<String> = units.iter().filter(|id| self.own_first(id)).cloned().collect();
        let loads: Vec<usize> = trucks.iter().copied().filter(|&i| {
            self.me().trucks[i].attached.as_ref().is_some_and(|id| first.contains(id))
        }).collect();
        let s = self.mine();
        let mut left = amount;
        for id in &first {
            left -= s.units[id].paid(k, left);
        }
        for i in loads {
            left -= s.trucks[i].cargo.paid(k, left);
        }
        if let Some(d) = s.dumps.get_mut(h) {
            left -= d.paid(k, left);
        }
        for i in trucks {
            left -= s.trucks[i].cargo.paid(k, left);
        }
        for id in units {
            if let Some(u) = s.units.get_mut(&id) {
                left -= u.paid(k, left);
            }
        }
        Ok(())
    }
    /// Whether a unit spends what it carries before the stocks of its hex. The
    /// player may take from any source there (§49.16, §50.15).
    fn own_first(&self, id: &str) -> bool {
        self.me().units.get(id).is_some_and(|u| u.own_first.yes())
    }
    pub fn draw_from(&mut self, h: &str, k: Kind, amount: f64) -> Res<()> {
        self.consume(h, k, amount, &[])
    }

    pub fn damage(&mut self, side: Side, hex: &str, pct: f64, round: fn(f64) -> f64) -> Res<f64> {
        ensure((0. ..=100.).contains(&pct), "Invalid damage percentage.")?;
        let h = norm(hex);
        let s = self.ledger.army_mut(side);
        s.dummies.retain(|x| x != h);
        let Some(d) = s.dumps.get_mut(h) else { return Ok(0.) };
        Ok(KINDS.into_iter().fold(0., |lost, k| {
            let n = round(d.get(k) * pct / 100.);
            lost + d.paid(k, n)
        }))
    }

    pub fn movement_cost(&self, ids: &[String], cp: f64) -> Res<f64> {
        Ok(self.fuel_bills(ids, cp)?.iter().fold(0., |n, (_, bill)| n + bill))
    }
    /// The fuel each unit of a stack needs for a move (§49.13).
    pub fn fuel_bills(&self, ids: &[String], cp: f64) -> Res<Vec<(String, f64)>> {
        ensure(cp.is_finite() && cp >= 0., "Invalid movement CP.")?;
        Ok(unique(ids.iter().cloned()).into_iter().filter_map(|id| {
            let rate = self.v.piece(&id).map_or(0., |p| p.face.fuel_rate);
            let bill = self.blocks(self.driven(self.me().units.get(&id)), cp) * rate;
            (bill > 0.).then_some((id, bill))
        }).collect())
    }
    /// What a stack can pay toward its bills. Each unit runs on its own tank
    /// and on the fuel of the hex and the first line trucks, not on the tank
    /// of another unit (§49.15–§49.17).
    pub fn fuel_paid(&self, hex: &str, bills: &[(String, f64)], ids: &[String]) -> Vec<(String, f64, f64)> {
        let h = norm(hex);
        let tank = |id: &String| self.me().units.get(id).map_or(0., |u| u.fuel);
        let here = self.carriers_here(h, ids);
        let own = |id: &String, bill: f64| if here.contains(id) { tank(id).min(bill) } else { 0. };
        let mut stock = self.available(h, Kind::Fuel, ids) - here.iter().fold(0., |n, id| n + tank(id));
        let mut out: Vec<_> = bills.iter().map(|(id, bill)| {
            let from_tank = own(id, *bill);
            let drawn = (bill - from_tank).min(stock.max(0.));
            stock -= drawn;
            (id.clone(), from_tank, drawn)
        }).collect();
        for (_, from_tank, drawn) in out.iter_mut().filter(|(id, ..)| !self.own_first(id)) {
            let spare = from_tank.min(stock.max(0.));
            *from_tank -= spare;
            *drawn += spare;
            stock -= spare;
        }
        out
    }
    pub fn fuelled(&self, hex: &str, bills: &[(String, f64)], ids: &[String]) -> bool {
        self.unlimited(norm(hex), Kind::Fuel)
            || self.fuel_paid(hex, bills, ids).iter().zip(bills).all(|((_, tank, drawn), (_, bill))| tank + drawn >= bill - 1e-9)
    }
    pub fn burn(&mut self, hex: &str, bills: &[(String, f64)], ids: &[String]) -> f64 {
        let h = norm(hex);
        if self.unlimited(h, Kind::Fuel) {
            return bills.iter().fold(0., |n, (_, bill)| n + bill);
        }
        let paid = self.fuel_paid(h, bills, ids);
        let trucks = self.supply_cargo(h, Kind::Fuel, ids);
        let loads: Vec<Vec<usize>> = paid.iter()
            .map(|(id, ..)| if self.own_first(id) {
                trucks.iter().copied().filter(|&i| self.me().trucks[i].with(id)).collect()
            } else { vec![] }).collect();
        let s = self.mine();
        let mut paid_all = 0.;
        for ((id, tank, drawn), loads) in paid.into_iter().zip(loads) {
            paid_all += tank + drawn;
            if let Some(u) = s.units.get_mut(&id) {
                u.paid(Kind::Fuel, tank);
            }
            let mut left = drawn;
            for i in loads {
                left -= s.trucks[i].cargo.paid(Kind::Fuel, left);
            }
            if let Some(d) = s.dumps.get_mut(h) {
                left -= d.paid(Kind::Fuel, left);
            }
            for &i in &trucks {
                left -= s.trucks[i].cargo.paid(Kind::Fuel, left);
            }
        }
        paid_all
    }
    pub fn blocks(&self, prior: f64, cp: f64) -> f64 {
        let step = data().cp_step;
        ((prior + cp) / step).ceil() - (prior / step).ceil()
    }
    pub fn record_movement(&mut self, ids: &[String], cp: f64) -> Res<()> {
        ensure(cp.is_finite() && cp >= 0., "Invalid movement CP.")?;
        if cp == 0. {
            return Ok(());
        }
        let now = self.status();
        for id in unique(ids.iter().cloned()) {
            let Some(p) = self.v.piece(&id).filter(|p| p.fights() && p.side == self.side) else { continue };
            let u = self.mine().units.entry(id).or_insert_with(|| unit_for(p));
            let prior = if u.move_stage.is(&now) { u.move_cp.num() } else { 0. };
            u.move_cp.set(prior + cp);
            u.move_stage.set(now.clone());
        }
        Ok(())
    }

    pub fn office(&self, h: &str) -> Office {
        let s = self.me();
        let trucks = s.trucks.iter().enumerate()
            .filter(|(_, t)| t.parked() && (t.attached.is_some() || t.staged.yes()) && t.hex == h)
            .map(|(i, _)| i).collect();
        Office { hex: h.into(), trucks, dump: s.dumps.contains_key(h) }
    }
    pub fn balance(&self, o: &Office, k: Kind) -> f64 {
        if self.unlimited(&o.hex, k) || k == Kind::Stores && map().settlement(&o.hex) == Some("oasis") {
            return f64::INFINITY;
        }
        let s = self.me();
        o.trucks.iter().fold(0., |n, &i| n + s.trucks[i].cargo.get(k)) + if o.dump { self.held(&o.hex, k) } else { 0. }
    }
    pub fn pay(&mut self, o: &Office, k: Kind, mut n: f64, mut receipt: Option<&mut Vec<Receipt>>) -> bool {
        let have = self.balance(o, k);
        if n == 0. || have == f64::INFINITY {
            return true;
        }
        if have < n {
            return false;
        }
        let s = self.mine();
        for &i in &o.trucks {
            let amount = s.trucks[i].cargo.paid(k, n);
            if amount != 0. && let Some(list) = receipt.as_deref_mut() {
                list.push(Receipt { from: s.trucks[i].id.clone(), amount, ..Receipt::default() });
            }
            n -= amount;
        }
        if n > 0. && let Some(d) = s.dumps.get_mut(&o.hex) {
            let amount = d.paid(k, n);
            if amount != 0. && let Some(list) = receipt {
                list.push(Receipt { from: o.hex.clone(), amount, ..Receipt::default() });
            }
        }
        true
    }

    fn prisoners(&mut self, guards: bool) {
        let list = if guards { &self.v.guards } else { &self.v.prisoners };
        let Some(list) = list.get(self.side) else { return };
        for (h, &n) in list {
            let mut need = if guards { 2. * n } else { (n / 5.).ceil() };
            let mut order = unique(std::iter::once(h.clone()).chain(self.me().dumps.keys().cloned()));
            order.sort_by(|a, b| distance(h, a).total_cmp(&distance(h, b)));
            for base in order {
                let office = self.office(&base);
                let qty = need.min(self.balance(&office, Kind::Stores));
                if self.pay(&office, Kind::Stores, qty, None) {
                    need -= qty;
                }
                if need == 0. {
                    break;
                }
            }
            if need != 0. {
                let who = if guards { "guards" } else { "prisoners" };
                self.emit(format!("{h} · {who} short by {} stores.", num(need)));
            }
        }
    }
    pub fn feed_prisoners(&mut self) {
        let now = self.status();
        if !self.me().prisoners.is(&now) {
            self.prisoners(false);
            self.mine().prisoners.set(now);
        }
    }
    fn feed(&mut self) -> Res<()> {
        self.prisoners(false);
        self.prisoners(true);
        let now = self.status();
        self.mine().prisoners.set(now);
        let (mut hungry, mut rations, mut losses, mut short_water) = (0., 0., 0., 0.);
        for (h, pieces) in self.v.messes(self.side) {
            for p in &pieces {
                self.mine().units.entry(p.id.clone()).or_insert_with(|| unit_for(p));
            }
            let (free, pieces): (Vec<_>, Vec<_>) = pieces.into_iter().filter(|p| !p.is_guard()).partition(|p| self.carried(p));
            for p in free {
                self.unit_mut(&p.id)?.short = 0.;
            }
            let office = self.office(&h);
            let need = pieces.iter().fold(0., |n, p| n + p.stores_need());
            let short = need - self.balance(&office, Kind::Stores);
            let half = if self.me().half.get(&h).copied().unwrap_or(false) { halved(&pieces, short, &self.me().half) } else { vec![] };
            let mut hungry_here = Vec::new();
            for p in pieces {
                let n = p.stores_need();
                let halved = half.contains(&p.id);
                let dry_pasta = p.pasta() && !self.pay(&office, Kind::Water, 1., None);
                if dry_pasta {
                    short_water += 1.;
                }
                let fed = self.pay(&office, Kind::Stores, if halved { n / 2. } else { n }, None);
                let u = self.unit_mut(&p.id)?;
                u.pasta = dry_pasta;
                u.half = halved && fed;
                if fed {
                    u.short = 0.;
                    if halved {
                        rations += 1.;
                    }
                    continue;
                }
                u.short += 1.;
                let short = u.short;
                hungry += 1.;
                self.effect("cohesion", &p.id, 1.);
                if p.face.infantry && short % 2. == 0. {
                    if self.w.hunger_by_hex {
                        hungry_here.push((p.id.as_str(), p.toe as u64, short as u64));
                        continue;
                    }
                    let lost = p.toe.min((p.toe * short / 100. + 0.5).floor());
                    if lost != 0. {
                        self.effect("loss", &p.id, lost);
                        losses += lost;
                    }
                }
            }
            if !hungry_here.is_empty() {
                let by_unit = hunger_losses(&hungry_here);
                for ((id, _, _), lost) in hungry_here.into_iter().zip(by_unit) {
                    if lost > 0 {
                        self.effect("loss", id, lost as f64);
                        losses += lost as f64;
                    }
                }
            }
        }
        let turn = self.w.turn;
        let s = self.mine();
        s.half = Dict::new();
        s.turn = turn;
        let pasta = if short_water != 0. { format!(" {} Italian battalions short of cooking water.", num(short_water)) } else { String::new() };
        self.emit(format!("Stores issued · {} units on half rations, {} without stores, {} TOE lost.{pasta}",
            num(rations), num(hungry), num(losses)));
        self.evaporate(if self.side == Side::Cw && turn <= 46. { 9. } else { 6. }, false)
    }
    fn evaporate(&mut self, pct: f64, hot: bool) -> Res<()> {
        let (mut water, mut fuel) = (0., 0.);
        fn spill(slot: &mut f64, pct: f64, lost: &mut f64) {
            let n = (*slot * pct / 100.).floor();
            *slot -= n;
            *lost += n;
        }
        let dry: Vec<bool> = self.me().dumps.keys().map(|h| !self.water_source(h)).collect();
        let ids: Vec<&str> = self.own().map(|p| p.id.as_str()).collect();
        let s = self.mine();
        for ((h, d), dry) in s.dumps.iter_mut().zip(dry) {
            if on_map(h) {
                spill(&mut d.fuel, pct, &mut fuel);
                if dry {
                    spill(&mut d.water, pct, &mut water);
                }
            }
        }
        for t in s.trucks.iter_mut().filter(|t| on_map(&t.hex) && t.transit.is_none()) {
            spill(&mut t.cargo.fuel, pct, &mut fuel);
            spill(&mut t.cargo.water, pct, &mut water);
            if !hot {
                spill(&mut t.fuel, pct, &mut fuel);
            }
        }
        if !hot {
            for id in ids {
                let u = self.unit_mut(id)?;
                spill(&mut u.fuel, pct, &mut fuel);
                spill(&mut u.water, pct, &mut water);
            }
        }
        if water != 0. || fuel != 0. {
            self.emit(format!("{} · {}% lost, {} fuel and {} water.", if hot { "Heat" } else { "Evaporation" },
                num(pct), num(fuel), num(water)));
        }
        Ok(())
    }

    pub fn known_poison(&self, h: &str) -> bool {
        self.ledger.wells.get(h).is_some_and(|w| w.poisoned.yes() && w.secret_poison.get().is_none_or(|s| *s == self.side))
    }
    pub fn known_dry(&self, h: &str) -> bool {
        self.ledger.wells.get(h).is_some_and(|w| w.depleted.yes() && w.secret_dry.get().is_none_or(|s| *s == self.side))
    }
    fn drawn(&self) -> String {
        format!("{}{}", self.status(), self.side)
    }
    pub fn can_draw(&self, h: &str) -> bool {
        !self.water_source(h) && matches!(map().settlement(h), Some("village" | "bir"))
            && !self.known_poison(h) && !self.known_dry(h)
            && !self.ledger.wells.get(h).is_some_and(|w| w.last.is(&self.drawn()))
    }
    pub fn draw(&mut self, h: &str) -> Res<()> {
        let drawn = self.drawn();
        let well = self.ledger.wells.entry(h.into()).or_default();
        well.last.set(drawn);
        if well.poisoned.yes() || well.depleted.yes() {
            let poisoned = well.poisoned.yes();
            if poisoned {
                well.secret_poison.clear();
            } else {
                well.secret_dry.clear();
            }
            self.emit(format!("{h} · well {}", if poisoned { "poisoned." } else { "depleted." }));
            return Ok(());
        }
        let d = data();
        let bir = map().settlement(h) == Some("bir");
        let (yields, dry) = if bir { (&d.bir_well, &d.bir_dry) } else { (&d.town_well, &d.town_dry) };
        let die = self.roll()?;
        self.mark_loose(h);
        let room = (self.capacity(h, Kind::Water) - self.held(h, Kind::Water)).max(0.);
        let hold = yields[die as usize - 1].min(room);
        self.mine().stock(h, &Stock::of(Kind::Water, hold));
        if dry.contains(&die) && self.roll()? == 1. {
            let side = self.side;
            let well = &mut self.ledger.wells[h];
            well.depleted.set(true);
            well.secret_dry.set(side);
        }
        self.emit(format!("{h} · drew {} water on {}.", num(hold), num(die)));
        Ok(())
    }
    /// §48.0: the segments of the organisation phase go in any order, so the
    /// water may be given out before the other orders of the phase.
    pub fn give_water(&mut self) -> Res<()> {
        self.hydrate()?;
        let now = self.status();
        self.mine().watered.set(now);
        Ok(())
    }
    fn hydrate(&mut self) -> Res<()> {
        self.feed_prisoners();
        let daily = self.v.daily();
        let (mut thirsty, mut losses, mut issued) = (0., 0., 0.);
        for (h, pieces) in self.stacks() {
            let (free, pieces): (Vec<_>, Vec<_>) = pieces.into_iter().filter(|p| !p.is_guard()).partition(|p| self.carried(p));
            for p in free {
                let u = self.unit_mut(&p.id)?;
                (u.dry, u.issue) = (0., 0.);
                u.water_receipt.clear();
                u.engine_dry.clear();
            }
            let need = pieces.iter().fold(0., |n, p| n + self.water_need(p) * daily);
            if need > self.balance(&self.office(&h), Kind::Water) && self.can_draw(&h) {
                self.draw(&h)?;
            }
            let office = self.office(&h);
            for p in &pieces {
                let paid = p.face.infantry && self.pay(&office, Kind::Water, daily, None);
                let u = self.unit_mut(&p.id)?;
                u.issue = 0.;
                u.water_receipt.clear();
                u.engine_dry.clear();
                if !p.face.infantry {
                    continue;
                }
                if paid {
                    u.dry = 0.;
                    issued += daily;
                } else {
                    u.dry += 1.;
                    thirsty += 1.;
                    if u.dry > 1. && p.toe > 0. {
                        self.effect("loss", &p.id, 1.);
                        losses += 1.;
                    }
                }
            }
            for p in &pieces {
                let infantry = p.face.infantry;
                let n = (self.water_need(p) - f64::from(u8::from(infantry))) * daily;
                if n == 0. || infantry && self.unit(&p.id)?.dry != 0. {
                    continue;
                }
                let mut receipt = vec![];
                let paid = self.pay(&office, Kind::Water, n, Some(&mut receipt));
                let u = self.unit_mut(&p.id)?;
                if paid {
                    u.dry = 0.;
                    issued += n;
                    u.issue = n;
                    if !receipt.is_empty() {
                        u.water_receipt.set(receipt);
                    }
                } else {
                    if infantry {
                        u.engine_dry.set(true);
                    } else {
                        u.dry += 1.;
                    }
                    thirsty += 1.;
                }
            }
        }
        let lost = if losses != 0. { format!(", {} TOE lost.", num(losses)) } else { ".".into() };
        self.emit(format!("Water · {} points issued, {} dry units{lost}", num(issued), num(thirsty)));
        Ok(())
    }
    fn release_unused(&mut self) -> Res<()> {
        let now = self.status();
        for p in self.own() {
            let h = p.at();
            let source = self.water_source(h);
            let u = self.unit_mut(&p.id)?;
            if u.issue == 0. {
                continue;
            }
            let idle = p.cp_spent == 0. && u.cp == 0. && !u.used.is(&now) && u.issue_hex.is(h);
            let whole = Receipt { from: h.into(), amount: u.issue, ..Receipt::default() };
            u.issue = 0.;
            let lots = u.water_receipt.clear().unwrap_or_else(|| if source { vec![] } else { vec![whole] });
            if !idle {
                continue;
            }
            for lot in lots {
                let mut n = lot.amount;
                let s = self.mine();
                if let Some(t) = s.trucks.iter_mut().find(|t| t.id == lot.from && t.hex == h) {
                    let row = data().load(&t.class);
                    let space = t.count - row.space(&t.cargo);
                    let qty = n.min((space * row.water + 1e-8).floor().max(0.));
                    t.cargo.water += qty;
                    n -= qty;
                }
                if n != 0. && s.dumps.contains_key(h) {
                    s.stock(h, &Stock::of(Kind::Water, n));
                }
            }
        }
        Ok(())
    }

    fn synchronise(&mut self) -> Res<()> {
        let v = self.v;
        let enemy = self.side.other();
        let s = self.mine();
        for i in 0..s.trucks.len() {
            let Some(id) = s.trucks[i].attached.clone() else { continue };
            if let Some(at) = v.piece(&id).and_then(|p| p.lorry_park()) {
                s.trucks[i].hex = at.into();
            } else {
                if let Some(rider) = s.trucks[i].rider.clear() && let Some(u) = s.units.get_mut(&rider) {
                    u.carrier.clear();
                }
                s.trucks[i].attached = None;
            }
        }
        for (h, pieces) in self.stacks() {
            for p in pieces {
                self.mine().units.entry(p.id.clone()).or_insert_with(|| unit_for(p));
            }
            self.capture(&h);
            if self.ledger.army(enemy).pipeline.contains_key(&h) {
                self.break_pipe(enemy, &h, false);
            }
        }
        Ok(())
    }
    pub fn begin(&mut self) -> Res<()> {
        let (now, mark) = (self.status(), self.mark());
        if self.me().applied.contains_key(&mark) {
            return Ok(());
        }
        self.mine().applied.insert(mark, "opened".into());
        self.synchronise()?;
        self.mine().actions = vec![];
        if self.me().stage != now {
            let s = self.mine();
            if !s.stage.is_empty() {
                s.placed.clear();
                s.placing.clear();
            }
            s.stage = now.clone();
            s.received = Dict::new();
            s.blown = Dict::new();
            s.hauled.set(0.);
            s.freight.set(String::new());
            s.rail_loads.clear();
            s.troops.set(vec![]);
            s.builders.set(vec![]);
            s.wrecks.retain(|w| w.count > 0.);
            if let Some(list) = s.vehicle_fuel.get_mut() {
                list.retain(|x| x.points != 0. && x.fuel != 0.);
            }
            let over: Vec<String> = s.site_hits.get().into_iter().flatten()
                .filter(|(_, stamp)| **stamp != now).map(|(h, _)| h.clone()).collect();
            for h in over {
                if !s.site_projects.list().iter().any(|p| p.hex == h) {
                    let mut closed = s.closed_sites.list().to_vec();
                    closed.retain(|x| *x != h);
                    s.closed_sites.set(closed);
                }
                s.site_hits.get_mut().unwrap().shift_remove(&h);
            }
            for u in s.units.values_mut() {
                u.cp = 0.;
            }
            for t in s.trucks.iter_mut().filter(|t| !t.driving.is(&now)) {
                t.reset_drive(&now);
            }
            let v = self.v;
            for (_, w) in self.ledger.wells.iter_mut().filter(|(h, w)| w.depleted.yes() && v.rain(h)) {
                w.depleted.set(false);
                w.secret_dry.clear();
            }
            let rail = self.rail_network();
            for h in self.own().map(Piece::at).collect::<Vec<_>>() {
                if rail.contains(h) {
                    self.mine().rail.insert(h.into(), true);
                }
            }
            for h in self.enemy_hexes() {
                self.mine().rail.shift_remove(h);
            }
            self.update_rail();
        }
        match self.w.phase.as_str() {
            "truck-repair" => {
                for i in 0..self.me().wrecks.len() {
                    let w = &mut self.mine().wrecks[i];
                    if w.tow_road.is_none() || w.towed.is(&now) {
                        continue;
                    }
                    w.towed.set(now.clone());
                    let road = w.tow_road.get_mut().unwrap();
                    road.left -= 1.;
                    if road.left == 0. {
                        w.tow_road.clear();
                        w.hex = "Tripoli".into();
                        self.emit("Broken trucks reached Tripoli workshop.".into());
                    }
                }
            }
            "logistics" => {
                if self.v.hot() {
                    self.evaporate(5., true)?;
                }
                self.feed_prisoners();
                for p in self.own() {
                    self.unit_mut(&p.id)?.issue_hex.set(p.at().into());
                }
            }
            "convoy" => {
                for id in self.me().trucks.iter().map(|t| t.id.clone()).collect::<Vec<_>>() {
                    self.advance_road(&id)?;
                }
            }
            _ => {}
        }
        Ok(())
    }
    pub fn finish(&mut self) -> Res<()> {
        let mark = self.mark();
        match self.me().applied.get(&mark).map(String::as_str) {
            Some("done") => return Ok(()),
            None => self.begin()?,
            _ => {}
        }
        match self.w.phase.as_str() {
            "stores" => self.feed()?,
            "logistics" if !self.me().watered.is(&self.status()) => self.hydrate()?,
            "convoy" => {
                self.release_unused()?;
                let (month, last) = self.period();
                if self.side == Side::Cw && last && self.me().closed.get() != Some(&month) {
                    let s = self.mine();
                    s.closed.set(month);
                    s.hauled.set(-1.);
                }
            }
            _ => {}
        }
        let s = self.mine();
        s.transfer.clear();
        s.plot.clear();
        s.applied.insert(mark, "done".into());
        Ok(())
    }
    pub fn period(&self) -> (f64, bool) {
        let n = self.w.turn + 1.;
        ((n / 4.).floor(), n % 4. == 3. && self.w.stage == 3.)
    }
    pub fn easternmost(&self, hexes: impl IntoIterator<Item = &'a str>) -> f64 {
        hexes.into_iter().map(longitude).fold(-1., f64::max)
    }
}

impl Truck {
    pub fn reset_drive(&mut self, stage: &str) {
        self.cp = 0.;
        self.bp = 0.;
        self.storm = 0.;
        self.column = 0.;
        self.moved.set(false);
        self.drive.set(0.);
        self.phase.clear();
        self.phase_cp.clear();
        self.driving.set(stage.into());
    }
}

/// §51.22, F122 B. Shares are integral hundredths. Ties retain the same
/// order in which the units were offered stores. Never pool across stacks.
fn hunger_losses(units: &[(&str, u64, u64)]) -> Vec<u64> {
    let shares: Vec<u64> = units.iter().map(|&(_, men, turns)| {
        if turns >= 2 && turns % 2 == 0 { men * turns } else { 0 }
    }).collect();
    let mut losses: Vec<u64> = shares.iter().map(|s| s / 100).collect();
    let extra = (shares.iter().sum::<u64>() + 50) / 100 - losses.iter().sum::<u64>();
    let mut order: Vec<usize> = (0..units.len()).collect();
    order.sort_by_key(|&i| std::cmp::Reverse(shares[i] % 100));
    for i in order.into_iter().take(extra as usize) {
        losses[i] += 1;
    }
    for (lost, &(_, men, _)) in losses.iter_mut().zip(units) {
        *lost = (*lost).min(men);
    }
    losses
}

#[test]
fn f122_rounds_once_then_uses_largest_remainders_in_mess_order() {
    let stack = [("a", 12, 2), ("b", 12, 2), ("c", 12, 2)];
    assert_eq!(hunger_losses(&stack), [1, 0, 0]);
    assert_eq!(hunger_losses(&stack[..2]), [0, 0]);
    assert_eq!(hunger_losses(&stack[2..]), [0]);
    assert_eq!(hunger_losses(&[("a", 9, 2), ("b", 16, 2), ("c", 20, 3)]), [0, 1, 0]);
    assert_eq!(hunger_losses(&[("a", 6, 150), ("b", 26, 6)]), [6, 2]);
}

/// §51.23. The units that go on half rations when a hex is `short` of stores:
/// no more than it takes for the rest to eat in full.
/// Those the player named go first.
fn halved(pieces: &[&Piece], mut short: f64, chosen: &Dict<bool>) -> Vec<String> {
    let mut full: Vec<(&str, f64)> = pieces.iter().map(|p| (p.id.as_str(), p.stores_need() / 2.)).filter(|x| x.1 >= 2.).collect();
    full.sort_by(|a, b| a.1.total_cmp(&b.1));
    let mut out = vec![];
    for id in chosen.keys() {
        if short > 0. && let Some(i) = full.iter().position(|x| x.0 == id) {
            short -= full.remove(i).1;
            out.push(id.clone());
        }
    }
    while short > 0. && !full.is_empty() {
        let i = full.iter().position(|x| x.1 >= short).unwrap_or(full.len() - 1);
        let (id, saved) = full.remove(i);
        out.push(id.to_owned());
        short -= saved;
    }
    out
}
