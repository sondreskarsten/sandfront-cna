# Native checks for video examples

All except case 27 passed in the baseline Rust run. The revised §30.15 check in case 27 passed in [the subsequent workspace run](https://github.com/sondreskarsten/sandfront-cna/actions/runs/52066983801/job/160992774938). Each is a controlled comparison. The [example index](coverage.md) identifies the question and limits of that comparison. Run the test by name with `cargo test -p cna-game <function>`.

## Case 1

[withdraw.rs](../../crates/cna-game/src/withdraw.rs) · `a_ready_brigade_in_cairo_leaves_with_its_motorisation`

## Case 2

[withdraw.rs](../../crates/cna-game/src/withdraw.rs) · `under_strength_or_away_from_cairo_or_unmotorised_is_eliminated`

## Case 3

[withdraw.rs](../../crates/cna-game/src/withdraw.rs) · `a_similar_unit_at_75_goes_for_a_weak_one_and_comes_back_for_it_20_85`

## Case 4

[reserve.rs](../../crates/cna-game/src/reserve.rs) · `reserves_are_designated_in_phase_f_by_the_phasing_player`

## Case 5

[reserve.rs](../../crates/cna-game/src/reserve.rs) · `reserve_one_shifts_a_hex_free_then_is_released_or_flipped`

## Case 6

[reserve.rs](../../crates/cna-game/src/reserve.rs) · `leg_infantry_out_of_reserve_two_has_half_its_cpa`

## Case 7

[reserve.rs](../../crates/cna-game/src/reserve.rs) · `a_released_unit_counts_the_enemy_half_and_fights_within_its_cap`

## Case 8

[combat/segment.rs](../../crates/cna-game/src/combat/segment.rs) · `a_released_unit_assaults_once_and_reserve_ii_pays_a_dp`

## Case 9

[combat/segment.rs](../../crates/cna-game/src/combat/segment.rs) · `a_released_unit_that_has_assaulted_does_not_assault_again_this_stage_18_23`

## Case 10

[cycle.rs](../../crates/cna-game/src/cycle.rs) · `end_segment_walks_to_reserve_release_and_opens_the_next_cycle`

## Case 11

[rail.rs](../../crates/cna-game/src/rail.rs) · `the_axis_rides_the_line_it_holds_with_rolling_stock_54_4`

## Case 12

[rail.rs](../../crates/cna-game/src/rail.rs) · `a_combat_unit_rides_the_railway_free_8_7x`

## Case 13

[rail.rs](../../crates/cna-game/src/rail.rs) · `a_unit_that_spent_cp_or_a_stack_over_two_sp_does_not_ride_8_7x`

## Case 14

[rail.rs](../../crates/cna-game/src/rail.rs) · `the_limits_hold_at_every_stop_r_005`

## Case 15

[rail.rs](../../crates/cna-game/src/rail.rs) · `a_run_drops_a_battalion_and_takes_on_supply_en_route_r_005`

## Case 16

[rail.rs](../../crates/cna-game/src/rail.rs) · `one_stack_runs_each_way_a_stage_r005`

## Case 17

[rail.rs](../../crates/cna-game/src/rail.rs) · `a_rail_run_follows_the_line_one_way_32_3x`

## Case 18

[rail.rs](../../crates/cna-game/src/rail.rs) · `the_railway_runs_from_mersa_matruh_to_alexandria`

## Case 19

[cycle.rs](../../crates/cna-game/src/cycle.rs) · `a_full_g_cycle_with_a_fight`

## Case 20

[fleet.rs](../../crates/cna-game/src/fleet.rs) · `a_ship_fires_once_a_stage_30_25`

## Case 21

[fleet.rs](../../crates/cna-game/src/fleet.rs) · `a_ship_that_fired_spends_the_next_two_stages_in_alexandria_30_25`

## Case 22

[fleet.rs](../../crates/cna-game/src/fleet.rs) · `a_ship_one_stage_out_owes_two_in_port_30_1x`

## Case 23

[fleet.rs](../../crates/cna-game/src/fleet.rs) · `a_ship_back_from_three_stages_out_may_not_sail_for_six_30_1x`

## Case 24

[fleet.rs](../../crates/cna-game/src/fleet.rs) · `the_fourth_stage_at_sea_in_a_row_is_refused_30_1x`

## Case 25

[fleet.rs](../../crates/cna-game/src/fleet.rs) · `port_time_counts_in_valletta_but_not_for_a_ship_that_fired_30_18_30_25`

## Case 26

[fleet.rs](../../crates/cna-game/src/fleet.rs) · `a_station_west_of_b_xx29_or_off_the_sea_is_refused_r_019`

## Case 27

[fleet.rs](../../crates/cna-game/src/fleet.rs) · `stationing_limits_are_independent_30_15`

## Case 28

[breakdown.rs](../../crates/cna-game/src/breakdown.rs) · `armoured_cars_and_recce_check_by_their_vehicle_class_r_125`

## Case 29

[breakdown.rs](../../crates/cna-game/src/breakdown.rs) · `camels_and_motorcycles_never_break_down_r_125`

## Case 30

[breakdown.rs](../../crates/cna-game/src/breakdown.rs) · `half_the_phase_under_a_sandstorm_shifts_the_check_21_37`

## Case 31

[breakdown.rs](../../crates/cna-game/src/breakdown.rs) · `a_battalion_moving_next_to_enemy_wrecks_takes_them_21_5x`

## Case 32

[repair.rs](../../crates/cna-game/src/repair.rs) · `a_captured_wreck_repaired_is_a_captured_equipment_point_r_152`

## Case 33

[repair.rs](../../crates/cna-game/src/repair.rs) · `a_field_roll_returns_its_share_and_pays_a_fuel_a_point_22_2x`

## Case 34

[repair.rs](../../crates/cna-game/src/repair.rs) · `armoured_cars_and_recce_trucks_repair_by_points_not_percent_22_8_r_125`

## Case 35

[repair.rs](../../crates/cna-game/src/repair.rs) · `the_axis_repairs_german_and_italian_trucks_on_a_roll_each_22_14`

## Case 36

[workshop.rs](../../crates/cna-game/src/workshop.rs) · `the_german_squadron_works_on_german_tanks_only_22_7`

## Case 37

[workshop.rs](../../crates/cna-game/src/workshop.rs) · `destroyed_tanks_come_back_in_the_field_on_a_one_and_are_never_junked_22_62`

## Case 38

[workshop.rs](../../crates/cna-game/src/workshop.rs) · `the_squadrons_start_where_the_errata_put_them_22_61_22_7`

## Case 39

[facility.rs](../../crates/cna-game/src/facility.rs) · `graziani_s_facilities_are_its_own_list_r_099`

## Case 40

[facility.rs](../../crates/cna-game/src/facility.rs) · `a_side_listing_none_has_22_31_s_facilities_r_099`

## Case 41

[road.rs](../../crates/cna-game/src/road.rs) · `a_unit_that_went_round_is_not_on_the_road_9_33`

## Case 42

[road.rs](../../crates/cna-game/src/road.rs) · `a_vehicle_goes_round_a_full_road_9_33`

## Case 43

[road.rs](../../crates/cna-game/src/road.rs) · `trucks_in_convoy_take_room_on_the_road_9_29`

## Case 44

[zoc.rs](../../crates/cna-game/src/zoc.rs) · `eligibility_counts_combat_sp_and_defence_points`

## Case 45

[zoc.rs](../../crates/cna-game/src/zoc.rs) · `reach_stops_at_escarpments_and_where_no_unit_could_enter`

## Case 46

[combat/assault.rs](../../crates/cna-game/src/combat/assault.rs) · `a_must_attack_retreat_goes_three_hexes_without_doubling_back_10_36`

## Case 47

[movement.rs](../../crates/cna-game/src/movement.rs) · `an_engaged_unit_disengages_for_4_cp_whatever_the_zoc`

## Case 48

[combat/assault.rs](../../crates/cna-game/src/combat/assault.rs) · `a_probe_at_minus_four_or_better_holds_a_hex_off`

## Case 49

[prisoners.rs](../../crates/cna-game/src/prisoners.rs) · `a_collapsed_unit_surrenders_its_infantry_as_prisoners_28_11`

## Case 50

[prisoners.rs](../../crates/cna-game/src/prisoners.rs) · `prisoners_march_to_alexandria_and_leave_play_28_15`

## Case 51

[prisoners.rs](../../crates/cna-game/src/prisoners.rs) · `axis_prisoners_reach_the_tripolitania_box_three_phase_hs_after_a2802_r132`

## Case 52

[prisoners.rs](../../crates/cna-game/src/prisoners.rs) · `trucks_carry_prisoners_with_their_guards_28_18`

## Case 53

[patrol.rs](../../crates/cna-game/src/patrol.rs) · `the_hex_and_target_limits_hold_across_the_phases_patrols_16_13`

## Case 54

[patrol.rs](../../crates/cna-game/src/patrol.rs) · `described_units_are_battalions_first_and_never_an_excluded_one_16_53`

## Case 55

[dummy_tanks.rs](../../crates/cna-game/src/dummy_tanks.rs) · `placed_in_phase_c_at_no_cost_16_42_r178`

## Case 56

[combat/assault.rs](../../crates/cna-game/src/combat/assault.rs) · `a_close_assault_kills_a_dummy_16_44`

## Case 57

[combat/assault.rs](../../crates/cna-game/src/combat/assault.rs) · `anti_armour_fire_at_a_dummy_with_no_real_armour_kills_it_and_frees_nothing_16_45`

## Case 58

[combat/assault.rs](../../crates/cna-game/src/combat/assault.rs) · `return_fire_that_destroys_a_formations_real_armour_kills_its_dummy_16_45`

## Case 59

[combat/assault.rs](../../crates/cna-game/src/combat/assault.rs) · `return_fire_that_leaves_real_armour_spares_the_dummy_16_45`

## Case 60

[combat/assault.rs](../../crates/cna-game/src/combat/assault.rs) · `a_probe_is_half_or_less_and_costs_two`

## Case 61

[combat/assault.rs](../../crates/cna-game/src/combat/assault.rs) · `a_shell_battalion_counts_as_a_company_for_size_9_28`

## Case 62

[combat/assault.rs](../../crates/cna-game/src/combat/assault.rs) · `units_of_the_same_size_share_their_morale_and_cohesion_15_64_6_27`

## Case 63

[combat/barrage.rs](../../crates/cna-game/src/combat/barrage.rs) · `a_barrage_that_takes_points_pins_too_12_6`

## Case 64

[movement.rs](../../crates/cna-game/src/movement.rs) · `a_foot_battalion_pays_the_chart_and_overspend_is_dp`

## Case 65

[movement.rs](../../crates/cna-game/src/movement.rs) · `cp_is_reset_at_the_start_of_an_opstage_and_rest_restores_cohesion`

## Case 66

[combat/assault.rs](../../crates/cna-game/src/combat/assault.rs) · `a_battalion_under_a_whole_division_on_its_hex_counts_as_a_division_15_55`

## Case 67

[combat/assault.rs](../../crates/cna-game/src/combat/assault.rs) · `a_steady_side_reads_a_surrender_as_minus_four_17_26`

## Case 68

[combat/terrain.rs](../../crates/cna-game/src/combat/terrain.rs) · `a_ridge_bans_anti_armour_fire_unless_a_road_or_track_crosses_it`

## Case 69

[combat/terrain.rs](../../crates/cna-game/src/combat/terrain.rs) · `a_slope_bans_anti_armour_fire_downward_unless_a_road_or_track_crosses_it`

## Case 70

[combat/terrain.rs](../../crates/cna-game/src/combat/terrain.rs) · `an_escarpment_bans_anti_armour_fire_downward_unless_a_track_crosses_it`

## Case 71

[combat/terrain.rs](../../crates/cna-game/src/combat/terrain.rs) · `assaulting_down_a_slope_favours_the_attacker`

## Case 72

[combat/terrain.rs](../../crates/cna-game/src/combat/terrain.rs) · `minefields_shift_anti_armour_and_close_assault_one_for_the_defender_26_26`

## Case 73

[blind.rs](../../crates/cna-game/src/blind.rs) · `a_unit_is_named_only_once_identified`

## Case 74

[view/state.rs](../../crates/cna-game/src/view/state.rs) · `own_pieces_keep_everything_and_enemy_ones_their_face`

## Case 75

[view/state.rs](../../crates/cna-game/src/view/state.rs) · `a_sealed_answer_is_hidden_from_the_other_viewer_even_with_open_information`

## Case 76

[view/state.rs](../../crates/cna-game/src/view/state.rs) · `the_enemy_does_not_learn_which_units_fired_a_barrage`

## Case 77

[view/events.rs](../../crates/cna-game/src/view/events.rs) · `an_assault_hides_each_side_s_raw_points_and_losses_from_the_other`

## Case 78

[combat/assault.rs](../../crates/cna-game/src/combat/assault.rs) · `artillery_vulnerability_halves_in_an_assault_and_is_two_after_anti_armour_fire_14_14`

## Case 79

[guards.rs](../../crates/cna-game/src/guards.rs) · `a_guard_is_an_infantry_unit_of_one_point_that_fights_and_blocks_28_22`

## Case 80

[rommel.rs](../../crates/cna-game/src/rommel.rs) · `axis_units_with_rommel_fight_a_point_braver`

## Case 81

[commando.rs](../../crates/cna-game/src/commando.rs) · `layforce_lands_after_a_game_turn_in_alexandria_27_72_27_73`

## Case 82

[captured.rs](../../crates/cna-game/src/captured.rs) · `a_tank_unit_absorbs_captured_tanks_into_its_own_model_and_an_hq_may_not`

## Case 83

[captured.rs](../../crates/cna-game/src/captured.rs) · `a_surrendered_tank_battalion_s_tanks_serve_the_captor_once_repaired_28_3`

## Case 84

[operations.rs](../../crates/cna-game/src/operations.rs) · `an_airfield_takes_three_anti_aircraft_units_free_and_a_strip_one_9_16`
