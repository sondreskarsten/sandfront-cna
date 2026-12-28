source("audit/2026-12-26-functions/load.R")
r <- load_rules(commandArgs(TRUE)[1])
out <- list()
code <- function(expr) tryCatch({force(expr); "ok"},rule_violation=function(e)e$case)
sky <- r$game_new(r$example_map(),air=TRUE,strict=FALSE,turn=57)
works <- function(h,side,kind="airfield",level=6)
  tibble::tibble(hex=h,kind=kind,level=level,max_level=6,side=side)
raid <- sky |>
  r$add_planes("Ju. 87B",9,"C2009","German","Raid") |>
  r$add_planes("Hurricane Mk. I",12,"C2002",squadron="Patrol") |>
  r$add_planes("Hurricane Mk. I",12,"C2002",squadron="Other")
attack <- function(aim) r$fly_mission(raid,"Raid","C2005","bomb",aim=aim)
coast <- r$add_planes(sky,"Blenheim Mk. IV",12,"C2002",squadron="Flight")
out$aim <- vapply(c("port","coastal shipping","unknown"),function(x)
  code(r$fly_mission(coast,"Flight","C2005","bomb",aim=x)),"")
s <- attack("units")
s$works <- works("C2002","commonwealth",level=1)
steps <- r$sequence_of_play(s$options$logistics,s$options$air)
s$options$strict <- TRUE
s$clock$step <- which(steps$key=="air assignment" & steps$stage==1)[1]
s$clock$stage <- 1
s$clock$player_a <- "commonwealth"
held <- r$assign_scramble(s,"Patrol",8)
cap <- function(id,n) r$fly_mission(held,id,"C2005","CAP-O",count=n)
other <- held$planes[held$planes$squadron=="Other",]
stopifnot(code(r$require_capability(held,"Other",other))=="37.24")
up <- r$scramble_planes(held,"Patrol","C2005",roll=1)
out$standby <- c(r$scramblers(held,"Patrol"),r$scramblers(up,"Patrol"),sum(up$planes$count[up$planes$mission %in% "CAP-O"]))
out$cap <- c(code(cap("Patrol",4)),code(cap("Patrol",5)),code(cap("Other",4)),code(r$assign_scramble(held,"Other")),code(r$scramble_planes(s,"Patrol","C2005",roll=1)))
move <- sky
move$works <- works("C2003","axis")
sent <- move |>
  r$add_planes("Bf. 109E",12,"C2009","German","Transfer") |>
  r$add_planes("Hurricane Mk. I",12,"C2002",squadron="Patrol") |>
  r$fly_mission("Transfer","C2003","transfer",count=5) |>
  r$fly_mission("Patrol","C2006","CAP-O")
met <- r$intercept_mission(sent,"Patrol","Transfer",sprintf("C20%02d",9:3),rolls=rep(66,100))
out$cross <- c(sent$planes$count[r$in_transfer(sent,"Transfer")],r$get_mark(met,"Patrol","intercepted"),met$planes$count[r$in_transfer(met,"Transfer")])
move$works <- dplyr::bind_rows(move$works,works("C2005","axis"))
split <- function(h) {
  a <- move |>
    r$add_planes("Bf. 109E",12,"C2009","German","Transfer") |>
    r$fly_mission("Transfer","C2003","transfer",count=5) |>
    r$fly_mission("Transfer",h,"transfer",count=2)
  stopifnot(identical(as.numeric(a$planes$count[r$in_transfer(a,"Transfer")]),c(5,2)))
  list(planes=unname(as.matrix(a$planes[c("count","fuelled","refitted","armed")])),
       excess=code(r$fly_mission(a,"Transfer","C2003","transfer",count=6)))
}
out$split <- lapply(c("C2005","C2003"),split)
night <- sky |>
  r$add_custom_unit("Foot","German","C2005",r$strength_of("m",6,"German")) |>
  r$add_dump("C2005","axis",ammunition=100) |>
  r$add_planes("Wellington Mk. I",12,"C2002",squadron="Dark") |>
  r$add_planes("Blenheim Mk. IV",12,"C2002",squadron="Light")
night$works <- works("C2005","axis","fortification",2)
night <- night |>
  r$fly_mission("Dark","C2005","bomb",aim="fortification",night=TRUE) |>
  r$fly_mission("Light","C2005","bomb",aim="dump")
day <- function(s) r$drop_bombs(s,"Light","dump",roll=33)
dark <- function(s) r$drop_bombs(s,"Dark","fortification",roll=33)
late <- dark(night)
stopifnot(code(r$require_passage(late,which(late$planes$squadron=="Light" & late$planes$mission %in% "bomb")))=="41.44")
out$order <- c(code(dark(day(night))),code(day(dark(night))))
repair <- sky |>
  r$add_planes("Hurricane Mk. I",12,"C2002",squadron="Host") |>
  r$add_planes("Bf. 109E",12,"C2002","Commonwealth","Guest",refitted=0,fuelled=0) |>
  r$add_sgsu("Host","C2002","Commonwealth")
out$refit <- r$ready_planes(repair,"Guest",other_squadron=TRUE,roll=1)$planes$refitted[2]
cr <- r$scenario_game("Operation Crusader")
out$ethiopia <- code(r$add_planes(cr,"Hurricane Mk. I",12,"Ethiopia",squadron="Guest"))
room <- function(s) r$base_room(s,"Abu Seier","commonwealth")
for (b in c("Kabrit","Fayid","Port Said"))
  for (i in seq_len(r$base_room(cr,b,"commonwealth")))
    cr <- r$add_planes(cr,"Hurricane Mk. I",12,b,squadron=paste(b,i))
filled <- r$add_planes(cr,"Hurricane Mk. I",12,"Abu Seier",squadron="Last")
out$room <- c(room(cr),room(filled))
out$full <- c(r$off_map_full(cr),r$off_map_full(filled))
ship <- r$game_new(r$printed_map(),logistics=TRUE,air=TRUE,strict=TRUE,turn=2) |>
  r$add_ship("Valiant","BB",6,12,"Alexandria")
steps <- r$sequence_of_play(TRUE,TRUE)
ship$clock$step <- which(steps$key=="fleet" & steps$stage==1)[1]
ship$clock$stage <- 1
sail <- function(guns,repairing,served) {
  a <- r$set_mark(ship,"Valiant","below half",as.integer(repairing),"game")
  a$ships$current <- guns
  a$ships$in_port <- served
  a$ships$at_sea <- 1
  a <- r$set_mark(a,"Valiant","bombarded",r$stage_index(a)-served-1,"game")
  stopifnot(r$port_stages_served(a,"Valiant",served,1))
  if (served==2) stopifnot(r$ship_may_sail(6,guns,served,1,mending=repairing)==(guns>3 || (guns==3 && !repairing)))
  code(r$sail(a,"Valiant","C4807"))
}
out$ship <- c(sail(2,TRUE,2),sail(3,TRUE,2),sail(3,FALSE,2),sail(4,FALSE,2),sail(6,FALSE,1))
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
