# From repository root, supply old and new source trees, optionally "trace".
args <- commandArgs(TRUE)
stopifnot(length(args) %in% 2:3)
source("audit/2026-12-26-functions/load.R")
read_version <- function(root, pin) {
  root <- normalizePath(root, winslash="/", mustWork=TRUE)
  git <- function(...) system2("git", c("-C", shQuote(root), ...), stdout=TRUE)
  stopifnot(identical(git("rev-parse","HEAD"),pin), !length(git("status","--porcelain")))
  ns <- load_rules(root)
  ns$system.file <- function(..., package) {
    stopifnot(package=="sandfront")
    file.path(root,"inst",...)
  }
  ns
}
old <- read_version(args[1],"3899dbec29c22c35050be1d8ff32cf0983a93684")
r <- read_version(args[2],"b57ee7261769b31a1d77d0549f502fcc23e14b4c")
for (ns in list(old,r)) for (extended in c(FALSE, TRUE)) {
  h <- ns$history_script(continued=extended)
  print(vapply(h[-1], NROW, 0L))
  stopifnot(!anyDuplicated(h$orders$id),all(vapply(h$orders$source, function(x) any(startsWith(x,utils::read.csv(
    ns$system.file("history","italian-campaign","sources.csv",package="sandfront"))$key)),TRUE)))
}
files <- function(ns) {
  f <- Filter(is.function, mget(ls(ns,all.names=TRUE),ns))
  f[vapply(f,function(x) identical(basename(attr(attr(x,"srcref"),"srcfile")$filename %||% ""), "reenact.R"), TRUE)]
}
before <- files(old)
after <- files(r)
keys <- sort(union(names(before), names(after)),method="radix")
keys <- keys[!vapply(keys, function(k) identical(deparse(before[[k]]),deparse(after[[k]])),TRUE)]
stopifnot(length(keys)==35L)
print(keys)
hits <- setNames(integer(length(keys)), keys)
r$track_call <- function(k) hits[k] <<- hits[k]+1L
if (identical(args[3],"trace")) for (k in intersect(keys,names(after))) {
  f <- r[[k]]
  body(f) <- substitute({track_call(key); inner}, list(key=k, inner=body(f)))
  r[[k]] <- f
}
# Independent base assertions for this file's specific testthat subset.
spec <- new.env(parent=r)
spec$skip_on_cran <- function() NULL
spec$skip_if <- function(x) stopifnot(!x)
spec$expect_equal <- function(x,y) stopifnot(isTRUE(all.equal(x,y)))
spec$expect_identical <- function(x,y) stopifnot(identical(x,y))
spec$expect_true <- function(x) stopifnot(isTRUE(x))
spec$expect_false <- function(x) stopifnot(isFALSE(x))
spec$expect_gt <- function(x,y) stopifnot(x>y)
spec$expect_gte <- function(x,y) stopifnot(x>=y)
spec$expect_lt <- function(x,y) stopifnot(x<y)
spec$expect_lte <- function(x,y) stopifnot(x<=y)
spec$expect_null <- function(x) stopifnot(is.null(x))
spec$expect_length <- function(x,y) stopifnot(length(x)==y)
spec$expect_setequal <- function(x,y) stopifnot(setequal(x,y))
spec$expect_match <- function(x,y) stopifnot(grepl(y,x))
spec$expect_error <- function(x,class) {
  result <- tryCatch(x,error=identity)
  stopifnot(inherits(result,class))
  result
}
# The two convoy fixtures substitute only the road occupancy predicate.
spec$local_mocked_bindings <- function(crowded_roads,.package) {
  stopifnot(identical(.package,"sandfront"),is.function(crowded_roads))
  r$crowded_roads <- crowded_roads
}
make_case <- function(expr) {
  previous <- r$crowded_roads
  on.exit(r$crowded_roads <- previous)
  e <- new.env(parent=spec)
  makeActiveBinding(".Random.seed",function() .GlobalEnv$.Random.seed,e)
  f <- function() NULL
  body(f) <- expr
  environment(f) <- e
  f()
}
cases <- failed <- run <- 0L
suite <- file.path(args[2],"tests/testthat/test-p-reenact.R")
lines <- grep("^test_that",readLines(suite))
selected <- c(71,224,829:986,1017:1074,1200:1230,1256:1286,1419:1783)
spec$test_that <- function(name,code) {
  cases <<- cases+1L
  if (!lines[cases] %in% selected) return(invisible(NULL))
  run <<- run+1L
  start <- hits
  cat("case",cases,"line",lines[cases])
  tryCatch(make_case(substitute(code)),error=function(e){
    failed <<- failed+1L
    cat(" FAIL",conditionMessage(e))
  })
  cat(" entries",names(hits)[hits>start],"\n")
}
set.seed(1)
sys.source(suite,spec)
cat("cases",run,"failed",failed,"\n")
print(hits)
stopifnot(run==sum(lines %in% selected),run==36L,!failed)
