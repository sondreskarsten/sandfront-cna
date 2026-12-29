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
print(rows)
write_inventory(rows,"audit/2026-12-29-rules142/changes.csv",na="")
