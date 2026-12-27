# Real R execution evidence only. A caller hit can still be a rejected action.
args <- commandArgs(TRUE)
stopifnot(length(args) %in% 1:3)
d <- if (length(args) == 3L) args[[3]] else "audit/2026-12-26-functions"
source("audit/2026-12-26-functions/load.R")
root <- args[[1]]
r <- load_rules(root)
hit <- new.env(parent=emptyenv())
track <- function(fun, id) {
  force(id)
  body(fun) <- bquote({
    .audit_hit(.(id))
    .(body(fun))
  })
  fun
}
r$.audit_hit <- function(id) {
  n <- hit[[id]]
  hit[[id]] <- if (is.null(n)) 1L else n+1L
}
named <- ls(r, all.names=TRUE)
for (id in setdiff(named,".audit_hit")) {
  if (is.function(r[[id]])) r[[id]] <- track(r[[id]], id)
}
for (list_name in c("random_orders","setup_orders","sheet_makers")) {
  for (id in names(r[[list_name]]))
    r[[list_name]][[id]] <- track(r[[list_name]][[id]], paste0(list_name,"$",id))
}
mode <- if (length(args)>=2) args[[2]] else "land"
stopifnot(mode %in% c("land","combined"))
combined <- mode=="combined"
play <- function(ns) ns$simulate_game(
    name="Graziani's Offensive", stages=1, seed=7,
    moves=2, budget=3, max_units=12, combat=combined,
    logistics=combined, air=combined)
log_run <- function(run) {
  checks <- run$invariants
  print(checks[!checks$ok,])
  cat(run$stages,"stages,",nrow(run$game$log),"log rows\n")
}
run <- play(r)
log_run(run)
stopifnot(run$stages==1)
print(names(run))
cat(length(ls(hit,all.names=TRUE)), "named R bindings called\n")
# Without a matching uninstrumented result, do not record evidence.
control <- play(load_rules(root))
stopifnot(identical(control$game$log,run$game$log),
          identical(control$game$units,run$game$units),
          identical(control$game$strength,run$game$strength),
          identical(control$invariants,run$invariants),
          identical(control$rng,run$rng))
keys <- sort(ls(hit,all.names=TRUE),method="radix")
data <- data.frame(name=keys,entries=unlist(mget(keys,hit),use.names=FALSE))
write_inventory(data,file.path(d,paste0("played-",mode,".csv")))
