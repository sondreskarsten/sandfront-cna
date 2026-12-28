# Run with Rscript --vanilla audit/2026-12-28-score/unused.R path/to/rules28
path <- commandArgs(TRUE)[1]
pin <- "3a7317f801a2e5466500f9679fcfa5083a1d14fc"
git <- function(...) system2("git", c("-C", shQuote(path), ...), stdout = TRUE)
stopifnot(identical(git("rev-parse", "HEAD"), pin),
          !length(git("status", "--porcelain", "--", "R", "data", "NAMESPACE", "data-raw/json")))
source("audit/2026-12-26-functions/load.R")
r <- load_rules(path)
nations <- c(de = "German", it = "Italian", cw = "Commonwealth")
credits <- function(s) c(r$unused_points(s, "axis"), r$unused_points(s, "commonwealth"))
steps <- r$sequence_of_play(TRUE, FALSE)
# As in the supplied test-arrivals-and-production.R, isolate an arrival
# decision. Preserve strict timing checks and let orders alone write the pool.
window <- function(initial, turn) {
  s <- r$game_new(turn = turn, stage = 3, logistics = TRUE)
  s$options$scenario <- initial$options$scenario
  s$options$group <- initial$options$group
  s$clock$step <- which(steps$key == "arrival" & steps$stage == 3)[1]
  stopifnot(s$options$strict, r$current_step(s)$key == "arrival")
  s
}
record <- function(name) {
  s <- r$scenario_game(name, logistics = TRUE)
  stopifnot(nrow(s$pool) == 0, s$options$group == 5)
  rows <- list()
  for (key in names(nations)) {
    n <- nations[[key]]
    lines <- if (key == "cw") r$charts[["20.78"]]$C_equipment else r$charts[["20.66"]][[tolower(n)]]
    for (i in seq_along(lines)) {
      row <- lines[[i]]
      total <- sum(vapply(row$periods, function(p) if (is.numeric(p$number)) p$number else 0, numeric(1)))
      id <- paste0(key, i - 1)
      rows[[id]] <- list(item = row$item, available = r$pool_total(s, n, row$item, total))
    }
  }

  # Independent windows chosen to include both early-only and late equipment.
  remaining <- names(rows)
  buys <- list()
  for (turn in c(35, 55, 103)) {
    b <- window(s, turn)
    b <- r$roll_production(b, truck_rolls = c(3, 3, 3), infantry_roll = 6)
    draw <- b$pool$points
    if (turn == 55) b <- r$plan_replacements(b, "trucks", "Medium", 1)
    exempt <- credits(b)
    booked <- character()
    for (key in names(nations)) {
      n <- nations[[key]]
      legal <- r$replacement_limits(n, turn)$item
      for (id in remaining[startsWith(remaining, key)]) {
        item <- rows[[id]]$item
        if (item %in% legal) {
          b <- r$plan_replacements(b, n, item, 1)
          booked <- c(booked, id)
        }
      }
    }
    remaining <- setdiff(remaining, booked)
    if (turn == 103) {
      over <- tryCatch(r$plan_replacements(b, "Commonwealth", "Churchill", 1), rule_violation = identity)
      stopifnot(inherits(over, "rule_violation"), over$case == "20.61")
    }
    buys[[length(buys) + 1]] <- list(turn = turn, draw = draw, exempt = exempt, booked = booked, after = credits(b))
  }
  stopifnot(!length(remaining))

  # §64.74 example. Carry the actual orders over four monthly windows.
  b <- window(s, 31)
  crusader <- numeric()
  for (turn in c(31, 35, 39, 43)) {
    b$clock$turn <- turn
    b <- r$plan_replacements(b, "Commonwealth", "Crusader Mk I", if (turn == 43) 3 else 5)
    crusader <- c(crusader, r$unused_points(b, "commonwealth"))
  }
  opening <- credits(s)
  preplay <- NULL
  if (name == "Short campaign") {
    # The untouched short setup permits orders due on turns 27 and 28.
    cv <- r$plan_replacements(s, "Italian", rows$it16$item, 5, arrival = 27)
    both <- r$plan_replacements(cv, "Italian", rows$it0$item, 25, arrival = 27)
    preplay <- list(credits(cv), credits(both))
  }
  list(name = name, opening = opening, rows = rows, buys = buys, crusader = crusader, preplay = preplay)
}
out <- list(pin = pin, full = record("Full campaign"), short = record("Short campaign"))
cat(jsonlite::toJSON(out, auto_unbox = TRUE, pretty = TRUE), "\n")
