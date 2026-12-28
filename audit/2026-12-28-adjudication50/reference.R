# From the game root, pass a local, unmodified sandfront-rules checkout.
args <- commandArgs(TRUE)
stopifnot(length(args) == 1L)
path <- normalizePath(args[1], winslash = "/", mustWork = TRUE)
pin <- "3f63afc7269c91f9be59c247e828d5851f3bb624"
git <- function(...) system2("git", c("-C", shQuote(path), ...), stdout = TRUE)
stopifnot(identical(git("rev-parse", "HEAD"), pin),
          !length(git("status", "--porcelain", "--", "R", "data", "NAMESPACE", "tests/testthat")))
source("audit/2026-12-26-functions/load.R")
r <- load_rules(path)


# Keep the coverage note complete if routines are added or renamed.
names_in_file <- grep("^\\w+ <- function", readLines(file.path(path, "R", "victory.R")), value = TRUE)
covered <- c("holds", "garrisoned", "has_unit", "place_hexes", "place_supplied",
             "unit_supplied", "victory_table", "victory_points", "supply_line", "dump_hexes",
             "road_fed_dumps", "supply_foes", "base_sources", "fed_line", "capitals_supplied",
             "axis_in_supply", "track_capitals", "crusader_level", "retreat_level", "campaign_level",
             "replacement_victory_points", "unused_points", "withdrawal_victory_points", "weeks_away",
             "may_withdraw_again", "victory")
stopifnot(identical(sub(" <-.*", "", names_in_file), covered))

# Run this specific test file without requiring an installed copy of the R
# package or testthat. Only the four expectations it uses are supported.
spec <- new.env(parent = r)
spec[[":::"]] <- function(pkg, name) {
  stopifnot(identical(as.character(substitute(pkg)), "sandfront"))
  get(as.character(substitute(name)), envir = r, inherits = FALSE)
}
cases <- checks <- 0L
expect <- function(ok) {
  stopifnot(isTRUE(ok))
  checks <<- checks + 1L
}
spec$expect_equal <- function(object, expected) {
  diff <- all.equal(object, expected)
  if (!isTRUE(diff)) stop(paste(diff, collapse = ", "))
  expect(TRUE)
}
spec$expect_gt <- function(object, expected) expect(object > expected)
spec$expect_false <- function(object) expect(isFALSE(object))
spec$expect_true <- function(object) expect(object)
spec$test_that <- function(name, code) {
  tryCatch(eval(substitute(code), new.env(parent = spec)),
           error = function(e) stop(name, " - ", conditionMessage(e)))
  cases <<- cases + 1L
}
sys.source(file.path(path, "tests/testthat/test-f-victory.R"), spec)
cat("R victory fixture cases", cases, "checks", checks, "\n")
stopifnot(checks == 99L)

# Pair the credits actually computed from production chart rows with the
# campaign cases. Keep the hypothetical ratio boundaries separate.
for (name in c("Full campaign", "Short campaign")) {
  game <- r$scenario_game(name, logistics = TRUE, air = TRUE)
  scores <- vapply(c("axis", "commonwealth"), function(side) r$unused_points(game, side), numeric(1))
  print(scores)
  stopifnot(all(scores == if (name == "Full campaign") c(2493, 958) else c(2401, 878)))
}
stopifnot(r$campaign_level(0, -1) == "smashing") # disagrees with the R-109 draw
ratios <- vapply(c(0, 1, 2, 3, 4, 5, 6), function(n) r$campaign_level(n, 2), character(1))
stopifnot(all(ratios == c("smashing", "decisive", "draw", "marginal", "decisive", "decisive", "smashing")))
# Same totals as the saved Sandfront campaign's final patrol. This checks
# only the ladder here, not a replay of the campaign in R.
stopifnot(r$campaign_level(2322, 870) == "smashing")

case <- function(expr) tryCatch({ force(expr); "ok" }, rule_violation = function(e) e$case)
set.seed(4)
start <- r$scenario_game("Graziani's Offensive", r$printed_map(), logistics = TRUE, air = TRUE)
stopifnot(isTRUE(start$options$strict), r$setup_is_open(start),
          all(r$convoys_before_play(start) == 1:2))
for (turn in 1:2) {
  lanes <- r$convoy_lanes_allowed(start$options$scenario, turn)
  stopifnot(identical(as.integer(lanes), c(2L, 3L, 6L)))
  for (lane in lanes) {
    stopifnot(case(r$plan_convoy(start, lane, stores = 1, turn = turn, roll = 2)) == "ok")
  }
}

stopifnot(case(r$plan_convoy(start, 2, stores = 1, turn = 3, roll = 2)) == "56.21")
auto <- r$setup_player(start)
bookings <- subset(auto$tally, action %in% c("plan_convoy", "roll_convoy_tonnage"))
stopifnot(nrow(bookings) == 4L, all(is.na(bookings$case)),
          all(auto$state$convoys$turn == 1:2), all(auto$state$convoys$tons == 12000))
begun <- r$advance_to(auto$state, "convoy schedule")
arrived <- r$advance(r$advance_to(begun, "arrival"))
fuel <- function(state) r$stock(state, "Tripoli", "axis")$fuel
stopifnot(fuel(begun) == 5000, fuel(arrived) == 43400)
cat("R automated setup, Tripoli", fuel(begun), "->", fuel(arrived), "\n")

# Leave ten tons open in a real setup. The planner ignores <100 tons.
booked <- r$plan_convoy(start, 2, ammunition = 1, stage = 1, turn = 1, roll = 2)
booked <- r$plan_convoy(booked, 2, stores = 14990, turn = 2, roll = 5)
part <- r$setup_player(booked)
later <- r$advance_to(part$state, "convoy schedule")
stopifnot(!r$setup_is_open(later),
          case(r$plan_convoy(later, 2, stores = 1, turn = 1)) == "56.21",
          case(r$plan_convoy(later, 2, stores = 1, turn = 3)) == "56.21")
extra <- r$plan_convoy(later, 3, stores = 10, turn = 2, stage = 2, roll = 1)
stopifnot(r$convoy_tonnage_rolled(extra, 1) == 10000, r$convoy_tonnage_rolled(extra, 2) == 15000,
          sum(extra$convoys$tons[extra$convoys$turn == 2]) == 15000,
          case(r$plan_convoy(extra, 2, stores = 1, turn = 2)) == "56.22")
cat("R ordinary schedule, second turn 14990 + 10, next ton refused\n")

# Controlled §64.71 end-of-turn calls, no campaign replay. Use the actual
# campaign's two group keys, with a known garrison on every city hex.
campaign_groups <- function(name) {
  game <- r$scenario_game(name, logistics = FALSE, air = FALSE, strict = FALSE)
  cat(name, game$options$group, game$options$setup_group, "\n")
  stopifnot(game$options$group == 5)
  cities <- c(r$hexes_of("Alexandria"), r$hexes_of("Cairo"))
  game$units$active[game$units$hex %in% cities] <- FALSE
  for (h in cities) game <- r$add_custom_unit(game, paste("Bn", h), "German", h, r$strength_of("m", 6, "Commonwealth"))
  seq <- r$sequence_of_play(FALSE, FALSE)
  enter <- function(s, turn) {
    s$clock$turn <- turn
    s$clock$stage <- 3
    s$clock$step <- which(seq$key == "turn end") - 1
    end <- r$advance(s)
    stopifnot(r$current_step(end)$key == "turn end")
    end
  }
  first <- enter(game, 40)
  second <- enter(first, 41)
  manual <- r$track_capitals(r$track_capitals(second))
  mark <- function(s) r$get_mark(s, "axis", "capitals held")
  stopifnot(mark(first) == 0, mark(second) == 0, mark(manual) == 2,
            r$victory(manual)$level == "outright")
  cat("R turn end, held", mark(first), mark(second), "direct calls", mark(manual), "\n")
}
campaign_groups("Full campaign")
campaign_groups("Short campaign")
stopifnot(identical(unname(r$hexes_of("Halfaya Pass, both hexes")), c("C3922", "C3821")))
