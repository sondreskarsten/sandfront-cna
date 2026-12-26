# R oracle for the paired WASM checks. Send only numeric/identifier results.
source("audit/2026-12-26-functions/load.R")
r <- load_rules(commandArgs(TRUE)[1])
listed <- r$scenario_list()
# Short campaign occurs under two groups. scenario_list keeps the later row.
starts <- lapply(seq_len(nrow(listed)), function(i) {
  name <- listed$name[i]
  group <- r$scenario_group(name)$group
  air <- r$scenario_planes(name)
  fleet <- r$scenario_ships(name)
  list(name=name, group=group, turn=listed$start_turn[i], stage=listed$start_stage[i],
       planes=air[c("side","plane","area","count","refitted")],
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
cat(jsonlite::toJSON(list(starts=starts,calendar=calendar,distance=distance,fuel=fuel,
   movement=movement,dummies=dummies,price=r$dummy_tank_values()$stores),auto_unbox=TRUE,na="null"))
