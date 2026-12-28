# Run from the game root with a clean d7b9bb4 checkout. An optional
# second argument points to a directory of campaign-<seed>/outcome.json.
args <- commandArgs(TRUE)
stopifnot(length(args) %in% 1:2)
path <- args[1]
git <- function(...) system2("git", c("-C",shQuote(path),...),stdout=TRUE)
stopifnot(identical(git("rev-parse","HEAD"),"d7b9bb404b18a072f49b5802066b9c3b06ebba65"),
          !length(git("status","--porcelain","--","R","data","NAMESPACE","inst/variants")))
source("audit/2026-12-26-functions/load.R")
r <- load_rules(path)
# Isolate the arrival window at the same turn and stage as the browser.
s <- r$game_new(turn=2,stage=1,logistics=TRUE,air=TRUE)
s$options$scenario <- "Full campaign"
s$options$group <- 5
steps <- r$sequence_of_play(TRUE,TRUE)
s$clock$step <- which(steps$key=="arrival" & steps$stage==1)[1]
stopifnot(s$options$strict,r$planning_step(s)=="arrival",r$current_step(s)$key=="arrival")
axis <- function(g) r$unused_points(g,"axis")
buy <- function(g,item,n) r$plan_replacements(g,"Italian",item,n)
aa <- "Light AA"
cv <- "CV L.3 or CV 33/35"
stopifnot(axis(s)==2493,r$unused_points(s,"commonwealth")==958)
stopifnot(nrow(r$replacement_limits("Italian",1))==0,nrow(r$replacement_limits("German",1))==0)
g <- buy(s,aa,2)
stopifnot(axis(g)==2491)
g$clock$turn <- 3
g <- buy(g,aa,2)
staff <- buy(g,cv,4)
more <- buy(g,cv,5)
stopifnot(axis(g)==2489,axis(staff)==2485,axis(more)==2484,
          axis(buy(staff,cv,1))==2484,
          identical(tryCatch(buy(more,cv,1),rule_violation=function(e)e$case),"20.61"),
          all(more$pool$arrives_turn==c(4,5,5)))
print(more$pool[,c("nation","item","points","arrives_turn")])
cat("Axis unused credits before booking",axis(g),"with four",axis(staff),"with five",axis(more),"\n")

# The stage log records purchase actions, without the individual quantities.
# This reconciles the residuals, not a replay of the underlying orders.
if (length(args)==2) {
  limits <- function(nation,t) sum(r$replacement_limits(nation,t)$max)
  stopifnot(limits("German",2)==0,limits("Italian",2)==2)
  # Upper bound on staff spending only. The commander limits advice to six
  # points a turn, never advises local-only rows and closes sea orders
  # after GT108. Ignore all losses, transport, training and availability
  # constraints here to favor the greatest conceivable spend.
  cap <- 2+length(3:108)*6
  stopifnot(cap==638,axis(s)-cap==1855)
  cat("Staff spend ceiling",cap,"Axis credit floor",axis(s)-cap,"\n")
  counts <- lapply(c(7,19,23,41),function(seed) {
    file <- file.path(args[2],paste0("campaign-",seed),"outcome.json")
    x <- jsonlite::fromJSON(file)
    a <- x$adjudication$axis
    stopifnot(x$stages==333,x$seed==seed,a$unused+a$objectives==x$score$axis)
    stages <- readLines(file.path(dirname(file),"stages.jsonl"))
    totals <- vapply(stages,function(line) jsonlite::fromJSON(line)$totals$axis$purchases,0)
    active <- which(diff(c(0,totals))>0)
    turns <- unique((active-1L)%/%3L+1L)
    stopifnot(length(stages)==333,tail(totals,1)==x$axis$totals$purchases,
              min(turns)==2,max(turns)<=108,all(diff(c(0,totals))>=0),
              r$campaign_level(x$score$axis,x$score$cw)=="smashing",
              a$unused<=axis(s),axis(s)-a$unused<=cap,
              axis(s)-cap+a$objectives>x$score$cw)
    data.frame(seed=seed,unused=a$unused,spent=axis(s)-a$unused,
               actions=x$axis$totals$purchases,buying_turns=length(turns),objectives=a$objectives,
               points=x$score$axis,cw=x$score$cw)
  })
  rows <- do.call(rbind,counts)
  print(rows)
  print(colSums(rows[,-1]))
}
