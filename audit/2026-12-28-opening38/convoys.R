# Run from the repository root with the pinned rules checkout as argument.
args <- commandArgs(TRUE)
source("audit/2026-12-26-functions/load.R")
r <- load_rules(args[1])
rows <- r$scenario_list()
case <- function(expr) tryCatch({ force(expr); "ok" }, rule_violation=function(e) as.character(e$case))
d <- lapply(seq_len(nrow(rows)), function(i) {
  s <- r$scenario_game(rows$name[i], logistics=TRUE, air=TRUE)
  before <- r$convoys_before_play(s)
  # This is a phase gate probe on a copy, not an advance through the game.
  # Some starts have already passed this turn's ordinary schedule.
  closed <- r$set_mark(s,"game","setup open",0,"segment")
  closed$clock$step <- which(r$sequence_of_play(TRUE,TRUE)$key=="convoy schedule")[1]
  plan <- function(x,t) case(r$plan_convoy(x, lane=2, ammunition=1, stage=1, roll=3, turn=t))
  list(name=rows$name[i], group=s$options$setup_group, start=c(s$clock$turn,s$clock$stage),
                turns=I(before), active=r$setup_is_open(s),
                before=I(vapply(s$clock$turn+0:2,function(t) plan(s,t), character(1))),
                after=I(vapply(s$clock$turn+0:2,function(t) plan(closed,t),character(1))))
})
cat(jsonlite::toJSON(d,auto_unbox=TRUE))
