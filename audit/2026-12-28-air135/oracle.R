source("audit/2026-12-26-functions/load.R")
r <- load_rules(commandArgs(TRUE)[1])
code <- function(expr) tryCatch({force(expr); "ok"},rule_violation=function(e)e$case)
sky <- r$game_new(r$example_map(),air=TRUE,strict=FALSE) |>
  r$add_custom_unit("Flak","German","C2005",r$strength_of("Heavy (88mm Flak)",6,"German")) |>
  r$add_planes("Hurricane Mk. I",12,"C2002",squadron="33 Sqn") |>
  r$assign_pilot("33 Sqn",4) |>
  r$fly_mission("33 Sqn","C2005","strafe")
flak <- function(g){
  set.seed(1)
  vapply(seq_len(40),function(i)r$fire_flak(g,"C2005","axis",rolls=rep(66,4))$pilots$down,TRUE)
}
a <- flak(sky)
b <- flak(r$set_rulings(sky,F150="B"))
out <- list(air=list(
  remaining=r$fire_flak(sky,"C2005","axis",rolls=rep(66,4))$planes$count,
  down=c(sum(a),sum(b)),trials=length(a)))
opening <- r$game_new(r$example_map(),strict=FALSE) |>
  r$advance_to("movement","commonwealth")
field <- opening |>
  r$add_custom_unit("LRDG 1","Commonwealth","C2002",r$strength_of()[0,],"raider",0) |>
  r$add_custom_unit("Panzers","German","C2104",r$strength_of("Pz III H",6,"German"),stacking=2)
id <- r$unit_of(field,"LRDG 1")$unit_id
field <- field |> r$set_mark(id,"raider fuel",1,"game") |> r$set_mark(id,"raider water",1,"game")
walk <- function(game,roll,h="C2003")r$move_unit(game,id,h,rolls=roll)
cliff <- r$set_units(field,id,hex="C3425")
cliff$map <- r$printed_map()
two <- c("C2003","C2103")
out$motion <- list(
  survived=c(r$unit_of(walk(field,4),id)$active,r$unit_of(walk(field,6),id)$active,
    r$unit_of(walk(field,c(4,6),two),id)$active,r$unit_of(walk(field,c(3,3),two),id)$active),
  missing=code(walk(field,4,two)),
  cap=code(walk(r$set_units(field,id,cp_spent=50),4)),
  occupied=code(walk(field,1,c("C2003","C2104"))),
  cliff=c(code(walk(cliff,4,"C3526")),code(walk(cliff,4,"C3424"))))
hq <- opening |>
  r$add_custom_unit("Staff","Commonwealth","C2002",category="headquarters",stacking=1) |>
  r$add_custom_unit("Panzers","German","C2104",r$strength_of("Pz III H",6,"German"),stacking=2)
army <- hq |> r$add_custom_unit("Foot","Commonwealth","C2002",r$strength_of("m",6,"Commonwealth"))
army <- r$set_units(army,r$unit_of(army,"Foot")$unit_id,attached_to=r$unit_of(army,"Staff")$unit_id)
out$motion$hq <- lapply(list(hq,army),function(g) list(
  offered="C2003" %in% r$legal_moves(g,"Staff")$hex,
  applied=code(r$move_unit(g,"Staff","C2003"))))
foot <- opening |>
  r$add_custom_unit("Foot","Commonwealth","C2002",r$strength_of("m",6,"Commonwealth"))
pins <- function(s){
  f <- r$unit_of(s,"Foot")$unit_id
  c(code(r$move_unit(s,f,"C2003")),
    code(r$move_unit(r$set_units(s,f,pinned=TRUE),f,"C2003")),
    code(r$move_unit(r$set_units(s,f,air_pinned=TRUE),f,"C2003")))
}
out$motion$pins <- list(clear=pins(foot),watched=pins(r$add_custom_unit(foot,"Panzers",
  "German","C2004",r$strength_of("Pz III H",6,"German"),stacking=2)))
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
