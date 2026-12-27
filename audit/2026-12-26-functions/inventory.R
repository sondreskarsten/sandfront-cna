# Run from the game root. All inputs are local. No package installation.
args <- commandArgs(TRUE)
stopifnot(length(args) %in% 1:2)
root <- normalizePath(args[[1]])
out <- if (length(args) == 2L) args[[2]] else "audit/2026-12-26-functions"
source("audit/2026-12-26-functions/load.R")
e <- load_rules(root)
invisible(Sys.setlocale("LC_COLLATE", "C"))
ns <- parse(file.path(root, "NAMESPACE"))
exports <- unlist(lapply(ns, function(x) if (x[[1]] == "export") as.character(x[[2]])))
all_names <- ls(e, all.names = TRUE)
bindings <- mget(all_names, e)
top <- Filter(is.function, bindings)
builders <- c(setNames(e$setup_orders, paste0("setup_orders$", names(e$setup_orders))),
              setNames(e$random_orders, paste0("random_orders$", names(e$random_orders))))
if (!is.null(e$sheet_makers))
  builders <- c(builders, setNames(e$sheet_makers, paste0("sheet_makers$",names(e$sheet_makers))))
stopifnot(setequal(e$step_plan$action, names(e$random_orders)))
# Independently discover list-bound functions, including aliases.
scan_list <- function(x, path) {
  if (is.function(x)) return(path)
  if (!is.list(x) || is.data.frame(x) || is.language(x)) return(NULL)
  unlist(lapply(seq_along(x), function(i) {
    key <- if (is.null(names(x))) i else names(x)[i]
    scan_list(x[[i]], paste0(path, "$", key))
  }))
}
listed <- unlist(Map(scan_list, bindings, all_names), use.names = FALSE)
stopifnot(setequal(listed, c(names(top), names(builders))))
fns <- c(top, builders)
key <- function(f) {
  sr <- attr(f,"srcref")
  paste0(basename(attr(sr,"srcfile")$filename),":",sr[1],":",sr[5])
}
keys <- vapply(fns, key, "")
cat(sum(duplicated(keys)),"aliases\n")
cat(length(top),"namespace,",sum(names(top) %in% exports),"exported,",length(builders),"list bindings\n")
paths <- list.files(root, "[.][Rr]$", recursive = TRUE)
declarations <- list()
source_sites <- character()
test_calls <- list()
for (path in paths) {
  tree <- getParseData(parse(file.path(root, path), keep.source=TRUE, encoding="UTF-8"))
  if (is.null(tree)) next
  if (startsWith(path, "tests/testthat/test-")) {
    calls <- tree[tree$token == "SYMBOL_FUNCTION_CALL" & tree$text %in% names(top), ]
    for (i in which(!duplicated(calls$text))) {
      who <- calls$text[i]
      if (is.null(test_calls[[who]]))
        test_calls[[who]] <- paste0(basename(path),":",calls$line1[i])
    }
  }
  # Include both FUNCTION and the anonymous shorthand token. Follow parser parents
  # to the assigning expression, not indentation or a string match.
  item <- tree[tree$token == "FUNCTION" | (tree$terminal & tree$text == "\\"),]
  children <- split(seq_len(nrow(tree)),tree$parent)
  lookup <- setNames(seq_len(nrow(tree)),tree$id)
  if (!nrow(item)) next
  label <- function(id) {
    expr <- tree[lookup[as.character(id)],]
    group <- tree[children[[as.character(expr$parent)]],]
    group <- group[order(group$line1,group$col1),]
    idx <- match(id,group$id)
    if (is.na(idx) || idx < 3 ||
        !group$token[idx-1] %in% c("LEFT_ASSIGN","EQ_ASSIGN","EQ_SUB")) return("")
    src <- group$id[idx-2]
    if (group$token[idx-2] == "SYMBOL_SUB") return(group$text[idx-2])
    lhs <- tree[children[[as.character(src)]],]
    if (nrow(lhs) == 1 && lhs$token == "SYMBOL") lhs$text else ""
  }
  # Separate expression sites from runtime bindings. An alias reuses a site.
  sites <- paste0(basename(path),":",item$line1,":",item$col1)
  bound <- if (startsWith(path,"R/")) names(keys)[match(sites,keys)] else rep(NA_character_,length(sites))
  if (startsWith(path,"R/")) source_sites <- c(source_sites,sites)
  by_parent <- setNames(tree$parent,tree$id)
  parents <- setNames(bound,item$parent)
  owner <- function(id) {
    while (id > 0) {
      hit <- parents[as.character(id)]
      if (!is.na(hit)) return(unname(hit))
      id <- by_parent[as.character(id)]
    }
    ""
  }
  unknown <- is.na(bound)
  if (!any(unknown)) next
  local <- vapply(item$parent[unknown], label, "")
  declarations[[path]] <- data.frame(site=paste0(dirname(path),"/",sites[unknown]),
      binding=local, owner=vapply(item$parent[unknown], owner, ""),
      scope=ifelse(rep(startsWith(path,"R/"), length(local)),ifelse(local=="","anonymous","local"),"auxiliary"))
}
nested <- do.call(rbind,declarations)
print(table(nested$scope))
stopifnot(all(keys %in% source_sites),!anyDuplicated(source_sites),
          sum(nested$scope!="auxiliary")+length(unique(keys))==length(source_sites))
write_inventory(nested,file.path(out,"closures.csv"))
stopifnot(!anyDuplicated(nested$site))
unreached <- read.csv(file.path(root,"tests/testthat/unreached_functions.csv"))
unplayed <- read.csv(file.path(root,"tests/testthat/unplayed_functions.csv"))
refs <- e$rule_coverage
refs_by_name <- split(rep(refs$id,lengths(refs$functions)),unlist(refs$functions))
calls <- lapply(fns, function(f) intersect(codetools::findGlobals(f), names(top)))
join <- function(x) paste(x,collapse=" ")
tab <- data.frame(name=names(fns),site=unname(keys),
  role=ifelse(startsWith(names(fns), "sheet_makers$"),"sheet",
       ifelse(names(fns) %in% names(builders),"builder",
       ifelse(names(fns) %in% exports,"export","internal"))),
  alias=ifelse(duplicated(keys),names(keys)[match(keys,keys)],""),
  cases=vapply(names(fns),function(n) join(refs_by_name[[n]]),""),
  dependencies=vapply(calls,join,""),
  direct_test=vapply(names(fns),function(n) join(test_calls[[n]]),""),
  R_idle=unreached$status[match(names(fns),unreached$name)],
  R_unplayed=names(fns) %in% unplayed$name)
write_inventory(tab,file.path(out,"bindings.tmp"),na="")
write_inventory(e$step_plan,file.path(out,"steps.csv"))
