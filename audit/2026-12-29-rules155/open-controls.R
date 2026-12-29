# The checkout supplies the test expressions. Exercise even the longer
# controls marked skip_on_cran in this local source comparison.
source("audit/2026-12-26-functions/load.R")
root <- normalizePath(Sys.getenv("SANDFRONT_RULES"),winslash="/")
stopifnot(identical(system2("git",c("-C",shQuote(root),"rev-parse","HEAD"),stdout=TRUE),
                    "b57ee7261769b31a1d77d0549f502fcc23e14b4c"))
ns <- load_rules(root)
ns$system.file <- function(...,package) {
  stopifnot(identical(package,"sandfront"))
  file.path(root,"inst",...)
}
outer <- new.env(parent=ns)
outer[[":::"]] <- function(pkg, name) {
  stopifnot(identical(as.character(substitute(pkg)),"sandfront"))
  ns[[as.character(substitute(name))]]
}
outer$expect_equal <- function(a,b) {
  diff <- all.equal(a,b)
  if(!isTRUE(diff)) stop(paste(diff,collapse=" "))
}
outer$expect_true <- function(x) stopifnot(isTRUE(x))
outer$expect_false <- function(x) stopifnot(isFALSE(x))
outer$expect_gt <- function(a,b) stopifnot(a>b)
outer$expect_gte <- function(a,b) stopifnot(a>=b)
outer$skip_on_cran <- function() invisible(NULL)
tests <- parse(file.path(root,"tests","testthat","test-open-point-faults.R"),keep.source=TRUE)
checked <- 0L
passed <- 0L
for(i in seq_along(tests)) {
  x <- tests[[i]]
  if(!identical(x[[1]],quote(test_that))) { eval(x,outer); next }
  env <- new.env(parent=outer)
  checked <- checked+1L
  result <- tryCatch({eval(x[[3]],env); "pass"},error=function(e) conditionMessage(e))
  cat("line",attr(tests,"srcref")[[i]][1],result,"\n")
  if(exists("heard",env,inherits=FALSE))
    cat(length(unique(env$heard)),"distinct eligible actor or target slots,",length(env$accepted),"accepted with inactive counter\n")
  if(identical(result,"pass")) passed <- passed+1L
  flush(stdout())
}
stopifnot(checked==16L, passed==checked)
