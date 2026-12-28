# Rscript --vanilla audit/2026-12-28-attached-trucks/check.R <rules checkout>
args <- commandArgs(TRUE)
stopifnot(length(args) == 1L)
git <- function(...) system2("git", c("-C", shQuote(args[1]), ...), stdout = TRUE)
stopifnot(identical(git("rev-parse", "HEAD"), "0311d0d0121504ce8ebb7a83788c0328b8b4078b"),
          !length(git("status", "--porcelain")))
source("audit/2026-12-26-functions/load.R")
r <- load_rules(args[1])
cases <- read.csv("audit/2026-12-28-attached-trucks/cases.csv")
stopifnot(nrow(cases) == 4L, !anyDuplicated(cases$hex))

# Controlled phase as in the rules repository's test-a-movement.R::at_step.
# The scenario and every truck and supply placement still go through the game.
organise <- function(s) {
  s$options$strict <- TRUE
  s$clock$player_a <- "axis"
  s$clock$step <- which(r$sequence_of_play()$key == "reorganization")[1]
  s$clock$stage <- 1
  s
}
refused <- function(command, rule) {
  e <- tryCatch({force(command); NULL}, rule_violation = identity)
  stopifnot(!is.null(e), grepl(paste0("[",rule,"]"), conditionMessage(e), fixed = TRUE))
}
stock <- function(s, id) {
  row <- r$unit_of(s, id)
  c(row$light, row$medium, row$heavy)
}
supply <- "axis supply 17"
held <- function(s) r$get_mark(s, supply, "motorization")

# Setup and reinforcement conversions have separate definitions.
stopifnot(r$motorization_points(light = 10, medium = 25, heavy = 10) == 35,
          r$motorization_rate(medium = 25, heavy = 10, air = FALSE) == 25,
          r$motorization_rate(medium = 25, heavy = 10, air = TRUE) == 35)
s <- r$scenario_game(map = r$printed_map())
inventory <- r$setup_motorization(s)
pools <- s$setup_pools
pool <- pools$pool[which(pools$side == "axis" & pools$case == "60.33" &
                         pools$medium == 100 & pools$heavy == 25)]
stopifnot(length(pool) == 1L)
for (i in seq_len(nrow(cases))) {
  x <- cases[i, ]
  id <- x$r_id
  h <- x$hex
  before <- c(x$light, x$medium, x$heavy)
  hq <- r$unit_of(s, id)
  row <- inventory[which(inventory$side == "axis" & inventory$hex == h), ]
  stopifnot(hq$name == x$hq, hq$hex == h, hq$category == "headquarters", hq$active,
            all(stock(s, id) == before), nrow(row) == 1L,
            row$attached == x$attached, row$unattached == 0)
  if (!x$can_place) {
    refused(r$place_setup_supply_unit(s, "axis", "Dump 1", h), "60.34")
    cat(h, "setup refused before any allocation\n")
    next
  }

  placed <- r$place_setup_supply_unit(s, "axis", "Dump 1", h)
  z <- organise(placed)
  stopifnot(!id %in% r$convoy_units(z, "axis")$unit_id,
            !length(r$supply_trucks(z, "axis")), held(z) == 0)
  draw <- c(0, min(30, x$medium), 30 - min(30, x$medium))
  # The direct call accepts an HQ identifier even though the planner never offers it.
  direct <- r$motorize_supply_unit(z, supply, id, 30)
  stopifnot(held(direct) == 30, all(stock(direct, id) == before - draw))
  refused(r$motorize_supply_unit(z, supply, id, x$attached + 1), "32.32")
  returned <- r$motorize_supply_unit(direct, supply, id, -30)
  stopifnot(held(returned) == 0, all(stock(returned, id) == before - draw + c(0,30,0)))

  # A legal second line truck row with just one light point cannot finance a supply unit.
  # Explicitly release the HQ trucks to it before letting the reenactment planner allocate.
  z <- organise(r$place_setup_trucks(placed, "axis", pool, h, c(1,0,0)))
  row <- r$convoy_units(z, "axis")
  convoy <- row$unit_id[which(row$hex == h)]
  stopifnot(length(convoy) == 1L, all(stock(z, convoy) == c(1,0,0)),
            !length(r$supply_trucks(z, "axis")))
  refused(r$setup_trucks(z, id, convoy, draw), "59.42")
  late <- z
  late$clock$step <- which(r$sequence_of_play()$key == "movement")[1]
  refused(r$split_trucks(late, id, convoy, -draw), "5.2")
  refused(r$motorize_supply_unit(late, supply, id, 30), "5.2")
  moved_hq <- r$move_unit(late, id, c(h,x$step))
  stopifnot(r$unit_of(moved_hq, id)$hex == x$step, all(stock(moved_hq, id) == before),
            r$unit_of(moved_hq, convoy)$hex == h)
  refused(r$split_trucks(organise(moved_hq), id, convoy, -draw), "8.97")
  freed <- r$split_trucks(z, id, convoy, -draw)
  stopifnot(all(stock(freed, id) == before - draw),
            all(stock(freed, convoy) == draw + c(1,0,0)))
  orders <- r$supply_trucks(freed, "axis")
  stopifnot(length(orders) == 1L, orders[[1]]$action == "motorize_supply_unit",
            identical(unlist(orders[[1]]$arguments)[1], supply),
            orders[[1]]$arguments[[2]] == convoy, orders[[1]]$arguments[[3]] == 30)
  moved <- do.call(r$motorize_supply_unit, c(list(freed), orders[[1]]$arguments))
  stopifnot(held(moved) == 30, all(stock(moved, id) == before - draw),
            all(stock(moved, convoy) == c(1,0,0)), !length(r$supply_trucks(moved, "axis")))
  refused(r$motorize_supply_unit(moved, supply, convoy, 1), "32.32")
  moved$clock$step <- late$clock$step
  march <- r$move_unit(moved, id, c(h,x$step))
  stopifnot(r$unit_of(march, id)$hex == x$step, all(stock(march, id) == before - draw),
            r$unit_of(march, convoy)$hex == h, held(march) == 30)
  cat(h, "direct accepts HQ, planner requires release to convoy, conserves", x$attached, "points\n")
}

# Adversarial example. Mark setup open only for this synthetic battery fixture.
battery <- r$game_new(strict = FALSE) |>
  r$add_custom_unit("Battery", "Italian", "C2002", category = "artillery", trucks = c(0,30,0)) |>
  r$add_custom_unit("Column", "Italian", "C2002", category = "truck", trucks = c(0,1,0)) |>
  r$add_supply_unit("C2002", "axis", name = "S1") |>
  r$set_mark("game", "setup open", 1, "game")
loaded <- organise(r$load_starting_points(battery, "Battery", ammunition = 1))
refused(r$split_trucks(loaded, "Battery", "Column", c(0,-30,0)), "59.66")
stranded <- r$motorize_supply_unit(loaded, "S1", "Battery", 30)
stopifnot(all(stock(stranded, "Battery") == 0),
          r$get_mark(stranded, "S1", "motorization") == 30,
          r$get_mark(stranded, r$unit_of(stranded, "Battery")$unit_id, "starting ammunition") == 1)
poor <- organise(r$set_units(battery, r$unit_of(battery, "Battery")$unit_id, cohesion = -5))
refused(r$split_trucks(poor, "Battery", "Column", c(0,-30,0)), "8.97")
bypass <- r$motorize_supply_unit(poor, "S1", "Battery", 30)
stopifnot(r$get_mark(bypass, "S1", "motorization") == 30)
cat("Direct R call bypasses loaded point and cohesion restrictions. Do not automate that shortcut.\n")

# Even the normal release helper lacks an owner check in an artificial mixed stack.
mixed <- r$add_custom_unit(battery, "Other", "Commonwealth", "C2002",
                           category = "truck", trucks = c(0,1,0))
wrong <- r$split_trucks(organise(mixed), "Battery", "Other", c(0,-30,0))
stopifnot(r$unit_of(wrong, "Other")$medium == 31,
          r$unit_of(wrong, "Other")$side == "commonwealth")
refused(r$motorize_supply_unit(organise(mixed), "S1", "Other", 1), "32.32")
cat("Cross-side split is accepted by the R helper in a synthetic stack. Require both owners in Land.\n")
