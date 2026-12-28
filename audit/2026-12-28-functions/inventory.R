# Compare parsed closures only. References to a changed table or dependency
# can affect a caller even if its own source is unchanged.
args <- commandArgs(TRUE)
stopifnot(length(args) == 3L)
pins <- c("15c342cad04e06f800bce5d1847d7692d3af5384", "09d4790b2e67e9df6735988b059f4948089f997a", "3a7317f801a2e5466500f9679fcfa5083a1d14fc")
source("audit/2026-12-26-functions/load.R")
d <- "audit/2026-12-28-functions"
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
  if (pin==pins[3]) {
    sites <<- vapply(values,function(f) {
      ref <- attr(f,"srcref")
      paste0(basename(attr(ref,"srcfile")$filename),":",ref[1])
    },"")
  }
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
out <- data.frame(name=names(now), since97=compare(old), since100=compare(base))
print(table(out$since97,out$since100))
print(out$name[out$since100!="same"])
out <- subset(out,since97!="same")
out$site <- sites[out$name]
areas <- c(abstract="convoy",air="air",arrivals="arrival",battle="combat",construction="works",
           dice="replay","e-extra"="special",game="state",logistics="logistics",movement="movement",
           organization="guns",players="orders",ports="naval",reenact="replay",replacements="production",
           scenario="setup",sequence="clock","setup-air"="air",sorties="air",special="patrol",terrain="terrain")
out$review <- areas[sub("[.]R:.*","",out$site)]
stopifnot(!anyNA(out$review))
out$sample <- "unsampled"
out$sample[out$name %in% c("abstract_convoy_bombs","anti_armor_shift","fighting_size","arrive","augment_anti_tank","offmap_squadrons")] <- "paired"
out$sample[out$name=="axis_rail_steps"] <- "R only"
print(table(out$review,out$sample))
write_inventory(out,file.path(d,"changes.csv"))
