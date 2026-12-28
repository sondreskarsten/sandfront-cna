# Rscript --vanilla audit/2026-12-28-rules49/check.R <rules40> <rules49>
args <- commandArgs(TRUE)
stopifnot(length(args)%in%c(2L,3L))
mode <- if(length(args)==2L) "quick" else args[3]
stopifnot(mode%in%c("quick","full","census"))
source("audit/2026-12-26-functions/load.R")
dest <- "audit/2026-12-28-rules49"
read_tree <- function(path,pin) {
  git <- function(...) system2("git",c("-C",shQuote(path),...),stdout=TRUE)
  stopifnot(identical(git("rev-parse","HEAD"),pin),!length(git("status","--porcelain")))
  ns <- load_rules(path)
  # Load both scripts from this checkout, even with another installed package.
  imports <- parent.env(ns)
  imports$system.file <- function(...,package) {
    stopifnot(package=="sandfront")
    file.path(path,"inst",...)
  }
  values <- mget(ls(ns,all.names=TRUE),ns)
  functions <- Filter(is.function,values)
  callbacks <- Filter(function(x) is.list(x)&&any(vapply(x,is.function,TRUE)),values)
  stopifnot(setequal(names(callbacks),c("random_orders","setup_orders","sheet_makers",
                                            if(exists("transport_parts",ns,inherits=FALSE)) "transport_parts")))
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
  list(ns=ns,sites=sites,code=code,data=as.list(data,all.names=TRUE),orders=orders,git=git)
}
before <- "0311d0d0121504ce8ebb7a83788c0328b8b4078b"
after <- "3f63afc7269c91f9be59c247e828d5851f3bb624"
a <- read_tree(args[1],before)
b <- read_tree(args[2],after)
keys <- sort(union(names(a$code),names(b$code)),method="radix")
x <- a$code[keys]
y <- b$code[keys]
status <- ifelse(is.na(y),"removed",ifelse(is.na(x),"added",ifelse(x!=y,"changed","same")))
stopifnot(length(a$data)==36, identical(a$data,b$data), identical(a$orders$id,b$orders$id))
edited <- which(!vapply(seq_len(nrow(a$orders)),function(i) identical(a$orders[i,],b$orders[i,]),TRUE))
stopifnot(identical(as.integer(b$orders$id[edited]),42L))
changes <- data.frame(name=keys,before=unname(a$sites[keys]),after=unname(b$sites[keys]),status=unname(status))
changes <- changes[status!="same",]
stopifnot(setequal(b$git("diff","--name-only",before,after),
                  c("NEWS.md","R/reenact.R","inst/history/italian-campaign-1941/orders.csv",
                    "man/history_script.Rd","tests/testthat/test-p-reenact.R")))
stopifnot(sum(status=="same")==1713L,sum(status=="added")==22L,sum(status=="changed")==4L,
          !any(status=="removed"))
fields <- c("turn","stage","stages")
stopifnot(identical(as.character(a$orders[edited,fields]),c("12","1","10")),
          identical(as.character(b$orders[edited,fields]),c("13","2","6")),
          identical(a$orders[,setdiff(names(a$orders),c(fields,"note"))],
                    b$orders[,setdiff(names(b$orders),c(fields,"note"))]))
# Attributes are source sites, not changed logic. Count dispatcher aliases
# separately and verify each points to an existing implementation.
aliases <- c(attach_unit="script_attach",detach_unit="script_detach",rail_move="script_rail",
             rail_supply_units="script_rail_supply",split_trucks="script_trucks")
stopifnot(setequal(names(aliases),names(b$ns$transport_parts)))
for (k in names(aliases)) stopifnot(identical(b$ns$transport_parts[[k]],b$ns[[aliases[[k]]]]))
source_name <- function(entry) {
  if(!startsWith(entry,"transport_parts$")) return(entry)
  aliases[[substring(entry,nchar("transport_parts$")+1L)]]
}
changes$target <- vapply(changes$name,source_name,"",USE.NAMES=FALSE)
changes$kind <- ifelse(changes$name!=changes$target,"dispatch alias","reenactment")
# References are to test-p-reenact.R in the supplied tree, or focused controls below.
evidence <- c(convoy_way="convoy 340 522",history_player="dispatcher probe",
              join_hex="join 384",parts_apart="join 384",rail_queue="rail 364 384",
              rail_reach="rail 364",rail_rides="rail 364",rail_way="rail 364",
              reenact_assault="assault probe",reenact_move="join probe",
              script_attach="attach 384 502",script_convoys="convoy 340 522",
              script_detach="split 384",script_flight="flight 435",script_movers="orders 316 364",
              script_orders="orders 340 364 502",script_rail="rail 364",script_rail_supply="rail supply 486",
              script_trucks="allocation 316 419 458 522",trucks_lacking="allocation 316 458",
              units_above="assault probe and attach 502")
stopifnot(setequal(names(evidence),unique(changes$target)))
changes$evidence <- unname(evidence[changes$target])
print(table(status))
cat("17 new functions, 4 modified functions, 5 new alias entries. Only continued row 42 rescheduled.\n")
# Run the ten source examples without installing testthat or the package.
# These bodies only require five comparisons and a typed error assertion.
# Unknown operators and unexpected errors fail the run.
r <- b$ns
targets <- new.env(parent=r)
checks <- 0L
compare <- function(ok) {
  stopifnot(isTRUE(ok))
  checks <<- checks + 1L
}
targets$expect_equal <- function(actual,expected) {
  x <- all.equal(actual,expected)
  if(!isTRUE(x)) stop(paste(x,collapse="\n"))
  compare(x)
}
targets$expect_true <- function(x) compare(isTRUE(x))
targets$expect_false <- function(x) compare(isFALSE(x))
targets$expect_gt <- function(x,threshold) compare(x>threshold)
targets$expect_length <- function(x,n) compare(length(x)==n)
targets$expect_error <- function(x,class) {
  err <- tryCatch(x,error=identity)
  compare(inherits(err,class))
  err
}
path <- file.path(args[2],"tests/testthat/test-p-reenact.R")
exprs <- parse(path,keep.source=TRUE)
lines <- vapply(attr(exprs,"srcref"),function(ref) as.integer(ref[1]),0L)
for(i in which(lines %in% c(298L,310L))) eval(exprs[[i]],targets)
if(mode=="census") {
  write_inventory(changes,file.path(dest,"changes.csv"))
  quit(save="no",status=0)
}
# A nearby empty HQ must not spoil another unit's assault. Use live dice,
# never the historical outcome search. Compare advice using the same game.
old <- a$ns
melee <- r$game_new(r$example_map(), strict=FALSE) |>
  r$add_custom_unit("Empty", "Commonwealth", "C2003", category="headquarters", stacking=2) |>
  r$add_custom_unit("Foot", "Commonwealth", "C2003", r$strength_of("m",8,"Commonwealth")) |>
  r$add_custom_unit("Opposition", "Italian", "C2004", r$strength_of("s",6,"Italian")) |>
  targets$at_step("assault")
try_melee <- function(ns) {
  journal <- targets$script_with_row("Empty; Foot","unit:Opposition")
  journal$dice <- "live"
  journal$script$action <- "assault"
  journal$script$outcome <- "taken"
  set.seed(53)
  result <- tryCatch(ns$reenact_assault(melee,journal$script,journal),rule_violation=identity)
  if(inherits(result,"rule_violation")) return(result$case)
  stopifnot(journal$orders[[1]]$result=="played")
  journal$orders[[1]]$unit
}
stopifnot(try_melee(old)=="3.33",try_melee(r)=="Foot")
# A waiting part moves to its parent only on reaching the rendezvous.
game <- r$game_new(r$example_map(), strict=FALSE) |>
  r$add_custom_unit("Parent","Commonwealth","C2003",r$strength_of("m",1,"Commonwealth"),stacking=2) |>
  r$edit_unit("Parent",headquarters=TRUE) |>
  r$add_custom_unit("Part","Commonwealth","C2002",r$strength_of("m",6,"Commonwealth")) |>
  r$add_custom_unit("Goal","Commonwealth","C2005",r$strength_of("m",1,"Commonwealth")) |>
  targets$at_step("movement")
game <- r$edit_unit(game,"Part",assigned_to=r$find_unit(game,"Parent"))
try_join <- function(ns) {
  j <- targets$script_with_row("Parent","unit:Goal")
  j$detached <- "Part"
  move <- ns$reenact_move(game,j$script,"Part",j)
  stopifnot(j$orders[[1]]$result=="played")
  r$unit_of(move,"Part")$hex
}
stopifnot(try_join(old)=="C2004",try_join(r)=="C2003")

g <- r$game_new(r$example_map(),strict=FALSE) |>
  r$add_custom_unit("Battalion","Commonwealth","C2002",r$strength_of("m",6,"Commonwealth")) |>
  r$add_custom_unit("Idle","Commonwealth","C2002",r$strength_of("m",6,"Commonwealth"),trucks=c(0,11,0)) |>
  r$add_custom_unit("Truck","Commonwealth","C2002",category="truck",trucks=c(0,2,0)) |>
  targets$at_step("reorganization")
g$options$strict <- TRUE
j <- targets$script_with_row("Battalion")
orders <- r$history_player(journal=j)(g,"split_trucks","commonwealth")
required <- function(source,n) r$order_of("split_trucks",r$find_unit(g,"Battalion"),r$find_unit(g,source),c(0,n,0))
stopifnot(identical(j$defaults[["split_trucks, for the units of the script"]],2),
          identical(orders,list(required("Truck",2),required("Idle",4))))
# A dispatcher callback may fall back to the random player outside
# Commonwealth abstract supply. Check its own log, never a random move.
for (side in c("axis","commonwealth")) {
  other <- g
  other$options$logistics <- side=="commonwealth"
  other$clock$step <- which(r$sequence_of_play(other$options$logistics,FALSE)$key=="reorganization")[1]
  journal <- targets$script_with_row("Battalion")
  invisible(r$history_player(journal=journal)(other,"split_trucks",side))
  stopifnot(is.null(journal$defaults[["split_trucks, for the units of the script"]]))
}
for(order in orders){
  result <- r$carry_out(g,order)
  stopifnot(is.na(result$case))
  g <- result$state
}
stopifnot(r$unit_cpa(g,"Battalion")==20,r$unit_of(g,"Idle")$medium==7,
          r$unit_of(g,"Truck")$medium==0)
cat("Custom controls: bare HQ no longer refuses the assault, rendezvous C2003, transfer 2+4.\n")

if(mode=="full") {
  cases <- which(lines>=316L)
  stopifnot(length(cases)==10L)
  set.seed(53)
  for (i in cases) {
    expr <- exprs[[i]]
    stopifnot(identical(expr[[1]],as.name("test_that")))
    start <- checks
    cat("Line",lines[i],expr[[2]],"\n")
    elapsed <- system.time(eval(expr[[3]],new.env(parent=targets)))
    cat("Verified",checks-start,"assertions in",elapsed[["elapsed"]],"s\n")
  }
  cat("Checked",length(cases),"examples with",checks,"assertions\n")
  stopifnot(checks==84L)
}
write_inventory(changes,file.path(dest,"changes.csv"))
