# R reference for the four deployment families and the §64.53 production pool.
root <- commandArgs(TRUE)[1]
stopifnot(!is.na(root), dir.exists(root))
git <- function(...) system2("git", c("-C", shQuote(root), ...), stdout = TRUE)
pin <- "d7b9bb404b18a072f49b5802066b9c3b06ebba65"
stopifnot(identical(git("rev-parse", "HEAD"), pin),
          !length(git("status", "--porcelain", "--", "R", "data", "NAMESPACE")))
source("audit/2026-12-26-functions/load.R")
r <- load_rules(root)
sides <- c(axis = "axis", cw = "commonwealth")
counts <- function(t) unname(colSums(t[r$truck_types], na.rm = TRUE))
loose <- lapply(1:4, function(group) {
  p <- r$setup_pool_table(r$scenarios[[group]], logistics = TRUE, air = TRUE)
  lapply(sides, function(side) counts(p[p$side == side & p$kind == "trucks", ]))
})
stopifnot(identical(r$scenario_group("Short campaign"), r$scenario_group("The Race for Tobruk")))
set.seed(7)
opening <- r$scenario_game("Short campaign", r$printed_map(), logistics = TRUE, air = TRUE)
stopifnot(r$scenario_initiative(opening) == "axis",
          opening$clock$turn == 26, opening$clock$stage == 3)
assigned <- r$setup_player(r$place_free_setup(opening)$state)$state
stopifnot(all(counts(r$setup_pools(assigned)) == 0))
units <- assigned$units
for (side in names(sides)) {
  separate <- units$side == sides[[side]] & units$category == "truck"
  stopifnot(all(counts(units[separate, ]) == loose[[2]][[side]]))
}
attached <- lapply(sides, function(side) counts(units[units$side == side & units$category != "truck", ]))
limits <- r$replacement_limits("trucks", 27)
stopifnot(all(tolower(limits$item) == r$truck_types))
pool <- mapply(function(item, total) r$pool_total(assigned, "trucks", item, total),
               limits$item, limits$total, USE.NAMES = FALSE)
out <- list(rules = pin, loose = loose, short = list(attached = attached,
             production = pool, maxPerTurn = limits$max, lead = r$replacement_lead("trucks")))
cat(jsonlite::toJSON(out, auto_unbox = TRUE), "\n", sep = "")
