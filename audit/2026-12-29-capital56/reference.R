# Controlled, separate from a full campaign replay. Run at the game root.
args <- commandArgs(TRUE)
stopifnot(length(args) == 1L)
path <- normalizePath(args[1], winslash = "/", mustWork = TRUE)
git <- function(...) system2("git", c("-C", shQuote(path), ...), stdout = TRUE)
stopifnot(identical(git("rev-parse", "HEAD"), "3f63afc7269c91f9be59c247e828d5851f3bb624"),
          !length(git("status", "--porcelain", "--", "R", "data", "NAMESPACE")))
source("audit/2026-12-26-functions/load.R")
r <- load_rules(path)
set.seed(7)
cities <- c(r$hexes_of("Alexandria"), r$hexes_of("Cairo"))
stopifnot(identical(unname(cities), c("E3613","E3714","E1730","E1829","E1830","E1930","E1931")))
dates <- r$turn_date(c(40,41,42,110,111))
stopifnot(all(dates$year == c(1941,1941,1941,1942,1943)),
          all(dates$month == c(7,7,7,12,1)), all(dates$week == c(2,3,4,4,1)))
ids <- list(c(801,802,803,832,797,798,799), c(846,847,848,844,845,842,442))
expected <- list(c(2493,958), c(2396,878))
strength <- list(rep(5,7), c(rep(5,6),6))
campaigns <- c("Full campaign","Short campaign")
credits <- function(s) vapply(c("axis","commonwealth"), function(side) r$unused_points(s,side), numeric(1))
mark <- function(s) r$get_mark(s, "axis", "capitals held")
map <- r$printed_map()
steps <- r$sequence_of_play(TRUE, TRUE)
stopifnot(identical(tail(steps$key,3),c("stage end","strategic maintenance","turn end")))

# The actual opening contributes the roster and the production ledger.
# Retain the seven defenders. Isolate the turn checks by positioning
# them at supplied cities, omitting unrelated armies and earlier play.
position <- function(i) {
  s <- r$scenario_game(campaigns[i], map, logistics = TRUE, air = TRUE)
  stopifnot(s$options$group == 5, s$options$setup_group == i, s$options$strict)
  if (i == 2) {
    stopifnot(all(credits(s) == c(2401,878)))
    s <- r$plan_replacements(s, "Italian", "CV L.3 or CV 33/35", 5, arrival = 27)
    s <- r$place_free_setup(s)$state
  }
  stopifnot(all(credits(s) == expected[[i]]))
  index <- match(ids[[i]], s$units$unit_id)
  stopifnot(!anyNA(index), all(s$units$active[index]), all(s$units$category[index] == "infantry"),
            all(s$units$side[index] == "axis"))
  ob <- r$order_of_battle
  stopifnot(all(ob$toe[match(ids[[i]], ob$unit_id)] == strength[[i]]))
  cat(campaigns[i], "in city order", paste(s$units$name[index], collapse = ", "), "\n")
  s$units$active <- s$units$unit_id %in% ids[[i]]
  s$units$hex[index] <- cities
  s$units$attached_to[index] <- NA
  for (h in cities) s <- r$add_dump(s, h, "axis", ammunition = 20, fuel = 100, stores = 100, water = 100)
  # Set the clock past setup without processing other mandatory allocations
  # or introducing the automatic planner's additional production orders.
  s <- r$set_mark(s, "game", "started", 1, "game")
  s <- r$set_mark(s, "game", "setup open", 0, "game")
  stopifnot(r$holds(s,"Alexandria","axis",TRUE), r$holds(s,"Cairo","axis",TRUE),
            r$capitals_supplied(s), r$axis_in_supply(s), mark(s) == 0)
  s
}

at <- function(s, turn, stage = 3) {
  s$clock$turn <- turn
  s$clock$stage <- stage
  s$clock$step <- which(steps$key == "stage end" & steps$stage == stage)
  stopifnot(r$current_step(s)$key == "stage end")
  s
}
# Feed one stage-end checkpoint to the real simulator. This is the
# minimum resume envelope for a stage with no outstanding decisions.
checkpoint <- function(s) {
  run <- list(game = s, rng = .Random.seed, choices = r$choice_stream()$seed,
              finished = FALSE, stages = 0, invariants = r$game_invariants(s),
              settings = list(moves = 1))
  r$simulate_game(resume = run, stages = 1)
}
end_turn <- function(s) {
  strategic <- r$advance(s)
  stopifnot(r$current_step(strategic)$key == "strategic maintenance")
  end <- r$advance(strategic)
  stopifnot(r$current_step(end)$key == "turn end")
  end
}

for (i in 1:2) {
  start <- position(i)
  a <- end_turn(at(start,40))
  b <- end_turn(at(a,41))
  stopifnot(mark(a) == 0, mark(b) == 0, all(credits(b) == expected[[i]]))
  # Isolate the dispatch condition in a disposable copy already at the
  # turn-end step. Group 5 is the victory group, never a valid initial
  # setup group here. No such change is made to either campaign.
  probe <- a
  probe$options$setup_group <- 5
  stopifnot(mark(r$enter_step(a, NULL)) == 0, mark(r$enter_step(probe, NULL)) == 1)
  ordinary <- checkpoint(at(a,41))
  stopifnot(!ordinary$finished)
  # Simulate the missing observation only at the first turn end.
  one <- r$track_capitals(a)
  stopifnot(mark(one) == 1)
  ordinary1 <- checkpoint(at(one,41))
  stopifnot(!ordinary1$finished)
  two <- r$track_capitals(end_turn(at(one,41)))
  stopifnot(mark(two) == 2, all(credits(two) == expected[[i]]))
  next_stage <- checkpoint(at(two,42,1))
  stopifnot(next_stage$finished, next_stage$result$level == "outright", is.null(next_stage$result$points))
  # Leaving one hex between recording and the next stage's delayed
  # victory check still returns an outright win from the stale mark.
  stale <- at(two,42,1)
  stale$units$active[stale$units$hex %in% cities[7]] <- FALSE
  stopifnot(!r$holds(stale,"Cairo","axis",TRUE), r$victory(stale)$level == "outright")
  # At the last playable stage, victory is computed before any turn-end
  # callback. Even with one previous observation the account is scored.
  last <- at(r$track_capitals(end_turn(at(start,110))),111)
  final <- checkpoint(last)
  stopifnot(final$finished, final$result$level == "smashing", all(final$result$points == expected[[i]]))
  automatic <- checkpoint(r$track_capitals(last))
  stopifnot(automatic$finished, automatic$result$level == "outright", is.null(automatic$result$points))
  stopifnot(r$scenario_over(r$advance(last)))
  # Both end observations alone cannot establish continuous occupation.
  gap <- at(one,41,1)
  gap$units$active[gap$units$hex %in% cities[7]] <- FALSE
  stopifnot(!r$holds(gap,"Cairo","axis",TRUE), mark(r$track_capitals(gap)) == 0)
  restored <- gap
  restored$units$active <- restored$units$unit_id %in% ids[[i]]
  stopifnot(mark(r$track_capitals(end_turn(at(restored,41)))) == 2)
  cat(campaigns[i], "turn-end marks", mark(a), mark(b),
      "manual", mark(one), mark(two), "final score", final$result$points,
      "two observations", automatic$result$level, "\n")
}
