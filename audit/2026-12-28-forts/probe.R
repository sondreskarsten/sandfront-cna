source("audit/2026-12-26-functions/load.R")
r <- load_rules(commandArgs(TRUE)[1])
map <- r$printed_map()
# Observe the actual shift passed by each order to its chart. Delegate all
# calculations to the pinned checkout, with the native seed 1 reading.
anti <- r$anti_armor_fire
r$anti_armor_fire <- function(raw, shift, phasing, roll) {
  damage <- anti(raw, shift, phasing, roll)
  observed <<- c(shift, damage)
  stopifnot(r$actual_points(raw) == 1)
  damage
}
shell <- r$barrage
r$barrage <- function(points, target, shift, roll, truck_roll, ignore_pins) {
  hit <- shell(points, target, shift, roll, truck_roll, ignore_pins)
  stopifnot(points %in% c(4,7), hit$toe_loss == 0)
  observed <<- c(shift, as.integer(hit$pinned))
  hit
}
shot <- function(from, hex, level, kind, strong=FALSE) {
  g <- r$game_new(map, strict=FALSE)
  g$clock$player_a <- "axis"
  step <- if(kind=="anti") "anti-armor" else "barrage"
  g$clock$step <- match(step,r$sequence_of_play()$key)
  if(!is.na(level)) g$works <- data.frame(hex=hex,kind="fortification",level=level,side="commonwealth")
  gun <- r$strength_of("Matilda Mk.II",6)
  gun$class <- "artillery"
  gun$barrage <- if(strong) 12 else 6
  gun$anti_armor <- 5
  victim <- if(kind=="infantry") r$strength_of("m",6,"Commonwealth") else r$strength_of("Matilda Mk.II",7)
  g <- r$add_custom_unit(g,"Guns","Italian",from,gun)
  g <- r$add_custom_unit(g,"Defence","Commonwealth",hex,victim)
  observed <<- NULL
  if(kind=="anti") g <- r$fire_anti_armor(g,"Guns",hex,toe=2,roll=63) else {
    g <- r$fire_barrage(g,"Guns","Defence",roll=63)
    stopifnot(g$units$pinned[2] == observed[2])
  }
  stopifnot(length(observed)==2)
  observed
}
from <- c(rep("C3823",3),"C4708","E1729","E3513","E1729","E1729")
hex <- c(rep("C3824",3),"C4807","E1829","E3613","E1829","E1829")
level <- c(0,1,2,NA,NA,NA,1,0)
out <- lapply(seq_along(hex),function(i) {
  unlist(lapply(c("anti","armor","infantry"),function(k)shot(from[i],hex[i],level[i],k)))
})

# Detailed orders. The lone round is a personal load, not a shared dump.
defence <- function(ids, owner=NULL, from="C3823", hex="C3824", reply=FALSE) {
  g <- r$game_new(map, strict=FALSE, logistics=TRUE)
  g$clock$player_a <- if(reply) "commonwealth" else "axis"
  g$clock$step <- match("anti-armor",r$sequence_of_play()$key)
  gun <- r$strength_of("Matilda Mk.II",6)
  gun$class <- "artillery"
  gun$anti_armor <- 5
  g <- r$add_custom_unit(g,"Guns","Italian",from,gun)
  if("Tank" %in% ids) g <- r$add_custom_unit(g,"Tank","Commonwealth",hex,r$strength_of("Matilda Mk.II",7))
  if("Foot" %in% ids) g <- r$add_custom_unit(g,"Foot","Commonwealth",hex,r$strength_of("m",6,"Commonwealth"))
  g <- r$add_dump(g,from,"axis",ammunition=10,fuel=100,stores=100,water=100)
  if(!is.null(owner)) g <- r$put_supplies(g,hex,"commonwealth","load",as.character(r$unit_of(g,owner)$unit_id),ammunition=1)
  before <- r$stock(g,from,"axis")$ammunition
  tryCatch({
    after <- r$fire_anti_armor(g,"Guns",hex,toe=2,roll=63)
    list(lost=as.list(after$units$name[!after$units$active]),paid=before-r$stock(after,from,"axis")$ammunition)
  }, rule_violation=function(e) list(refused=e$case))
}
both <- c("Tank","Foot")
detail <- list(tank=defence("Tank"),foot=defence("Foot"),both=defence(both),
               tankRound=defence(both,"Tank"),footRound=defence(both,"Foot"),
               ridge=defence(both,from="C4213",hex="C4313"),
               reply=defence("Tank","Tank",reply=TRUE),
               downhill=defence("Tank","Tank","C4121","C4020",TRUE))
pins <- list(shot("C4708","C4807",NA,"infantry",TRUE),
             shot("E1729","E1829",NA,"infantry",TRUE),
             shot("E3513","E3613",NA,"infantry",TRUE),
             shot("E1729","E1829",2,"infantry",TRUE))
cat(jsonlite::toJSON(list(shots=out,detail=detail,pins=pins),auto_unbox=TRUE))
