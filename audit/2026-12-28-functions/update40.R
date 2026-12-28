# Rscript --vanilla audit/2026-12-28-functions/update40.R <prior> <current>
args <- commandArgs(TRUE)
stopifnot(length(args) == 2L)
source("audit/2026-12-26-functions/load.R")
dest <- "audit/2026-12-28-functions"
read_tree <- function(path,pin) {
  git <- function(...) system2("git", c("-C",shQuote(path),...),stdout=TRUE)
  stopifnot(identical(git("rev-parse","HEAD"),pin), !length(git("status","--porcelain")))
  ns <- load_rules(path)
  values <- mget(ls(ns,all.names=TRUE),ns)
  functions <- Filter(is.function,values)
  callbacks <- Filter(function(x) is.list(x) && any(vapply(x,is.function,TRUE)), values)
  stopifnot(setequal(names(callbacks),c("random_orders","setup_orders","sheet_makers")))
  for (name in names(callbacks)) {
    group <- Filter(is.function,callbacks[[name]])
    functions <- c(functions,setNames(group,paste0(name,"$",names(group))))
  }
  stopifnot(!anyDuplicated(names(functions)))
  sites <- vapply(functions,function(f) {
    ref <- attr(f,"srcref")
    paste0(basename(attr(ref,"srcfile")$filename),":",ref[1])
  },"")
  code <- vapply(functions,function(f) paste(deparse(f,control=c("keepInteger","keepNA","niceNames"),
                                                           width.cutoff=500L),collapse="\n"),"")
  data <- new.env(parent=emptyenv())
  for (p in c(list.files(file.path(path,"data"), "[.]rda$", full.names=TRUE),file.path(path,"R","sysdata.rda"))) load(p,data)
  orders <- read.csv(file.path(path,"inst/history/italian-campaign-1941/orders.csv"),colClasses="character")
  list(ns=ns,sites=sites,code=code,data=as.list(data,all.names=TRUE),orders=orders)
}
a <- read_tree(args[1],"d7b9bb404b18a072f49b5802066b9c3b06ebba65")
b <- read_tree(args[2],"0311d0d0121504ce8ebb7a83788c0328b8b4078b")
keys <- sort(union(names(a$code),names(b$code)),method="radix")
before <- a$code[keys]
after <- b$code[keys]
status <- ifelse(is.na(after),"removed",ifelse(is.na(before),"added",ifelse(before!=after,"changed","same")))
stopifnot(sum(status=="same")==1705, sum(status=="added")==3, sum(status=="changed")==9,
          !any(status=="removed"),length(a$data)==36, identical(a$data,b$data),
          identical(a$orders$id,b$orders$id))
edited <- which(!vapply(seq_len(nrow(a$orders)),function(i) identical(a$orders[i,],b$orders[i,]),TRUE))
stopifnot(identical(as.integer(b$orders$id[edited]),c(42L,45L,50L)))
changes <- data.frame(name=keys,before=unname(a$sites[keys]),after=unname(b$sites[keys]),status=unname(status))
changes <- changes[status!="same",]
scope <- c(followers="19.1 detached members of an assigned formation",
           history_player="Dispatch scripted training and abstract convoys",
           motorize_supply_unit="59.63 medium first then heavy, return medium",
           "random_orders$motorize_supply_unit"="Select a truck unit with 30 combined points",
           reenact_move="Leave formation destination free on separate follower moves",
           script_orders="Route assigned units separately unless already tasked",
           script_training="Skip troops needed by open orders",
           search_assault="End scripted dice search at first historical result",
           supply_follows="Preserve support for a served force",
           supply_lanes="Plan abstract lanes to unoccupied Benghazi first",
           supply_trucks="Combine truck points across columns",
           way_towards="9.33 alternate route, hostile zones and follower endpoint")
stopifnot(identical(names(scope),changes$name))
changes$kind <- ifelse(changes$name=="motorize_supply_unit","rule",
                       ifelse(startsWith(changes$name,"random_orders$"),"random player","reenactment"))
changes$scope <- unname(scope)
print(table(status))
old <- a$ns
r <- b$ns
set.seed(53)

# A six-point mounted class m counter at Cairo. Hold the map, order and mover fixed.
map <- r$printed_map()
base <- r$game_new(map,strict=FALSE)
base <- r$add_custom_unit(base,"Welch","Commonwealth","E1730",r$strength_of("m",6,"Commonwealth"),trucks=c(0,6,0))
id <- r$find_unit(base,"Welch")
base$clock$step <- which(r$sequence_of_play(FALSE,FALSE)$key=="movement")[1]
base$clock$player_a <- "commonwealth"
block <- function(s,n) {
  for(h in c("E1829","E1830"))for(i in seq_len(n))
    s <- r$add_custom_unit(s,paste(h,i),"Commonwealth",h,r$strength_of("m",6,"Commonwealth"))
  s
}
open <- block(base,4)
full <- block(base,5)
early <- old$way_towards(full,id,"D3714")
direct <- r$way_towards(open,id,"D3714")
around <- r$way_towards(full,id,"D3714")
stopifnot(is.null(early$path),grepl("no room",early$why),
          r$unit_cpa(full,id)==20,identical(direct$path[2:3],c("E1830","E1829")),
          tail(direct$path,1)=="E3002",tail(around$path,1)=="E2815",
          !any(around$path %in% c("E1829","E1830")))
move <- function(s,path,off=character()) r$carry_out(s,r$order_of("move_unit",id,path,off_road=off))
check <- function(s,path) {
  done <- move(s,path)
  unit <- r$unit_of(done$state,id)
  stopifnot(is.na(done$case),unit$hex==tail(path,1),unit$cp_spent==20)
}
check(open,direct$path)
check(full,around$path)
abstract <- r$add_supply_unit(full,"E1730","commonwealth",name="Local stock")
stopifnot(r$abstract_supply_on(abstract),move(abstract,direct$path)$case=="9.33")
# Repeat with the logistics module on and actual fuel. The reenactment
# package's bare scenario test does not turn on either supply model.
paid <- full
paid$options$logistics <- TRUE
paid$clock$step <- which(r$sequence_of_play(TRUE,FALSE)$key=="movement")[1]
paid <- r$put_supplies(paid,"E1730","commonwealth","unit",id,fuel=32)
stopifnot(move(paid,direct$path)$case=="9.33")
check(paid,around$path)
bridge <- c("E1730","E1830","E1931","E2030","E1930","E1829",direct$path[4:match("E2815",direct$path)])
cross <- subset(map$routes,from=="E1930" & to=="E1829" & state=="open")
stopifnot(setequal(cross$type,c("road","railroad")),
          !r$step_cost("major city","major river","none")$allowed,
          r$step_cost("major city","major river","railroad")$allowed,
          move(paid,bridge,c("E1830","E1829"))$case=="8.37")
cat("Cairo direct",length(direct$path)-1,"steps, detour",length(around$path)-1,
    "steps. R refuses the combined road/rail crossing when off road.\n")

# A split chain with one separate subordinate, one attached subordinate
# and an unrelated unit. Open a competing order for the separate unit.
set.seed(67)
formation <- r$game_new(map,strict=FALSE)
for (name in c("Division","Brigade","With","Apart","Other")) {
  hex <- if(name %in% c("Apart","Other")) "E3714" else "E3613"
  formation <- r$add_custom_unit(formation,name,"Commonwealth",hex,r$strength_of("m",6,"Commonwealth"))
}
ids <- setNames(formation$units$unit_id,formation$units$name)
for(name in c("Brigade","With"))
  formation <- r$edit_unit(formation,name,attached_to=ids[["Division"]],assigned_to=ids[["Division"]])
formation <- r$edit_unit(formation,"Apart",assigned_to=ids[["Brigade"]])
stopifnot(identical(r$followers(formation,"Division"),"Apart"), !length(r$followers(formation,"Other")))
j <- r$reenactment_journal(r$history_script(file.path(args[2],"inst/history/italian-campaign")))
j$script$status <- "done"
j$script$status[1] <- "open"
j$script$unit[1:2] <- c("Division","Apart")
j$script$side[1:2] <- "commonwealth"
j$script$action[1:2] <- "move"
j$script$target[1:2] <- "unit:Other"
j$script$within[1:2] <- 0
formation <- r$edit_unit(formation,"Other",hex="E3412")
asks <- function(pkg) vapply(pkg$script_orders(formation,j,"move","commonwealth"),
                            function(x) paste(x$arguments[[1]],x$arguments[[2]]),"")
stopifnot(identical(asks(old),"1 Division"),identical(asks(r),c("1 Division","1 Apart")))
j$script$status[2] <- "open"
stopifnot(identical(asks(r),c("1 Division","2 Apart")))
single <- r$game_new(r$example_map(),strict=FALSE)
single <- r$add_custom_unit(single,"March","Commonwealth","C2002",r$strength_of("m",2,"Commonwealth"))
single <- r$advance_to(single,"movement","commonwealth")
march <- r$find_unit(single,"March")
goal <- r$way_towards(single,march,"C2004")$path
beside <- r$way_towards(single,march,"C2004",beside=TRUE)$path
stopifnot(tail(goal,1)=="C2004",tail(beside,1)=="C2003",r$hex_distance(tail(beside,1),"C2004")==1)
cat("Follower, competing order, and space at the destination checked.\n")

# The mechanics change outside the historical player.
supplied <- r$add_supply_unit(r$game_new(r$example_map(),strict=FALSE),"C2002","commonwealth",name="S1")
supplied <- r$add_custom_unit(supplied,"Column","Commonwealth","C2002",category="truck",trucks=c(5,20,12))
assign_points <- function(pkg,s,n) pkg$motorize_supply_unit(s,"S1","Column",n)
violation <- function(expr) tryCatch({force(expr);FALSE},rule_violation=function(e) TRUE)
stopifnot(violation(assign_points(old,supplied,30)),violation(assign_points(r,supplied,33)))
ready <- assign_points(r,supplied,30)
returned <- assign_points(r,ready,-30)
points <- function(s) unname(unlist(s$units[1,r$truck_types]))
stopifnot(all(points(ready)==c(5,0,2)),all(points(returned)==c(5,30,2)),
          r$supply_units(ready)$motorization==30,r$supply_units(returned)$motorization==0)
cat("Heavy truck transfer and return checked.\n")
# Compare advice separately from the rules that execute it.
player <- r$history_player(journal=j)
stopifnot(!length(old$random_orders$motorize_supply_unit(supplied,"commonwealth")),
          length(r$random_orders$motorize_supply_unit(supplied,"commonwealth"))==1,
          !length(old$supply_trucks(supplied,"commonwealth")),
          length(player(supplied,"motorize_supply_unit","commonwealth"))==1)
used <- r$edit_unit(formation,"Apart",basic_morale=2,morale=1)
j$script$status[2] <- "done"
stopifnot(!length(player(used,"train_units","commonwealth")))
j$script$status[1] <- "done"
stopifnot(identical(player(used,"train_units","commonwealth"),list(r$order_of("train_units"))))
due <- r$set_mark(single,"axis","supply units due 2",4,"game")
lanes <- player(due,"plan_abstract_convoy","axis")
chart <- r$convoy_lanes(2)
first <- chart$lane[chart$port=="Benghazi"]
stopifnot(lanes[[1]]$arguments[[1]]==first,
          all(vapply(lanes,function(x) x$arguments$supply_units,0)==c(3,1,0)))
held <- r$add_custom_unit(due,"Raiders","Commonwealth",r$port_hexes("Benghazi")[1],r$strength_of("m",6,"Commonwealth"))
stopifnot(player(held,"plan_abstract_convoy","axis")[[1]]$arguments[[1]]!=first)
cat("Split training priority, lane destination and both truck policies checked.\n")
write_inventory(changes,file.path(dest,"update40.csv"))
out <- jsonlite::toJSON(list(direct=direct$path,detour=around$path,rail=bridge),auto_unbox=TRUE,pretty=TRUE)
writeBin(charToRaw(paste0(out,"\n")),file.path(dest,"update40.json"))
