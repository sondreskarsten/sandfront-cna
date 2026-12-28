args <- commandArgs(TRUE)
stopifnot(length(args)==2L)
source("audit/2026-12-26-functions/load.R")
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
a <- read_tree(args[1],"fb6ee2800846183cc8c0ea66e2fec4f9807ddc3c")
b <- read_tree(args[2],"d7b9bb404b18a072f49b5802066b9c3b06ebba65")
keys <- sort(union(names(a$code),names(b$code)),method="radix")
before <- a$code[keys]
after <- b$code[keys]
result <- ifelse(is.na(after),"removed",ifelse(is.na(before),"added",ifelse(before!=after,"changed","same")))
print(table(result))
rows <- data.frame(name=keys,before=unname(a$sites[keys]),after=unname(b$sites[keys]),status=unname(result))
rows <- rows[result!="same",]
ras <- function(path) {
  x <- new.env(parent=emptyenv())
  for (p in c(list.files(file.path(path,"data"), "[.]rda$", full.names=TRUE),file.path(path, "R", "sysdata.rda"))) load(p,x)
  x
}
x <- ras(args[1])
y <- ras(args[2])
objects <- union(ls(x,all.names=TRUE),ls(y,all.names=TRUE))
different <- objects[!vapply(objects,function(key) identical(x[[key]],y[[key]]),TRUE)]
cat(length(objects), "objects including changed:", different,"\n")
print(rows)

stopifnot(identical(different,"rule_points"),length(objects)==36L,
          identical(names(x$rule_points),names(y$rule_points)))
expected <- x$rule_points
flags <- c("F75","F118","F122","F136")
changed <- expected$flag %in% flags
stopifnot(sum(changed)==4,all(expected$effect[changed]=="none"))
expected$effect[changed] <- "code"
stopifnot(identical(expected,y$rule_points))

functions <- list(F75=c("retreat_dump_area","supply_unit_pools"),
                  F118=c("raw_beside_guns","assault_hex"),
                  F122=c("starve_by_hex","spend_stores"),
                  F136=c("rommel_returns_to","rommel_recall"))
scope <- c(F75="B leaves 12 optional counters unplaceable in abstract supply",
           F118="A additional forward gun losses, B included in total",
           F122="A per unit, B by hex and side with largest remainders",
           F136="A previous hex, B optional Axis nomination")
linked <- unlist(functions,use.names=FALSE)
stopifnot(setequal(linked,rows$name),!anyDuplicated(linked),
          sum(result=="same")==1706L,sum(result=="added")==4L,sum(result=="changed")==4L)
rows$flag <- rep(names(functions),lengths(functions))[match(rows$name,linked)]
rows$scope <- unname(scope[rows$flag])

# Load only the named test fixtures from the user's clean tree. Game logic
# is evaluated in that same namespace, including package-qualified calls.
path <- args[2]
r <- b$ns

helpers <- new.env(parent=r)
for (file in c("test-b-assault.R", "test-v1-sequence.R")) {
  for (e in parse(file.path(path, "tests/testthat", file))) {
    if (is.call(e) && identical(e[[1]], as.name("<-")) &&
        as.character(e[[2]]) %in% c("rommel_game", "melee", "gear", "phase", "foot",
                                   "guns", "toe_of", "tanks", "unit")) eval(e, helpers)
  }
}

# §31.0. Hold all initiative and recall rolls fixed. The nomination records
# a hex at the time of the order and a later nomination replaces it.
check_return <- function() {
  g <- r$add_custom_unit(helpers$rommel_game(), "Recce", "German", "C2006", r$strength_of("Pz III H", 2))
  away <- r$advance(g, rolls=c(1,1), recall=c(6,6))
  b <- r$set_rulings(away, F136="B")
  denied <- function(game, name) tryCatch(r$rommel_returns_to(game, name), rule_violation=function(e)e$case)
  stopifnot(identical(denied(away,"Recce"),"31.0"),
            identical(denied(r$set_rulings(g, F136="B"),"Recce"),"31.0"),
            identical(denied(b,"Brits"),"31.0"))
  home <- function(game) {
    z <- r$advance(r$advance_to(game,"turn end"),rolls=c(1,1),recall=c(1,1))
    stopifnot(!any(z$marks$mark %in% c("Rommel returns","Rommel left")))
    z$units$hex[z$units$name=="Rommel"]
  }
  named <- r$rommel_returns_to(b,"Recce")
  later <- r$rommel_returns_to(named,"Pz")
  named$units$hex[named$units$name=="Recce"] <- "C2005"
  answers <- vapply(list(away,b,named,later), home, "")
  print(answers)
  stopifnot(identical(answers,c("C2004","C2004","C2006","C2004")))
}
check_return()

check_assault <- function() {
  g <- r$add_custom_unit(helpers$melee(), "Gunners", "Commonwealth", "C2003", helpers$guns())
  combat <- function(state) {
    z <- r$close_assault(state,c("Riflemen","Sappers"),"C2004",attacker_roll=11,defender_roll=66,morale_rolls=c(11,11))
    vapply(c("Riflemen","Sappers","Gunners"),function(name)helpers$toe_of(z,name),0)
  }
  a <- combat(g)
  b <- combat(r$set_rulings(g,F118="B"))
  stopifnot(identical(unname(a),c(4,6,5)),identical(unname(b),c(6,6,5)))
  cat("F118 after losses A",a,"B",b,"\n")
}
check_assault()

check_food <- function() {
  g <- r$game_new(r$example_map(), logistics=TRUE, strict=FALSE)
  for (name in c("One","Two","Three"))
    g <- r$add_custom_unit(g,name,"German","C1903",r$strength_of("m",12,"German"))
  g$units$no_stores <- c(1,1,1)
  left <- function(game) {
    r$local_rulings(game)
    r$spend_stores(game)$strength$toe
  }
  b <- r$set_rulings(g,F122="B")
  stopifnot(identical(left(g),c(12,12,12)),identical(left(b),c(11,12,12)))
  separate <- b
  separate$units$hex[3] <- "C2003"
  stopifnot(identical(left(separate),c(12,12,12)))
  split <- b
  split$units$side[3] <- "commonwealth"
  stopifnot(identical(left(split),c(12,12,12)))
  odd <- b
  odd$units$no_stores[3] <- 2
  stopifnot(identical(left(odd),c(12,12,12)))
  b$strength$toe <- c(12,62,13)
  stopifnot(identical(left(b),c(12,61,12)))
  cat("F122 ties, side, location, odd weeks and largest remainder verified\n")
}
check_food()

# §63.82. Abstract supply. B reverses the D2833 answers, but preserves
# the rear quota on the now rear-only pool of sixteen counters.
check_dumps <- function() {
  new <- function(reading) r$scenario_game("The Long Retreat",map=r$printed_map(),rulings=list(F75=reading))
  a <- new("A")
  b <- new("B")
  labels <- c("other dumps","map D dumps")
  attempt <- function(game,pool,h="D2833",dummy=FALSE) {
    tryCatch(r$place_setup_supply_unit(game,"axis",pool,h,dummy),rule_violation=function(e)e$case)
  }
  results <- function(game) vapply(labels,function(pool) {
    test <- attempt(game,pool)
    if (identical(test,"63.82")) return(FALSE)
    stopifnot(nrow(test$supplies)>nrow(game$supplies))
    TRUE
  },TRUE,USE.NAMES=FALSE)
  stopifnot(identical(results(a),c(TRUE,FALSE)),identical(results(b),c(FALSE,TRUE)))
  spec <- b$setup_pools[b$setup_pools$pool==labels[1] & b$setup_pools$side=="axis",]
  stopifnot(nrow(spec)==1,spec$real==14,spec$dummy==2,spec$area=="anywhere on maps A to C")
  for (h in c("C3822","C3823","C3921","C4021")) {
    b <- attempt(b,labels[1],h,dummy=h=="C3823")
    stopifnot(is.list(b))
  }
  for (dummy in c(FALSE,TRUE)) stopifnot(identical(attempt(b,labels[1],"C4121",dummy),"63.82"))
  # In the reference package §63.82 is optional, unlike some other pools.
  items <- r$setup_open_items(b)
  open <- items[items$side=="axis" & items$case=="63.82" & items$item %in% labels,]
  stopifnot(nrow(open)==2,!any(open$required))
  left <- b$setup_pools[b$setup_pools$pool==labels[1] & b$setup_pools$side=="axis",]
  stopifnot(left$real+left$dummy==12)
  detailed <- r$scenario_game("The Long Retreat",map=r$printed_map(),logistics=TRUE,rulings=list(F75="B"))
  stopifnot(!any(detailed$setup_pools$case=="63.82"))
  cat("F75 D2833 swapped, B rear quota exhausted after four, 12 optional markers left, no detailed pool\n")
}
check_dumps()

write_inventory(rows,"audit/2026-12-28-functions/update138.csv")
