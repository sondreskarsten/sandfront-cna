# Reproduce the setup boundaries added by sandfront-rules #95 on its printed map.
root <- Sys.getenv("SANDFRONT_RULES")
stopifnot(nzchar(root))
git <- function(...) system2("git",c("-C",shQuote(root),...),stdout=TRUE)
stopifnot(identical(git("rev-parse","HEAD"),"15c342cad04e06f800bce5d1847d7692d3af5384"),
          !length(git("status","--porcelain","--","R","data","NAMESPACE")))
source("audit/2026-12-26-functions/load.R")
r <- load_rules(root)
map <- r$printed_map()
scenario <- function(name) r$scenario_game(name,map,logistics=TRUE,air=TRUE)
totals <- function(rows) unname(colSums(rows[c("light","medium","heavy")]))
cw <- function(rows, key, value) rows[rows$side=="commonwealth" & rows[[key]]==value,]
set.seed(7)
crusader <- r$setup_pools(scenario("Operation Crusader"))
stopifnot(!any(grepl("max_within", crusader$pool)))
out <- list(crusader=totals(cw(crusader,"kind","trucks")))
set.seed(7)
short <- r$setup_player(r$place_free_setup(scenario("Short campaign"))$state)$state
counts <- c("real","dummy","ammunition","fuel","stores","water","light","medium","heavy")
stopifnot(sum(as.matrix(r$setup_pools(short)[counts]),na.rm=TRUE)==0)
out$short <- totals(cw(short$units,"category","truck"))
set.seed(7)
last <- r$place_free_setup(scenario("The Last Chance"))$state
last$setup_pools <- subset(last$setup_pools, kind=="minefield")
for (i in seq_len(41)) {
  offers <- r$setup_orders$works(last)
  if (!length(offers)) break
  placed <- r$carry_out(last,offers[[1]])
  stopifnot(is.na(placed$case))
  last <- placed$state
}
stopifnot(sum(last$setup_pools$real+last$setup_pools$dummy)==0)
mines <- subset(last$works,grepl("minefield",kind))
out$mines <- c(table(mines$kind,mines$side))
listed <- r$setup_area(last$setup_pools$area[last$setup_pools$pool=="minefields" &
                                                last$setup_pools$side=="axis"])$hexes
stopifnot(length(listed)==14,all(listed %in% mines$hex[mines$side=="axis"]),
          !r$construction_site_ok("minefield","rough"))
out$listed <- sort(listed,method="radix")
out$rough <- intersect(out$listed,map$hexes$hex[map$hexes$terrain=="rough"])
stopifnot(length(out$rough)>0)
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
