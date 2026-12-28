source("audit/2026-12-26-functions/load.R")
r <- load_rules(commandArgs(TRUE)[1])
set.seed(7)
g <- r$scenario_game("The Last Chance",r$printed_map(),logistics=TRUE,air=TRUE)
s <- r$place_free_setup(g)$state
units <- r$combat_units(s)
stopifnot("E3133" %in% units$hex[units$side=="axis"])
military <- function(h) grepl("^[CD]",h) | (startsWith(h,"E") & (r$hex_column(h)<=r$hex_column("E0013") | h=="E3714"))
routes <- s$map$routes
s$map$routes <- routes[routes$type!="railroad" | (military(routes$from)&military(routes$to)),]
# Match the occupied sites, leaving all other counters in place.
ids <- match(c("III/133 Fanterie Bn","528 Artillery Bn","94th Heavy AA Regt"),s$units$name)
stopifnot(identical(s$units$hex[ids],c("D2606","D2610","E3004")))
s$units$hex[ids] <- c("D3231","D3714","E3102")
extract <- function(s,choice){
  r$local_rulings(list(F207=choice))
  s <- r$start_rails(s)
  rail <- r$rail_hexes(s)
  a <- r$combat_units(s,"axis")$hex
  cw <- r$combat_units(s,"commonwealth")$hex
  held <- setdiff(rail[rail%in%a | r$get_mark(s,rail,"rail held")==1],cw)
  left <- held
  viable <- character()
  while(length(left)){
    part <- r$axis_rails(s,left[1])
    stopifnot(length(part)>0)
    left <- setdiff(left,part)
    if(length(part)>=5) viable <- c(viable,part)
  }
  list(held=sort(held),viable=sort(viable),longest=length(r$axis_rails(s)))
}
out <- list(A=extract(s,"A"),B=extract(s,"B"))
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
