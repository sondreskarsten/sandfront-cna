args <- commandArgs(TRUE)
stopifnot(length(args)==2L)
source("audit/2026-12-26-functions/load.R")
out <- "audit/2026-12-28-functions/update127"
read_tree <- function(path,pin) {
  git <- function(...) system2("git", c("-C",shQuote(path),...),stdout=TRUE)
  stopifnot(identical(git("rev-parse","HEAD"),pin), !length(git("status","--porcelain")))
  ns <- load_rules(path)
  values <- Filter(is.function,mget(ls(ns,all.names=TRUE),ns))
  for(key in c("random_orders","setup_orders","sheet_makers")){
    group <- ns[[key]]
    if(length(group)) values <- c(values,setNames(group,paste0(key,"$",names(group))))
  }
  stopifnot(!anyDuplicated(names(values)))
  sites <- vapply(values,function(f){
    ref <- attr(f,"srcref")
    paste0(basename(attr(ref,"srcfile")$filename),":",ref[1])
  },"")
  code <- vapply(values,function(f) paste(deparse(f,control=c("keepInteger","keepNA","niceNames"),width.cutoff=500L),collapse="\n"),"")
  list(ns=ns,sites=sites,code=code)
}
a <- read_tree(args[1],"3a7317f801a2e5466500f9679fcfa5083a1d14fc")
b <- read_tree(args[2],"f12ea7437c367747acb0814c368a6b9841635979")
keys <- sort(union(names(a$code),names(b$code)),method="radix")
before <- a$code[keys]
after <- b$code[keys]
result <- ifelse(is.na(after),"removed",ifelse(is.na(before),"added",ifelse(before!=after,"changed","same")))
print(table(result))
rows <- data.frame(name=keys,before=unname(a$sites[keys]),after=unname(b$sites[keys]),status=unname(result))
rows <- rows[result!="same",]

# Each classification identifies the behavior checked, not every caller of a helper.
groups <- list(
  air_counts=c("abort_mission","assign_scramble","fly_mission","reassign_planes","whole_planes"),
  air_target=c("regular_waits","drop_bombs"),
  movement="move_unit",
  rail=c("start_game","start_rails"),
  assignment=c("assign_unit","same_month","replace_counters","join_panzer_division"),
  commander="random_orders$assign_unit",
  setup=c("setup_notation","assign_as_listed","formation_named","put_entry"),
  replay=c("leader_of","reenact_move","script_orders","way_towards"),
  trucks=c("goes_on_foot","own_allowance","towed_classes"),
  caches=c("derive_units","unit_facts"),
  edition=c("active_version","local_rulings","overlaid","tab","version_cells","version_tables","versions","rules_hash","simulation_start"),
  ports=c("starting_port_level","tobruk_start"),
  setup_cell=c("scenario_game","scenario_setup","set_up_key","set_up_place","set_up_places"),
  air_cell=c("sgsu_cpa","start_air"),
  schedule=c("arrival_dates","arrival_schedule","printed_arrivals"),
  selby=c("selby_disbanded","selby_force"),
  training="train_replacements",
  stack=c("add_units","arrive","counter_stacking","require_benghazi","return_unit")
)
assessment <- c(
  air_counts="paired cases, whole aircraft",
  air_target="partial, shared primary and day first",
  movement="paired cases, separate box order",
  rail="default scope only, F207 B absent",
  assignment="paired cases, optional shifts replace forced transfers",
  commander="partial, distinct commander policy",
  setup="26d Crusader gap, Last Chance matches",
  replay="partial, native orders without R script policy",
  trucks="default sample only, F127 B absent",
  caches="different architecture, no version or F127 B switch",
  edition="no R overlay selector or overlay hash",
  ports="fixed native port model, no overlay",
  setup_cell="fixed setup, no placement overlay",
  air_cell="fixed flak and USAAF values, no overlay",
  schedule="fixed arrivals, no schedule overlay",
  selby="fixed GT21 stage 3, no overlay",
  training="native training, no overlay",
  stack="native stacking, no overlay"
)
links <- unlist(groups,use.names=FALSE)
stopifnot(!anyDuplicated(links),setequal(links,rows$name),setequal(names(groups),names(assessment)))
rows$area <- rep(names(groups),lengths(groups))[match(rows$name,links)]
rows$scope <- unname(assessment[rows$area])

r <- b$ns
# Exercise the accessor and verify all published cells in both directions.
cells <- r$version_overlays
stopifnot(nrow(cells)==22, length(unique(cells$table))==8)
get_cells <- function(version){
  old <- options(sandfront.version=version,sandfront.rulings=list())
  on.exit(options(old))
  stopifnot(r$active_version()==version)
  vapply(seq_len(nrow(cells)),function(i){
    x <- r$tab(cells$table[i])
    as.character(x[[cells$column[i]]][match(cells$key[i],x$key)])
  },"")
}
for(version in c("spi-1979","vassal-2.1.0","spi-1979")){
  got <- get_cells(version)
  expected <- if(version=="spi-1979") cells$base_value else cells$value
  stopifnot(identical(got,expected))
  cat(version,length(got),"cells verified\n")
}
base <- r$version_tables()$box_flak
bad <- cells[1,]
bad$base_value <- "invalid"
stopifnot(tryCatch({r$overlaid(base,bad); FALSE},stale_overlay=function(e) TRUE))
stopifnot(length(r$version_cells("vassal-2.1.0"))==22)
# Example-map policy fork. Stopping in the zone is allowed only when
# reaching an attack position, rather than passing through.
route <- function(ns){
  set.seed(1)
  g <- ns$game_new(ns$example_map(),strict=FALSE)
  g <- ns$add_custom_unit(g,"1 March","Commonwealth","C2002",ns$strength_of("m",2,"Commonwealth"))
  g <- ns$add_custom_unit(g,"1 Post","Italian","C2009",ns$strength_of("m",12,"Italian"),stacking=2)
  g <- ns$advance_to(g,"movement","commonwealth")
  unname(vapply(c("C2016","C2009"),function(h)tail(ns$way_towards(g,ns$find_unit(g,"1 March"),h)$path,1),""))
}
old <- route(a$ns)
new <- route(r)
cat("old/new route endpoints",old,new,"\n")
stopifnot(identical(old,c("C2008","C2008")),identical(new,c("C2007","C2008")))
# A single scripted order, not a run of the campaign.
set.seed(7)
sc <- r$history_script(file.path(args[2],"inst/history/italian-campaign"))
game <- r$scenario_game(sc$scenario,r$printed_map())
stopifnot(r$leader_of(game,"11th Indian Bde HQ")=="4th Indian Div HQ",
          r$leader_of(game,"7th Royal Tank Regt")=="7th Royal Tank Regt")
journal <- r$reenactment_journal(sc,"live")
line <- journal$script[journal$script$id==20,]
game <- r$advance_to(game,"movement","axis")
moved <- r$reenact_move(game,line,"2nd CCNN Div HQ",journal)
stopifnot(journal$orders[[1]]$action=="off_map_move",journal$orders[[1]]$result=="played",
          r$unit_of(moved,"2nd CCNN Div HQ")$hex=="in transit from Tripoli to Nofilia")
cat("Leader selection and Tripoli exit verified\n")

g=r$game_new(r$example_map(),strict=FALSE)
for(a in c(FALSE,TRUE))g=r$add_custom_unit(g,if(a) "Truck" else "No Truck","German",if(a)"C2003" else "C2002",r$strength_of("5cm Pak 38",4,"German"),category="anti-tank",trucks=c(0,if(a)4 else 0,0))
for(label in c("A","B","A")){
  u=r$set_rulings(g,F127=label)
  stopifnot(r$unit_cpa(u,"No Truck")==if(label=="B")0 else 15,r$unit_cpa(u,"Truck")==15)
  cat("F127",label,"CPA",r$unit_cpa(u,"No Truck"),r$unit_cpa(u,"Truck"),"\n")
}
set.seed(7)
state=r$scenario_game("The Race for Tobruk",map=r$printed_map(),strict=FALSE)
for(i in which(!state$setup$placed & lengths(state$setup$units)>0))state=r$put_entry(state,state$setup[i,],"C4807")
ids=function(n)r$order_of_battle$unit_id[match(n,r$order_of_battle$name)]
names=c("21st Panzer Div HQ","104th Schutzen Regt HQ","155th Artillery Regt HQ")
for(units in list(names,c("I/75 Artillery Bn","15th Panzer Div HQ","15th Schutzen Bde HQ")))state=r$add_units(state,setdiff(ids(units),state$units$unit_id),"C4807")
state=r$set_units(state,ids(names[-1]),attached_to=ids(names[1]))
for(t in 54:59)for(k in 2:3){
  state$clock$turn=t
  z=tryCatch(r$assign_unit(state,names[k],names[1]),rule_violation=function(e)e$case)
  if(t %in% c(54,59)) stopifnot(identical(z,"19.24")) else {
    stopifnot(r$unit_of(z,names[k])$assigned_to==ids(names[1]),
              ("II/155 Artillery Bn" %in% z$units$name)==(k==3),
              ("I/75 Artillery Bn" %in% z$units$name)==(k==2))
    if(k==3) stopifnot(r$unit_of(z,"II/155 Artillery Bn")$basic_morale==1,
                       r$unit_of(state,"I/75 Artillery Bn")$basic_morale==2)
  }
  cat(t,names[k],if(is.character(z)) z else paste("admitted", paste(z$units$name[grepl("^(I/75|II/155) ",z$units$name)],collapse=",")),"\n")
}

# Read listed setup assignments. All starts using a common group share
# the same printed entries. No new play-through.
listed <- r$scenario_list()
for (scenario in unique(listed$name)){
  entries <- r$scenario_setup(scenario)
  moved <- which(!is.na(entries$now))
  if(length(moved)){
    cat("setup",scenario,paste(entries$unit_id[moved],entries$now[moved],sep="->"),"\n")
  }
}
for(scenario in c("Operation Crusader","The Last Chance")){
  g <- r$scenario_game(scenario,r$printed_map(),strict=FALSE)
  parent <- function(n) g$units$name[match(r$unit_of(g,n)$assigned_to,g$units$unit_id)]
  if(scenario=="Operation Crusader") {
    stopifnot(is.na(parent("4th Armored Bde HQ")), parent("22nd Armored Bde HQ")=="7th Armored Div HQ")
  } else stopifnot(parent("104th Schutzen Regt HQ")=="21st Panzer Div HQ")
}
g <- r$game_new(r$example_map(),turn=102,strict=FALSE)
u <- "288 Panzerjaeger Bn"
g <- r$add_units(g,ids(u),"C2002")
stopifnot(r$unit_cpa(g,u)==15, r$unit_cpa(r$set_rulings(g,F127="B"),u)==0)
cat("Fixed assignments and 288 Panzerjaeger verified\n")
write_inventory(rows,paste0(out,".csv"))
