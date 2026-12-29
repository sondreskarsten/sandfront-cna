//! Worked examples behind audit/air.md, P1–P8.
use super::*;
use crate::fleet::Extra;
use crate::ledger::Ledger;
use crate::run::{Host, Window};
use serde_json::json;

const H: &str = "C4029";
const HURRICANE: usize = 5;
const CR32: usize = 45;
const BF109E: usize = 65;
const JU88: usize = 77;

#[derive(Default)]
struct Table {
    rolls: Vec<f64>,
    /// The number of every die once the script has ended.
    rest: Option<f64>,
    thrown: usize,
    logs: Vec<String>,
    effects: Vec<Effect>,
}

impl Host for Table {
    fn roll(&mut self) -> Res<f64> {
        self.pick(6.)
    }
    fn pick(&mut self, count: f64) -> Res<f64> {
        self.thrown += 1;
        let n = if self.rolls.is_empty() { self.rest.ok_or("No die left")? } else { self.rolls.remove(0) };
        assert!((1. ..=count).contains(&n), "{n} on a die of {count}");
        Ok(n)
    }
    fn emit(&mut self, text: String) {
        self.logs.push(text);
    }
    fn effect(&mut self, effect: Effect) {
        self.effects.push(effect);
    }
    fn works_allowed(&self, _: &str, _: Side) -> Res<Option<bool>> {
        Ok(Some(true))
    }
    fn air_landable(&self, _: &str, _: &str, _: bool) -> Res<bool> {
        Ok(true)
    }
    fn raid_allowed(&self, _: &str, _: f64) -> Res<bool> {
        Ok(true)
    }
    fn raider_way(&self, _: &str, _: &str) -> Res<f64> {
        Ok(0.)
    }
    fn raider_watched(&self, _: &str, _: &str) -> Res<bool> {
        Ok(false)
    }
    fn patrols(&self, _: Side) -> Res<Vec<(String, String)>> {
        Ok(vec![])
    }
    fn raid_guard(&self, _: &str, _: Side) -> Res<f64> {
        Ok(-1.)
    }
    fn sea_landable(&self, _: &str, _: &str) -> Res<f64> {
        Ok(-1.)
    }
    fn commando_landing(&self, _: &str, _: &str) -> Res<f64> {
        Ok(-1.)
    }
}

struct Scene {
    w: Window,
    v: View,
    ledger: Ledger,
    x: Extra,
    host: Table,
}

impl Scene {
    fn new() -> Scene {
        let w = Window {
            scenario: "operation-crusader".into(), group: 3, phase: "air".into(), side: Some(Side::Axis),
            turn: 57., stage: 3., bare: true, ..Window::default()
        };
        let mut s = Scene {
            w, v: view(json!({})), ledger: Ledger::default(), x: Extra::default(),
            host: Table { rest: Some(3.), ..Table::default() },
        };
        let air = s.run(|r| r.create_air()).unwrap();
        s.x.air = Some(Arc::new(air));
        s.host = Table::default();
        s
    }
    fn run<T>(&mut self, f: impl FnOnce(&mut Run) -> T) -> T {
        let side = self.w.side.unwrap();
        f(&mut Run { w: &self.w, v: &self.v, side, ledger: &mut self.ledger, x: &mut self.x, host: &mut self.host, quiet: false })
    }
    fn air(&mut self) -> &mut Air {
        Arc::make_mut(self.x.air.as_mut().unwrap())
    }
    fn dice(&mut self, rolls: &[f64]) {
        self.host.rolls = rolls.to_vec();
    }
    fn put(&mut self, units: &[(&str, &str)]) {
        self.v = view(units.iter().map(|&(id, class)| (id.to_owned(), json!({
            "id": id, "nation": "cw", "side": "cw", "kind": "combat", "unit_type": class, "toe": 6, "location": {"hex": H},
        }))).collect::<serde_json::Map<_, _>>().into());
    }
}

fn view(pieces: serde_json::Value) -> View {
    View::read(json!({"pieces": pieces, "weather": "normal", "initiative": "axis"})).unwrap()
}

#[test]
fn ramcke_bombing_target_follows_the_battalion_after_reassignment() {
    // Same gun classification in each case. Only the printed battalion has
    // the infantry exception, even if the parent has been lost.
    for (id, parent, class) in [
        ("unit:de:i-kroh-bn", None, "infantry"),
        ("unit:de:v-brc-bn", Some("another-hq"), "infantry"),
        ("unit:de:ramcke-bde-hq", None, "gun"),
        ("other", Some("unit:de:ramcke-bde-hq"), "gun"),
    ] {
        let v = view(json!({(id): {
            "id": id, "parent": parent, "nation": "de", "side": "axis",
            "kind": "combat", "unit_type": "artillery", "toe": 1, "location": {"hex": H}
        }}));
        assert_eq!(target_class(v.piece(id).unwrap()), class, "{id}");
    }
}

fn flight(model: usize, count: f64, mission: &str, side: Side, pilots: &[f64]) -> Sortie {
    let q = Squadron { model: model as f64, ..Squadron::default() };
    let fit = loadout(&q, mission, 1., false).unwrap();
    Sortie {
        id: String::new(), side, q: 0, model, base: String::new(), fit, mission: mission.into(), h: H.into(), count,
        real: count, extra: 0., bare: 0., night: false, cargo: 0., via: None, strafe: None, personnel: None, abort: None,
        lost: vec![], crew: vec![], pilots: pilots.to_vec(), recalled: 0., checked: false, fought: false, survivors: count,
        aim: None, jettison: false, left_with: None, up: None, stay: false,
    }
}

fn ace(f: &Sortie, bonus: f64) -> Ace {
    Ace {
        flight: 0, maneuver: f.maneuver(), tacair: f.fit.tacair + bonus,
        pilot: f.pilots.first().copied().unwrap_or(0.), dead: false, dive: f.plane().dive, armed: true,
    }
}

#[test]
fn p1_crusader_opening_rosters_pilots_and_squadron_sizes() {
    let mut s = Scene::new();
    let air = s.air().clone();
    let stats = |wing: &Wing, keep: &dyn Fn(&Squadron) -> bool| -> Vec<f64> {
        let own: Vec<&Squadron> = wing.squadrons.iter().filter(|q| keep(q)).collect();
        let mut out = vec![own.iter().map(|q| q.qty).sum()];
        out.extend((1..=6).map(|k| own.iter().flat_map(|q| &q.pilots).filter(|&&p| p == f64::from(k)).count() as f64));
        out
    };
    assert_eq!(stats(&air.cw, &|q| !q.base.starts_with('M')), [628., 20., 15., 5., 1., 0., 0.]);
    assert_eq!(stats(&air.cw, &|_| true)[0], 702.);
    assert!(air.cw.waiting.is_empty());
    for (h, n) in [("Abu Seier", 1.), ("Fayid", 1.), ("Kabrit", 9.), ("E1730", 4.)] {
        assert_eq!(air.cw.slots(h), n, "{h}");
    }
    for h in ["Ismailia", "Deversoir", "Ethiopia"] {
        assert!(!air.cw.bases.contains_key(h));
    }
    assert_eq!(stats(&air.axis, &|q| q.nation == "de"), [286., 12., 6., 3., 2., 0., 1.]);
    assert_eq!(stats(&air.axis, &|q| q.nation == "it"), [145., 11., 5., 0., 0., 0., 0.]);
    assert!(!air.axis.squadrons.iter().any(|q| q.model == CR32 as f64));
    for (nation, turn, ready, total) in [("it", 57., 9., 12.), ("de", 57., 12., 16.), ("cw", 62., 12., 16.), ("cw", 63., 18., 24.)] {
        assert_eq!(limits(nation, turn), [ready, total]);
    }
}

#[test]
fn p2_duel_order_of_fire_and_two_dice_limits() {
    let mut s = Scene::new();
    let hurricane = ace(&flight(HURRICANE, 1., "cap", Side::Cw, &[4.]), 0.);
    let bf = ace(&flight(BF109E, 1., "escort", Side::Axis, &[]), 0.);
    assert_eq!([bf.pilot, bf.tacair, bf.maneuver, hurricane.tacair, hurricane.maneuver], [0., 6., 34., 4., 32.]);
    assert_eq!(matchup(&hurricane, &bf), 1.);
    assert_eq!([-13., -12., -5., -1., 1.].map(kill_limit), [0., 11., 11., 13., 15.]);
    let mut pair = [hurricane, bf];
    s.dice(&[6., 1., 4., 1., 1., 3.]);
    s.run(|r| r.shoot(&mut pair, 0, 1, Duel::Single, true)).unwrap();
    assert_eq!(s.host.rolls.len(), 2);
    s.run(|r| r.shoot(&mut pair, 0, 1, Duel::Single, true)).unwrap();
    assert!(pair[0].dead);
    assert!(s.host.rolls.is_empty());
    let cr = ace(&flight(CR32, 1., "escort", Side::Axis, &[]), 0.);
    assert_eq!([cr.tacair, cr.maneuver], [3., 25.]);
}

#[test]
fn three_fighters_may_choose_one_bomber_and_cannot_retarget() {
    for (focus, rolls, kills) in [(false, 12, 3), (true, 4, 1)] {
        let mut s = Scene::new();
        let mut wave = [flight(JU88, 3., "pin", Side::Axis, &[]), flight(HURRICANE, 3., "cap", Side::Cw, &[])];
        s.dice(&[6., 6., 1., 1.].repeat(3));
        s.run(|r| r.fighter_wave(&mut wave, &[0, 1], &[Tactics::default(), Tactics { concentrate: focus, ..Default::default() }])).unwrap();
        assert_eq!((s.host.thrown, wave[0].lost.len()), (rolls, kills));
        assert_eq!(s.host.logs.iter().any(|s| s.contains("3 spare fighters")), focus);
    }
    let mut s = Scene::new();
    let mut wave = [flight(JU88, 3., "pin", Side::Axis, &[]), flight(HURRICANE, 3., "cap", Side::Cw, &[])];
    s.host.rest = Some(6.);
    s.run(|r| r.fighter_wave(&mut wave, &[0, 1], &[Tactics::default(), Tactics { concentrate: true, ..Default::default() }])).unwrap();
    assert_eq!(s.host.thrown, 12, "The same bomber returns fire three times");
}

#[test]
fn p3_fighter_screen_and_bomber_formation() {
    let mut s = Scene::new();
    let mut flights = [
        flight(JU88, 24., "pin", Side::Axis, &[]), flight(BF109E, 18., "escort", Side::Axis, &[]),
        flight(HURRICANE, 21., "cap", Side::Cw, &[]),
    ];
    s.host.rest = Some(6.);
    s.run(|r| r.wave(&mut flights, &[0, 1, 2])).unwrap();
    // Each escort shoots once, 21 Hurricanes shoot, three excess fighters meet three bombers.
    assert_eq!(s.host.thrown, 2 * (18 + 21 + 3 + 3));
    s.host.rest = None;
    for (count, kills) in [(5., 0.), (6., 1.), (17., 1.), (18., 2.), (23., 2.)] {
        let group = flight(JU88, count, "pin", Side::Axis, &[]);
        let attacker = flight(HURRICANE, 1., "cap", Side::Cw, &[2.]);
        assert_eq!(matchup(&ace(&attacker, 0.), &ace(&group, kills)), 3. - kills);
        let limit = kill_limit(kills - 3.);
        let mut battle = [attacker, group];
        s.dice(&[1., limit - 10.]);
        s.run(|r| r.wave(&mut battle, &[0, 1])).unwrap();
        assert_eq!(battle[0].lost, [2.]);
        let mut battle = [flight(HURRICANE, 1., "cap", Side::Cw, &[2.]), flight(JU88, count, "pin", Side::Axis, &[])];
        s.dice(&[1., limit - 9., 6., 6.]);
        s.run(|r| r.wave(&mut battle, &[0, 1])).unwrap();
        assert!(battle[0].lost.is_empty());
    }
}

#[test]
fn p4_only_a_scramble_against_an_enemy_spends_readiness_and_fuel() {
    for raid in [false, true] {
        let mut s = Scene::new();
        let flight = |id: String, mission: &str| crate::fleet::Flight {
            id, mission: mission.into(), count: 1., h: "B5520".into(), ..crate::fleet::Flight::default()
        };
        if raid {
            let cw = &mut s.air().cw;
            let i = cw.squadrons.iter().position(|q| q.fighter() && q.qty > 0.).unwrap();
            cw.squadrons[i].flying = 1.;
            cw.orders.push(flight(cw.squadrons[i].id.clone(), "cap"));
        }
        let axis = &mut s.air().axis;
        let i = axis.squadrons.iter().position(|q| q.model == BF109E as f64).unwrap();
        let before = axis.squadrons[i].clone();
        axis.squadrons[i].flying = 1.;
        axis.orders.push(flight(before.id.clone(), "scramble"));
        s.dice(if raid { &[6.] } else { &[] });
        s.run(|r| r.with_air(|r, air| r.resolve_air(air))).unwrap();
        assert!(s.host.logs.iter().any(|x| x.contains(if raid { "scramble fails" } else { "does not scramble" })));
        let axis = &s.air().axis;
        let (q, flown) = (&axis.squadrons[i], f64::from(u8::from(raid)));
        assert_eq!((axis.sorties, q.fuelled, q.fuel_debt.len(), q.armed), (flown, before.fuelled - flown, raid as usize, before.armed));
        assert_eq!(q.flying, 0.);
    }
}

#[test]
fn a_scramble_goes_where_the_enemy_is_40_31() {
    let mut s = Scene::new();
    let at = |mission: &str, side, base: &str, h: &str| Sortie { base: base.into(), h: h.into(), ..flight(BF109E, 6., mission, side, &[]) };
    let mut flights = [at("scramble", Side::Axis, "B5510", "B5520"), at("cap", Side::Cw, "B5525", "B5515"), at("cap", Side::Cw, "B5525", "B5518")];
    s.run(|r| { r.choose_scrambles(&mut flights, &[0, 1, 2]); Res::Ok(()) }).unwrap();
    assert_eq!(flights[0].h, "B5515");
    flights[0].h = "B5518".into();
    s.run(|r| { r.choose_scrambles(&mut flights, &[0, 1, 2]); Res::Ok(()) }).unwrap();
    assert_eq!(flights[0].h, "B5518");
}

#[test]
fn fighters_without_ammunition_do_not_fire_38_43() {
    let mut s = Scene::new();
    s.host.rest = Some(1.);
    let mut flights = [Sortie { bare: 6., ..flight(BF109E, 6., "cap", Side::Axis, &[]) }, flight(BF109E, 6., "cap", Side::Cw, &[])];
    s.run(|r| r.wave(&mut flights, &[0, 1])).unwrap();
    assert_eq!([flights[0].lost.len(), flights[1].lost.len()], [6, 0]);
}

#[test]
fn fortifications_shift_the_bombs_25_23() {
    for (kind, fort, city, shift) in [("pin", 2., false, -1.), ("pin", 2., true, -2.), ("pin", 1., false, -1.), ("dump", 2., false, -2.),
        ("trucks", 1., false, -1.), ("flak", 0., false, 0.), ("port", 2., true, 0.)]
    {
        assert_eq!(bombing_shift(kind, fort, city), shift, "{kind} {fort} {city}");
    }
}

#[test]
fn a_scramble_flies_round_enemy_fighters_on_its_way_40_33() {
    let (from, to) = ("B5510", "B5520");
    let on = line(from, to);
    assert_eq!(detour(from, to, &[]), 10.);
    assert_eq!(detour(from, to, &[&on[4]]), 11.);
    let ring: Vec<String> = ["B5611", "B5610", "B5509", "B5511", "B5410", "B5411", "B5409", "B5609"].map(String::from).to_vec();
    let ring: Vec<&str> = ring.iter().map(String::as_str).filter(|h| direct(from, h) == 1.).collect();
    assert_eq!(ring.len(), 6);
    assert_eq!(detour(from, to, &ring), f64::INFINITY);
}

#[test]
fn sheet_a_box_flak_fires_8_87() {
    for (port, points) in [("Tunis", 15), ("Gabes", 10), ("Tripoli", 26), ("Tripolitania", 10)] {
        let mut s = Scene::new();
        s.host.rest = Some(1.);
        for armed in [true, false] {
            if !armed {
                s.air().axis.bases[port].aa.set(0.);
            }
            s.host.logs.clear();
            let mut flights = [flight(JU88, 12., "pin", Side::Cw, &[])];
            s.run(|r| r.with_air(|r, air| r.reaction_flak(air, &mut flights, &[0], port, Side::Cw, false))).unwrap();
            assert_eq!(s.host.logs.iter().any(|x| x.starts_with(&format!("{port} · {points} AA vs"))), armed);
        }
    }
}

#[test]
fn the_san_giorgio_fires_at_planes_until_it_is_removed_30_17() {
    for (afloat, troops, lines) in [(true, false, 1), (true, true, 1), (false, true, 0)] {
        let mut s = Scene::new();
        let mut here = json!({});
        if afloat {
            here["wreck"] = json!({"id": "wreck", "nation": "it", "side": "axis", "kind": "blockship", "location": {"hex": H}});
        }
        if troops {
            here["x"] = json!({"id": "x", "nation": "it", "side": "axis", "kind": "combat", "unit_type": "Infantry", "toe": 1, "location": {"hex": H}});
        }
        s.v = view(here);
        s.host.rest = Some(3.);
        let mut flights = [flight(JU88, 12., "pin", Side::Cw, &[])];
        s.run(|r| r.with_air(|r, air| r.reaction_flak(air, &mut flights, &[0], H, Side::Cw, false))).unwrap();
        assert_eq!(s.host.logs.iter().filter(|x| x.contains("6 AA vs")).count(), lines);
    }
}

#[test]
fn peterhead_divided_flak_uses_the_selected_guns_once() {
    let mut s = Scene::new();
    s.w.side = Some(Side::Cw);
    s.v = view(json!({"aa": {
        "id": "aa", "nation": "cw", "side": "cw", "kind": "combat", "unit_type": "Light AA", "toe": 6, "location": {"hex": H},
        "weapons": [{"weapon": "Light AA (Bofors 40mm)", "points": 6}],
    }}));
    s.host.rest = Some(1.);
    for (reserve, killed) in [(1, 1), (2, 0), (0, 1)] {
        s.run(|r| r.act_air("aa.plan")).unwrap();
        s.run(|r| r.act_air("aa.site.C4029")).unwrap();
        assert!(s.run(|r| r.act_air("aa.split.7")).is_err());
        s.run(|r| r.act_air(&format!("aa.split.{reserve}"))).unwrap();
        s.host.logs.clear();
        let mut flights = [flight(BF109E, 12., "escort", Side::Axis, &[]), flight(JU88, 22., "pin", Side::Axis, &[])];
        s.dice(&[4., 6., 1., 1.]);
        s.run(|r| r.with_air(|r, air| r.reaction_flak(air, &mut flights, &[0, 1], H, Side::Axis, false))).unwrap();
        let lines: Vec<_> = s.host.logs.iter().filter(|x| x.contains(" AA vs ")).collect();
        assert_eq!(lines.len(), if reserve > 0 { 2 } else { 1 });
        assert!(lines[0].contains(&format!("{} AA vs Axis pin", 6 - reserve)));
        if reserve > 0 { assert!(lines[1].contains(&format!("{reserve} AA vs Axis fighter"))); }
        assert_eq!(flights[1].lost.len(), killed);
    }
    // Ordering and dividing are independent decisions. Even at the two
    // extremes, assigning zero guns must not generate an extra attack.
    for id in ["aa.plan", "aa.site.C4029", "aa.order.fighter"] {
        s.run(|r| r.act_air(id)).unwrap();
    }
    for reserve in [1, 0, 6] {
        let split = format!("aa.split.{reserve}");
        for id in ["aa.plan", "aa.site.C4029", split.as_str()] {
            s.run(|r| r.act_air(id)).unwrap();
        }
        let mut flights = [flight(JU88, 22., "pin", Side::Axis, &[]), flight(BF109E, 12., "escort", Side::Axis, &[])];
        s.host.logs.clear();
        s.dice(&[]);
        s.run(|r| r.with_air(|r, air| r.reaction_flak(air, &mut flights, &[0, 1], H, Side::Axis, false))).unwrap();
        let lines: Vec<_> = s.host.logs.iter().filter(|x| x.contains(" AA vs ")).collect();
        assert_eq!(lines.len(), if reserve == 1 { 2 } else { 1 });
        if reserve > 0 { assert!(lines[0].contains(&format!("{reserve} AA vs Axis fighter"))); }
        if reserve < 6 { assert!(lines.last().unwrap().contains(&format!("{} AA vs Axis pin", 6 - reserve))); }
    }
    for id in ["aa.plan", "aa.site.C4029", "aa.full"] {
        s.run(|r| r.act_air(id)).unwrap();
    }
    assert!(s.air().cw.fighter_reserve.is_none());
}

#[test]
fn p5_six_bofors_points_across_two_mission_groups() {
    let mut s = Scene::new();
    s.v = view(json!({"aa": {
        "id": "aa", "nation": "cw", "side": "cw", "kind": "combat", "unit_type": "Light AA", "toe": 6, "location": {"hex": H},
        "weapons": [{"weapon": "Light AA (Bofors 40mm)", "points": 6}],
    }}));
    assert_eq!(anti_air(&s.v.pieces["aa"], false), 6.);
    s.host.rest = Some(3.);
    let mut flights = [flight(BF109E, 12., "escort", Side::Axis, &[]), flight(JU88, 22., "pin", Side::Axis, &[])];
    s.run(|r| r.with_air(|r, air| r.reaction_flak(air, &mut flights, &[0, 1], H, Side::Axis, false))).unwrap();
    assert_eq!(s.host.logs.iter().filter(|x| x.contains("6 AA")).count(), 2);
    for (rolls, aborted) in [([4., 6., 1., 1.], 0.), ([4., 6., 4., 6.], 1.)] {
        s.dice(&rolls);
        let hit = s.run(|r| r.flak(6., 22., false, false)).unwrap();
        assert_eq!([hit.destroyed, hit.aborted], [1., aborted]);
    }
}

#[test]
fn p6_twenty_or_twenty_one_bombers_and_what_they_pin() {
    let mut s = Scene::new();
    for n in [20., 21.] {
        let load = flight(JU88, n, "pin", Side::Axis, &[]).fit.bombload;
        assert_eq!(load, 33.);
        s.dice(&[1., 5.]);
        assert_eq!(s.run(|r| r.bombard(n * load, "pin", 0., false)).unwrap(), 4.);
    }
    s.put(&[("x", "Tank"), ("y", "Artillery"), ("z", "Infantry")]);
    s.dice(&[1., 5.]);
    let flights = [flight(JU88, 21., "pin", Side::Axis, &[])];
    s.run(|r| r.with_air(|r, air| r.strike(air, &flights, Side::Axis, H, false, &mut HashSet::new()))).unwrap();
    assert_eq!(s.host.effects.iter().map(|e| (e.kind, e.piece.as_str())).collect::<Vec<_>>(), [("bombed", ""), ("pin", "x"), ("pin", "z")]);
    assert!(s.host.logs[0].contains("693 bomb points"));
    for (aim, pinned) in [("infantry", vec!["z"]), ("armor", vec!["x", "z"]), ("gun", vec!["y"])] {
        s.host.effects.clear();
        s.dice(&[1., 5.]);
        let raid = [Sortie { aim: Some(aim.into()), ..flight(JU88, 21., "pin", Side::Axis, &[]) }];
        s.run(|r| r.with_air(|r, air| r.strike(air, &raid, Side::Axis, H, false, &mut HashSet::new()))).unwrap();
        assert_eq!(s.host.effects.iter().filter(|e| e.kind == "pin").map(|e| e.piece.as_str()).collect::<Vec<_>>()[..pinned.len()], pinned, "{aim}");
    }
}

#[test]
fn strafing_kills_in_one_battalion_or_in_one_for_each_flight_40_61() {
    let mut s = Scene::new();
    s.put(&[("a", "Infantry"), ("b", "Infantry")]);
    for (aim, hit) in [(None, vec!["a"]), (Some("spread"), vec!["a", "b"])] {
        s.host.effects.clear();
        s.dice(&[1., 1., 1., 1.]);
        let raid = || Sortie { aim: aim.map(str::to_owned), ..flight(BF109E, 12., "strafe-infantry", Side::Axis, &[]) };
        s.run(|r| r.with_air(|r, air| r.strike(air, &[raid(), raid()], Side::Axis, H, false, &mut HashSet::new()))).unwrap();
        assert_eq!(s.host.effects.iter().filter(|e| e.kind == "loss").map(|e| e.piece.as_str()).collect::<Vec<_>>(), hit);
    }
}

#[test]
fn patrols_that_all_avoid_combat_cancel_the_missions_45_14() {
    let mut s = Scene::new();
    let shy = |side| Sortie { abort: Some(("contact".into(), 12.)), ..flight(BF109E, 12., "escort", side, &[]) };
    let mut flights = [shy(Side::Axis), shy(Side::Cw), flight(JU88, 12., "pin", Side::Axis, &[])];
    assert!(s.run(|r| r.part(&mut flights, &[0, 1, 2], H)));
    assert!(flights.iter().all(|f| f.remaining() == 0. && f.survivors == 0. && f.lost.is_empty()));
    for other in ["cap", "escort"] {
        let mut flights = [shy(Side::Axis), flight(HURRICANE, 12., other, Side::Cw, &[]), flight(JU88, 12., "pin", Side::Axis, &[])];
        assert!(!s.run(|r| r.part(&mut flights, &[0, 1, 2], H)), "{other}");
    }
    let mut flights = [shy(Side::Cw), flight(JU88, 12., "pin", Side::Axis, &[])];
    assert!(!s.run(|r| r.part(&mut flights, &[0, 1], H)));
}

#[test]
fn a_formation_is_made_of_the_bombers_of_one_mission_45_36() {
    let mut s = Scene::new();
    let limit = |bonus| kill_limit(-matchup(&ace(&flight(HURRICANE, 1., "cap", Side::Cw, &[]), 0.), &ace(&flight(JU88, 5., "pin", Side::Axis, &[]), bonus)));
    let need = limit(1.);
    assert!(need > limit(0.));
    for (missions, down) in [(["pin", "pin"], 1), (["pin", "dump"], 0)] {
        let mut flights = [flight(HURRICANE, 1., "cap", Side::Cw, &[]), flight(JU88, 5., missions[0], Side::Axis, &[]), flight(JU88, 5., missions[1], Side::Axis, &[])];
        s.host.rest = Some(6.);
        s.dice(&[(need / 10.).floor(), need % 10.]);
        s.run(|r| r.wave(&mut flights, &[0, 1, 2])).unwrap();
        assert_eq!(flights[0].lost.len(), down, "{missions:?}");
    }
}

#[test]
fn a_fighter_bomber_drops_its_bombs_when_fighters_attack_45_7() {
    let mut s = Scene::new();
    let model = charts().planes.iter().position(|p| p.fighter && p.fits.iter().any(|f| f.bombload != 0.) && p.fits.iter().any(|f| f.fights && f.bombload == 0.)).unwrap();
    let mut flights = [Sortie { jettison: true, ..flight(model, 6., "pin", Side::Cw, &[]) }, flight(BF109E, 6., "cap", Side::Axis, &[])];
    s.run(|r| r.jettison(&mut flights, &[0]));
    assert_eq!(flights[0].mission, "pin");
    s.run(|r| r.jettison(&mut flights, &[0, 1]));
    assert_eq!(flights[0].mission, "escort");
    assert_eq!(flights[0].fit.bombload, 0.);
    assert_eq!(flights[0].left_with.as_ref().unwrap().1, "pin");
}

#[test]
fn p7_reconnaissance_uses_one_die_and_prefers_tanks() {
    let mut s = Scene::new();
    s.put(&[("i", "Infantry"), ("t", "Tank")]);
    s.dice(&[1.]);
    let mut scout = flight(BF109E, 8., "escort", Side::Axis, &[]);
    scout.mission = "recon".into();
    s.run(|r| r.with_air(|r, air| r.strike(air, &[scout], Side::Axis, H, false, &mut HashSet::new()))).unwrap();
    assert!(s.host.rolls.is_empty());
    assert!(s.host.logs[0].contains("Tank 6") && !s.host.logs[0].contains("Infantry"));
}

#[test]
fn p8_recovery_and_the_german_refit() {
    let mut s = Scene::new();
    let i = s.air().axis.squadrons.iter().position(|q| q.model == BF109E as f64).unwrap();
    s.dice(&[1., 2., 3., 1.]);
    s.run(|r| r.with_air(|r, air| (0..3).try_for_each(|_| r.recover(&mut air.axis, i, 2., false)))).unwrap();
    let axis = &mut s.air().axis;
    assert_eq!(axis.queue.iter().map(|x| (x.plane, x.pilot, x.due)).collect::<Vec<_>>(), [(true, 2., 174.), (false, 2., 174.)]);
    let mut q = axis.squadrons[i].clone();
    q.base = "Crete".into();
    (q.ready, q.qty, q.armed, q.fuelled) = (0., 12., 12., 12.);
    axis.squadrons = vec![q];
    (s.w.turn, s.w.stage) = (58., 1.);
    s.run(|r| r.with_air(|r, air| r.refit(air, Side::Axis, false))).unwrap();
    assert_eq!(s.air().axis.squadrons[0].ready, 10.);
}

/// §§33.0 and 38.32: planes on strategic missions come home in stage VIII.
#[test]
fn p8_strategic_planes_stay_out_until_the_strategic_air_recovery() {
    let base = |away: f64| {
        let mut s = Scene::new();
        s.w.phase = "maintenance".into();
        let air = s.air();
        air.axis.squadrons.retain(|q| q.model == BF109E as f64);
        air.axis.squadrons.truncate(1);
        air.axis.add_base(H, 6., false, 4.);
        let q = &mut air.axis.squadrons[0];
        q.base = H.into();
        (q.qty, q.ready, q.fuelled, q.armed) = (12., 12. - away, 12., 12.);
        q.pilots.clear();
        q.stay_out(away);
        validate::validate_air(air).unwrap();
        s
    };
    let mut s = base(8.);
    assert_eq!(s.run(|r| r.with_air(|r, air| Ok(r.raid_targets(air, Side::Axis, H, true).models[0].count))).unwrap(), 4.);
    s.run(|r| r.on(Side::Axis, |r| r.with_air(|r, air| r.begin_air(air)))).unwrap();
    assert_eq!((s.air().axis.squadrons[0].qty, s.air().axis.squadrons[0].aloft()), (12., 0.));
    // The four on the ground take the hits and leave nobody ready (38.31).
    let mut s = base(8.);
    s.run(|r| r.with_air(|r, air| (0..4).try_for_each(|_| r.casualty(&mut air.axis, 0, 0., true, true)))).unwrap();
    let q = &s.air().axis.squadrons[0];
    assert_eq!((q.qty, q.ready, q.fuelled, q.armed, q.grounded()), (8., 0., 0., 0., false));
    // A detachment that escapes takes none of the planes in the air with it.
    let mut s = base(8.);
    let fit = &s.air().axis.squadrons[0].fuel()[0];
    let to = Run::relocate(&mut s.air().axis, 0, "Crete", 2., &[], fit);
    let axis = &s.air().axis;
    assert_eq!((axis.squadrons[to].aloft(), axis.squadrons[0].aloft(), axis.squadrons[0].qty), (0., 8., 10.));
    // Only the four in the hex are lost with it; the eight crash or find another field.
    let mut s = base(8.);
    s.put(&[("tank", "tank")]);
    s.run(|r| r.with_air(|r, air| { r.occupy(air, Side::Axis, H); Ok(()) })).unwrap();
    let air = s.air();
    assert_eq!((air.axis.squadrons[0].qty, air.axis.squadrons[0].aloft(), air.axis.losses), (8., 8., 4.));
    assert_eq!(air.cw.squadrons.last().unwrap().qty, 4.);
    validate::validate_air(air).unwrap();
    air.axis.bases.retain(|h, _| h == H);
    s.dice(&[1., 1., 1., 1., 6., 6., 6., 6.]);
    s.run(|r| r.on(Side::Axis, |r| r.with_air(|r, air| r.begin_air(air)))).unwrap();
    let axis = &s.air().axis;
    assert_eq!((axis.squadrons[0].qty, axis.queue.len(), axis.losses), (0., 4, 8.));
}

/// §§35.17, 35.27, 36.15 and 38.33.
#[test]
fn p9_captured_planes_need_a_ground_crew_and_wait_a_game_turn() {
    let mut s = Scene::new();
    s.put(&[("tank", "tank")]);
    let air = s.air();
    air.axis.add_base(H, 6., false, 4.);
    let i = air.axis.squadrons.iter().position(|q| q.model == BF109E as f64).unwrap();
    air.axis.squadrons[i].base = H.into();
    air.axis.squadrons[i].ready = 0.;
    let planes = air.axis.squadrons[i].qty;
    s.run(|r| r.with_air(|r, air| { r.occupy(air, Side::Axis, H); Ok(()) })).unwrap();
    let air = s.air();
    assert_eq!(air.axis.squadrons[i].qty, 0.);
    assert_eq!(air.axis.bases[H].capacity, 0.);
    assert_eq!((air.cw.bases[H].maximum, air.cw.bases[H].capacity), (6., 4.));
    let prize = air.cw.squadrons.last().unwrap().clone();
    assert_eq!((prize.nation.as_str(), prize.make.text(), prize.qty, prize.prize.num()), ("cw", "de", planes, 58.));
    validate::validate_air(air).unwrap();
    s.w.stage = 1.;
    s.w.turn = 58.;
    s.w.bare = false;
    let kinds = [("ammo", 500.), ("fuel", 5000.), ("stores", 500.), ("water", 500.)];
    let cargo = kinds.iter().map(|&(k, n)| (k.to_owned(), n)).collect();
    s.run(|r| r.on(Side::Cw, |r| r.deposit(H, &cargo, &Default::default()))).unwrap();
    s.air().cw.squadrons.retain(|q| q.id == prize.id);
    s.run(|r| r.with_air(|r, air| r.refit(air, Side::Cw, false))).unwrap();
    assert_eq!((s.host.thrown, s.air().cw.squadrons[0].ready), (0, 0.));
    let crew = Squadron {
        id: "C999".into(), nation: "cw".into(), model: HURRICANE as f64, base: H.into(), qty: 12., ready: 12., fuelled: 12.,
        armed: 12., ..Squadron::default()
    };
    s.air().cw.squadrons.push(crew);
    s.dice(&[1.]);
    s.run(|r| r.with_air(|r, air| r.refit(air, Side::Cw, false))).unwrap();
    assert_eq!(s.air().cw.squadrons[0].ready, (planes * 0.7).ceil());
}

/// §§35.27 and 36.15: the captor may destroy the planes and the field.
#[test]
fn p9_a_captor_may_destroy_the_planes_and_the_field() {
    let mut s = Scene::new();
    s.put(&[("tank", "tank")]);
    s.w.phase = "works".into();
    let air = s.air();
    air.axis.add_base(H, 6., false, 4.);
    let i = air.axis.squadrons.iter().position(|q| q.model == BF109E as f64).unwrap();
    air.axis.squadrons[i].base = H.into();
    s.run(|r| r.with_air(|r, air| { r.occupy(air, Side::Axis, H); Ok(()) })).unwrap();
    let prize = s.air().cw.squadrons.last().unwrap().id.clone();
    let mut act = |id: String| {
        s.run(|r| r.on(Side::Cw, |r| r.with_air(|r, air| {
            let list = r.project_orders(air)?;
            let Some(o) = list.into_iter().find(|o| o.id == id) else { return Ok(false) };
            o.run.unwrap()(r, air)?;
            Ok(true)
        }))).unwrap()
    };
    assert!(!act(format!("airworks.raze.{H}")));
    assert!(act(format!("airworks.burn.{prize}")));
    assert!(!act(format!("airworks.burn.{prize}")));
    assert!(act(format!("airworks.raze.{H}")));
    assert!(!act(format!("airworks.raze.{H}")));
    let air = s.air();
    assert_eq!((air.cw.squadrons.last().unwrap().qty, air.cw.bases[H].capacity), (0., 0.));
    validate::validate_air(air).unwrap();
}

/// §37.31 and §39.11 as corrected in 1979.
#[test]
fn p10_fields_in_major_cities_ignore_enemies_next_to_them() {
    let mut s = Scene::new();
    s.put(&[("tank", "tank")]);
    let near = map().ids.iter().find(|h| direct(h, H) == 1. && battlefield(h)).unwrap();
    assert!(s.run(|r| r.threat(Side::Axis, near)));
    let city = map().ids.iter().find(|h| battlefield(h) && map().raw(h).is_some_and(|c| c.terrain == "major-city")).unwrap().to_string();
    let next = map().ids.iter().find(|h| battlefield(h) && direct(h, &city) == 1.).unwrap();
    s.v = view(json!({"tank": {"id": "tank", "nation": "cw", "side": "cw", "kind": "combat", "unit_type": "tank", "toe": 6, "location": {"hex": next}}}));
    assert!(!s.run(|r| r.threat(Side::Axis, &city)));
}

/// §27.84: three stages of supply for the SAS brought by air or sea.
#[test]
fn p11_the_sas_brought_by_air_or_sea_is_in_supply_for_three_stages() {
    let mut s = Scene::new();
    s.w.side = Some(Side::Cw);
    let mut p = json!({"id": "unit:cw:sas", "nation": "cw", "side": "cw", "kind": "combat", "unit_type": "infantry", "toe": 6, "location": {"hex": H}});
    let board = |p: &serde_json::Value, way: &str, trip: serde_json::Value| View::read(json!({
        "pieces": {"unit:cw:sas": p}, "weather": "normal", "initiative": "axis", way: {"unit:cw:sas": trip},
    })).unwrap();
    let fed = |s: &mut Scene, turn: f64, stage: f64| {
        (s.w.turn, s.w.stage) = (turn, stage);
        s.run(|r| r.v.pieces.values().any(|p| r.carried(p)))
    };
    for (way, trip) in [("campaign_flights", json!([57, 2, true])), ("campaign_sailings", json!([57, 2]))] {
        s.v = board(&p, way, trip);
        assert_eq!([(57., 2.), (57., 3.), (58., 1.), (58., 2.)].map(|(t, n)| fed(&mut s, t, n)), [true, true, true, false]);
    }
    p["id"] = json!("unit:cw:a");
    s.v = View::read(json!({"pieces": {"unit:cw:a": p}, "weather": "normal", "initiative": "axis", "campaign_landings": {"unit:cw:a": [57, 2]}})).unwrap();
    assert!(fed(&mut s, 58., 1.) && !fed(&mut s, 58., 2.));
    p["id"] = json!("unit:cw:other");
    s.v = board(&p, "campaign_flights", json!([57, 2, true]));
    assert!(!fed(&mut s, 57., 2.));
}

/// §§38.43–38.45 and 50.2: the bombs of a plane are used up in every
/// flight, the TacAir only by planes that fired.
#[test]
fn a_fighter_that_met_nobody_comes_home_armed_38_43_50_2() {
    let spent = |model: usize, bombs: f64, fired: bool| {
        let mut s = Scene::new();
        s.w.turn = 58.;
        s.w.bare = false;
        let cargo = [("ammo", 500.), ("fuel", 5000.), ("stores", 500.), ("water", 500.)];
        let cargo = cargo.iter().map(|&(k, n)| (k.to_owned(), n)).collect();
        s.run(|r| r.on(Side::Cw, |r| r.deposit(H, &cargo, &Default::default()))).unwrap();
        let crew = Squadron {
            id: "C999".into(), nation: "cw".into(), model: model as f64, base: H.into(), qty: 12., ready: 12., fuelled: 12.,
            armed: 12., ..Squadron::default()
        };
        s.air().cw.add_base(H, 6., false, 6.);
        s.air().cw.squadrons = vec![crew];
        let q = &mut s.air().cw.squadrons[0];
        let fit = q.fuel().iter().find(|f| (f.bombload != 0.) == (bombs != 0.)).unwrap();
        Run::expend(q, fit, 6., 0., bombs != 0., fired);
        assert_eq!(q.armed, if fired || bombs != 0. { 6. } else { 12. });
        s.host.rest = Some(1.);
        let ammo = |s: &mut Scene| s.run(|r| r.field_stock(Side::Cw, H, Kind::Ammo));
        let before = ammo(&mut s);
        s.run(|r| r.with_air(|r, air| r.refit(air, Side::Cw, false))).unwrap();
        assert_eq!(s.air().cw.squadrons[0].armed, 12.);
        before - ammo(&mut s)
    };
    assert_eq!(spent(HURRICANE, 0., false), 0.);
    assert_eq!(spent(HURRICANE, 0., true), 1.);
    let bomber = charts().planes.iter().position(|p| !p.fighter && p.name.contains("Blenheim")).unwrap();
    assert_eq!(spent(bomber, 1., false), 6.);
    assert_eq!(spent(bomber, 1., true), 7.);
}

fn engineer_at(h: &str, weather: serde_json::Value) -> View {
    View::read(json!({"weather": weather, "initiative": "axis", "pieces": {"b": {
        "id": "b", "name": "b", "nation": "de", "side": "axis", "kind": "combat", "unit_type": "engineer", "equivalent": "battalion",
        "toe": 6, "cpa": 25, "infantry_work": true, "engineer": true, "location": {"hex": h},
    }}})).unwrap()
}

/// §§24.21, 29.32, 29.42 and 29.54.
#[test]
fn no_dump_or_pipeline_is_built_in_a_storm_and_heat_takes_ten_water() {
    use crate::ledger::Stock;
    const SITE: &str = "C4806";
    let build = |weather: serde_json::Value| -> Vec<(&str, f64)> {
        let mut out = vec![];
        for kind in ["depot", "pipe-"] {
            let mut s = Scene::new();
            s.w.phase = "logistics".into();
            s.v = engineer_at(SITE, weather.clone());
            let a = s.ledger.army_mut(Side::Axis);
            a.units.insert("b".into(), Default::default());
            a.stock(SITE, &Stock { stores: 500., water: 500., ..Stock::default() });
            a.pipe.insert("C4807".into(), true);
            a.loose.set([(SITE.to_string(), true)].into_iter().collect());
            let Some(offer) = s.run(|r| r.commands(true)).into_iter().find(|o| o.id.starts_with(kind)) else { continue };
            s.run(|r| (offer.run)(r)).unwrap();
            out.push((kind, 500. - s.ledger.axis.dumps[SITE].water));
        }
        out
    };
    assert_eq!(build(json!("normal")), [("depot", 0.), ("pipe-", 0.)]);
    assert_eq!(build(json!("hot")), [("depot", 0.), ("pipe-", 10.)]);
    for storm in ["sandstorm", "rainstorm"] {
        assert!(build(json!({storm: {"sheets": ["C"]}})).is_empty(), "{storm}");
    }
}

/// §§21.37 and 29.45: (breakdown, CP in the storm, CP) of each drive, and
/// whether a new phase begins with it.
#[test]
fn the_storm_share_of_trucks_counts_the_phase() {
    let shift = |drives: &[(f64, f64, f64, bool)]| {
        let column = |sandy: bool| {
            let mut s = Scene::new();
            let truck = crate::ledger::Truck { id: "t".into(), hex: "C4029".into(), class: "medium".into(), count: 100., ..Default::default() };
            s.ledger.army_mut(Side::Axis).trucks.push(truck);
            let mut halves = ["A", "B"].into_iter();
            s.v.clock.phase = "movement-combat".into();
            for &(bp, storm, cp, fresh) in drives {
                if fresh {
                    s.v.clock.half = halves.next().unwrap().into();
                }
                s.dice(&[1., 1.]);
                s.run(|r| r.breakdown("t", bp, if sandy { storm } else { 0. }, cp)).unwrap();
            }
            s.ledger.axis.trucks[0].column
        };
        column(true) - column(false)
    };
    assert_eq!(shift(&[(20., 5., 10., true)]), 1.);
    assert_eq!(shift(&[(20., 4., 12., true)]), 0.);
    assert_eq!(shift(&[(3., 0., 5., true), (17., 5., 5., false)]), 1.);
    assert_eq!(shift(&[(3., 0., 10., true), (17., 4., 4., true)]), 1.);
    assert_eq!(shift(&[(3., 10., 10., true), (17., 0., 4., true)]), 0.);
}

#[test]
fn fighters_choose_whom_to_double_and_whom_to_fire_at_45_23() {
    let plain = |maneuver: f64| Ace { flight: 0, maneuver, tacair: 4., pilot: 0., dead: false, dive: false, armed: true };
    // Four attackers, 0 to 3, against a good (4) and a poor (5) fighter.
    let aces = [plain(30.), plain(34.), plain(30.), plain(26.), plain(34.), plain(25.)];
    let pairs = |double: &str, reply: &str| {
        let (a, b, to) = match_fighters(&aces, &[0, 1, 2, 3], &[5, 4], double, reply);
        a.iter().zip(&to).map(|(&x, &j)| (x, b[j])).collect::<Vec<_>>()
    };
    assert_eq!(pairs("", ""), [(0, 5), (1, 4), (2, 5), (3, 4)]);
    assert_eq!(pairs("strong-one", "").iter().filter(|x| x.1 == 4).count(), 3);
    assert_eq!(pairs("weak-one", "").iter().filter(|x| x.1 == 5).count(), 3);
    // The defender fires at the attacker that comes first.
    assert_eq!(pairs("", "weak").iter().find(|x| x.1 == 4).unwrap().0, 3);
    assert_eq!(pairs("", "strong").iter().find(|x| x.1 == 4).unwrap().0, 1);
}

#[test]
fn a_patrol_meets_the_raid_its_owner_names_40_26() {
    for (prey, met) in [(None, "B5519"), (Some("B5521"), "B5521")] {
        let mut s = Scene::new();
        let at = |mission: &str, side, h: &str| Sortie { h: h.into(), ..flight(if mission == "cap" { BF109E } else { JU88 }, 6., mission, side, &[]) };
        let mut flights = [at("cap", Side::Axis, "B5520"), at("pin", Side::Cw, "B5519"), at("pin", Side::Cw, "B5521")];
        let mut tactics = [Tactics::default(), Tactics::default()];
        if let Some(to) = prey {
            tactics[0].prey.insert("B5520".into(), to.into());
        }
        s.run(|r| r.meet_near(&mut flights, &[0, 1, 2], &tactics));
        assert_eq!(flights[0].h, met);
    }
}

#[test]
fn a_recall_waits_until_the_enemy_fighters_are_more_45_16() {
    for (foes, recalled) in [(6., 0.), (13., 12.)] {
        let mut s = Scene::new();
        let mut flights = [Sortie { abort: Some(("outnumbered".into(), 12.)), ..flight(BF109E, 12., "escort", Side::Axis, &[]) },
            flight(HURRICANE, foes, "cap", Side::Cw, &[])];
        s.run(|r| { r.withdraw(&mut flights, &[0, 1]); Res::Ok(()) }).unwrap();
        assert_eq!(flights[0].recalled, recalled);
    }
}

#[test]
fn guns_fire_at_the_groups_their_owner_names_46_27() {
    let fired = |order: Option<&str>| {
        let mut s = Scene::new();
        s.w.side = Some(Side::Cw);
        s.v = view(json!({"aa": {
            "id": "aa", "nation": "cw", "side": "cw", "kind": "combat", "unit_type": "Light AA", "toe": 6, "location": {"hex": H},
            "weapons": [{"weapon": "Light AA (Bofors 40mm)", "points": 6}],
        }}));
        s.host.rest = Some(3.);
        if let Some(order) = order {
            for id in ["aa.plan", "aa.site.C4029", order] {
                s.run(|r| r.act_air(id)).unwrap();
            }
        }
        s.host.logs.clear();
        let mut flights = [flight(BF109E, 12., "escort", Side::Axis, &[]), flight(JU88, 22., "pin", Side::Axis, &[])];
        s.run(|r| r.with_air(|r, air| r.reaction_flak(air, &mut flights, &[0, 1], H, Side::Axis, false))).unwrap();
        s.host.logs.iter().filter_map(|x| x.split("AA vs Axis ").nth(1)?.split(' ').next().map(str::to_owned)).collect::<Vec<_>>()
    };
    assert_eq!(fired(None), ["fighter", "pin"]);
    assert_eq!(fired(Some("aa.order.bomber")), ["pin", "fighter"]);
    assert_eq!(fired(Some("aa.order.only-bomber")), ["pin"]);
    assert_eq!(fired(Some("aa.order.only-low")), [""; 0]);
}

#[test]
fn divided_orders_pay_only_for_guns_that_fire() {
    for (ammo, first, shots, left) in [
        (24., false, vec![4, 2], 12.), (12., false, vec![4, 2], 0.),
        (6., false, vec![3], 0.), (6., true, vec![2, 1], 0.),
        (1., true, vec![], 1.),
    ] {
        let mut s = Scene::new();
        s.w.side = Some(Side::Cw);
        s.w.bare = false;
        s.v = view(json!({"aa": {
            "id": "aa", "nation": "cw", "side": "cw", "kind": "combat", "unit_type": "Light AA", "toe": 6, "location": {"hex": H},
            "weapons": [{"weapon": "Light AA (Bofors 40mm)", "points": 6}],
        }}));
        let cargo = [("ammo".to_owned(), ammo)].into_iter().collect();
        s.run(|r| r.deposit(H, &cargo, &Default::default())).unwrap();
        s.host.rest = Some(1.);
        for choice in ["aa.split.2", "aa.order.fighter"].into_iter().take(if first { 2 } else { 1 }) {
            for id in ["aa.plan", "aa.site.C4029", choice] {
                s.run(|r| r.act_air(id)).unwrap();
            }
        }
        let mut flights = [flight(BF109E, 12., "escort", Side::Axis, &[]), flight(JU88, 12., "pin", Side::Axis, &[])];
        s.run(|r| r.with_air(|r, air| r.reaction_flak(air, &mut flights, &[0, 1], H, Side::Axis, false))).unwrap();
        let lines: Vec<_> = s.host.logs.iter().filter(|x| x.contains(" AA vs ")).collect();
        assert_eq!(lines.len(), shots.len());
        for (line, n) in lines.iter().zip(shots) { assert!(line.contains(&format!("{n} AA vs Axis"))); }
        assert_eq!(s.run(|r| r.available(H, Kind::Ammo, &[])), left);
    }
}

#[test]
fn cicogna_deliveries_are_once_per_turn() {
    let mut s = Scene::new();
    s.host.rest = Some(1.);
    let count = |a: &Wing| a.squadrons.iter().filter(|q| q.label() == "B.R. 20 Cicogna").map(|q| q.qty).sum::<f64>();
    for turn in 63..=66 {
        s.w.turn = turn as f64;
        let before = count(&s.air().axis);
        for _ in 0..2 {
            s.run(|r| r.with_air(|r, air| r.reinforce(&mut air.axis))).unwrap();
            assert_eq!(count(&s.air().axis), before + 2.);
        }
    }
}
