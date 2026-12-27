# Compare parsed closures only. References to a changed table or dependency
# can affect a caller even if its own source is unchanged.
args <- commandArgs(TRUE)
stopifnot(length(args) == 3L)
pins <- c("293eaaf86708ce81132a053bf2dec3045e32f530",
          "de6548af9c1bcf41949cb8fa3475272d0b9eb062",
          "15c342cad04e06f800bce5d1847d7692d3af5384")
source("audit/2026-12-26-functions/load.R")
d <- "audit/2026-12-27-functions"
definitions <- function(path,pin) {
  git <- function(...) system2("git", c("-C",shQuote(path),...), stdout=TRUE)
  stopifnot(identical(git("rev-parse","HEAD"),pin),
            !length(git("status","--porcelain","--","R","data","NAMESPACE","tests")))
  e <- load_rules(path)
  values <- Filter(is.function, mget(ls(e,all.names=TRUE),e))
  for (key in c("random_orders","setup_orders","sheet_makers")) {
    if (is.null(e[[key]])) next
    values <- c(values, setNames(e[[key]],paste0(key,"$",names(e[[key]]))))
  }
  stopifnot(!anyDuplicated(names(values)))
  vapply(values, function(f) paste(deparse(f, control=c("keepInteger","keepNA","niceNames"),
                                           width.cutoff=500L), collapse="\n"), "")
}
old <- definitions(args[1], pins[1])
base <- definitions(args[2], pins[2])
now <- definitions(args[3], pins[3])
stopifnot(all(names(old) %in% names(now)),all(names(base) %in% names(now)))
compare <- function(x) {
  i <- match(names(now),names(x))
  ifelse(is.na(i),"added",ifelse(now == x[i],"same","changed"))
}
out <- data.frame(name=names(now), since293eaaf=compare(old), sinceDe6548a=compare(base))
print(table(out$since293eaaf,out$sinceDe6548a))
print(out$name[out$sinceDe6548a!="same"])
write_inventory(out, file.path(d,"changes.tmp"))
