args <- commandArgs(TRUE)
stopifnot(length(args) == 3L)
source("audit/2026-12-26-functions/load.R")

# Include nested order registries, as in the #138 inventory. Record the
# file and line in each tree. A move of unchanged code is not a code change.
read_tree <- function(path, pin) {
  git <- function(...) system2("git", c("-C", shQuote(path), ...), stdout=TRUE)
  stopifnot(identical(git("rev-parse","HEAD"), pin), !length(git("status","--porcelain")))
  ns <- load_rules(path)
  values <- Filter(is.function, mget(ls(ns, all.names=TRUE), ns))
  for (key in c("random_orders","setup_orders","sheet_makers")) {
    group <- ns[[key]]
    if (length(group)) values <- c(values, setNames(group, paste0(key,"$",names(group))))
  }
  stopifnot(!anyDuplicated(names(values)))
  site <- vapply(values, function(f) {
    ref <- attr(f,"srcref")
    paste0(basename(attr(ref,"srcfile")$filename),":",ref[1])
  }, "")
  code <- vapply(values, function(f)
    paste(deparse(f, control=c("keepInteger","keepNA","niceNames"), width.cutoff=500L),collapse="\n"), "")
  objects <- new.env(parent=emptyenv())
  for (p in c(list.files(file.path(path,"data"), "[.]rda$",full.names=TRUE), file.path(path,"R","sysdata.rda"))) load(p,objects)
  list(ns=ns, site=site, code=code, objects=objects)
}
a <- read_tree(args[1],"d7b9bb404b18a072f49b5802066b9c3b06ebba65")
b <- read_tree(args[2],"3f63afc7269c91f9be59c247e828d5851f3bb624")
c142 <- read_tree(args[3],"3899dbec29c22c35050be1d8ff32cf0983a93684")
compare <- function(from,to,pr) {
  keys <- sort(union(names(from$code),names(to$code)),method="radix")
  a <- from$code[keys]
  b <- to$code[keys]
  status <- ifelse(is.na(b),"removed",ifelse(is.na(a),"added",ifelse(a==b,"same","changed")))
  print(table(status))
  names <- union(ls(from$objects,all.names=TRUE),ls(to$objects,all.names=TRUE))
  different <- names[!vapply(names, function(n) identical(from$objects[[n]],to$objects[[n]]),TRUE)]
  cat(pr,length(names),"objects, changed:",different,"\n")
  d <- data.frame(through=pr,name=keys,prior=unname(from$site[keys]),
                  current=unname(to$site[keys]),status=unname(status))
  d[d$status!="same",]
}
rows <- rbind(compare(a,b,139L),compare(b,c142,142L))
stopifnot(identical(as.integer(table(rows$through,rows$status)),c(20L,29L,10L,29L)))
write_inventory(rows,"audit/2026-12-29-rules142/changes.csv",na="")
stopifnot(nrow(rows)==88L,length(unique(rows$name))>=70L)
r <- c142$ns
# history_script() normally resolves against the installed package.
# Resolve both history directories against the same clean checkout instead.
root <- normalizePath(args[3],winslash="/")
r$system.file <- function(...,package) {
  stopifnot(identical(package,"sandfront"))
  file.path(root,"inst",...)
}
short <- r$history_script()
extended <- r$history_script(continued=TRUE)
stopifnot(nrow(short$orders)==45L,nrow(extended$orders)==91L,!anyDuplicated(extended$orders$id),
          nrow(extended$checkpoints)==31L, nrow(extended$strength)==7L,
          tail(extended$checkpoints$place,1)=="El Agheila")
print(table(extended$orders$side,extended$orders$action))
cat("history:",nrow(short$orders),nrow(extended$orders),nrow(extended$checkpoints),nrow(extended$strength),"\n")
print(tail(extended$checkpoints,2))
stopifnot(all(c("place","hex","confidence") %in% names(extended$places)))
# Each attacking counter pays for its own fire. The reference uses
# a one-point headquarters and two attached battalions, all at one hex.
set.seed(9)
s <- r$game_new(r$example_map(),turn=1,strict=FALSE) |>
  r$add_custom_unit("Command", "Commonwealth", "C2002",r$strength_of("m",1,"Commonwealth")) |>
  r$edit_unit("Command",headquarters=TRUE) |>
  r$add_custom_unit("Left", "Commonwealth", "C2002",r$strength_of("m",6,"Commonwealth")) |>
  r$add_custom_unit("Right","Commonwealth", "C2002",r$strength_of("m",6,"Commonwealth")) |>
  r$add_custom_unit("Enemy","Italian","C2003",r$strength_of("m",2,"Italian")) |>
  r$add_supply_unit("C2002","commonwealth",name="Supply",motorization=30) |>
  r$add_supply_unit("C2003","axis")
s$options$strict <- TRUE
steps <- r$sequence_of_play(FALSE,FALSE)
s$clock$step <- which(steps$key=="assault"&steps$stage %in% c(0,1))[1]
s$clock$stage <- steps$stage[s$clock$step]
s$clock$player_a <- "commonwealth"
hq <- r$find_unit(s,"Command")
s$units$attached_to[match(c("Left","Right"),s$units$name)] <- hq
fight <- function(s) r$close_assault(s,c("Command","Left","Right"),"C2003",
  attacker_roll=34,defender_roll=34,morale_rolls=c(34,34))
amount <- function(s) r$supply_units(s,"commonwealth")$ammunition
stock <- c(amount(s),amount(fight(s)),amount(fight(r$set_mark(s,hq,"starting ammunition",2,"game"))),
  amount(r$spend_abstract_ammunition(s,"Command","assault",phasing=TRUE)))
stopifnot(all(stock==c(40,37,39,37)))
alternate <- r$set_rulings(s,F106="A")
double <- c(amount(fight(alternate)),amount(fight(r$set_mark(alternate,hq,"starting ammunition",2,"game"))))
stopifnot(all(double==c(34,36)))
cat("F106 default and phasing double", stock, double, "\n")
# The earlier player can charge all children to the HQ and repeat them.
prior <- b$ns$close_assault(s,c("Command","Left","Right"),"C2003",
  attacker_roll=34,defender_roll=34,morale_rolls=c(34,34))
stopifnot(amount(prior)==35)
cat("Prior stock", amount(prior), "\n")
# Force an eight-point stack to leave a position surrounded by empty hexes.
s <- r$game_new(r$example_map(),strict=FALSE)
for (name in c("North","South"))
  s <- r$add_custom_unit(s,name,"Italian","C2004",r$strength_of("m",6,"Italian"),stacking=4)
ids <- r$find_unit(s,c("North","South"))
stopifnot(length(r$find_retreat(s,ids,"C2004",1))==0L,
          length(r$find_retreat(s,ids[1],"C2004",1))==2L)
retreated <- r$force_retreat(s,ids,"C2004",1)
landed <- retreated$state$units$hex[match(ids,retreated$state$units$unit_id)]
stopifnot(retreated$short==0L,length(unique(landed))==2L,all(landed!="C2004"),
          all(vapply(landed,function(h) r$stack_ok(retreated$state,h),TRUE)))
print(landed)
