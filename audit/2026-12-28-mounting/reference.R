source("audit/2026-12-26-functions/load.R")
# Direct controls from the supplied reference. The pool examples model six
# co-located five-point battalions and a separate three-point battalion.
r <- load_rules(commandArgs(TRUE)[1])
for (n in c(3, 5)) {
  stopifnot(r$trucks_needed(n, "infantry", "medium") == n,
            r$truck_cpa("medium", 1) == 20,
            r$water_use(1, n) - r$water_use(1) == n,
            r$water_use(1, n, "hot") - r$water_use(1, 0, "hot") == 2 * n)
}
formation <- data.frame(unit_id = 1:6, attached_to = c(NA, rep(1L, 5)),
                        active = TRUE, apart = FALSE, light = 0, medium = 0, heavy = 0)
rides <- function(points) {
  formation$medium[1] <- points
  r$carried_by_formation(formation, rep(5, 6), rep(0, 6))$rides
}
stopifnot(!any(rides(5)), !any(rides(15)), all(rides(30)))
cat("Reference checked 3/5 medium truck counts, 20 CPA, hot water and 5/15/30 pool limits.\n")

# Phase selection follows test-a-reserve-organization.R with the full logistics clock.
strict_at <- function(game, key) {
  step <- which(r$sequence_of_play(game$options$logistics, game$options$air)$key == key)[1]
  stopifnot(!is.na(step))
  game$options$strict <- TRUE
  game$clock$player_a <- "commonwealth"
  game$clock$step <- step
  game$clock$stage <- 1
  stopifnot(r$current_step(game)$key == key)
  game
}
refused <- function(command, rule) {
  result <- tryCatch(command, rule_violation = identity)
  stopifnot(inherits(result, "rule_violation"), result$case == rule)
}
for (size in c(3, 5)) {
  game <- r$game_new(r$example_map(), strict = TRUE, logistics = TRUE) |>
    r$add_custom_unit("Foot", "Commonwealth", "C2102", r$strength_of("m", 3, "Commonwealth")) |>
    r$add_custom_unit("Convoy", "Commonwealth", "C2102", trucks = c(0, size, 0), category = "truck")
  for (phase in c("supply distribution", "reorganization")) {
    here <- strict_at(game, phase)
    mounted <- r$split_trucks(here, "Foot", "Convoy", c(0, 3, 0))
    back <- r$split_trucks(mounted, "Foot", "Convoy", c(0, -3, 0))
    stopifnot(r$unit_cpa(here, "Foot") == 10,
              r$unit_cpa(mounted, "Foot") == 20,
              r$unit_cpa(back, "Foot") == r$unit_cpa(here, "Foot"),
              r$unit_of(mounted, "Foot")$medium == 3,
              r$unit_of(back, "Foot")$medium == 0, r$unit_of(back, "Convoy")$medium == size)
    release <- function(s) r$split_trucks(s, "Foot", "Convoy", c(0, -3, 0))
    refused(release(strict_at(mounted, "movement")), "5.2")
    refused(release(r$edit_unit(mounted, "Foot", cohesion = -5)), "8.97")
    refused(release(r$edit_unit(mounted, "Foot", hex = "C2003")), "8.97")
    stopifnot(r$unit_of(release(r$edit_unit(mounted, "Foot", cohesion = -4)), "Foot")$medium == 0)
  }
}
cat("Strict logistics checked full and partial returns in both organization segments, CPA 10 -> 20 -> 10, movement, location and cohesion guards.\n")
