# Run the supplied §19.41 example in its own namespace, including its
# co-located and remote units. Read only the specified R checkout.
source("audit/2026-12-26-functions/load.R")
root <- normalizePath(commandArgs(TRUE)[1], winslash = "/", mustWork = TRUE)
pin <- system2("git", c("-C", shQuote(root), "rev-parse", "HEAD"), stdout = TRUE)
stopifnot(identical(pin, "3f63afc7269c91f9be59c247e828d5851f3bb624"))
r <- load_rules(root)
parent.env(r)$system.file <- function(..., package) {
  stopifnot(package == "sandfront")
  file.path(root, "inst", ...)
}
env <- new.env(parent = r)
env$expect_equal <- function(actual, expected) stopifnot(isTRUE(all.equal(actual, expected)))
env$expect_length <- function(actual, expected) stopifnot(length(actual) == expected)
exprs <- parse(file.path(root, "tests/testthat/test-p-reenact.R"), keep.source = TRUE)
lines <- vapply(attr(exprs, "srcref"), function(x) as.integer(x[1]), 0L)
for (n in c(298L, 310L)) eval(exprs[[match(n, lines)]], env)
example <- exprs[[match(502L, lines)]]
stopifnot(identical(example[[1]], as.name("test_that")), startsWith(example[[2]], "19.41"))
eval(example[[3]], env)
stopifnot(identical(env$game$units$name, c("Brigade", "With", "Away")))
delta <- env$joined$units$cp_spent - env$game$units$cp_spent
stopifnot(all(delta == c(1, 1, 0)))
blocked <- function(game, name) {
  err <- tryCatch(r$attach_unit(game, r$find_unit(game, name), env$over),
                  rule_violation = identity)
  stopifnot(inherits(err, "rule_violation"))
}
blocked(env$game, "Away")
blocked(env$joined, "With")
cat("PASS R #139 19.41. Only With joins Brigade. CP deltas", delta,
    "and only Brigade moves. Away and duplicate attachments rejected.\n")
