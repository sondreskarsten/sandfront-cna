# Extract IDs and values only. Resolve chart names against this Sandfront checkout.
args <- commandArgs(TRUE)
stopifnot(length(args) == 1L || (length(args) == 2L && args[2] == "--stage"))
path <- normalizePath(args[1], winslash = "/", mustWork = TRUE)
git <- function(...) system2("git", c("-C", shQuote(path), ...), stdout = TRUE)
stopifnot(identical(git("rev-parse", "HEAD"), "3899dbec29c22c35050be1d8ff32cf0983a93684"),
          !length(git("status", "--porcelain", "--", "R", "data", "NAMESPACE", "inst/history")))
source("audit/2026-12-26-functions/load.R")
r <- load_rules(path)

# Use the pinned source data without installing a second copy of the package.
r$system.file <- function(..., package) {
  stopifnot(package == "sandfront")
  file.path(path, "inst", ...)
}
h <- r$history_script(continued = TRUE)
j <- r$reenactment_journal(h, dice = "live")
fixed <- r$reenactment_journal(h, dice = "scripted")$fixed
x <- j$script
stopifnot(h$scenario == "The Italian Campaign", identical(sort(x$id), as.numeric(1:91)),
          all(x$index == r$script_stage(x$turn, x$stage)), all(x$on_fail == "retry"),
          nrow(j$fixed) == 0L, all(fixed$site == "start_weather"),
          all(fixed$kind == c("d66", "d6")), nrow(fixed) == 4L,
          all(r$script_stage(fixed$turn, fixed$stage) == rep(x$index[x$action == "weather"], each = 2L)))

chart <- function(name) jsonlite::read_json(paste0("vendor/cna/data/", name, ".json"))
key <- function(n) gsub("[^a-z0-9]", "", tolower(sub("\\^.*", "", n)))
units <- function(n) {
  formations <- chart(paste0("oa/", n))$formations
  unlist(lapply(formations, "[[", "units"), recursive = FALSE)
}
oa <- c(units("it"), units("cw"))
roster <- data.frame(id = vapply(oa, "[[", "", "id"), name = vapply(oa, "[[", "", "name"))
one <- function(match) {
  hits <- which(match)
  stopifnot(length(hits) == 1L)
  hits
}
side <- function(s) ifelse(s == "commonwealth", "cw", s)
readers <- function(tab) lapply(seq_len(nrow(tab)), function(i) setdiff(r$row_units(tab[i, ]), c("", NA)))
actors <- readers(x)
strength <- readers(h$strength)
mobile <- !is.na(x$target) & startsWith(x$target, "unit:")
victims <- sub("^unit:", "", x$target[mobile])
named <- unique(c(unlist(actors), victims, unlist(strength)))
ships <- r$ship_arrivals()
deployed <- unlist(r$scenario_setup(h$scenario)$units)
arrivals <- r$arrival_dates(h$scenario)
oa_r <- r$order_of_battle
entry <- function(n) {
  if (n %in% ships$ship) {
    row <- ships[one(ships$ship == n), ]
    id <- paste0("ship:cw:", key(n))
    return(data.frame(ref = key(n), id = id, due = r$script_stage(row$turn, row$stage)))
  }
  row <- oa_r[one(oa_r$name == n), ]
  id <- roster$id[one(key(roster$name) == key(n))]
  stopifnot(startsWith(id, paste0("unit:", ifelse(row$side == "axis", "it", "cw"), ":")))
  due <- if (row$unit_id %in% deployed) 0 else {
    at <- arrivals[one(arrivals$unit_id == row$unit_id), ]
    r$script_stage(at$arrives_turn, at$arrives_stage)
  }
  data.frame(ref = as.character(row$unit_id), id = id, due = due)
}
links <- do.call(rbind, lapply(named, entry))
stopifnot(!anyDuplicated(links$id), !anyDuplicated(links$ref))
ref <- function(v) links$ref[match(v, named)]
refs <- function(v) lapply(v, function(n) I(ref(n)))

checkpoint <- h$checkpoints
front <- h$front
sites <- unique(c(x$target[!mobile & !is.na(x$target)], checkpoint$place, front$place))
hex <- function(v) unname(vapply(v, function(n) r$place_hex(j, n), ""))
places <- chart("map/places")$places
labels <- vapply(places, "[[", "", "name")
place_id <- function(n) {
  match <- which(tolower(labels) == tolower(n))
  if (!length(match)) return(NA_character_)
  places[[one(tolower(labels) == tolower(n))]]$id
}
location <- data.frame(hex = hex(sites), label = unname(vapply(sites, place_id, "")),
                       explicit = sites %in% h$places$place)
target <- rep(NA_character_, nrow(x))
target[mobile] <- ref(victims)
station <- !mobile & !is.na(x$target)
target[station] <- hex(x$target[station])
required <- lapply(x$requires, function(v) I(if (is.na(v)) numeric() else as.numeric(strsplit(v, ";")[[1]])))
orders <- data.frame(id = x$id, date = x$date, start = x$index, span = x$stages, grace = x$patience,
                     seat = side(x$side), action = x$action, actors = I(refs(actors)), target = target,
                     radius = x$within, outcome = x$outcome, requires = I(required), skip = x$on_blocked == "skip")
stamp <- function(tab) data.frame(date = tab$date, index = r$script_stage(tab$turn, tab$stage))
marks <- function(tab) data.frame(stamp(tab), hex = hex(tab$place))
facts <- list(revision = git("rev-parse", "HEAD"), calendar = r$turn_date(1:20), roster = links,
              locations = location, orders = orders, checkpoints = data.frame(marks(checkpoint), holder = checkpoint$holder),
              front = marks(front), strength = data.frame(stamp(h$strength), actors = I(refs(strength))))
# Exercise the actual journal transitions with only the relevant rows active.
# No historical result is supplied to the engine.
probe <- function(ids, turn, stage) {
  p <- r$reenactment_journal(h, dice = "live")
  p$script <- p$script[p$script$id %in% ids, ]
  p$now <- list(turn = turn, stage = stage)
  p
}
status <- function(p, id) p$script$status[p$script$id == id]
arrive <- function(at, turn, stage) {
  p <- probe(1, turn, stage)
  state <- list(clock = p$now, weather = list(kind = "normal"),
                units = data.frame(name = actors[[1]], active = TRUE, hex = at))
  r$settle_script(p, state)
  status(p, 1)
}
stopifnot(arrive("C4021", 1, 1) == "done", arrive("C4020", 1, 1) == "open",
          arrive("C4020", 2, 1) == "failed")
p <- probe(c(35, 88), 12, 3)
state <- list(clock = p$now, units = data.frame(name = actors[[1]], active = TRUE, hex = "C4021"))
r$open_rows(p, state)
stopifnot(status(p, 35) == "open", status(p, 88) == "waiting")
p$script$attempts[p$script$id == 35] <- 1
r$open_rows(p, state)
stopifnot(status(p, 35) == "open", status(p, 88) == "open")
p <- probe(c(29, 30, 34), 12, 3)
p$script$status[p$script$id == 29] <- "failed"
r$open_rows(p, state)
stopifnot(status(p, 30) == "skipped", status(p, 34) == "open")
p <- probe(65, 15, 1)
r$settle_script(p, list(clock = p$now, weather = list(kind = "normal"),
                        ships = data.frame(ship = actors[[which(x$id == 65)]], current = 1)))
stopifnot(status(p, 65) == "failed") # Unfired bombardment has no extra grace.
for (i in which(x$action == "weather")) {
  p <- probe(x$id[i], x$turn[i], x$stage[i])
  r$settle_script(p, list(clock = p$now, weather = list(kind = "normal")))
  stopifnot(status(p, x$id[i]) == if (x$id[i] == 33) "failed" else "done")
}

if (length(args) == 1L) {
  # The opening comparison checks these same allocations against the
  # legal pool choices in Land and the module gate in Combined.
  limits <- r$supply_unit_limits("supply unit")
  stopifnot(identical(hex(h$setup$place), c("C3922", "C4020", "C3617", "E1829", "A4827")),
            identical(side(h$setup$side), c("cw", "axis", "axis", "cw", "axis")),
            all(h$setup$medium == c(30, 60, 30, 30, 0)), all(h$setup$light == c(0, 0, 0, 0, 30)),
            all(h$setup$heavy == 0), r$motorization_points(30, 0, 0) == 0,
            limits$motorization == 30, limits$ammunition == 40, limits$fuel == 60)
  cat(jsonlite::toJSON(facts, auto_unbox = TRUE, na = "null", digits = NA), "\n", sep = "")
} else {
  # Uninstrumented Land reenactment. Keep the ordinary live dice stream.
  z <- r$reenact_game(h, dice = "live", seed = 7, setup_seed = 7, stages = 1)
  m <- z$measures
  stopifnot(!length(z$stall), isTRUE(z$run$ok), z$run$stages == 1,
            z$run$moves == 23, z$run$combats == 0, z$run$refused == 26,
            nrow(z$setup) == 5, all(z$setup$result == "played"),
            nrow(z$orders) == 12, all(z$orders$result == "played"),
            any(z$orders$row == 1 & z$orders$action == "move_unit"),
            status(z, 1) == "done", status(z, 2) == "done", status(z, 3) == "open",
            status(z, 4) == "done", nrow(m) == 1L, m$turn == 1, m$stage == 1,
            m$due == 4, m$done == 3, m$open == 1, m$failed == 0,
            m$checkpoints == 2, m$checkpoints_met == 2, m$front_gap == 0)
  print(as.data.frame(m[, c("turn", "stage", "due", "done", "open", "failed", "checkpoints_met", "front_gap")]))
}
