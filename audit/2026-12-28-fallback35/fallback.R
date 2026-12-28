# Partial R control for the recorded assault. Use the actual opening roster.
# Only the Combined engine plays the orders, retreat and next barrage.
args <- commandArgs(TRUE)
stopifnot(length(args)==1)
path <- args[1]
git <- function(...) system2("git",c("-C",shQuote(path),...),stdout=TRUE)
stopifnot(identical(git("rev-parse","HEAD"),"d7b9bb404b18a072f49b5802066b9c3b06ebba65"),
          !length(git("status","--porcelain","--","R","data","NAMESPACE","inst/variants")))
source("audit/2026-12-26-functions/load.R")
r <- load_rules(path)
versions <- read.csv(file.path(path,"inst","variants","versions.csv"))$version
stopifnot(setequal(versions,c("spi-1979","vassal-2.1.0","valefisk-video")))
units <- c("1st KRRC","3rd Coldstream Guards","4th Ryl Horse Arty","7th Medium Artillery Regt")
models <- c("n","p","18/25-pounder Gun","60-pounder Gun")

compare <- function(version) {
  s <- r$scenario_game(version=version)
  r$local_rulings(s)
  flags <- unlist(r$resolved_rulings(s,played=TRUE))
  stopifnot(all(flags[c("F118","F119","F120")]=="A"))
  ids <- r$find_unit(s,units)
  roster <- r$strength_in(s,ids)
  stopifnot(all(s$units$hex[match(ids,s$units$unit_id)]=="C3922"),
            all(roster$model==models[c(2,1,3,4)]),all(roster$toe==6))
  toe <- function(g) g$strength$toe[match(ids,g$strength$unit_id)]
  # Final column +9, no attacker capture die. The eligible defenders
  # remaining in the loss pool have a combined defence rating of 30.
  hit <- r$assault_result(9,53,31,c(NA,3))
  strength <- r$raw_points(roster,"close_assault_defense")
  raw <- r$assault_loss_points(hit$defender_loss,strength,"defender",hit$overrun)
  pct <- hit$defender_captured
  need <- r$gun_losses(raw)
  stopifnot(strength==30,hit$defender_loss==20,raw==6,need==3,pct==33)
  # Preserve the already resolved first question in the Rust save. The
  # two infantry rows happen to be reversed in R's initial unit table.
  settle_raw <- function(chosen=NULL) r$take_losses(s,list(roster),raw,
    "close_assault_defense",pct,"axis","C3922",chosen)
  original <- settle_raw()
  x <- settle_raw(c("1st KRRC"=3))
  stopifnot(all(toe(original)==c(6,3,6,6)),all(toe(x)==c(3,6,6,6)))
  guns <- r$strength_in(x,ids[3:4])
  stopifnot(all(guns$vulnerability==c(5,7)),r$raw_beside_guns(raw,guns)==raw)
  settle <- function(rows) {
    end <- r$take_losses(x,list(rows),need,"vulnerability",pct,"axis","C3922",earlier=raw)
    p <- subset(end$prisoners,hex=="C3922" & side=="axis")
    gear <- subset(end$vehicles,hex=="C3922" & holder=="axis" & status=="captured")
    stopifnot(nrow(p)==1,p$points==1,nrow(gear)==1,
              gear$toe==1,gear$model==rows$model[1])
    list(toe=toe(end),prisoners=p$points,equipment=gear$model)
  }
  list(strength=strength,raw=raw,needed=need,pct=pct,
       first=settle(guns),reversed=settle(guns[2:1,]))
}
by_version <- lapply(versions,compare)
stopifnot(all(vapply(by_version,identical,logical(1),by_version[[1]])))
cat(jsonlite::toJSON(list(versions=versions,result=by_version[[1]]),auto_unbox=TRUE))
