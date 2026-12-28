# Reproduce the reference keys using the user's R checkout, including its NA
# convention and final line feed. No switch text or manual is copied.
source("audit/2026-12-26-functions/load.R")
# R/rulebook.R sorts complete flag=value strings, including the equal
# sign. Use the same byte ordering on every host for the pinned keys.
stopifnot(identical(Sys.setlocale("LC_COLLATE","C"),"C"))
path <- Sys.getenv("SANDFRONT_RULES")
pin <- "d7b9bb404b18a072f49b5802066b9c3b06ebba65"
git <- function(...) system2("git", c("-C", shQuote(path), ...), stdout=TRUE)
stopifnot(nzchar(path))
revision <- git("rev-parse", "HEAD")
# A later rules release can reproduce the catalogue without being its source.
# Regeneration remains restricted to the exact source used in saved games.
verify_only <- revision %in% c("0311d0d0121504ce8ebb7a83788c0328b8b4078b",
                               "3f63afc7269c91f9be59c247e828d5851f3bb624") &&
  !"--write" %in% commandArgs(trailingOnly=TRUE)
stopifnot(identical(revision, pin) || verify_only,
          length(git("status","--porcelain","--","R","data","NAMESPACE","inst/variants")) == 0L)
r <- load_rules(path)
read <- function(file) read.csv(file.path(path,"inst","variants",paste0(file,".csv")),
                                  colClasses="character", na.strings="", encoding="UTF-8")
points <- read("points")
versions <- read("versions")
holders <- read("holders")
axes <- c("F204","F206","F75","F118","F122","F136")
flags <- c("F20",axes)
choices <- setNames(points$default,points$flag)
base <- "spi-1979"
stopifnot(base %in% versions$version, all(choices[flags] == c("A","A","B",rep("A",4))),
          all(c("F20","F204","F206","F118") %in% holders$flag[holders$source==base]),
          all(c("F75","F122","F136") %in% holders$flag[holders$source=="sandfront"]))
# Only combinations with a crosswalk can carry a reference fingerprint.
# See audit/2026-12-28-combat and audit/2026-12-27-functions for the
# paired observations. Unresolved points without observations stay NA.
observed <- c(F123="B", F124="B", F147="A", F154="A", F155="A", F218="A")
fingerprints <- list()
# Generate the R fingerprints even for readings the game rejects at setup.
grid <- expand.grid(setNames(rep(list(c("A","B")),length(axes)),rev(axes)),
                    stringsAsFactors=FALSE)[axes]
for (i in seq_len(nrow(grid))) {
  combination <- as.list(grid[i, ])
  inputs <- c(r$version_rulings(base),as.list(observed),combination)
  resolved <- r$resolved_rulings(list(rulings=inputs), played=TRUE)
  check <- choices[points$effect=="code"]
  check[names(observed)] <- observed
  check[axes] <- unlist(combination)
  stopifnot(identical(check[sort(names(check))],resolved[sort(names(resolved))]))
  fingerprints[[paste0(unlist(combination),collapse="")]] <- r$rules_hash(resolved)
}
stopifnot(length(unique(unlist(fingerprints))) == 2^length(axes))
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
               naval=list(rail=notes("F206","B"), hash=fingerprints$ABAAAA),
               truck=list(rail=notes("F206","A"), hash=fingerprints$AAAAAA),
               hashes=fingerprints,
               variants=list(F75=list(A=notes("F75","A")),
                             F118=list(A=notes("F118","A"),B=notes("F118","B")),
                             F122=list(A=notes("F122","A"),B=notes("F122","B")),
                             F136=list(A=notes("F136","A"),B=notes("F136","B"))))
labels <- paste0(jsonlite::toJSON(launch,auto_unbox=TRUE,pretty=TRUE,na="null"),"\n")
target <- "land/src/reading-notes.json"
if ("--write" %in% commandArgs(trailingOnly=TRUE)) {
  writeBin(charToRaw(labels),target)
} else {
  stopifnot(identical(labels,rawToChar(readBin(target,"raw",file.info(target)$size))))
}
