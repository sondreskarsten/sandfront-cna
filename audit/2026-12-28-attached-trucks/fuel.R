# Live rules evidence for the Land §32.24 movement tests.
# Rscript --vanilla audit/2026-12-28-attached-trucks/fuel.R <rules checkout>
args <- commandArgs(TRUE)
stopifnot(length(args) == 1L)
git <- function(...) system2("git", c("-C", shQuote(args[1]), ...), stdout = TRUE)
stopifnot(identical(git("rev-parse", "HEAD"), "0311d0d0121504ce8ebb7a83788c0328b8b4078b"),
          !length(git("status", "--porcelain")))
source("audit/2026-12-26-functions/load.R")
r <- load_rules(args[1])
phase_h <- function(s) {
  s$options$strict <- TRUE
  s$clock$step <- which(r$sequence_of_play()$key == "truck convoy")[1]
  s$clock$stage <- 1
  s$clock$player_a <- "axis"
  s
}
fixture <- function(fuel, ammunition = 40, kind = "supply unit") {
  s <- r$game_new(strict = FALSE)
  if (kind == "dummy supply unit") {
    for (i in 1:3) s <- r$add_supply_unit(s, "C2005", "axis", name = paste0("P", i))
  }
  s |>
    r$add_supply_unit("C2002", "axis", ammunition = ammunition, fuel = fuel, kind = kind,
                      motorization = if (kind == "dummy supply unit") 6 else 30, name = "S1")
}
drive <- function(s) r$move_supply_unit(phase_h(s), "S1", "C2003")
one <- drive(fixture(50))
two <- r$move_supply_unit(one, "S1", "C2004")
stopifnot(r$supply_units(one, "axis")$fuel == 49, r$supply_units(two, "axis")$fuel == 49)
# Apply the stage-end expiry used by sequence.R and select the next convoy window.
fresh <- r$clear_marks(two, "stage")
fresh$clock$stage <- 2
fresh$clock$step <- which(r$sequence_of_play()$key == "truck convoy" &
                           r$sequence_of_play()$stage == 2)[1]
again <- r$move_supply_unit(fresh, "S1", "C2003")
stopifnot(r$supply_units(again, "axis")$fuel == 48)
local <- fixture(0) |> r$add_supply_unit("C2002", "axis", fuel = 15, name = "S2") |> drive()
stock <- r$supply_units(local, "axis")
stopifnot(stock$hex[stock$name == "S1"] == "C2003", stock$fuel[stock$name == "S2"] == 14)
blocked <- fixture(0) |> r$add_supply_unit("C2003", "axis", fuel = 15, name = "S2")
e <- tryCatch(drive(blocked), rule_violation = identity)
stopifnot(inherits(e, "rule_violation"), grepl("[32.24]", conditionMessage(e), fixed = TRUE))
empty <- drive(fixture(1, 0))
stopifnot(nrow(r$supply_units(empty, "axis")) == 0)
dummy <- drive(fixture(0, 0, "dummy supply unit"))
d <- r$supply_units(dummy, "axis")
stopifnot(sum(d$name == "S1" & d$hex == "C2003") == 1)
cat("§32.24 passed. 50 to 49 to 49, then 48 next stage, local payer 15 to 14, nonlocal refused, empty removed, dummy free.\n")
