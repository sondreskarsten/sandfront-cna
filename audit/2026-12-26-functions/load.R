# Load the checkout in a dedicated environment, respecting explicit imports.
load_rules <- function(path) {
  imports <- new.env(parent = baseenv())
  ns <- new.env(parent = imports)
  for (entry in parse(file.path(path, "NAMESPACE"))) {
    if (entry[[1]] == "importFrom") {
      pkg <- as.character(entry[[2]])
      name <- as.character(entry[[3]])
      imports[[name]] <- getExportedValue(pkg, name)
    }
  }
  for (f in c(list.files(file.path(path,"data"), "[.]rda$", full.names = TRUE),
              file.path(path, "R", "sysdata.rda"))) load(f, ns)
  # Resolve explicit references to the package data (sandfront::terrain)
  # against this checkout, even when sandfront is installed elsewhere.
  imports[["asNamespace"]] <- function(ns_name) {
    if (identical(ns_name,"sandfront")) ns else base::asNamespace(ns_name)
  }
  imports[["::"]] <- function(pkg, name) {
    package <- as.character(substitute(pkg))
    target <- as.character(substitute(name))
    if (package == "sandfront") ns[[target]] else getExportedValue(package, target)
  }
  for (f in list.files(file.path(path, "R"), "[.]R$", full.names = TRUE))
    sys.source(f, envir = ns, keep.source = TRUE)
  ns
}

# Text-mode file connections translate LF into CRLF on Windows. Serialize the
# CSV first, then write explicit UTF-8 bytes so regeneration is deterministic.
write_inventory <- function(x, path, ...) {
  lines <- capture.output(utils::write.csv(x, row.names=FALSE, ...))
  con <- file(path, open="wb")
  on.exit(close(con))
  writeLines(enc2utf8(lines), con, sep="\n", useBytes=TRUE)
}
