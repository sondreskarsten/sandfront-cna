source("audit/2026-12-26-functions/load.R")
r <- load_rules(commandArgs(TRUE)[1])
map <- r$printed_map()
probe <- function(convoy=FALSE, reading=NULL, fuel=100, personal=0, here=TRUE) {
  g <- r$game_new(map, strict=FALSE, logistics=TRUE)
  g$clock$player_a <- "commonwealth"
  g$clock$step <- match("movement",r$sequence_of_play()$key)
  if(!is.null(reading)) g <- r$set_rulings(g,F62=reading)
  place <- if(here) "C3824" else "C3823"
  g <- r$add_custom_unit(g,"Tank","Commonwealth","C3824",r$strength_of("A9 Cruiser",7))
  g <- if(convoy) r$add_custom_unit(g,"Truck","Commonwealth",place,trucks=c(0,3,0)) else
    r$add_custom_unit(g,"Foot","Commonwealth",place,r$strength_of("m",6,"Commonwealth"),trucks=c(0,3,0))
  g <- r$put_supplies(g,place,"commonwealth","cargo",as.character(g$units$unit_id[2]),fuel=fuel)
  if(personal>0) g <- r$put_supplies(g,"C3824","commonwealth","load",as.character(g$units$unit_id[1]),fuel=personal)
  g <- r$add_dump(g,"C3824","commonwealth",water=100,stores=100,ammunition=100,fuel=0)
  tryCatch({
    x <- r$move_unit(g,"Tank",c("C3824","C3825"))
    list(to=x$units$hex[1],left=sum(x$supplies$fuel))
  },rule_violation=function(e)list(refused=e$case))
}
out <- list(first=probe(),convoy=probe(TRUE),alternative=probe(TRUE,"A"),dry=probe(fuel=0),
            elsewhere=probe(here=FALSE),split=probe(fuel=9,personal=5),short=probe(fuel=9,personal=4))
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
