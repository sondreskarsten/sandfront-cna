source("audit/2026-12-26-functions/load.R")
r <- load_rules(Sys.getenv("SANDFRONT_RULES"))
set.seed(7)
case <- function(x) tryCatch({force(x); "ok"},rule_violation=function(e) e$case)
stopifnot(r$rule_points$default[r$rule_points$flag == "F214"] == "A")
g <- r$game_new(r$printed_map(c("A","E")),logistics=TRUE,strict=FALSE)
wreck <- function(s,h,model="light truck",nation="Italian",n=2){
  s$vehicles <- tibble::tibble(hex=h,nation=nation,model=model,status="broken down",toe=n,towed_stage=FALSE,towed_phase=FALSE)
  s
}
g <- r$add_custom_unit(g,"Crew","Italian","A2802",r$strength_of("s",6,"Italian"))
g <- wreck(g,"A2802")
trip <- function(s,side="axis") r$tow_vehicles(s,s$vehicles$hex,"light truck","Tripoli",side)
out <- list(
  exit=r$random_orders$tow_vehicles(g,"axis")[[1]]$arguments,
  nofilia=case(trip(wreck(g,"A2703"))),
  other=case(trip(wreck(g,"A2802",nation="Commonwealth"),"commonwealth")),
  variant=case(trip(r$set_rulings(g,F214="B"))),
  distance=unname(sapply(c("A2802","A2703","A2704"),function(h) r$repair_distance(g,h,"axis"))),
  approach=case(r$tow_vehicles(wreck(g,"A2703"),"A2703","light truck","A2802","axis"))
)
cargo <- c(ammunition=3,fuel=5,stores=4,water=7)
loaded <- r$put_cargo(wreck(g,"A2704","medium truck",n=3),"A2704","axis","wreck","broken down trucks",cargo)
partial <- r$tow_vehicles(loaded,"A2704","medium truck","A2703","axis",toe=2)
out$split <- lapply(c("A2704","A2703"),function(h) unname(r$part_of_wreck(partial,h,"axis",1)))
out$whole <- unname(r$part_of_wreck(r$tow_vehicles(loaded,"A2704","medium truck","A2703","axis"),"A2703","axis",1))
for(i in 1:6) {
  g <- trip(g)
  out$stages[i] <- g$vehicles$hex
  stopifnot(case(trip(g))=="21.63")
  if(i==6) out$early <- case(r$repair_vehicles(g,"Tripoli","light truck",place="major",side="axis",roll=1))
  g$vehicles$towed_stage <- g$vehicles$towed_phase <- FALSE
}
g <- r$add_dump(g,"Tripoli","axis",fuel=10,stores=10)
out$offer <- r$random_orders$repair_hex(g,"axis")[[1]]$arguments
fixed <- r$repair_vehicles(g,"Tripoli","light truck",place="major",side="axis",roll=1)
out$repair <- c(sum(fixed$units$light),sum(fixed$supplies$fuel),sum(fixed$supplies$stores))
camp <- r$game_new(g$map,strict=FALSE) |>
    r$add_custom_unit("Foot","Italian","E2020",r$strength_of("s",5,"Italian")) |>
    r$add_custom_unit("Rifles","Commonwealth","E2020",r$strength_of("m",6,"Commonwealth")) |>
    r$surrender_units("Foot","commonwealth") |> r$form_guards("Rifles",1)
out$foot <- r$goes_on_foot(c("infantry","engineer","construction","artillery","tank","infantry"),c(10,10,10,0,25,15))
units <- camp$units
units$apart <- FALSE
out$guard <- tail(r$own_allowance(units,camp$strength),1)
marched <- r$march_prisoners(camp,"E2020","E2024")
sheet <- r$prisoner_sheets(marched,"commonwealth")
out$march <- c(sheet$prisoners$points,sheet$prisoners$cp_spent,sheet$guards$cp_spent)
out$refusals <- c(case(r$march_prisoners(camp,"E2020","E2025")),case(r$march_prisoners(marched,"E2024","E2025")))
sq <- r$game_new(g$map,strict=FALSE) |>
  r$add_custom_unit("1 TDS","Commonwealth","E2020",r$strength_of()[0,],"tank recovery",0) |>
  wreck("E2020","Matilda Mk.II","Commonwealth",4)
out$squad <- r$random_orders$squadron_tow(sq,"commonwealth")[[1]]$arguments[[3]]
out$squadDistance <- unname(sapply(c("E2020","E1920","E2021"),function(h) r$repair_distance(sq,h,"commonwealth")))
out$suggested <- case(r$squadron_tow(sq,"1 TDS","Matilda Mk.II",out$squad,toe=3))
out$tooMany <- case(r$squadron_tow(sq,"1 TDS","Matilda Mk.II","E2021",toe=4))
towed <- r$squadron_tow(sq,"1 TDS","Matilda Mk.II","E2021",toe=2)
lots <- r$vehicle_sheets(towed,"commonwealth")$vehicles
out$loads <- lots$toe[match(c("E2020","E2021"),lots$hex)]
stopifnot(nrow(r$vehicle_sheets(towed,"axis")$vehicles)==0)
out$callbackAgain <- length(r$random_orders$squadron_tow(towed,"commonwealth"))
out$second <- case(r$squadron_tow(towed,"1 TDS","Matilda Mk.II","E2022",toe=1))
cat(jsonlite::toJSON(out,auto_unbox=TRUE,pretty=TRUE), "\n",sep="")
