source("audit/2026-12-26-functions/load.R")
r <- load_rules(commandArgs(TRUE)[1])
map <- r$printed_map()
record <- function(s, choice=NULL){
  if(!is.null(choice))s <- r$set_rulings(s,F207=choice)
  r$local_rulings(s)
  s <- r$start_game(s)
  rails <- r$rail_hexes(s)
  ax <- r$combat_units(s,"axis")$hex
  cw <- r$combat_units(s,"commonwealth")$hex
  held <- setdiff(rails[rails %in% ax | r$get_mark(s,rails,"rail held")==1],cw)
  list(reading=r$ruling("F207"),network=length(rails),occupied=sort(intersect(rails,ax)),
       held=sort(held),longest=length(r$axis_rails(s)))
}
for(name in r$scenario_list()$name){
  message(name)
  set.seed(7)
  s <- r$scenario_game(name,map,logistics=TRUE,air=TRUE)
  s <- r$setup_player(r$place_free_setup(s)$state)$state
  tryCatch({
    a <- record(s)
    b <- record(s,"B")
    cat(jsonlite::toJSON(list(name=name,default=a,alternative=b),auto_unbox=TRUE),"\n")
  },error=function(e)message(conditionMessage(e)))
}
