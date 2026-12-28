# Run from the Sandfront root, with a clean R checkout as the argument.
args <- commandArgs(TRUE)
source("audit/2026-12-26-functions/load.R")
r <- load_rules(args[1])
stopifnot(r$played_reading("F152") == "B")
map <- r$printed_map()
types <- c("light", "medium", "heavy")
by_type <- function(f) lapply(setNames(types, types), f)

# Compare explicit A, the print B, and the default on the same path cache.
read_costs <- function(type, choice = NULL) {
  if (!is.null(choice)) r$local_rulings(list(F152 = choice))
  mover <- if (type == "light") "light truck" else "truck"
  path <- function(hexes, sky = "normal") {
    r$path_cost(map, hexes, mover, list(kind = sky, sections = LETTERS[1:5]))
  }
  cost <- function(x) if (x$allowed) c(x$cp, x$breakdown) else NULL
  edge <- function(a, b, sky = "normal") cost(path(c(a, b), sky))
  # A destroyed road becomes a track under best_route(). Use the printed
  # terrain and slope directly to avoid editing either map.
  damaged <- r$step_cost(r$hex_terrain(map, "C4021"), r$side_features(map, "C4020", "C4021"),
                         route = "track", mover = mover)
  steps <- path(c("A4033", "A4133", "A4232", "A4333"))
  bp <- sum(steps$breakdown)
  shift <- r$breakdown_shift(r$vehicle_bar("truck"))
  loss <- function(n) as.integer(r$breakdown_check(bp, shift, n, roll = 66)$lost)
  list(track = edge("A0127", "A0227"), slope = edge("A1729", "A1629"),
       unfinished = edge("B5527", "B5627"), wadi = edge("A4033", "A4133"),
       road = edge("C4020", "C4021"), rain = edge("C4020", "C4021", "rainstorm"),
       destroyed = cost(damaged), country = edge("A0227", "A0228"),
       marsh = edge("A0119", "A0118"), desert = edge("A0127", "A0128"),
       journey = c(sum(steps$cp), bp, loss(10), loss(r$trucks_needed(4, "infantry", type))))
}
a <- read_costs("light", "A")
b <- read_costs("light", "B")
other <- read_costs("medium")
stopifnot(identical(read_costs("light"), b), identical(other, read_costs("heavy", "A")),
          identical(other, read_costs("medium", "B")),
          all(a$journey == c(10, 20, 0, 0)), all(b$journey == c(10, 25, 4, 3)),
          all(b$wadi == c(4, 10)), identical(a$rain, b$rain))
# Keep the R mixed movement result separate from the per-class chart.
move <- function(choice, trucks, tank = FALSE) {
  game <- r$game_new(map, logistics = TRUE, strict = FALSE) |> r$set_rulings(F152 = choice)
  game <- if (tank) {
    r$add_custom_unit(game, "Test", "Commonwealth", "A4033", r$strength_of("Matilda Mk.II", 4), trucks = trucks)
  } else {
    r$add_custom_unit(game, "Test", "Commonwealth", "A4033", category = "truck", trucks = trucks)
  }
  moved <- game |>
    r$add_dump("A4033", "commonwealth", fuel = 1000, stores = 100, water = 100) |>
    r$move_unit("Test", c("A4133", "A4232", "A4333"), rolls = 66)
  vehicles <- r$stopped_vehicles(moved, r$unit_of(moved, "Test"))
  checked <- r$check_breakdowns(moved, "Test", rolls = 66)
  list(bp = vehicles$points[vehicles$type == "truck"], left = unname(unlist(checked$units[types])))
}
mixed <- list(A = move("A", rep(10, 3)), B = move("B", rep(10, 3)))
stopifnot(move("A", c(10, 0, 0))$left[1] == 10, move("B", c(10, 0, 0))$left[1] == 6,
          identical(mixed$B, move("B", rep(10, 3), tank = TRUE)),
          all(mixed$A$bp == c(20, 20, 20)), all(mixed$A$left == 10),
          all(mixed$B$bp == c(30, 25, 25)), all(mixed$B$left == c(6, 7, 7)))
loads <- by_type(function(type) {
  list(cpa = r$truck_cpa(type), infantry = r$truck_cpa(type, 1),
       guns = r$truck_cpa(type, 1, "guns"), riders = r$trucks_needed(4, "infantry", type),
       ammo = r$truck_load(type, "ammunition"), fuel = r$truck_load(type, "fuel"),
       stores = r$truck_load(type, "stores"), water = r$truck_load(type, "water"))
})
pools <- function(scenario, side) {
  rows <- r$setup_pool_table(r$scenario_group(scenario), logistics = TRUE, air = TRUE)
  stopifnot(!any(grepl("max_within", rows$pool)))
  unname(colSums(rows[rows$kind == "trucks" & rows$side == side, types]))
}
short <- pools("Short campaign", "commonwealth")
adjusted <- vapply(types, function(type) r$short_campaign_pool(paste(type, "trucks"), nation = "Italian"),
                   0, USE.NAMES = FALSE)
crusader <- pools("Operation Crusader", "commonwealth")
axis <- pools("Operation Crusader", "axis")
stopifnot(all(short == c(70, 275, 60)), all(crusader == c(150, 480, 170)))
result <- list(A = a, B = b, other = other, mixed = mixed, loads = loads, short = short,
               adjusted = adjusted, crusader = crusader, axis = axis)
cat(jsonlite::toJSON(result, auto_unbox = TRUE, na = "null", null = "null", pretty = TRUE), "\n", sep = "")
