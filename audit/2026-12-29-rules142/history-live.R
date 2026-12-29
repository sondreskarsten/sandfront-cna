# Run the supplied history with ordinary dice. Count entries at function
# boundaries, including calls whose outcome was a refusal. Report only sums.
args <- commandArgs(TRUE)
stopifnot(length(args)==2L)
source("audit/2026-12-26-functions/load.R")
root <- normalizePath(args[1],winslash="/")
git <- function(...) system2("git", c("-C", shQuote(root), ...), stdout=TRUE)
stopifnot(identical(git("rev-parse","HEAD"),"3899dbec29c22c35050be1d8ff32cf0983a93684"), !length(git("status","--porcelain")))
r <- load_rules(root)
r$system.file <- function(...,package) {
  stopifnot(identical(package,"sandfront"))
  file.path(root,"inst",...)
}
calls <- new.env(parent=emptyenv())
r$record_entry <- function(key) calls[[key]] <- calls[[key]] + 1L
keys <- unique(read.csv("audit/2026-12-29-rules142/changes.csv")$name)
for (name in keys) {
  calls[[name]] <- 0L
  if (!is.function(r[[name]])) next
  f <- r[[name]]
  body(f) <- substitute({ record_entry(k); expr },list(k=name,expr=body(f)))
  r[[name]] <- f
}
# The R player offers a save at each stage. Log its published counters
# in place of writing a large RDS with the complete position each time.
r$saveRDS <- function(object,file) {
  stopifnot(identical(file,args[2]))
  cat(nrow(object$measures), nrow(object$orders), nrow(object$overrides), nrow(object$branches),
      sum(unlist(as.list(calls))>0L), "\n",file=file,append=TRUE)
}
stopifnot(!file.exists(args[2]))
h <- r$history_script(continued=TRUE)
played <- r$reenact_game(script=h,dice="live",seed=1,setup_seed=1,stages=58,file=args[2])
print(played$stall)
cat("Stages",nrow(played$measures),"orders",nrow(played$orders),"overrides",nrow(played$overrides),"\n")
print(tail(played$measures,1))
print(table(played$orders$status))
names <- sort(ls(calls),method="radix")
write_inventory(data.frame(name=names,calls=vapply(names,function(k) calls[[k]],0L)),
                paste0(args[2],".csv"))
stopifnot(!NROW(played$stall),nrow(played$measures)==58L,nrow(played$overrides)==0L)
