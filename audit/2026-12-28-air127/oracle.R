source("audit/2026-12-26-functions/load.R")
r <- load_rules(commandArgs(TRUE)[1])
code <- function(expr) tryCatch({force(expr); "ok"},rule_violation=function(e)e$case)
out <- list()
sky <- r$game_new(r$example_map(),air=TRUE,strict=FALSE,turn=57)
foot <- r$add_custom_unit(sky,"Foot","German","C2005",r$strength_of("m",6,"German"))
out$ground <- vapply(c("Malta","Tripoli","C2006"),function(h) code(r$move_unit(foot,"Foot",h)),"")
night <- foot |>
  r$add_dump("C2005","axis",ammunition=100) |>
  r$add_planes("Wellington Mk. I",6,"C2002",squadron="Dark") |>
  r$add_planes("Blenheim Mk. IV",6,"C2002",squadron="Light")
night$works <- tibble::tibble(hex="C2005",kind="fortification",level=2,max_level=6,side="axis")
night <- night |>
  r$fly_mission("Dark","C2005","bomb",aim="fortification",night=TRUE) |>
  r$fly_mission("Light","C2005","bomb",aim="dump")
dark <- function(s) r$drop_bombs(s,"Dark","fortification",roll=33)
day <- function(s) r$drop_bombs(s,"Light","dump",roll=33)
out$night <- c(code(dark(night)),code(dark(day(night))),code(dark(r$abort_mission(night,"Light"))),
  code(dark(r$abort_mission(night,"Light",5))))
plane <- purrr::detect(unique(r$aircraft$plane),function(p)
  r$mission_capable(p,"strafe and bomb") && r$plane_spec(p)$nation[1]=="Commonwealth")
dual <- foot |>
  r$add_custom_unit("Other","German","C2005",r$strength_of("m",3,"German")) |>
  r$add_planes(plane,6,"C2002",squadron="Dual") |>
  r$fly_mission("Dual","C2005","strafe and bomb",aim="infantry")
bomb <- function(s) r$drop_bombs(s,"Dual","units",units="Foot",roll=33)
strafe <- function(s,id) r$strafe_target(s,"Dual","infantry",units=id,roll=33)
out$dual <- c(plane,code(bomb(dual)),code(strafe(dual,"Foot")),code(r$drop_bombs(dual,"Dual","dump",roll=33)),
  code(strafe(bomb(dual),"Foot")),code(strafe(bomb(dual),"Other")),
  code(bomb(strafe(dual,"Foot"))),code(bomb(strafe(dual,"Other"))))
cap <- r$add_planes(sky,"Hurricane Mk. I",12,"C2002",squadron="Watch")
road <- r$add_custom_unit(sky,"Column","German","Tripoli",r$strength_of("m",6,"German"))
out$road <- code(r$off_map_move(road,"Column","Tripolitania"))
pair <- r$add_planes(cap,"Hurricane Mk. I",5,"C2002",squadron="Small")
out$counts <- lapply(c(1.5,2),function(n)c(
  code(r$fly_mission(cap,"Watch","C2005","CAP-O",count=n)),
  code(r$assign_scramble(cap,"Watch",n)),code(r$abort_mission(night,"Light",n)),
  code(r$reassign_planes(pair,"Watch","Small",n))))
joined <- r$reassign_planes(pair,"Watch","Small",2)$planes
out$joined <- vapply(c("Watch","Small"),function(q)sum(joined$count[joined$squadron==q]),numeric(1))
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
