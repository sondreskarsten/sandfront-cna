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

# Isolate inventory and return semantics on the package's small example map.
for (size in c(3, 5)) {
  game <- r$game_new(r$example_map(), strict = FALSE) |>
    r$add_custom_unit("Foot", "Commonwealth", "C2102", r$strength_of("m", 3, "Commonwealth")) |>
    r$add_custom_unit("Convoy", "Commonwealth", "C2102", trucks = c(0, size, 0))
  mounted <- r$split_trucks(game, "Foot", "Convoy", c(0, 3, 0))
  back <- r$split_trucks(mounted, "Foot", "Convoy", c(0, -3, 0))
  stopifnot(r$unit_cpa(mounted, "Foot") == 20,
            r$unit_of(mounted, "Foot")$medium == 3,
            r$unit_of(back, "Foot")$medium == 0, r$unit_of(back, "Convoy")$medium == size)
}
cat("Both whole and partial truck transfers return all three points.\n")
