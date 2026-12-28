path <- commandArgs(TRUE)[1]
source("audit/2026-12-26-functions/load.R")
r <- load_rules(path)
out <- list()
out$fort <- vapply(0:2, function(level) r$anti_armor_shift("clear", fortification=level), numeric(1))
out$bombs <- vapply(c("C2117","C2116","C2115"),function(hex) r$abstract_convoy_bombs(2,hex),numeric(1))
s <- r$game_new(r$example_map(),turn=60,stage=1,strict=FALSE)
steps <- r$sequence_of_play(s$options$logistics,s$options$air)
s$clock$step <- which(steps$key=="arrival" & steps$stage==1)[1]
s <- r$add_units(s,366,"D3020")
s$strength$toe[s$strength$unit_id==366] <- 0
s <- r$check_eliminated(s,366)
out$back <- vapply(61:62,function(turn) {
  s$clock$turn <- turn
  u <- r$arrive(s,units=integer())$units
  u$active[u$unit_id==366]
},logical(1))
s <- r$game_new(r$example_map(),strict=FALSE)
s <- r$add_custom_unit(s,"HQ","German","C2005",r$strength_of("h",1,"German"),category="headquarters",stacking=2)
for (name in c("One","Two","Three")) {
  s <- r$add_custom_unit(s,name,"German","C2005",r$strength_of("h",6,"German"),stacking=1)
  s <- r$edit_unit(s,name,attached_to=s$units$unit_id[1],assigned_to=s$units$unit_id[1])
}
out$size <- vapply(list(c(6,6,6),c(6,6,2),c(4,3,3),c(6,2,2),c(2,2,2)),function(n) {
  ids <- s$units$unit_id
  r$fighting_size(s,ids,tibble::tibble(unit_id=ids[-1],toe=n))
},"")
out$limits <- logical(4)
for (turn in 48:51) {
  if(turn==48) game <- r$game_new(turn=48, logistics=TRUE, strict=FALSE)
  game$clock$turn <- turn
  out$limits[turn-47] <- tryCatch({
    game <- r$plan_replacements(game,"German","Armored recce",2)
    TRUE
  },rule_violation=function(e) FALSE)
}
out$guns <- vapply(74:75,function(turn) {
  g <- r$game_new(r$example_map(),turn=turn,strict=FALSE)
  h <- "155th Schutzen Regt HQ"
  g <- r$add_units(g,r$order_of_battle$unit_id[match(h,r$order_of_battle$name)],"C2102")
  g <- r$add_custom_unit(g,"Battery","German","C2102",r$strength_of("5cm Pak 38",8,"German"),category="replacement",stacking=0)
  tryCatch({
    r$augment_anti_tank(r$edit_unit(g,"Battery",training=1),h,"Battery",3)
    TRUE
  },rule_violation=function(e) {stopifnot(e$case=="19.8"); FALSE})
},logical(1))
out$rail <- r$axis_rail_steps()
air <- r$scenario_game("Graziani's Offensive",air=TRUE,strict=FALSE)
out$flak <- vapply(c("Tunis","Gabes","Tripoli","Tripolitania"),function(h) r$get_mark(air,h,"flak points"),0)
cr <- r$scenario_game("Operation Crusader")
out$fields <- vapply(c("Port Said","Kabrit","Abu Seier","Fayid","Ismailia","Deversoir","Ethiopia"),
  function(h) r$offmap_squadrons(cr,h),0)
malta <- c("Takali","Luqa","Safi","Hal Far","Kalafrana","Valetta")
facilities <- function(scenario) {
  w <- r$scenario_game(scenario,air=TRUE,strict=FALSE)$works
  w$level[match(malta,w$hex)]
}
out$late <- facilities("The Last Chance")
out$early <- air$works$level[match(malta,air$works$hex)]
out$unlimited <- vapply(c("Tunis","Gabes","Tripoli","Tripolitania"),function(box) {
  all(is.infinite(unlist(r$dump_capacity(r$dump_place(air,box,"axis")))))
},logical(1))
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
