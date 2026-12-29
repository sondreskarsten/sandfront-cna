//! Tests of the rules found missing when the notes marked "read, no gap
//! seen" were run against the program.

use crate::combat::RetreatReason;
use crate::combat::strength::Kind;
use crate::data::Data;
use crate::movement::test_support::{hex, moving, pid};
use crate::piece::{Location, PieceId, PieceKind};
use crate::reach::Purpose;
use crate::state::{GameState, Modules, Pending};
use cna_data::cp::Cp;
use cna_data::map::HexId;
use cna_data::oa::UnitId;
use cna_data::scenario::Side;

fn graziani() -> Data {
    Data::load("grazianis-offensive").unwrap()
}

/// Puts a unit alone on a hex.
fn put(state: &mut GameState, id: &str, at: &str) -> PieceId {
    let id = pid(id);
    state.stand_alone(&id);
    let p = state.pieces.get_mut(&id).unwrap();
    p.location = Location::Hex(hex(at));
    p.attached_to = None;
    id
}

/// Attaches a unit to an HQ in the HQ's hex.
fn under(state: &mut GameState, id: &str, hq: &str) -> PieceId {
    let at = state.pieces[&pid(hq)].hex().unwrap().to_string();
    let id = put(state, id, &at);
    state.pieces.get_mut(&id).unwrap().attached_to = Some(UnitId::parse(hq).unwrap());
    id
}

/// An HQ with tanks of its own, nothing attached to it.
fn tank_hq(data: &Data, state: &GameState) -> String {
    state
        .pieces
        .values()
        .find(|p| p.side == Side::Cw && p.kind == PieceKind::Hq && p.toe > 0 && p.hex().is_some() && state.parts(data, p).iter().any(|x| x.tank))
        .unwrap()
        .id
        .to_string()
}

#[test]
fn an_hq_fights_alone_only_in_defence_and_its_tanks_never_beside_combat_units_3_33_3_35() {
    let data = graziani();
    let mut state = moving(&data, 3, Side::Cw);
    let hq = tank_hq(&data, &state);
    let id = put(&mut state, &hq, "C3530");
    assert_eq!(state.may_commit(&data, Side::Cw, &id).unwrap_err().case, "3.33");
    under(&mut state, "unit:cw:1-krrc", &hq);
    assert!(state.leads_combat(&state.pieces[&id]));
    assert_eq!(state.may_commit(&data, Side::Cw, &id).unwrap_err().case, "3.35");
    let mut defends = moving(&data, 3, Side::Axis);
    let id = put(&mut defends, &hq, "C3530");
    assert!(defends.may_commit(&data, Side::Cw, &id).is_ok());
}

#[test]
fn engineers_make_no_hq_a_combat_unit_23_11() {
    let data = Data::load("the-last-chance").unwrap();
    let mut state = GameState::with_modules(&data, 1, Modules::ALL).unwrap();
    let hq = put(&mut state, "unit:de:15-pz-div-hq", "D2831");
    under(&mut state, "unit:de:33-pi-bn", "unit:de:15-pz-div-hq");
    assert!(!state.leads_combat(&state.pieces[&hq]));
}

#[test]
fn recce_units_take_light_tanks_19_65() {
    let data = Data::load("the-last-chance").unwrap();
    let state = GameState::with_modules(&data, 1, Modules::ALL).unwrap();
    for id in ["unit:cw:11-hus", "unit:cw:1-royals"] {
        let p = &state.pieces[&pid(id)];
        assert!(state.fits(&data, p, "Stuart M3") && state.fits(&data, p, "Mark VI Light"));
        assert!(!state.fits(&data, p, "Sherman"));
    }
}

#[test]
fn empty_hqs_take_no_room_under_another_hq_3_33() {
    let data = graziani();
    let mut state = moving(&data, 3, Side::Cw);
    put(&mut state, "unit:cw:4-in-hq", "C3530");
    under(&mut state, "unit:cw:5-in-hq", "unit:cw:4-in-hq");
    under(&mut state, "unit:cw:11-in-hq", "unit:cw:4-in-hq");
    assert_eq!(state.stacked(&data, &hex("C3530")), 0);
    under(&mut state, "unit:cw:1-krrc", "unit:cw:5-in-hq");
    assert!(state.stacked(&data, &hex("C3530")) > 0);
}

#[test]
fn a_combat_unit_is_as_slow_as_what_is_attached_to_it_3_32() {
    let data = graziani();
    let mut state = moving(&data, 3, Side::Axis);
    let tanks = put(&mut state, "unit:it:lxl-tank-bn", "C4017");
    let own = state.base_cpa(&state.pieces[&tanks]).unwrap();
    let foot = under(&mut state, "unit:it:viii-libyan-bn", "unit:it:lxl-tank-bn");
    let slow = state.base_cpa(&state.pieces[&foot]).unwrap();
    assert!(slow < own);
    assert_eq!(state.base_cpa(&state.pieces[&tanks]), Some(slow));
}

#[test]
fn a_battalion_of_american_tanks_alone_holds_nine_points_4_46() {
    let data = graziani();
    let mut state = moving(&data, 3, Side::Cw);
    let id = state
        .pieces
        .values()
        .find(|p| p.side == Side::Cw && p.id_code.as_deref() == Some("g"))
        .unwrap()
        .id
        .clone();
    let p = state.pieces.get_mut(&id).unwrap();
    p.toe = 5;
    p.weapons.retain(|_| false);
    p.weapons.push(cna_data::oa::ToeEntry { weapon: "Stuart M3".into(), points: 5 });
    let p = &state.pieces[&id];
    assert_eq!(state.toe_ceiling_with(&data, p, Some("Sherman")), 9);
    assert_eq!(state.toe_ceiling_with(&data, p, Some("Crusader I")), 10);
    // 23.15: the Scorpions join no other unit.
    assert!(state.fits(&data, p, "Sherman"));
    assert!(!state.fits(&data, p, "Scorpion"));
}

#[test]
fn no_motorised_assault_leaves_a_salt_marsh_8_37() {
    let data = graziani();
    let mut state = moving(&data, 3, Side::Cw);
    let id = put(&mut state, "unit:cw:7-hus", "C3530");
    let (marsh, beside) = data
        .map
        .hexes()
        .filter(|h| h.terrain == cna_data::map::Terrain::SaltMarsh)
        .find_map(|h| {
            data.map
                .neighbours(&h.id)
                .into_iter()
                .find(|n| data.map.hex(n).is_some_and(|x| x.terrain == cna_data::map::Terrain::Clear))
                .map(|n| (h.id.clone(), n))
        })
        .unwrap();
    let p = &state.pieces[&id];
    assert_eq!(state.check_assault_hexside(&data, p, &marsh, &beside).unwrap_err().case, "8.37");
    assert!(state.check_assault_hexside(&data, p, &beside, &marsh).is_err());
}

/// Two Italian battalions at C4017 told to retreat a hex.
fn two_retreat(data: &Data) -> (GameState, Vec<PieceId>, HexId, HexId) {
    let mut state = moving(data, 3, Side::Cw);
    let start = hex("C4017");
    let pair = vec![
        put(&mut state, "unit:it:viii-libyan-bn", "C4017"),
        put(&mut state, "unit:it:lxl-tank-bn", "C4017"),
    ];
    state.pending = Some(Pending::ForcedRetreat {
        side: Side::Axis,
        pieces: pair.clone(),
        hexes: 1,
        from: vec![start.clone()],
        reason: RetreatReason::AssaultResult,
        raw: 10,
        read: 0,
        overrun: false,
    });
    let ways: Vec<HexId> = state
        .reachable(data, Side::Axis, &pair, Purpose::ForcedRetreat)
        .unwrap()
        .into_iter()
        .filter(|r| r.path.len() == 1 && state.pieces_at(&r.hex).is_empty())
        .map(|r| r.hex)
        .collect();
    (state, pair, ways[0].clone(), ways[1].clone())
}

#[test]
fn a_forced_retreat_accepts_only_ordered_units_once_15_82() {
    use crate::order::Order;

    let data = graziani();
    let (state, pair, free, _) = two_retreat(&data);
    let ways = |pieces: &[PieceId]| {
        state.reachable(&data, Side::Axis, pieces, Purpose::ForcedRetreat)
    };
    let apply = |s: &mut GameState, pieces: Vec<PieceId>| {
        let path = vec![free.clone()];
        s.apply(&data, Side::Axis, Order::Retreat { path, pieces })
    };

    let enemy = pid("unit:cw:1-krrc");
    assert_eq!(state.pieces[&enemy].side, Side::Cw);
    let bogus = PieceId::from("unit:it:no-such-bn".to_string());
    assert!(!state.pieces.contains_key(&bogus));
    let other = pid("unit:it:1st-ccnn-div-hq");
    assert_eq!(state.pieces[&other].side, Side::Axis);
    for extra in [enemy, other, bogus, pair[0].clone()] {
        // Check a real subset and the case where nobody would be left.
        for count in 1..=pair.len() {
            let mut pieces = pair[..count].to_vec();
            pieces.push(extra.clone());
            assert_eq!(ways(&pieces).unwrap_err().case, "15.82");
            let mut refused = state.clone();
            assert_eq!(apply(&mut refused, pieces).unwrap_err().case, "15.82");
            assert!(refused == state, "a refused retreat changed the game");
        }
    }

    // Empty queries are invalid. An empty order sends the whole stack.
    assert_eq!(ways(&[]).unwrap_err().case, "15.82");
    let mut whole = state.clone();
    let events = apply(&mut whole, vec![]).unwrap();
    for id in &pair {
        assert_eq!(whole.pieces[id].hex(), Some(&free));
    }
    whole.log.pop().unwrap();
    for pieces in [pair.clone(), pair.iter().rev().cloned().collect()] {
        assert!(ways(&pieces).unwrap().iter().any(|r| r.hex == free));
        let mut explicit = state.clone();
        assert_eq!(apply(&mut explicit, pieces).unwrap(), events);
        // The logged orders differ. The resulting positions must agree.
        explicit.log.pop().unwrap();
        assert!(explicit == whole);
    }
}

#[test]
fn a_forced_retreat_keeps_to_the_stacking_limit_and_a_stack_may_split_9_35() {
    use crate::order::Order;
    let data = graziani();
    let (mut state, pair, full, free) = two_retreat(&data);
    // A garrison is free at home but takes its point on retreat (9.16).
    let home = state.pieces[&pair[0]].hex().unwrap().clone();
    let before = state.stacked(&data, &home);
    state.pieces.get_mut(&pair[0]).unwrap().garrison_of = Some(home.clone());
    assert_eq!(state.stacked(&data, &home) + 1, before);
    // Fill the first hex to one point under its ceiling.
    let ceiling = data.terrain.ceiling(data.map.hex(&full).unwrap().terrain.name()).unwrap();
    let ones: Vec<PieceId> = state
        .pieces
        .values()
        .filter(|p| p.side == Side::Axis && p.kind == PieceKind::Combat && !pair.contains(&p.id) && p.hex().is_some())
        .filter(|p| state.own_points(&data, p) == 1)
        .map(|p| p.id.clone())
        .take(ceiling as usize - 1)
        .collect();
    for id in &ones {
        put(&mut state, id.as_str(), full.as_str());
    }
    assert_eq!(state.stacked(&data, &full), ceiling - 1);
    let whole = Order::Retreat { path: vec![full.clone()], pieces: vec![] };
    assert_eq!(state.clone().apply(&data, Side::Axis, whole).unwrap_err().case, "9.35");
    let ways = state.reachable(&data, Side::Axis, &pair, Purpose::ForcedRetreat).unwrap();
    assert!(ways.iter().all(|r| r.hex != full));
    let part = Order::Retreat { path: vec![full.clone()], pieces: vec![pair[0].clone()] };
    state.apply(&data, Side::Axis, part).unwrap();
    assert_eq!(state.pieces[&pair[0]].hex(), Some(&full));
    assert_eq!(state.stacked(&data, &full), ceiling);
    assert!(matches!(&state.pending, Some(Pending::ForcedRetreat { pieces, .. }) if *pieces == vec![pair[1].clone()]));
    state.apply(&data, Side::Axis, Order::Retreat { path: vec![free.clone()], pieces: vec![] }).unwrap();
    assert_eq!(state.pieces[&pair[1]].hex(), Some(&free));
    assert!(!matches!(state.pending, Some(Pending::ForcedRetreat { .. })));
}

#[test]
fn a_formation_does_not_pass_a_full_road_hex_in_parts_9_34() {
    let data = graziani();
    let mut state = moving(&data, 3, Side::Cw);
    state.modules.abstract_supply = false;
    let (from, to) = data
        .map
        .hexes()
        .filter(|h| h.id.sheet() == 'D' && state.pieces_at(&h.id).is_empty())
        .find_map(|h| {
            data.map
                .neighbours(&h.id)
                .into_iter()
                .find(|n| data.map.hexside(&h.id, n).is_some_and(|s| s.road()) && state.pieces_at(n).is_empty())
                .map(|n| (h.id.clone(), n))
        })
        .unwrap();
    let ones: Vec<PieceId> = state
        .pieces
        .values()
        .filter(|p| p.side == Side::Cw && p.kind == PieceKind::Combat && p.hex().is_some() && p.attached_to.is_none())
        .filter(|p| state.own_points(&data, p) == 1)
        .map(|p| p.id.clone())
        .take(4)
        .collect();
    for id in &ones {
        put(&mut state, id.as_str(), to.as_str());
        state.pieces.get_mut(id).unwrap().off_road = false;
    }
    let a = put(&mut state, "unit:cw:6-rtr", from.as_str());
    let b = put(&mut state, "unit:cw:7-hus", from.as_str());
    let by_road = |s: &GameState, id: &PieceId| s.hexside_round(&data, std::slice::from_ref(id), &from, &to).unwrap().road();
    assert!(by_road(&state, &a) && by_road(&state, &b));
    state.road_split.insert(b.clone(), a.clone());
    state.note_road(&data, std::slice::from_ref(&b), &from, &to);
    assert!(!by_road(&state, &a), "the other part went through already");
    state.road_split.clear();
    assert!(by_road(&state, &a));
}

#[test]
fn a_dump_is_shelled_with_raw_points_12_54() {
    use crate::event::Event;
    use crate::order::{Fire, Order};
    let data = graziani();
    let mut state = crate::combat::segment::test_support::at_sollum(&data);
    let rha = pid("unit:cw:4-rha");
    let raw = state.raw_points(&data, &state.pieces[&rha], Kind::Barrage, 4);
    for (side, forward) in [(Side::Cw, vec![rha.clone()]), (Side::Axis, vec![])] {
        state.apply(&data, side, Order::GunPositions { forward }).unwrap();
    }
    for (kind, points) in [("dump", raw), ("road", cna_rules::strength::actual(raw))] {
        let mut state = state.clone();
        state.support.aims = [(Side::Cw, [(hex("C4020"), [kind.to_string()].into())].into())].into();
        let target = PieceId::from(format!("site:C4020:{kind}"));
        state
            .apply(&data, Side::Cw, Order::Barrage { fires: vec![Fire { piece: rha.clone(), points: 4, target }] })
            .unwrap();
        let events = state.apply(&data, Side::Axis, Order::Barrage { fires: vec![] }).unwrap();
        assert!(events.iter().any(|e| matches!(e, Event::FacilityBarrage { points: p, .. } if *p == points)), "{kind}: {events:?}");
    }
}

#[test]
fn a_retreat_before_assault_keeps_the_caps_of_a_voluntary_move_13_21() {
    let data = graziani();
    let mut state = crate::combat::segment::test_support::at_sollum(&data);
    state.pending = Some(Pending::RetreatBeforeAssault { side: Side::Axis });
    let foot = put(&mut state, "unit:it:viii-libyan-bn", "C4017");
    let ways = |s: &GameState| s.reachable(&data, Side::Axis, std::slice::from_ref(&foot), Purpose::RetreatBeforeAssault).unwrap().len();
    assert!(ways(&state) > 0);
    let cpa = state.cpa(&state.pieces[&foot]).unwrap();
    state.pieces.get_mut(&foot).unwrap().cp_spent = Cp::halves(cpa * 3);
    assert_eq!(ways(&state), 0);
}

#[test]
fn garrisons_motorised_battalions_and_untrained_australians_follow_their_sheets() {
    let data = graziani();
    for (id, at) in [
        ("unit:it:sceferzen-oasis-garrison-bn", "C3419"),
        ("unit:it:fort-maddalenna-garrison-bn", "C3019"),
        ("unit:it:benina-aa-battery", "A4829"),
        ("unit:it:mechili-garrison-bn", "B4921"),
        ("unit:it:soluch-garrison-at-coy", "A4130"),
    ] {
        assert_eq!(data.oa.garrison_hex(&UnitId::parse(id).unwrap()), Some(hex(at)));
    }
    for (id, alt) in [("unit:cw:20-aus", Some(0)), ("unit:cw:2-15-aus", Some(0)), ("unit:cw:26-aus", None)] {
        assert_eq!(data.oa.untrained_morale(&UnitId::parse(id).unwrap()), alt, "{id}");
    }
    let unit = data.oa.unit(&UnitId::parse("unit:it:i-61-bn").unwrap()).unwrap();
    let p = crate::setup::piece_for(Side::Axis, unit, &data.chars, &data.oa);
    assert_eq!(p.cpa.unwrap().raw, "10+");
}

#[test]
fn supply_units_of_operation_crusader_and_the_long_retreat_share_their_free_hexes_62_62_63_82() {
    let data = Data::load("operation-crusader").unwrap();
    let mut state = GameState::with_modules(&data, 1, Modules::ALL).unwrap();
    while state.to_act() == Some(Side::Axis) {
        let waiting = state.pieces.values().filter(|p| p.side == Side::Axis && matches!(p.location, Location::Pending(_))).map(|p| p.id.clone()).collect::<Vec<_>>();
        let (id, at) = waiting.iter().find_map(|id| Some((id.clone(), state.placements(&data, id).into_iter().next()?))).unwrap();
        if id.as_str() == "unit:it:iiim-tank-bn" {
            let mut at_division = state.clone();
            at_division.apply(&data, Side::Axis, crate::order::Order::Place { piece: id.clone(), hex: at.clone() }).unwrap();
            let on = at_division.pieces[&id].attached_to.clone().expect("attached to a division");
            assert_eq!(at_division.pieces[&PieceId::from(&on)].hex(), Some(&at));
        }
        state.apply(&data, Side::Axis, crate::order::Order::Place { piece: id, hex: at }).unwrap();
    }
    let group: Vec<PieceId> = state
        .pieces
        .values()
        .filter(|p| p.side == Side::Cw && p.kind == PieceKind::SupplyUnit)
        .filter(|p| matches!(&p.location, Location::Pending(x) if x.share.as_ref().is_some_and(|s| s.hexes == Some(2))))
        .map(|p| p.id.clone())
        .collect();
    assert_eq!(group.len(), 4);
    let free = |s: &GameState, id: &PieceId| s.placements(&data, id).into_iter().filter(|h| h.sheet() == 'D').collect::<Vec<_>>();
    let open = free(&state, &group[0]);
    assert!(open.len() > 100 && !open.contains(&hex("D3714")));
    let place = |s: &mut GameState, id: &PieceId, at: &HexId| s.apply(&data, Side::Cw, crate::order::Order::Place { piece: id.clone(), hex: at.clone() });
    place(&mut state, &group[0], &open[0]).unwrap();
    assert!(place(&mut state.clone(), &group[1], &open[0]).is_err(), "one regular unit in a hex");
    place(&mut state, &group[1], &open[9]).unwrap();
    assert!(free(&state, &group[2]).is_empty(), "two free hexes at most");
    assert!(state.placements(&data, &group[2]).contains(&hex("C3532")));

    let data = Data::load("the-long-retreat").unwrap();
    let mut state = GameState::with_modules(&data, 1, Modules::ALL).unwrap();
    let group: Vec<PieceId> = state
        .pieces
        .values()
        .filter(|p| matches!(&p.location, Location::Pending(x) if x.share.as_ref().is_some_and(|s| s.most.is_some())))
        .map(|p| p.id.clone())
        .collect();
    assert_eq!(group.len(), 16);
    for (id, at) in group.iter().zip(["B4933", "B4432", "B4730", "B4732"]) {
        state.pieces.get_mut(id).unwrap().location = Location::Hex(hex(at));
    }
    if state.to_act() == Some(Side::Axis) {
        let left = state.placements(&data, &group[5]);
        assert!(!left.is_empty() && left.iter().all(|h| h.sheet() == 'D'));
    }
}

#[test]
fn the_convoy_is_bombed_from_the_second_division_and_no_shell_32_64() {
    let data = Data::load("operation-crusader").unwrap();
    let state = GameState::with_modules(&data, 1, Modules::ALL).unwrap();
    let hqs: Vec<&crate::piece::Piece> = state.pieces.values().filter(|p| p.side == Side::Cw && state.is_division_hq(&data, p)).collect();
    let west = |s: &GameState| s.bombing_division(&data);
    let mut lone = state.clone();
    for p in &hqs[1..] {
        lone.pieces.get_mut(&p.id).unwrap().location = Location::Eliminated;
    }
    assert_eq!(west(&lone), None);
    let mut order: Vec<_> = hqs.iter().filter_map(|p| p.hex()).map(|h| (h.sheet(), h.col())).collect();
    order.sort();
    assert!(west(&state).is_none_or(|at| at >= order[1]));
}

#[test]
fn a_defender_that_stands_is_locked_when_the_result_engages_15_81() {
    use crate::order::Order;
    let data = graziani();
    let (mut state, pair, _, free) = two_retreat(&data);
    let victor = put(&mut state, "unit:cw:1-krrc", "C4018");
    state.combat.victors = vec![victor.clone()];
    state.combat.engages = true;
    let mut gone = state.clone();
    gone.apply(&data, Side::Axis, Order::Retreat { path: vec![free], pieces: vec![] }).unwrap();
    assert!(!gone.pieces[&victor].engaged && !gone.combat.engages);
    state.apply(&data, Side::Axis, Order::Pass).unwrap();
    assert!(state.pieces[&victor].engaged && !state.combat.engages);
    assert!(pair.iter().filter(|id| state.pieces[*id].hex().is_some()).all(|id| state.pieces[id].engaged));
}

#[test]
fn a_unit_leaves_its_own_formation_without_halting_it_19_43_19_44() {
    let data = graziani();
    let mut state = moving(&data, 3, Side::Cw);
    let own = state
        .pieces
        .values()
        .find(|p| p.side == Side::Cw && p.kind == PieceKind::Combat && p.attached_to.is_some() && p.attached_to == p.parent && p.hex().is_some())
        .unwrap()
        .id
        .clone();
    let hq = PieceId::from(state.pieces[&own].parent.as_ref().unwrap());
    let mut lent = state.clone();
    lent.pieces.get_mut(&own).unwrap().parent = None;
    state.detach(&data, Side::Cw, &own).unwrap();
    assert!(!state.split.contains_key(&own));
    lent.detach(&data, Side::Cw, &own).unwrap();
    assert_eq!(lent.split.get(&own), Some(&hq));
}
