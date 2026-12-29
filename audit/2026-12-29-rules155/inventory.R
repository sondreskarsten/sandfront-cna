args <- commandArgs(TRUE)
stopifnot(length(args)==3L)
source("audit/2026-12-26-functions/load.R")
# Resolve package data and registry closures in each checkout separately.
read_tree <- function(path, pin) {
  git <- function(...) system2("git",c("-C",shQuote(path),...),stdout=TRUE)
  stopifnot(identical(git("rev-parse","HEAD"),pin), !length(git("status","--porcelain")))
  ns <- load_rules(path)
  values <- Filter(is.function, mget(ls(ns, all.names=TRUE),ns))
  for(key in c("random_orders","setup_orders","sheet_makers")) {
    group <- ns[[key]]
    if(length(group)) values <- c(values,setNames(group,paste0(key,"$",names(group))))
  }
  stopifnot(!anyDuplicated(names(values)))
  site <- vapply(values,function(f) {
    ref <- attr(f,"srcref")
    paste0(basename(attr(ref,"srcfile")$filename),":",ref[1])
  },"")
  code <- vapply(values,function(f)
    paste(deparse(f,control=c("keepInteger","keepNA","niceNames"),width.cutoff=500L),collapse="\n"),"")
  deps <- lapply(values,function(f) intersect(unique(all.names(body(f),functions=TRUE)),names(code)))
  objects <- new.env(parent=emptyenv())
  for(p in c(list.files(file.path(path,"data"),"[.]rda$", full.names=TRUE),file.path(path,"R","sysdata.rda"))) load(p,objects)
  list(ns=ns,site=site,code=code,deps=deps,objects=objects)
}
a <- read_tree(args[1],"3899dbec29c22c35050be1d8ff32cf0983a93684")
b <- read_tree(args[2],"b57ee7261769b31a1d77d0549f502fcc23e14b4c")
keys <- sort(union(names(a$code),names(b$code)),method="radix")
prior <- a$code[keys]
current <- b$code[keys]
status <- ifelse(is.na(current),"removed",ifelse(is.na(prior),"added",ifelse(prior==current,"same","changed")))
print(table(status))
names <- union(ls(a$objects,all.names=TRUE),ls(b$objects,all.names=TRUE))
different <- names[!vapply(names,function(n) identical(a$objects[[n]],b$objects[[n]]),TRUE)]
cat(length(names),"objects, changed:",different,"\n")
direct <- keys[status!="same"]
affected <- vapply(keys,function(k) paste(sort(intersect(as.character(b$deps[[k]]),direct),method="radix"),collapse=" "),"")
rows <- data.frame(name=keys,prior=unname(a$site[keys]),current=unname(b$site[keys]),status=unname(status),direct_dependencies=unname(affected))
# The earlier inventory supplies subsystem pointers, never current verdicts.
old <- read.csv("audit/2026-12-27-functions/functions.csv",colClasses="character",check.names=FALSE)
stopifnot(!anyDuplicated(old$name))
prior_row <- match(keys,old$name)
rows$old_area <- old$area[prior_row]
rows$old_pointer <- old$review[prior_row]
rows$old_status <- old$status[prior_row]
rows$scope <- ifelse(status=="same",ifelse(nzchar(affected),"caller","unchanged"),"eligibility")
assign_group <- function(group,patterns) {
  hits <- grepl(paste0("^(",patterns,")$"),keys) & status!="same"
  stopifnot(any(hits))
  rows$scope[hits] <<- group
}
assign_group("local formation","shell_at|stack_points|derive_units|formation_pairs|held_by_pin|unit_morale|group_size|with_attached|parent_beside|recorded_under|unit_share|note_left_apart|detach_together|zone_alone|carried_with|attach_unit|detach_unit")
assign_group("transit","points_away|stack_ok|crowded_roads|retreat_before_assault|force_retreat|retreat_parts|find_retreat|walk_path|way_to|way_out|random_orders[$](react|rail_move|retreat_before_assault)")
assign_group("deployment","retreat_dump_area|retreat_dump_label|supply_unit_pools")
assign_group("air","fire_flak|ships_flak|planes_over|flak_targets|flak_guns_left|aim_flak|divided_flak|random_orders[$]fire_flak|add_planes|land_planes|random_player")
assign_group("transport","monthly_truck_losses")
assign_group("raid","chariot_due|chariot_in_time|plan_chariot_raid|random_orders[$]plan_chariot_raid")
assign_group("history","random_orders[$]choose_player_a")
rows$scope[grepl("^reenact[.]R:",rows$current) & status!="same"] <- "history"
stopifnot(dir.exists(args[3]),nrow(rows)==1794L, sum(status!="same")==166L)
print(table(rows$scope))
print(table(rows$old_status,useNA="always"))
objects <- data.frame(name=names,changed=names %in% different)
write_inventory(objects,file.path(args[3],"objects.csv"),na="")
write_inventory(rows,file.path(args[3],"functions.csv"),na="")
print(rows$name[rows$scope=="eligibility"])
cat("Number of unchanged functions with direct references to edited names:",sum(status=="same" & nzchar(affected)),"\n")
for (name in intersect(c("rule_points","rule_readings","rule_holders"),different)) {
 cat(name, nrow(a$objects[[name]]),nrow(b$objects[[name]]),"\n")
}
