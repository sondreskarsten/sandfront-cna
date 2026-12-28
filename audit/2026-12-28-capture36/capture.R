# Native and R controls of the gun and prisoner allocations at C3922.
args <- commandArgs(TRUE)
stopifnot(length(args)==1)
path <- args[1]
git <- function(...) system2("git",c("-C",shQuote(path),...),stdout=TRUE)
stopifnot(identical(git("rev-parse","HEAD"),"d7b9bb404b18a072f49b5802066b9c3b06ebba65"),
          !length(git("status","--porcelain","--","R","data","NAMESPACE","inst/variants")))
source("audit/2026-12-26-functions/load.R")
r <- load_rules(path)
start <- r$scenario_game()
units <- c("1st KRRC","3rd Coldstream Guards","4th Ryl Horse Arty","7th Medium Artillery Regt")
ids <- r$find_unit(start,units)
stopifnot(all(start$units$hex[match(ids,start$units$unit_id)]=="C3922"))
cases <- jsonlite::fromJSON("audit/2026-12-28-capture36/dice.json")
stopifnot(identical(cases$die,1:6))

probe <- function(reading, row, reverse) {
  s <- r$set_rulings(start,F118=reading)
  r$local_rulings(s)
  hit <- r$assault_result(9,row$attack,row$defence,c(NA,row$die))
  roster <- r$strength_in(s,ids)
  raw <- r$assault_loss_points(hit$defender_loss,r$raw_points(roster,"close_assault_defense"),"defender")
  pct <- hit$defender_captured
  guns <- r$strength_in(s,ids[3:4])
  ordinary <- r$raw_beside_guns(raw,guns)
  need <- r$gun_losses(raw)
  stopifnot(raw==6,pct==row$pct,ordinary==if (reading=="A") 6 else 3,need==3)
  # Preserve the 1 KRRC payment and vary only the order of gun rows.
  x <- r$take_losses(s,list(roster),ordinary,"close_assault_defense",pct,"axis","C3922",c("1st KRRC"=3))
  if (reverse) guns <- guns[2:1,]
  apply_guns <- function(base) {
    y <- r$take_losses(x,list(guns),need,"vulnerability",pct,"axis","C3922",earlier=base)
    people <- sum(subset(y$prisoners,hex=="C3922" & side=="axis")$points)
    goods <- subset(y$vehicles,hex=="C3922" & holder=="axis" & status=="captured")
    if (nrow(goods)) stopifnot(goods$model==guns$model[1],goods$toe==1)
    list(people=people,gear=sum(goods$toe))
  }
  as_played <- apply_guns(raw)
  once <- apply_guns(ordinary)
  stopifnot(identical(once,as_played))
  c(once,list(ordinary=ordinary,gun=if (reverse) "7-med" else "4-rha",F118=reading,die=row$die))
}
results <- list()
for (mode in c("A","B")) for (i in seq_len(nrow(cases))) for (reverse in c(FALSE,TRUE))
  results[[length(results)+1]] <- probe(mode,cases[i,],reverse)

# F118 B boundary: a single loss leaves nothing due before the gun
# payment. Passing the full original one as 'earlier' erases the capture
# at 10%. Keep this difference alongside the matched cases.
single <- function(){
  s <- r$set_rulings(start,F118="B")
  r$local_rulings(s)
  guns <- r$strength_in(s,ids[3:4])
  first <- r$raw_beside_guns(1,guns)
  captured <- function(earlier) {
    y <- r$take_losses(s,list(guns),1,"vulnerability",10,"axis","C3922",earlier=earlier)
    sum(subset(y$vehicles,hex=="C3922" & holder=="axis" & status=="captured")$toe)
  }
  stopifnot(first==0,captured(1)==0,captured(first)==1)
  list(original=captured(1),ordinary=captured(first))
}
cat(jsonlite::toJSON(list(rows=results,single=single()),auto_unbox=TRUE))
