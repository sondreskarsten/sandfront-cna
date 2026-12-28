args <- commandArgs(TRUE)
stopifnot(length(args)==2L)
source("audit/2026-12-26-functions/load.R")
out <- "audit/2026-12-28-functions/update135"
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
a <- read_tree(args[1],"f12ea7437c367747acb0814c368a6b9841635979")
b <- read_tree(args[2],"fb6ee2800846183cc8c0ea66e2fec4f9807ddc3c")
keys <- sort(union(names(a$code),names(b$code)),method="radix")
before <- a$code[keys]
after <- b$code[keys]
result <- ifelse(is.na(after),"removed",ifelse(is.na(before),"added",ifelse(before!=after,"changed","same")))
print(table(result))
rows <- data.frame(name=keys,before=unname(a$sites[keys]),after=unname(b$sites[keys]),status=unname(result))
rows <- rows[result!="same",]
groups <- list(
  construction=c("begin_construction","build_dump","dummy_dump_ok","start_project",
                 "random_orders$begin_construction","random_orders$build_dump"),
  flak=c("fire_flak","flak_struck"),
  routing=c("way_left","way_towards"),
  hq="legal_moves",raider="move_unit",
  logistics=c("history_player","reenact_move","supply_comes","supply_follows","supply_trucks"),
  continuation="history_script",
  tanks=c("place_free_setup","place_setup","setup_candidates","infantry_division_hosts")
)
support <- c(
  construction="Native works and dumps, F219 variants not established here",
  flak="Native losses, no F150 selector established here",
  routing="Native paths, different commander policy",
  hq="Native formed movements, special zone cases reviewed separately",
  raider="Dedicated native raider orders, generic path parity not implied",
  logistics="Native transport orders, no equivalent scripted supply policy",
  continuation="No observed GT13-20 historical script loader",
  tanks="Existing direct constraint, missing last-host undo check before fix"
)
links <- unlist(groups,use.names=FALSE)
stopifnot(!anyDuplicated(links),setequal(links,rows$name),setequal(names(groups),names(support)))
rows$area <- rep(names(groups),lengths(groups))[match(rows$name,links)]
rows$scope <- unname(support[rows$area])

# Replay the same candidate placements independently for each tank.
tanks <- function(ns,latest){
  set.seed(7)
  g <- ns$scenario_game("Operation Crusader",map=ns$printed_map())
  entry <- which(vapply(g$setup$at,function(at)ns$setup_area(at)$kind,"")=="with")
  stopifnot(identical(as.integer(g$setup$unit_id[entry]),c(738L,744L)),!any(g$setup$placed[entry]))
  for(k in entry){
    candidates <- ns$setup_candidates(g,k)
    stopifnot(!"C4108" %in% candidates, "C4407" %in% candidates)
    for(h in c("C4407","C4608","C4804","C4108","A1816")){
      z <- tryCatch(ns$place_setup(g,k,h),rule_violation=function(e)e$case)
      if(h=="A1816" || latest && h=="C4108"){
        stopifnot(identical(z,"62.41"))
        next
      }
      me <- z$units[z$units$unit_id==g$setup$unit_id[k],]
      host <- z$units[z$units$unit_id %in% me$attached_to,]
      stopifnot(nrow(me)==1,is.na(me$assigned_to),nrow(host)==1,host$hex==h,me$hex==h)
      cat(g$setup$unit_id[k],h,host$name,"\n")
    }
  }
  if(latest){
    set.seed(7)
    placed <- ns$place_free_setup(g)$state
    hosts <- ns$infantry_division_hosts(placed,"axis")
    for(id in g$setup$unit_id[entry]){
      me <- placed$units[placed$units$unit_id==id,]
      stopifnot(nrow(me)==1,me$attached_to %in% hosts$unit_id[hosts$hex==me$hex],is.na(me$assigned_to))
      cat("auto",id,me$hex,ns$unit_of(placed,me$attached_to)$name,"\n")
    }
  }
}
tanks(a$ns,FALSE)
tanks(b$ns,TRUE)

# Resolve both script directories in the supplied tree instead of an installed package.
r <- b$ns
r$system.file <- function(...,package){
  stopifnot(package=="sandfront")
  file.path(args[2],"inst",...)
}
base <- r$history_script()
more <- r$history_script(continued=TRUE)
n <- nrow(base$orders)
stopifnot(n==39,nrow(more$orders)==63,!anyDuplicated(more$orders$id),identical(base$orders,more$orders[seq_len(n),]))
extra <- more$orders[-seq_len(n),]
cat("Script orders",n,"plus",nrow(extra),"turns",range(extra$turn),"\n")
set.seed(1)
g <- r$game_new(r$example_map(),strict=FALSE)
g <- r$add_custom_unit(g,"1 March","Commonwealth","C2002",r$strength_of("m",2,"Commonwealth"))
g <- r$advance_to(g,"movement","commonwealth")
near <- r$reachable_hexes(g$map,"C2009",8,mover="motorized",weather=g$weather,cpa=4)
near <- near[near$hex!="C2009",]
far <- setdiff(g$map$hexes$hex,c(near$hex,"C2009"))[1]
left <- r$way_left(g,"C2009",c(near$hex,far),character(),"motorized",NULL,4)
stopifnot(all(left[seq_len(nrow(near))]==near$cp),tail(left,1)==1000+r$hex_distance(far,"C2009"))
cat("Way costs",nrow(near),"plus fallback",tail(left,1),"\n")

# Zero stages. Isolate the published E3613 truck allocation case.
opening <- r$reenact_game(script=base,stages=0)$run$game
g <- r$advance_to(opening,"reorganization")
stopifnot(length(r$supply_trucks(g,"commonwealth"))==0)
g$units$medium[g$units$name=="commonwealth convoy 332"] <- 10
orders <- r$supply_trucks(g,"commonwealth")
stopifnot(length(orders)>1,sum(vapply(orders,function(o)o$arguments[[3]],0))==30)
for(o in orders){
  z <- r$carry_out(g,o)
  stopifnot(is.na(z$case))
  g <- z$state
}
stopifnot(r$get_mark(g,"commonwealth supply 7","motorization")==30,
          length(r$supply_trucks(g,"commonwealth"))==0)
cat("Truck orders",length(orders),"total 30\n")
# The same zero-stage state with a single open Commonwealth row.
journal <- r$reenactment_journal(base)
journal$script$status[which(journal$script$side=="commonwealth")[1]] <- "open"
state <- r$advance_to(opening,"truck convoy","commonwealth")
follow <- function(x)r$supply_follows(x,journal,"commonwealth")
move <- follow(state)[[1]]
stopifnot(move$arguments[[1]]=="commonwealth supply 14")
mined <- state
ring <- tibble::tibble(hex=r$hex_neighbours("E1829"),kind="minefield",
                      level=1,max_level=1,side="commonwealth")
mined$works <- dplyr::bind_rows(mined$works,ring)
short <- follow(mined)[[1]]
path_size <- function(o)length(o$arguments[[2]])
stopifnot(r$carry_out(mined,move)$case=="32.58",path_size(short)<path_size(move),
          is.na(r$carry_out(mined,short)$case))
state$supplies$fuel[state$supplies$hex=="E1829"] <- 0
stopifnot(!any(vapply(follow(state),function(o)o$arguments[[1]]==move$arguments[[1]],TRUE)))
cat("Route lengths incl. start",path_size(move),path_size(short),"dry stop verified\n")
write_inventory(rows,paste0(out,".csv"))
