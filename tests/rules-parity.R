# R oracle for the paired WASM checks. Send only numeric/identifier results.
source("audit/2026-12-26-functions/load.R")
r <- load_rules(commandArgs(TRUE)[1])
set.seed(7)
listed <- r$scenario_list()
# Starts in group 2 use a random March issue for German pilots.
# Compare all permitted 2d6 outcomes instead of equating unrelated RNGs.
german_pilots <- lapply(2:12,function(roll)
  unname(r$pilots_arriving("German",r$date_turn(1941,3,1),roll)))
# Short campaign occurs under two groups. scenario_list keeps the later row.
starts <- lapply(seq_len(nrow(listed)), function(i) {
  name <- listed$name[i]
  group <- r$scenario_group(name)$group
  air <- r$scenario_planes(name)
  fleet <- r$scenario_ships(name)
  pilots <- r$pilots_listed(NULL,r$scenario_group(name))
  list(name=name, group=group, turn=listed$start_turn[i], stage=listed$start_stage[i],
       pilots=pilots,planes=air[c("side","plane","area","count","refitted")],
       ships=fleet[c("ship","type","gun","aa")],
       ports=setNames(lapply(c("Tobruk","Benghazi","Tripoli","Alexandria","Aboukir"),
                function(p) c(r$port_spec(p)$level,r$starting_port_level(p,group))),
                c("Tobruk","Benghazi","Tripoli","Alexandria","Aboukir")))
})
calendar <- lapply(1:111,function(turn) {
  rate <- r$convoy_level(turn)
  list(turn=turn, rate=rate, min=if (is.na(rate)) 0 else r$convoy_tonnage(rate,1),
       lanes=r$convoy_lanes(turn)$lane)
})
distance <- expand.grid(base=c("Malta","Crete","Italy","Sicily"),lane=1:6,stringsAsFactors=FALSE)
distance$range <- mapply(r$lane_distance,distance$lane,distance$base)
fuel <- expand.grid(model=c("Pz IV D","Matilda Mk.II"),points=c(1,2,5),
                    cp=c(0,0.5,1,4.5,5,5.5,10,12,15,20),stringsAsFactors=FALSE)
fuel$cost <- mapply(function(model,points,cp) r$fuel_use(r$strength_of(model,points),cp),
                    fuel$model,fuel$points,fuel$cp)
movement <- list(from="C4020",to="C4021")
movement$distance <- r$hex_distance(movement$from,movement$to)
movement$step <- r$path_cost(r$printed_map(),c(movement$from,movement$to),mover="foot")
movement$climb <- r$path_cost(r$printed_map(),c("C4021","C3921"),mover="motorized")
dummies <- expand.grid(nation=c("Commonwealth","Italian"),in_play=0:3,in_hex=0:1,stores=c(9,10,11),stringsAsFactors=FALSE)
dummies$allowed <- do.call(mapply,c(list(FUN=r$dummy_tanks_allowed),dummies))
# A controlled two-unit class to test one change at a time.
foot <- function(n) {
  row <- r$strength_of("Matilda Mk.II",n)
  row$model <- row$class <- "infantry"
  row
}
school <- r$game_new(strict=FALSE) |>
  r$add_custom_unit("A","Commonwealth","E1730",foot(4),basic_morale=1) |>
  r$add_custom_unit("B","Commonwealth","E1730",foot(6),basic_morale=1) |>
  r$edit_unit("A",morale=0)
instructor <- expand.grid(n=1:6,morale=0:1,type=c("infantry","tank"),stringsAsFactors=FALSE)
instructor$can <- mapply(function(n,morale,type) {
  s <- r$edit_unit(school,"B",morale=morale,category=type)
  s$strength$toe[s$strength$unit_id==s$units$unit_id[2]] <- n
  length(r$instructors(s,s$units[1,]))>0
},instructor$n,instructor$morale,instructor$type)
recce <- expand.grid(turn=c(38,39,40),code=c("ff","gg"),stringsAsFactors=FALSE)
recce$eligible <- mapply(function(turn,code) r$recce_upgrade_ok(id_code=code,turn=turn),
                         recce$turn,recce$code)
climate <- r$turn_season(1:111)
# Isolate the Combined store debit and patrol ammo/fuel from movement.
purchase <- lapply(c(0,9,10,11,20), function(stores) {
  before <- r$game_new(logistics=TRUE,strict=FALSE) |>
    r$add_custom_unit("A","Commonwealth","C3919",foot(4)) |>
    r$add_dump("C3919",stores=stores)
  after <- tryCatch(r$place_dummy_tanks(before,"C3919"),rule_violation=function(e) NULL)
  list(stores=stores,allowed=!is.null(after),
       left=if(is.null(after)) stores else r$stock(after,"C3919","commonwealth")$stores)
})
patrol <- lapply(1:2, function(points) {
  cost <- r$patrol_supplies(points)
  list(points=points,ammo=cost$ammunition,fuel=cost$fuel)
})
cat(jsonlite::toJSON(list(german=german_pilots,purchase=purchase,patrol=patrol,instructor=instructor,recce=recce,climate=climate,starts=starts,calendar=calendar,distance=distance,fuel=fuel,
   movement=movement,dummies=dummies,price=r$dummy_tank_values()$stores),auto_unbox=TRUE,na="null"))
