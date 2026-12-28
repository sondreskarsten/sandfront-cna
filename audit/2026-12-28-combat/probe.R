source("audit/2026-12-26-functions/load.R")
r <- load_rules(commandArgs(TRUE)[1])
out <- list()
field <- function(model="m",side="Commonwealth",n=6) r$strength_of(model,n,side)
start <- function(mode="assault",abstract=FALSE) {
  g <- if(abstract) r$game_new(r$example_map(),strict=FALSE,logistics=FALSE) else r$game_new(r$example_map(),strict=FALSE)
  g$clock$player_a <- "commonwealth"
  g$clock$step <- match(mode,r$sequence_of_play()$key)
  g
}
active <- function(g,who) g$units$active[match(who,g$units$name)]
duel <- function(model="m",stock=TRUE) {
  g <- start(abstract=TRUE) |>
    r$add_custom_unit("Inf","Commonwealth","C2003",field(model),stacking=1) |>
    r$add_custom_unit("Foe","Italian","C2004",field("s","Italian"),stacking=1) |>
    r$add_supply_unit("C2003","commonwealth")
  if(stock) g <- r$add_supply_unit(g,"C2004","axis")
  g
}
fight <- function(g,...) r$close_assault(g,"Inf","C2004",attacker_roll=33,defender_roll=33,
                                          morale_rolls=c(33,33),retreat_path=character(),...)
out$surrender <- unlist(lapply(c(TRUE,FALSE),function(stock) {
  g <- duel(stock=stock)
  c(!active(fight(g,toe=0),"Foe"),!active(fight(g),"Foe"))
}))
out$noRating <- tryCatch({fight(duel("Scorpion",FALSE));"ok"},rule_violation=function(e)e$case)
# 15.29 applies to the combined strength against one destination.
mixed <- function(stock,ids) {
  g <- duel(stock=stock) |>
    r$add_custom_unit("Zero","Commonwealth","C2003",field("Scorpion",n=7),stacking=1)
  g$clock$step <- match("assault",r$sequence_of_play(g$options$logistics,g$options$air)$key)
  stopifnot(r$phasing_side(g)=="commonwealth")
  a <- r$close_assault(g,ids,"C2004",attacker_roll=33,defender_roll=33,
                         morale_rolls=c(33,33),retreat_path=character())
  ammo <- function(s) sum(s$supplies$ammunition[s$supplies$side=="commonwealth"])
  alt <- r$close_assault(r$set_rulings(g,F106="A"),ids,"C2004",attacker_roll=33,defender_roll=33,
                         morale_rolls=c(33,33),retreat_path=character())
  list(surrender="15.15" %in% r$game_log(a,Inf)$case,spent=ammo(g)-ammo(a),f106a=ammo(g)-ammo(alt))
}
out$mixed <- lapply(c(FALSE,TRUE),function(stock)
  lapply(list("Inf",c("Inf","Zero"),c("Zero","Inf")),function(ids) mixed(stock,ids)))
split <- duel(stock=FALSE) |>
  r$add_custom_unit("Zero","Commonwealth","C2003",field("Scorpion",n=7),stacking=1) |>
  r$add_custom_unit("Other","Italian","C2002",field("s","Italian"),stacking=1)
taken <- fight(split)
stopifnot(!active(taken,"Foe"),active(taken,"Other"))
out$separate <- tryCatch({r$close_assault(taken,"Zero","C2002");"ok"},rule_violation=function(e)e$case)
diff <- function(g) {
  lines <- r$game_log(g)
  as.numeric(sub(".*differential (-?[0-9]+),.*","\\1",lines$text[lines$case=="15.79"]))
}
army <- start() |>
  r$add_custom_unit("HQ","Commonwealth","C2003",field(),stacking=2,basic_morale=2) |>
  r$add_custom_unit("Inf","Commonwealth","C2003",field(),stacking=1,basic_morale=-2) |>
  r$add_custom_unit("Foe","Italian","C2004",field("s","Italian"),stacking=1,basic_morale=0)
hq <- army$units$unit_id[1]
lent <- r$edit_unit(army,"Inf",attached_to=hq)
home <- r$edit_unit(lent,"Inf",assigned_to=hq)
out$morale <- vapply(list(home,lent,army,r$set_rulings(lent,F124="B")),function(g) diff(fight(g)),0)
mine <- function(g,h,side) {
  g$works <- dplyr::bind_rows(g$works,tibble::tibble(hex=h,kind="minefield",level=1,max_level=1,side=side))
  g
}
ours <- mine(home,"C2004","commonwealth")
out$mine <- vapply(list(home,ours,mine(home,"C2004","axis"),mine(home,"C2003","axis"),
                        r$set_rulings(ours,F146="B")),function(g) diff(fight(g)),0)
gun <- start("position") |>
  r$add_custom_unit("AT","Italian","C2004",field("47/32 Mod. 37","Italian"),category="anti-tank")
back <- function(g) tryCatch({r$set_position(g,"AT","back");TRUE},rule_violation=function(e) {stopifnot(e$case=="12.11");FALSE})
out$back <- c(back(gun),back(r$set_rulings(gun,F123="B")))
screen <- home |> r$add_custom_unit("AT","Italian","C2004",field("47/32 Mod. 37","Italian"),category="anti-tank")
out$loss <- vapply(list(screen,r$set_rulings(screen,F119="B")),function(g) {
  a <- r$close_assault(g,"Inf","C2004",defender_toe=c(6,0),attacker_roll=66,defender_roll=11,
                        morale_rolls=c(11,11),retreat_path=character())
  n <- a$units$unit_id[match("AT",a$units$name)]
  6-sum(a$strength$toe[a$strength$unit_id==n])
},0)
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
