args <- commandArgs(TRUE)
source("audit/2026-12-26-functions/load.R")
r <- load_rules(args[1])
s <- r$game_new(r$example_map(), logistics=TRUE, strict=TRUE)
steps <- r$sequence_of_play(TRUE, FALSE)
s$clock$player_a <- "commonwealth"
s$clock$step <- which(steps$key=="construction" & steps$stage==1)[1]
s$clock$stage <- 1
side <- "commonwealth"
h <- "C2002"
s <- r$add_custom_unit(s, "First", "Commonwealth", h, r$strength_of("m", 5, "Commonwealth"))
s <- r$add_custom_unit(s, "Second", "Commonwealth", h, r$strength_of("m", 5, "Commonwealth"))
s <- r$add_custom_unit(s, "Signals", "Commonwealth", h, category="sgsu")
s$units$cp_spent[1] <- r$unit_cpa(s,"First") - 2
outcome <- function(game, unit="First", kind="dummy") {
  tryCatch({
    after <- r$build_dump(game,unit,kind)
    sum(after$units$cp_spent - game$units$cp_spent)
  }, rule_violation=function(e) e$case)
}
two <- function(game,owner=side) {
  for (hex in c("C2005","C2006")) game <- r$add_dump(game,hex,owner,ammunition=5)
  game
}
threat <- function(game) {
  game <- r$add_custom_unit(game,"Panzers","German","C2003",r$strength_of("Pz III H",6,"German"),stacking=2)
  r$add_dump(game,"C2003","axis",ammunition=50,fuel=50)
}
f <- r$put_supplies(s,h,side,"dump",NA_character_,stores=10)
d <- two(s)
enemy <- two(s,"axis")
stopifnot(h %in% r$controlled_hexes(threat(f),"axis"), !(h %in% r$enemy_controlled(threat(f),side)))
out <- list(second=outcome(f,"Second","dump"), tired=outcome(f,"First","dump"),
            weak=outcome(f,"Signals","dump"), blocked=outcome(threat(f),"Second","dump"),
            dummy=outcome(d), dummyWeak=outcome(d,"Signals"), dummyBlocked=outcome(threat(d)),
            one=outcome(r$add_dump(s,"C2005",side,ammunition=5)), used=outcome(r$add_dump(d,"C2007",side,kind="dummy")),
            enemy=outcome(enemy), alternative=outcome(r$set_rulings(enemy,F219="B")))
one <- r$add_custom_unit(f,"Single","Commonwealth",h,r$strength_of("m",1,"Commonwealth"))
out$single <- outcome(one,"Single","dump")
w <- r$add_custom_unit(s,"Sappers","Commonwealth",h,r$strength_of("m",3,"Commonwealth"),category="engineer")
w <- r$add_dump(w,h,side,stores=500,water=500,ammunition=500,fuel=500)
project <- function(game,kind) tryCatch({
  after <- r$begin_construction(game,kind,"Sappers")
  nrow(after$projects)
}, rule_violation=function(e) e$case)
out$mine <- project(w,"minefield")
out$strip <- project(w,"landing strip")
out$mineZone <- project(threat(w),"minefield")
out$stripZone <- project(threat(w),"landing strip")
cat(jsonlite::toJSON(out,auto_unbox=TRUE),"\n",sep="")
