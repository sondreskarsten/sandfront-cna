# Drive actual loss allocation on the same ratings and unit order as the
# Combined tests. The supplied R API addresses units for each allocation.
args <- commandArgs(TRUE)
stopifnot(length(args)==1)
path <- args[1]
git <- function(...) system2("git",c("-C",shQuote(path),...),stdout=TRUE)
stopifnot(identical(git("rev-parse","HEAD"),"d7b9bb404b18a072f49b5802066b9c3b06ebba65"),
          !length(git("status","--porcelain","--","R","data","NAMESPACE","inst/variants")))
source("audit/2026-12-26-functions/load.R")
r <- load_rules(path)

# Seed 23. Three entries can absorb six raw points. Then the surviving
# artillery absorb three more by vulnerability under 15.83.
unit <- c("1st KRRC", "3rd Coldstream Guards", "4th Ryl Horse Arty", "7th Medium Artillery Regt")
models <- c("n", "p", "18/25-pounder Gun", "60-pounder Gun")
s <- r$game_new()
for (i in seq_along(models)){
  strength <- r$strength_of(models[i],6,"Commonwealth")
  s <- r$add_custom_unit(s,unit[i],"Commonwealth","C2002",strength)
}
lose <- function(state,chosen=NULL) {
  r$take_losses(state,list(state$strength),6,"close_assault_defense",0,"axis","C2002",chosen)
}
guns <- function(state) {
  g <- subset(state$strength, unit_id %in% r$find_unit(state,unit[3:4]) & toe>0)
  r$take_losses(state,list(g),r$gun_losses(6),"vulnerability",0,"axis","C2002",earlier=6)
}
a <- lose(s)
b <- lose(s,c("4th Ryl Horse Arty"=6))
stopifnot(identical(as.numeric(s$strength$close_assault_defense),c(2,2,1,0)),
          all(s$strength$vulnerability[3:4]==c(5,7)),
          all(a$strength$toe==c(3,6,6,6)),
          all(b$strength$toe==c(6,6,0,6)),
          all(guns(a)$strength$toe==c(3,6,5,6)),
          all(guns(b)$strength$toe==c(6,6,0,5)))

# Seed 4. Isolate the mixed battery after selecting it. Reversing the two
# weapon rows changes which point goes, even with the same named unit.
mixed <- function(flip=FALSE) {
  guns <- rbind(r$strength_of("75/27 Gun",9,"Italian"),
                r$strength_of("100/17 Howitzer",3,"Italian"))
  x <- r$add_custom_unit(r$game_new(),"Mixed","Italian","C2002",guns)
  table <- if (flip) x$strength[2:1,] else x$strength
  y <- r$take_losses(x,list(table),2,"vulnerability",0,"commonwealth","C2002",c(Mixed=1))
  y$strength$toe
}
stopifnot(all(mixed()==c(8,3)),all(mixed(TRUE)==c(9,2)))
cat(jsonlite::toJSON(list(raw=a$strength$toe,chosen=b$strength$toe,
    follow=guns(a)$strength$toe,priority=guns(b)$strength$toe,
    mixed=mixed(),reverse=mixed(TRUE))))
