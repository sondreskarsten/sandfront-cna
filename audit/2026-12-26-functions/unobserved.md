# R bindings outside the two played prefixes

The two R prefixes together reached 897 of 1537 runtime bindings. The following 640 did not run in either prefix. This is an R trace only. A binding can have a separate paired test even if the simulated player never calls it.

## Decision callbacks (0)

All reached.

## Setup callbacks (0)

All reached.

## Planned action functions (87)

**arrivals.R**

`withdraw_unit`, `return_unit`

**b-extra.R**

`barrage_facility`, `claim_destroyed_tanks`

**battle.R**

`set_position`, `fire_barrage`, `fire_anti_armor`, `close_assault`

**c-extra.R**

`squadron_tow`, `return_squadron`

**construction.R**

`begin_construction`, `stop_construction`

**d-extra.R**

`destroy_supply_units`, `motorize_supply_unit`, `move_supply_unit`, `react_supply_unit`, `receive_supply_units`, `attack_abstract_convoy`

**e-extra.R**

`plan_chariot_raid`, `chariot_attack`, `repair_ship`, `fire_at_ships`, `malta_raid`, `cancel_malta_raid`, `move_on_malta`, `reconnoitre_lane`, `bomb_convoy`

**logistics.R**

`draw_first`, `load_supplies`, `build_dump`, `demolish_dump`, `treat_water`, `start_project`, `repair_vehicles`, `plan_replacements`, `siphon_fuel`, `recover_vehicles`, `close_railway`, `buy_rolling_stock`, `block_port`, `clear_port`, `sweep_mines`, `roll_bizerta`

**movement.R**

`tow_captured`, `absorb_replacements`, `split_trucks`, `rail_move`

**organization.R**

`form_battle_group`, `rebuild_headquarters`, `augment_anti_tank`

**replacements.R**

`upgrade_infantry_unit`, `upgrade_recce_unit`

**scenario.R**

`release_from_base`

**sequence.R**

`repeat_movement`

**sorties.R**

`ready_planes`, `fight_planes`, `drop_bombs`, `strafe_target`, `overrun_sgsu`, `withdraw_squadron`, `decline_air_combat`, `intercept_mission`, `search_at_night`, `jettison`, `land_elsewhere`, `assign_pilot`, `recover_planes`, `lay_mines`, `reconnoitre_hex`, `bombard_from_sea`, `move_by_sea`

**special.R**

`form_raiders`, `move_raider`, `supply_raider`, `spot_raider`, `raid_hex`, `intercept_convoy`, `raid_on_rommel`, `land_commandos`, `reembark_commandos`, `sas_raid`, `march_prisoners`, `move_prisoners_free`, `form_guards`, `return_guards`, `move_escapees`

**supply.R**

`leave_vehicles`

## Other functions (553)

**a-extra.R**

`transport_points`, `unit_is_shell`, `unit_level`

**abstract.R**

`abstract_ammunition`, `destroy_supply_unit`, `truck_losses`, `fuel_after_air_share`, `abstract_convoy_bombs`, `abstract_convoy_losses`, `replacement_convoy_losses`, `spread_truck_losses`, `trucks_after_air_share`, `squadron_supplies`, `depots_arriving`, `dummies_allowed`, `alexandria_share`, `motorization_order_ok`, `abstract_rules`

**air.R**

`refit_squadron`, `refit_plane`, `maintenance_limit`, `maintenance_supplies`, `sandstorm_refits`, `air_zone`, `night_search`, `formation_bonus`, `air_differential`, `air_kill`, `dogfight`, `screened_attackers`, `bomb_points`, `bombing_shift`, `bombing_allowed`, `mine_harbor`, `air_pin`, `strafe`, `reconnoitre_land`, `reconnoitre_convoy`, `convoy_size_answers`, `recover_plane`, `crash_landing`, `emergency_flight`, `airdrop_allowed`, `malta_planes`, `malta_losses`, `drop_tanks_off`, `facility_barrage_ok`, `malta_plane_capacity`, `extra_sgsu_ok`, `off_map_full`, `off_map_share`, `malta_arrival_limit`, `pilot_wait`, `pilot_tacair`, `ace_rating`, `convoy_cap_ok`, `night_bombing_ok`, `screen_sufficient`, `escort_ok`, `crete_bombing_ok`, `refit_groups`, `tripoli_target_ok`, `air_attacker`, `match_up`, `air_battle`, `flak_stacks_free`, `flak_trucks`, `air_cargo_ok`, `droppable`, `airdrop_due`, `reveal_order`, `report_ok`, `dump_truck_loss`, `malta_from_africa`, `ship_repair`, `chariot_raid_ok`, `coastal_fire_ok`

**arrivals.R**

`join_panzer_division`, `replace_counter`, `arrive_attached`, `add_replacements`, `add_truck_points`, `add_truck_unit`, `require_benghazi`, `hand_out_trucks`, `share_out`, `add_squadrons`, `replacement_instructed`, `arrival_base`, `open_squadrons`, `one_class`, `arrival_full`, `arrival_room`, `station_planes`, `withdrawal_candidates`, `withdrawal_base`, `special_withdrawals`

**b-extra.R**

`barrage_targets`, `may_retreat_before_assault`

**battle.R**

`join_combat`, `has_guns`, `fort_level`, `spend_ammunition`, `armed_defence`, `draws_ammunition`, `out_of_ammunition`, `barrage_target`, `barrage_load`, `plain_rating`, `require_points_to_fight`, `spend_barrage`, `reserve_fights`, `blind_target`, `dummy_hexes`, `shell_dummy`, `add_mark`, `require_no_air_pin`, `require_no_reserve`, `require_organized`, `combat_ids`, `use_toe`, `armor_rows`, `anti_armor_side`, `mine_at`, `mine_shift_at`, `group_size`, `unit_morale`, `fighting_size`, `after_fight`, `fight_cost`, `group_morale`, `toe_in`, `plain_only`, `assault_party`, `defended`, `assault_hex`, `add_dp`, `take_losses`, `place_losses`, `capture`, `force_retreat`, `find_retreat`, `surrender_units`, `settle_duty`, `formation_of`, `default_fall_back`

**breakdown.R**

`vehicle_bar`, `breaks_down`, `towing_supplies`, `may_capture_vehicles`, `vehicle_side`

**c-extra.R**

`field_repair_ok`, `facility_state`, `facility_repair_ok`, `field_truck_repair`, `tank_delivery_squadron`, `squadron_may_repair`, `squadron_eliminated`, `engineer_abilities`, `engineer_strength`, `engineer_may_enter`, `engineer_rebuild_ok`, `fortification_level`, `fortification_reduced_by`, `fortification_effects`, `minefield_entry_cp`, `minefield_revealed`, `dummy_minefield_removed`, `minefield_cleared`, `minefield_combat_shift`, `enter_minefield`

**calendar.R**

`initiative_rating`, `initiative`, `storm_at_sea`, `hot_weather_loss`

**capability.R**

`action_cost`, `action_costs`, `dummy_dump_cost`, `formation_cpa`, `cp_left`, `can_motorize`, `carried_cpa`, `group_cohesion`, `formation_cohesion`, `unit_cohesion`

**cargo.R**

`truck_room`, `put_cargo`, `cargo_on_lost`, `lose_passengers`, `hand_over_cargo`, `wreck_rows`, `part_of_wreck`, `take_wreck`, `move_wreck`, `unload_wreck`, `surrender_cargo`, `pass_on_trucks`, `trucks_stand_alone`, `give_trucks`

**combat.R**

`barrage`, `holding_off_points`, `holds_off`, `anti_armor_fire`, `absorb_damage`, `reassign_anti_armor`, `combined_arms_penalty`, `size_shift`, `assault_differential`, `shift_differential`, `assault_result`, `is_probe`, `parenthesized_defence`, `assault_loss_points`, `remove_losses`, `gun_losses`, `captured_points`, `heavy_losses`, `gun_vulnerability`, `hex_combat_cp`

**construction.R**

`construction_done`, `demolition_plan`, `work_hexes`, `road_work_ok`, `rail_work_ok`, `work_stores`, `max_fortification`, `fortification_step_ok`, `air_facility_printed`, `air_facility_rebuild`, `repair_facility_limit_ok`, `minefield_losses`, `tear_road`, `open_road`, `complete_construction`

**d-extra.R**

`add_supply_unit`, `supply_in_range`, `spend_abstract_fuel`, `spend_abstract_ammunition`, `supply_squadron`, `land_abstract_convoy`, `add_arriving_supply_unit`, `monthly_truck_losses`, `stranded_prisoners`

**dice.R**

`roll_2d6`, `d66_sum`

**e-extra.R**

`lane_rows`

**game.R**

`print.sandfront_game`, `edit_unit`, `game_log`, `with_rommel`, `game_units`, `unit_share`

**hex.R**

`hexes_adjacent`, `hex_same`, `place_distance`

**logistics.R**

`ammunition_load`, `enemy_truck_cp`, `cut_pipeline`, `pipeline_site_ok`, `infantry_rows`, `lose_infantry`, `nearest_dump`, `feed_captives`, `work_projects`, `pmap_lgl_safe`, `finish_project`, `cargo_type_of`, `sail_convoys`, `siphon_vehicles`, `siphon_source_ok`, `recovery_allowed`, `set_port`, `harbour_crew`, `remove_san_giorgio`, `mine_port`, `open_cairo`

**map.R**

`hexside`, `print.sandfront_map`

**morale.R**

`morale_check`, `morale_shift`, `train_morale`, `training_place`, `in_training_place`, `instructors`, `training_bar`, `destroy_materiel`, `voluntary_surrender`

**movement.R**

`exerts_zoc_into`, `must_attack`, `duty_met`, `bombed_unit`, `may_flee`, `release_engaged`, `fall_back`, `by_detour`, `reserve_limits`, `reserve_assault_ok`, `board_trucks`, `road_from`, `in_transit`, `air_pinned_in_zone`, `require_air_pin_allows`, `landed_case`

**organization.R**

`assignment_ok`, `battle_group_ok`, `anti_tank_battery_ok`, `augmented_headquarters`, `infantry_anti_tank_ok`, `infantry_anti_tank_cpa`, `infantry_anti_tank_limit`, `revive_headquarters`, `free_slots`, `battle_group_fits`, `infantry_headquarters`, `axis_anti_tank_strength`, `parent_regiments_full`

**patrol.R**

`patrol_allowed`, `patrol_supplies`, `patrol_report_units`, `patrol_report_ok`, `dummy_tanks_allowed`, `dummy_tank_values`, `dummy_tank_report`, `dummy_tanks_lost`

**players.R**

`lane_fighters`, `abstract_need`, `haul_orders`, `supply_names`, `starting_loads`, `game_actions`, `stack_fits`, `way_out`

**ports.R**

`port_type`, `port_handles_troops`, `clear_mines`, `bizerta_opens`, `convoy_flak`, `convoy_reach`, `coastal_voyage`, `ship_bombardment`, `coastal_battery`, `chariot_raid`, `sea_transfer_allowed`

**raiders.R**

`raid`, `raid_rommel`, `raid_sas`, `raider_spotted`, `raider_return_turn`, `raid_allowed`, `raid_cp`, `convoy_interceptable`, `intercept_costs`, `rommel_raids_allowed`, `spotting_allowed`, `commando_landing_cp`, `raider_supply_ok`, `layforce_may_land`, `commando_replacement_need`, `commando_may_reembark`, `sas_cpa`, `sas_raid_allowed`, `prisoner_care`, `prisoner_points`, `prisoner_limits`, `escapee_fate`, `escapee_losses`, `escapees_recaptured`

**replacements.R**

`infantry_and_trucks`, `pool_total`, `production_weapon`, `replacement_need`, `rebuild_line`, `rebuild_price`, `toe_limit`, `replacement_tons`, `replacement_fits`, `replacement_battalions`, `rebuild_cp`, `upgrade_recce`, `upgrade_infantry_cost`, `recce_upgrade_ok`, `upgrade_codes`, `withdrawal_choice`, `benghazi_diversion_ok`, `withdrawal_ok`, `voluntary_withdrawal_points`, `arrival_place`

**rulebook.R**

`rule`, `rule_errata`, `chart`, `is_d66`, `rulings`, `set_rulings`, `coverage`, `coverage_ledger`

**scenario.R**

`unit_abbreviation`, `in_triangle`, `model_nation`, `set_tanks`, `set_start_toe`, `is_autoblinda`, `reduced_toe`, `infantry_six_pounders`, `upgrade_share`, `alamein_upgrades`, `upgrade_at_start`, `start_upgrade`, `start_recce`, `division_name`, `setup_pools`, `setup_attach`, `setup_trucks`, `place_setup_supply_unit`, `place_setup_work`, `motorization_points`, `motorization_rate`, `starting_supply_units`, `attached_point_load`, `load_starting_points`, `empty_points`, `loaded_points_may_detach`, `setup_motorization`, `scenario_replacement_points`, `tripoli_release`, `share_in_italy_ok`, `short_campaign_pool`, `recode_production`, `scenario_extras`, `setup_gather`, `divide_points`, `open_map`, `open_ground`

**sequence.R**

`advance_to`, `setup_stack_stands`, `leave_duty`, `scenario_ended`, `start_initiative`, `rommel_away`

**setup-air.R**

`german_planes_due`, `alamein_fields`, `start_alamein_fields`, `coastal_start_ports`, `berth_setup_ship`, `place_setup_ship`

**sheet-notes.R**

`require_facility_site`, `note_garrison_assaulted`, `convert_horse`, `is_coastal_group`, `coastal_points_left`, `land_barrage_limit`, `is_small_unit`, `place_taken`, `sabratha_battalions`, `enroll_sabratha`, `returning_strength`, `rearm`, `refit_weapon`, `upgraded_recce`, `fixed_guns`, `begin_refit`, `finish_refit`, `swap_guns`, `in_cairo`, `is_horse_artillery`

**sorties.R**

`pilots_down`, `resolve_air_combat`, `one_target`, `spread_evenly`, `hit_target`, `lose_sgsu`, `storm_refits`, `land_feature_distance`, `is_airborne`

**special.R**

`patrol_report`, `remove_dummy_tanks`, `move_by_rail`, `raider_kind`, `eliminate_raider`, `walk_raider`, `check_raider_supply`, `require_raider_fuel`, `enter_to_raid`, `raid_target`, `lose_parked`, `men_aboard`, `raider_pick`, `commando_in_supply`, `join_prisoners`, `prisoner_nation`, `guard_units`, `free_prisoners`, `return_escapees`, `release_unguarded`, `recapture_escapees`

**strength.R**

`refresh_ratings`, `rating_turns`, `unit_ratings`, `actual_points`, `assault_points`, `stacking_total`

**supply.R**

`treat_well`, `thirst_losses`, `blow_dump`, `captured_supplies`, `trucks_needed`, `rail_units`, `rolling_stock_cost`, `abandoned`, `abandon_vehicles_of`, `marsh_neighbours`

**terrain.R**

`joint_step`, `barrage_shift`, `terrain_shift`, `fort_shift`, `anti_armor_shift`, `close_assault_shift`, `assault_barred`, `anti_armor_barred`

**victory.R**

`holds`, `garrisoned`, `has_unit`, `place_hexes`, `place_supplied`, `unit_supplied`, `victory_table`, `victory_points`, `supply_line`, `dump_hexes`, `road_fed_dumps`, `supply_foes`, `base_sources`, `fed_line`, `capitals_supplied`, `axis_in_supply`, `track_capitals`, `crusader_level`, `retreat_level`, `campaign_level`, `replacement_victory_points`, `unused_points`, `withdrawal_victory_points`, `weeks_away`, `may_withdraw_again`, `victory`

**withdrawals.R**

`withdrawals_listed`, `formation_share`, `returning`, `withdraw_formations`, `stand_in`, `send_away`, `unit_names`, `chosen_battalions`, `send_trucks`
