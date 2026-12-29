# Run from the game root with a path to the supplied rules checkout.
args <- commandArgs(TRUE)
stopifnot(length(args) == 1L)
path <- normalizePath(args[1], winslash = "/", mustWork = TRUE)
git <- function(...) system2("git", c("-C", shQuote(path), ...), stdout = TRUE)
stopifnot(identical(git("rev-parse", "HEAD"), "3f63afc7269c91f9be59c247e828d5851f3bb624"),
          !length(git("status", "--porcelain", "--", "R", "data", "NAMESPACE")))
source("audit/2026-12-26-functions/load.R")
r <- load_rules(path)
set.seed(4)

# 1:14:41 and 2:40:04. Public log-sheet example with a controlled
# partial load. The sheet supplies a shortfall. The associated counter
# shares its ID and gives the position. No courier or inbox is assumed.
exercise <- r$game_new(r$example_map(), turn = 40, logistics = TRUE, strict = FALSE) |>
  r$add_custom_unit("1 Bde HQ", "Commonwealth", "C2002", category = "headquarters",
                    stacking = 2, trucks = c(2,6,1)) |>
  r$add_custom_unit("1 Bn", "Commonwealth", "C2002", r$strength_of("m",6,"Commonwealth")) |>
  r$attach_unit("1 Bn", "1 Bde HQ") |>
  r$add_dump("C2002", "commonwealth", ammunition = 400, fuel = 2000, stores = 500)
sheets <- function(s) r$fill_log_sheets(s, side = "commonwealth",
                                        tables = c("requisitions","counters","boxes"))
first <- sheets(exercise)
second <- sheets(r$load_supplies(exercise, "1 Bde HQ", fuel = 33))
stopifnot(nrow(first$requisitions) == 1, first$requisitions$fuel == 36,
          nrow(second$counters) == 1, second$counters$hex == "C2002",
          second$requisitions$unit_id == second$counters$unit_id,
          second$counters$fuel == 33, second$requisitions$fuel == 3,
          nrow(second$boxes) == 2, all(second$boxes$counter_id == second$counters$unit_id))
host <- data.frame(unit_id = 1:4, attached_to = c(NA,1,2,1),
                   hex = c("C4218","C4218","C4218","C4118"))
stopifnot(all(r$counter_rows(host) == c(1,1,1,4)))
cat("Co-located counters, a split counter and a three-point fuel requisition checked\n")

# Reset the scenario stream after the independent log sheet example.
set.seed(4)

# 09:31, 12:34 and 1:05:14. Verify the side responsible for each order.
# This does not allocate jobs to individual people.
actions <- r$game_actions()
examples <- c(plan_convoy = "axis", reconnoitre_lane = "commonwealth", bomb_convoy = "commonwealth",
              draw_from_well = "both", assign_pilot = "both", move_unit = "phasing",
              fire_barrage = "both", march_prisoners = "phasing")
stopifnot(all(actions$who[match(names(examples), actions$action)] == examples))

# 29:21, 34:07. The duplicate name is one campaign using Group 2 setup.
raw <- r$scenarios
variants <- lapply(raw[c(2,5)], function(x) x$scenarios[[2]])
names2 <- names(variants[[1]])
scenarios <- r$scenario_list()
stopifnot(sum(vapply(raw, function(x) length(x$scenarios), integer(1))) == 9,
          identical(variants[[1]], variants[[2]][names2]),
          variants[[1]]$name == "Short campaign",
          r$scenario_group("Short campaign")$group == 2,
          nrow(scenarios) == 8, !any(grepl("Brevity", scenarios$name)),
          all(scenarios$start_turn == c(1,1,26,57,102,102,1,26)),
          all(scenarios$start_stage == c(1,1,3,3,1,1,1,3)),
          all(scenarios$end_turn == c(6,20,38,65,102,110,111,111)),
          all(scenarios$end_stage == c(3,3,3,1,3,3,3,3)))

# 1:13:35. Rehash every reference checkpoint against the JS test.
# A matching sequence does not prove that all four modes can be played.
check_sequence <- function(logistics, air) {
  x <- r$sequence_of_play(logistics, air)
  rows <- paste(x$step, x$stage, x$player, x$key, sep = "/")
  file <- tempfile()
  on.exit(unlink(file))
  writeBin(charToRaw(paste0(paste(rows, collapse = "\n"), "\n")), file)
  line <- paste0("[", tolower(logistics), ",", tolower(air), ",", length(rows), ",'",
                 unname(tools::sha256sum(file)), "']")
  stopifnot(any(grepl(line, readLines("tests/video-turn-sequence.mjs", encoding = "UTF-8"), fixed = TRUE)))
  length(rows)
}
stopifnot(sum(outer(c(FALSE, TRUE), c(FALSE, TRUE), Vectorize(check_sequence))) == 540)

# 39:36. For each visible read, four target types by nine fire columns.
outcomes <- function(dice) {
  outcomes <- unlist(lapply(c("infantry","armor","gun","truck"), function(target) {
    vapply(seq(1,17,2), function(points) {
      hit <- r$barrage(points, target, roll = dice)
      n <- hit$toe_loss + hit$truck_loss
      if (n > 0) n + 1 else as.numeric(hit$pinned)
    }, numeric(1))
  }))
  tabulate(outcomes + 1, nbins = 4)
}
stopifnot(all(t(vapply(c(22,44,65,36), outcomes, integer(4))) ==
              rbind(c(26,7,3,0), c(15,10,10,1), c(1,9,14,12), c(19,8,9,0))))

# 40:11. Use the same mover order as tests/video-brevity.mjs.
ob <- r$order_of_battle
units <- function(ids) {
  hit <- match(ids, ob$unit_id)
  stopifnot(!anyNA(hit))
  ob[hit, ]
}
movers <- units(c(135,155,163,159,143, 36,174,262, 239,39,37,38,153,26))
stopifnot(identical(as.numeric(movers$basic_morale), c(1,1,1,1,NA, 2,1,1, 1,2,2,2,1,2)),
          movers$counter[5] == "22 Gds")

# 14:04, 2:40:04 through 2:44:18, 4:39:48, 4:41:19. Sheet records.
hq <- units(795)
medium <- units(187)
libyan <- units(c(465:467,469:471))
cw <- units(c(35,159))
stopifnot(all(r$unit_symbol(c(795,490,187)) == c("inf","tank","art")),
          hq$counter == "1 CCNN", hq$stacking_paren, hq$stacking_points == 5,
          r$unit_size(hq$stacking_points) == "division",
          units(796)$parent == hq$name, units(808)$parent == hq$name,
          units(490)$counter == units(808)$counter, units(490)$parent != hq$name,
          medium$counter == "7 Med", medium$id_code == "x",
          r$unit_size(medium$stacking_points) == "battalion",
          medium$weapons[[1]]$weapon == "60-pounder Gun", medium$weapons[[1]]$count == 6,
          all(libyan$id_code == "x"), sum(libyan$toe) == 30, sum(cw$toe) == 12)

# 4:07:01. A selected pilot roster, not the profile of the filmed squadron.
roster <- list()
for (rating in c(6,4,3,2,1,1)) roster <- r$enroll_pilot(roster, "example", rating)
stopifnot(all(r$pilot_roster(roster)$rating == c(6,4,3,2,1,1)))

# 1:58:46 onward. Conditional cargo reduction. No claim that R chooses
# the same flight, consumes the same dice, or independently rolls 5%.
cargo <- c(852,13656,1705)
stopifnot(r$reconnoitre_convoy(4,32), !r$reconnoitre_convoy(4,41),
          identical(r$convoy_size_answers(r$supply_tons(852,13656,1705)), "medium"),
          all(cargo - r$convoy_losses(cargo,5) == c(809,12973,1619)))
cat("Orders, scenarios, 540 checkpoints, 144 barrage results, rosters and cargo checked\n")

# 1:58:15. The same fuel checks as tests/video-evidence55.mjs. R's
# setup_player fills unused lift >= 100 tons, so explicitly reserve stores
# in other space. The stores do not change the fuel assignments or dates.
s <- r$scenario_game("Full campaign", r$printed_map(), logistics = TRUE, air = TRUE)
fuel <- function(s) r$stock(s, "Tripoli", "axis")$fuel
arrive <- function(s) r$advance(r$advance_to(s, "arrival"))
case <- function(expr) tryCatch({ force(expr); "ok" }, rule_violation = function(e) e$case)
stopifnot(s$options$strict, r$setup_is_open(s), identical(as.integer(r$convoys_before_play(s)), 1:2),
          fuel(s) == 5000, case(r$plan_convoy(s, 2, fuel = 1, turn = 3, roll = 2)) == "56.21")
s <- r$plan_convoy(s, 2, fuel = 100, turn = 1, stage = 1, roll = 2)
s <- r$plan_convoy(s, 2, fuel = 1000, turn = 2, stage = 1, roll = 5)
s <- r$plan_convoy(s, 2, stores = 9950, stage = 3, turn = 1)
s <- r$plan_convoy(s, 2, stores = 7500, stage = 1, turn = 2)
s <- r$plan_convoy(s, 2, stores = 7350, stage = 3, turn = 2)
auto <- r$setup_player(s)
stopifnot(!"plan_convoy" %in% auto$tally$action)
s <- r$advance_to(auto$state, "convoy schedule")
stopifnot(!r$setup_is_open(s), fuel(s) == 5000,
          case(r$plan_convoy(s, 2, fuel = 1, turn = 1)) == "56.21",
          case(r$plan_convoy(s, 2, fuel = 1, turn = 3)) == "56.21")
s <- r$plan_convoy(s, 2, fuel = 10, turn = 2, stage = 2)
stopifnot(r$convoy_tonnage_rolled(s,1) == 10000, r$convoy_tonnage_rolled(s,2) == 15000,
          all(s$convoys$fuel == c(100,1000,0,0,0,10)))
s <- arrive(s)
stopifnot(s$clock$turn == 1, s$clock$stage == 1, fuel(s) == 5100, s$convoys$arrived[1])
s <- r$advance_to(s, "convoy schedule")
stopifnot(s$clock$turn == 2, fuel(s) == 5100,
          case(r$plan_convoy(s, 2, fuel = 1, turn = 2)) == "56.21")
s <- arrive(s)
stopifnot(s$clock$stage == 1, fuel(s) == 6100, s$convoys$arrived[2], !s$convoys$arrived[6])
s <- arrive(s)
stopifnot(s$clock$stage == 2, fuel(s) == 6110, s$convoys$arrived[6])
cat("Tripoli, strict R campaign, fuel at opening and GT1.1 / GT2.1 / GT2.2 = 5000 / 5100 / 6100 / 6110\n")
