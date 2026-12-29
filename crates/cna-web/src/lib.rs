//! `cna-game` for the browser. Every scenario's data is compiled in
//! (`cna-embed`), the API is plain JSON over Rust (`api`), and the
//! `wasm-bindgen` `Game` below only passes strings through, so the
//! native tests and the page see byte-identical output.

pub mod api;
pub mod supply;

use wasm_bindgen::prelude::*;

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = console, js_name = error)]
    fn report_panic(message: &str);
}

#[wasm_bindgen(start)]
pub fn init_diagnostics() {
    std::panic::set_hook(Box::new(|info| report_panic(&info.to_string())));
}

/// An `anyhow` error with its full context chain, as JS sees it.
fn js(e: anyhow::Error) -> JsError {
    JsError::new(&format!("{e:#}"))
}

#[wasm_bindgen]
extern "C" {
    /// The page's side of a support call: its dice, log and land board.
    pub type SupplyHost;
    #[wasm_bindgen(method, catch)]
    fn roll(this: &SupplyHost) -> Result<f64, JsValue>;
    #[wasm_bindgen(method, catch)]
    fn pick(this: &SupplyHost, count: f64) -> Result<f64, JsValue>;
    #[wasm_bindgen(method)]
    fn emit(this: &SupplyHost, text: &str);
    #[wasm_bindgen(method)]
    fn effect(this: &SupplyHost, json: &str);
    #[wasm_bindgen(method, catch)]
    fn allowed(this: &SupplyHost, hex: &str, side: &str) -> Result<Option<bool>, JsValue>;
    #[wasm_bindgen(method, catch)]
    fn landable(this: &SupplyHost, piece: &str, hex: &str, dropped: bool) -> Result<bool, JsValue>;
    #[wasm_bindgen(method, catch)]
    fn raider(this: &SupplyHost, piece: &str, cp: f64) -> Result<bool, JsValue>;
    #[wasm_bindgen(method, catch)]
    fn way(this: &SupplyHost, piece: &str, hex: &str) -> Result<f64, JsValue>;
    #[wasm_bindgen(method, catch)]
    fn watched(this: &SupplyHost, piece: &str, hex: &str) -> Result<bool, JsValue>;
    #[wasm_bindgen(method, catch)]
    fn patrols(this: &SupplyHost, side: &str) -> Result<String, JsValue>;
    #[wasm_bindgen(method, catch)]
    fn guard(this: &SupplyHost, hex: &str, side: &str) -> Result<f64, JsValue>;
    #[wasm_bindgen(method, catch)]
    fn seaborne(this: &SupplyHost, piece: &str, hex: &str) -> Result<f64, JsValue>;
    #[wasm_bindgen(method, catch)]
    fn ashore(this: &SupplyHost, piece: &str, hex: &str) -> Result<f64, JsValue>;
}

impl supply::Page for SupplyHost {
    fn roll(&self) -> Result<f64, String> {
        SupplyHost::roll(self).map_err(|e| format!("{e:?}"))
    }
    fn pick(&self, count: f64) -> Result<f64, String> {
        SupplyHost::pick(self, count).map_err(|e| format!("{e:?}"))
    }
    fn emit(&self, text: &str) {
        SupplyHost::emit(self, text);
    }
    fn effect(&self, json: &str) {
        SupplyHost::effect(self, json);
    }
    fn allowed(&self, hex: &str, side: &str) -> Result<Option<bool>, String> {
        SupplyHost::allowed(self, hex, side).map_err(|e| format!("{e:?}"))
    }
    fn landable(&self, piece: &str, hex: &str, drop: bool) -> Result<bool, String> {
        SupplyHost::landable(self, piece, hex, drop).map_err(|e| format!("{e:?}"))
    }
    fn raider(&self, piece: &str, cp: f64) -> Result<bool, String> {
        SupplyHost::raider(self, piece, cp).map_err(|e| format!("{e:?}"))
    }
    fn way(&self, piece: &str, hex: &str) -> Result<f64, String> {
        SupplyHost::way(self, piece, hex).map_err(|e| format!("{e:?}"))
    }
    fn watched(&self, piece: &str, hex: &str) -> Result<bool, String> {
        SupplyHost::watched(self, piece, hex).map_err(|e| format!("{e:?}"))
    }
    fn patrols(&self, side: &str) -> Result<String, String> {
        SupplyHost::patrols(self, side).map_err(|e| format!("{e:?}"))
    }
    fn guard(&self, hex: &str, side: &str) -> Result<f64, String> {
        SupplyHost::guard(self, hex, side).map_err(|e| format!("{e:?}"))
    }
    fn seaborne(&self, piece: &str, hex: &str) -> Result<f64, String> {
        SupplyHost::seaborne(self, piece, hex).map_err(|e| format!("{e:?}"))
    }
    fn ashore(&self, piece: &str, hex: &str) -> Result<f64, String> {
        SupplyHost::ashore(self, piece, hex).map_err(|e| format!("{e:?}"))
    }
}

fn plain(e: String) -> JsError {
    JsError::new(&e)
}

/// One game of a scenario, driven by JSON strings.
#[wasm_bindgen]
pub struct Game(api::Game);

#[wasm_bindgen]
impl Game {
    /// Full turn order for planning. Neither starts a scenario nor advances a save.
    #[wasm_bindgen(js_name = turnSequence)]
    pub fn turn_sequence(logistics: bool, air: bool) -> Result<String, JsError> {
        Ok(serde_json::to_string(&cna_game::sequence::turn(logistics, air))?)
    }

    #[wasm_bindgen(js_name = combinedGame)]
    pub fn combined(slug:&str, seed:u64)->Result<Game,JsError>{
        api::Game::combined(slug,seed).map(Game).map_err(js)
    }
    #[wasm_bindgen(js_name = combinedWithReadings)]
    pub fn combined_with_readings(slug: &str, seed: u64, naval: bool, readings: &str) -> Result<Game, JsError> {
        api::Game::combined_with_readings(slug, seed, naval, readings).map(Game).map_err(js)
    }
    #[wasm_bindgen(js_name = combinedWithOpening)]
    pub fn combined_with_opening(slug: &str, seed: u64, naval: bool, readings: &str) -> Result<Game, JsError> {
        api::Game::combined_with_opening(slug, seed, naval, readings).map(Game).map_err(js)
    }
    #[wasm_bindgen(js_name = combinedCampaign)]
    pub fn combined_campaign(slug: &str, seed: u64, naval: bool, readings: &str) -> Result<Game, JsError> {
        api::Game::combined_campaign(slug, seed, naval, readings).map(Game).map_err(js)
    }
    #[wasm_bindgen(js_name = combinedWithRail)]
    pub fn combined_with_rail(slug: &str, seed: u64, naval: bool) -> Result<Game, JsError> {
        api::Game::combined_with_rail(slug, seed, naval).map(Game).map_err(js)
    }
    #[wasm_bindgen(js_name=airLandable)]
    pub fn air_landable(&self,piece:&str,hex:&str,drop:bool)->Result<bool,JsError>{self.0.air_landable(piece,hex,drop).map_err(js)}
    #[wasm_bindgen(js_name=worksAllowed)]
    pub fn works_allowed(&self,hex:&str,side:&str)->Result<bool,JsError>{self.0.works_allowed(hex,side).map_err(js)}
    #[wasm_bindgen(js_name=raidAllowed)]
    pub fn raid_allowed(&self,id:&str,cp:f64)->bool{self.0.raid_allowed(id,cp)}
    #[wasm_bindgen(js_name=raiderWay)]
    pub fn raider_way(&self,id:&str,h:&str)->Result<f64,JsError>{self.0.raider_way(id,h).map_err(js)}
    #[wasm_bindgen(js_name=raiderWatched)]
    pub fn raider_watched(&self,id:&str,h:&str)->Result<bool,JsError>{self.0.raider_watched(id,h).map_err(js)}
    pub fn patrols(&self,side:&str)->Result<String,JsError>{self.0.patrols(side).map_err(js)}
    #[wasm_bindgen(js_name=raidGuard)]
    pub fn raid_guard(&self,h:&str,side:&str)->Result<i32,JsError>{self.0.raid_guard(h,side).map_err(js)}
    #[wasm_bindgen(js_name=seaLandable)]
    pub fn sea_landable(&self,piece:&str,hex:&str)->Result<f64,JsError>{self.0.sea_landable(piece,hex).map_err(js)}
    #[wasm_bindgen(js_name=commandoLanding)]
    pub fn commando_landing(&self,piece:&str,hex:&str)->Result<f64,JsError>{self.0.commando_landing(piece,hex).map_err(js)}
    #[wasm_bindgen(js_name=barrageUnit)]
    pub fn barrage_unit(&self,side:&str,target:&str)->Result<Option<String>,JsError>{
        self.0.barrage_unit(side,target).map_err(js)
    }
    #[wasm_bindgen(js_name = campaignStatus)]
    pub fn campaign_status(&self) -> Result<String, JsError> {
        self.0.campaign_status().map_err(js)
    }
    #[wasm_bindgen(js_name = campaignCount)]
    pub fn campaign_count(&self) -> Result<usize, JsError> {
        self.0.campaign_count().map_err(js)
    }
    /// The order held back while its loser chooses, `null` if none.
    #[wasm_bindgen(js_name = heldOrder)]
    pub fn held_order(&self) -> Result<String, JsError> {
        self.0.held_order().map_err(js)
    }
    #[wasm_bindgen(js_name = campaignRoll)]
    pub fn campaign_roll(&mut self, max: f64) -> Result<f64, JsError> {
        self.0.campaign_roll(max).map_err(js)
    }
    #[wasm_bindgen(js_name = campaignWindow)]
    pub fn campaign_window(&mut self, start: bool) -> Result<String, JsError> {
        self.0.campaign_window(start).map_err(js)
    }
    #[wasm_bindgen(js_name = campaignRecord)]
    pub fn campaign_record(&mut self, side: &str, order: &str, raid: bool) -> Result<String, JsError> {
        self.0.campaign_record(side, order, raid).map_err(js)
    }
    #[wasm_bindgen(js_name = campaignSave)]
    pub fn campaign_save(&self, modules: &str) -> Result<String, JsError> {
        self.0.campaign_save(modules).map_err(js)
    }
    /// Keep a land board for the supply calls that name its token.
    #[wasm_bindgen(js_name = supplyView)]
    pub fn supply_view(json: String) -> u32 {
        supply::keep(json)
    }
    #[wasm_bindgen(js_name = hasSupplyView)]
    pub fn has_supply_view(token: u32) -> bool {
        supply::kept(token)
    }
    /// A support call on this game's own records.
    pub fn supply(&mut self, name: &str, args: &str, window: &str, view: u32, after: u32, host: &SupplyHost) -> Result<String, JsError> {
        self.0.supply(name, args, window, (view, after), host).map_err(plain)
    }
    #[wasm_bindgen(js_name = supplyRisk)]
    pub fn supply_risk(&mut self, args: &str, window: &str, view: u32, host: &SupplyHost) -> Result<String, JsError> {
        self.0.supply_risk(args, window, view, host).map_err(plain)
    }
    /// A support record of this game, or one of its armies or its wells.
    #[wasm_bindgen(js_name = supplyPart)]
    pub fn supply_part(&self, part: &str) -> Result<String, JsError> {
        self.0.supply_part(part).map_err(js)
    }
    #[wasm_bindgen(js_name = supplyLoad)]
    pub fn supply_load(&mut self, part: &str, json: &str) -> Result<(), JsError> {
        self.0.supply_load(part, json).map_err(js)
    }
    /// A support call on records that belong to the caller.
    #[wasm_bindgen(js_name = supplyOn)]
    pub fn supply_on(records: &str, name: &str, args: &str, window: &str, view: &str, after: &str, host: &SupplyHost) -> Result<String, JsError> {
        supply::detached(records, name, args, window, view, after, host).map_err(plain)
    }
    #[wasm_bindgen(js_name=logSize)]
    pub fn log_size(&self)->usize{self.0.log_size()}
    pub fn fork(&self)->Game {Game(self.0.clone())}
    pub fn ledger(&mut self,raw:&str)->Result<(),JsError>{self.0.ledger(raw).map_err(js)}
    #[wasm_bindgen(js_name = resolveSupport)]
    pub fn resolve_support(&mut self,raw:&str)->Result<String,JsError>{
        self.0.resolve_support(raw).map_err(js)
    }

    /// A new game of `scenario` (a slug from `scenarios()`) with this
    /// RNG seed.
    #[wasm_bindgen(js_name = newGame)]
    pub fn new_game(scenario: &str, seed: u64) -> Result<Game, JsError> {
        api::Game::new(scenario, seed).map(Game).map_err(js)
    }

    /// Fresh Land game with the once-per-stage fuel charge for real supply units.
    #[wasm_bindgen(js_name = landWithSupplyFuel)]
    pub fn land_with_supply_fuel(scenario: &str, seed: u64) -> Result<Game, JsError> {
        api::Game::land_with_supply_fuel(scenario, seed).map(Game).map_err(js)
    }

    /// Land with first-line transport enabled from deployment.
    #[wasm_bindgen(js_name = landWithAttachedTrucks)]
    pub fn land_with_attached_trucks(scenario: &str, seed: u64) -> Result<Game, JsError> {
        api::Game::land_with_attached_trucks(scenario, seed).map(Game).map_err(js)
    }

    /// Land with monthly losses on loose and attached transport (32.57).
    #[wasm_bindgen(js_name = landWithMonthlyTransport)]
    pub fn land_with_monthly_transport(
        scenario: &str, seed: u64, attached_trucks: bool,
    ) -> Result<Game, JsError> {
        api::Game::land_with_monthly_transport(scenario, seed, attached_trucks).map(Game).map_err(js)
    }

    /// The scenarios a new game can start, as `[{slug, name}]` JSON.
    pub fn scenarios() -> Result<String, JsError> {
        let v: Vec<_> = cna_embed::scenarios()
            .map_err(js)?
            .into_iter()
            .map(|(slug, name)| serde_json::json!({ "slug": slug, "name": name }))
            .collect();
        Ok(serde_json::to_string(&v)?)
    }

    /// A game from the JSON `save()` wrote; throws if its scenario is not
    /// embedded or it is of another `vendor/cna` commit.
    pub fn load(json: &str) -> Result<Game, JsError> {
        api::Game::load(json).map(Game).map_err(js)
    }

    /// The state as JSON: the save format.
    pub fn save(&self) -> Result<String, JsError> {
        self.0.save().map_err(js)
    }

    /// The state for drawing, as JSON (see `api::Game::view`).
    pub fn view(&self) -> Result<String, JsError> {
        let v = self.0.view().map_err(js)?;
        Ok(serde_json::to_string(&v)?)
    }

    /// The hexes a pending piece of the side setting up may be placed
    /// on, as a JSON array of hex ids; `[]` for any other piece.
    pub fn placements(&self, piece: &str) -> Result<String, JsError> {
        let v = self.0.placements(piece).map_err(js)?;
        Ok(serde_json::to_string(&v)?)
    }

    /// The hexes a stack of `side`'s (`pieces_json`, a JSON array of
    /// piece ids) can end a move of `purpose` (`move`, `react`,
    /// `retreat-before-assault`, `forced-retreat`) in, as
    /// `{"ok": [Reach]}` or `{"illegal": {...}}` JSON (see
    /// `api::Game::reachable`). Throws only on malformed input.
    pub fn reachable(
        &self,
        side: &str,
        pieces_json: &str,
        purpose: &str,
    ) -> Result<String, JsError> {
        let v = self.0.reachable(side, pieces_json, purpose).map_err(js)?;
        Ok(serde_json::to_string(&v)?)
    }

    /// The supply units that could pay a move's fuel, as a JSON array of
    /// piece ids (see `api::Game::fuel_sources`). Throws only on
    /// malformed input.
    #[wasm_bindgen(js_name = fuelSources)]
    pub fn fuel_sources(&self, side: &str, pieces_json: &str) -> Result<String, JsError> {
        let v = self.0.fuel_sources(side, pieces_json).map_err(js)?;
        Ok(serde_json::to_string(&v)?)
    }

    /// What `side` may answer the sealed step now pending with, as
    /// `{"ok": SealedOptions}` or `{"illegal": {...}}` JSON (see
    /// `api::Game::sealed_options`). Throws only on malformed input.
    #[wasm_bindgen(js_name = sealedOptions)]
    pub fn sealed_options(&self, side: &str) -> Result<String, JsError> {
        let v = self.0.sealed_options(side).map_err(js)?;
        Ok(serde_json::to_string(&v)?)
    }

    /// One order from `side` (`axis` / `cw`) as `Order` JSON; the answer
    /// is `{"ok": [...]}` or `{"illegal": {...}}` JSON. Throws only on
    /// malformed input.
    pub fn apply(&mut self, side: &str, order_json: &str) -> Result<String, JsError> {
        let v = self.0.apply(side, order_json).map_err(js)?;
        Ok(serde_json::to_string(&v)?)
    }

    /// What `apply` would answer `order_json` from `side` with, the game
    /// untouched (see `api::Game::preview`). Throws only on malformed
    /// input.
    pub fn preview(&self, side: &str, order_json: &str) -> Result<String, JsError> {
        let v = self.0.preview(side, order_json).map_err(js)?;
        Ok(serde_json::to_string(&v)?)
    }

    /// The `vendor/cna` commit the embedded data came from.
    #[wasm_bindgen(js_name = rulesCommit)]
    pub fn rules_commit() -> String {
        cna_embed::RULES_COMMIT.to_owned()
    }
}
