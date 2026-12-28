source("audit/2026-12-26-functions/load.R")
path <- Sys.getenv("SANDFRONT_RULES")
git <- function(...) system2("git",c("-C",shQuote(path),...),stdout=TRUE)
stopifnot(nzchar(path),identical(git("rev-parse","HEAD"),"3a7317f801a2e5466500f9679fcfa5083a1d14fc"),
          !length(git("status","--porcelain","--","R","NAMESPACE","data","inst/variants")))
r <- load_rules(path)
code <- function(expr) tryCatch({force(expr); "ok"}, rule_violation=function(e)e$case)
sky <- function(turn=58) r$game_new(r$example_map(),turn=turn,air=TRUE,logistics=TRUE,strict=FALSE)
add <- function(g,base="C2002") r$add_planes(g,"Hurricane Mk. I",6,base,squadron="33 Sqn")
cr <- r$scenario_game("Operation Crusader")
ethiopia <- function(g) { r$local_rulings(g); code(add(g,"Ethiopia")) }
out <- list(ethiopia=c(ethiopia(sky(34)),ethiopia(sky(35)),ethiopia(cr),ethiopia(r$set_rulings(cr,F218="B"))))
crew <- function(g,h="C2002") r$add_sgsu(g,"33 Sqn",h)
supply <- function(g,water=10) r$add_dump(g,"C2002","commonwealth",fuel=100,water=water,stores=10)
stock <- function(g) as.numeric(r$stock(g,"C2002","commonwealth")[c("fuel","water","stores")])
field <- crew(add(sky()))
# Enter each actual maintenance step with no intervening evaporation.
steps <- r$sequence_of_play(TRUE,TRUE)
upkeep <- function(g) {
  rows <- list()
  for(i in which(steps$key %in% c("air maintenance","strategic maintenance"))) {
    g$clock$step <- i-1L
    g$clock$stage <- steps$stage[i]
    before <- stock(g)
    g <- r$advance(g)
    rows[[length(rows)+1L]] <- before-stock(g)
  }
  rows
}
out$default <- upkeep(supply(field))
out$alternative <- upkeep(supply(r$set_rulings(field,F162="B")))
out$dormant <- upkeep(supply(crew(sky())))
out$away <- upkeep(supply(crew(add(sky(),"C2003"))))
out$offmap <- upkeep(supply(crew(sky(),"Kabrit")))
out$short <- upkeep(supply(field,2))
lost <- field |> r$add_custom_unit("Panzer","German","C2003",r$strength_of("Pz III H",5)) |>
  r$overrun_sgsu("33 Sqn")
out$lost <- upkeep(supply(lost))
out$captured <- list(qty=sum(lost$planes$count[lost$planes$side=="axis"]),
                     usable=r$get_mark(lost,"captured 33 Sqn","usable from"),
                     replacement=vapply(58:60,function(t) {
                       lost$clock$turn <- t
                       code(crew(lost,"C2008"))
                     },character(1)))
out$limit <- vapply(c(10,11),function(n){
  g <- sky() |> r$add_planes("Bf. 109E",n,"C2009","German","JG") |>
    r$add_sgsu("JG","C2009","German")
  code(r$add_sgsu(g,"Next","Tripoli","German"))
},character(1))
# Give the aircraft their own fuel and ammunition but no crew water.
repair <- function(logistics) {
  g <- field
  g$options$logistics <- logistics
  g$planes$refitted <- 5
  if (logistics) {
    g$planes$fuelled <- g$planes$armed <- 5
    g <- r$add_dump(g,"C2002",ammunition=100,fuel=100,stores=10)
  }
  g$clock$step <- which(steps$key=="air maintenance")[1]-1L
  g$clock$stage <- 1L
  g <- r$advance(g) |> r$ready_planes("33 Sqn",roll=1)
  as.numeric(g$planes[c("refitted","fuelled","armed")])
}
out$dry <- repair(TRUE)
out$abstract <- repair(FALSE)
# First actual maintenance, either at stage 1 or directly at stage 2.
cost <- function(i) {
  g <- supply(field)
  g$planes$refitted <- 5
  g$clock$step <- which(steps$key=="air maintenance")[i]-1L
  g$clock$stage <- i
  after <- r$advance(g) |> r$ready_planes("33 Sqn",roll=1)
  stock(g)-stock(after)
}
out$early <- cost(1L)
out$late <- cost(2L)
out$borrowed <- vapply(c(5,3),function(d)r$refit_squadron(2,other_squadron=TRUE,roll=d),numeric(1))
cat(jsonlite::toJSON(out,auto_unbox=TRUE))
