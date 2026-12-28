# Reproduce the reference keys using the user's R checkout, including its NA
# convention and final line feed. No switch text or manual is copied.
source("audit/2026-12-26-functions/load.R")
path <- Sys.getenv("SANDFRONT_RULES")
pin <- "3a7317f801a2e5466500f9679fcfa5083a1d14fc"
git <- function(...) system2("git", c("-C", shQuote(path), ...), stdout=TRUE)
stopifnot(nzchar(path), identical(git("rev-parse", "HEAD"), pin),
          length(git("status","--porcelain","--","R","data","NAMESPACE","inst/variants")) == 0L)
r <- load_rules(path)
read <- function(file) read.csv(file.path(path,"inst","variants",paste0(file,".csv")),
                                  colClasses="character", na.strings="", encoding="UTF-8")
points <- read("points")
versions <- read("versions")
holders <- read("holders")
flags <- c("F20","F204","F206")
choices <- setNames(points$default,points$flag)
base <- "spi-1979"
stopifnot(base %in% versions$version, all(choices[flags] == c("A","A","B")),
          all(flags %in% holders$flag[holders$source==base]))
# Only combinations with a crosswalk can carry a reference fingerprint.
# See audit/2026-12-28-combat and audit/2026-12-27-functions for the
# paired observations. Unresolved points without observations stay NA.
observed <- c(F123="B", F124="B", F147="A", F154="A", F155="A", F218="A")
fingerprints <- list()
for (fire in c("A","B")) for (rail in c("A","B")) {
  inputs <- c(r$version_rulings(base),as.list(observed),list(F204=fire,F206=rail))
  resolved <- r$resolved_rulings(list(rulings=inputs), played=TRUE)
  check <- choices[points$effect=="code"]
  check[names(observed)] <- observed
  check[c("F204","F206")] <- c(fire,rail)
  stopifnot(identical(check[sort(names(check))],resolved[sort(names(resolved))]))
  fingerprints[[paste0(fire,rail)]] <- r$rules_hash(resolved)
}
out <- list(catalogue_commit=pin, version=base, reference_points=length(resolved),
            rulings=as.list(observed), reference_hashes=fingerprints)
target <- "crates/cna-game/src/reading-profiles.json"
raw <- paste0(jsonlite::toJSON(out,auto_unbox=TRUE,pretty=TRUE),"\n")
if ("--write" %in% commandArgs(trailingOnly=TRUE)) {
  writeBin(charToRaw(raw),target)
} else {
  stopifnot(identical(raw,rawToChar(readBin(target,"raw",file.info(target)$size))))
}
cat(raw)

# The launcher explains only explicitly mapped readings. Get their standing,
# base and key from the same checkout as the engine, including open questions.
readings <- read("readings")
notes <- function(flag, choice) {
  hit <- readings[readings$flag==flag & readings$reading==choice, ]
  stopifnot(nrow(hit)==1L)
  list(flag=flag, choice=choice, standing=hit$standing, base=unname(choices[flag]))
}
explain <- lapply(names(observed), function(flag) notes(flag, observed[[flag]]))
launch <- list(commit=pin, version=base, count=length(resolved), fixed=explain,
               naval=list(rail=notes("F206","B"), hash=fingerprints$AB),
               truck=list(rail=notes("F206","A"), hash=fingerprints$AA))
labels <- paste0(jsonlite::toJSON(launch,auto_unbox=TRUE,pretty=TRUE,na="null"),"\n")
target <- "land/src/reading-notes.json"
if ("--write" %in% commandArgs(trailingOnly=TRUE)) {
  writeBin(charToRaw(labels),target)
} else {
  stopifnot(identical(labels,rawToChar(readBin(target,"raw",file.info(target)$size))))
}
