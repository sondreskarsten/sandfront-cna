# Compare every named edition at the same pinned checkout as catalogue.R.
source("audit/2026-12-26-functions/load.R")
path <- Sys.getenv("SANDFRONT_RULES")
git <- function(...) system2("git", c("-C", shQuote(path), ...), stdout = TRUE)
stopifnot(nzchar(path), identical(git("rev-parse", "HEAD"), "3a7317f801a2e5466500f9679fcfa5083a1d14fc"),
          !length(git("status", "--porcelain", "--", "R", "data", "NAMESPACE", "inst/variants")))
r <- load_rules(path)
csv <- function(name) read.csv(file.path(path, "inst/variants", paste0(name, ".csv")),
                               colClasses = "character", na.strings = "", encoding = "UTF-8")
versions <- csv("versions")$version
readings <- csv("version_readings")
points <- csv("points")
expected <- setNames(points$default, points$flag)
profile <- jsonlite::fromJSON("crates/cna-game/src/reading-profiles.json")
edition <- function(version) {
  g <- r$game_new(version = version)
  changed <- readings[readings$version == version, ]
  all <- expected
  all[changed$flag] <- changed$reading
  resolved <- r$resolved_rulings(g)
  played <- r$resolved_rulings(g, played = TRUE)
  stopifnot(identical(g$version, version), identical(all[sort(names(all))], resolved[sort(names(resolved))]),
            setequal(names(played), points$flag[points$effect == "code"]))
  r$local_rulings(g)
  projected <- g
  projected$rulings <- utils::modifyList(g$rulings, profile$rulings)
  basic <- function(a,d) r$assault_differential(a,d)$columns[1]
  at <- r$raw_points(r$strength_of("47/32 Mod. 37", 2, "Italian"), "anti_armor")
  barrage <- r$raw_points(r$strength_of("18/25-pounder Gun", 6, "Commonwealth"), "barrage")
  list(version = version, weapons = c(at, barrage), fire = c(r$actual_points(at), r$anti_armor_fire(at, roll = 21), r$actual_points(barrage)), points = length(resolved), played = length(played),
       changes = as.list(changed$flag), F130 = r$ruling("F130"), F206 = r$ruling("F206"),
       hash = r$rules_hash(played), projected = r$rules_hash(r$resolved_rulings(projected, played = TRUE)),
       actual = r$actual_points(c(0,4,5,6,9,10,12,14,15,85)),
       basic = c(basic(12,5), basic(6,5), basic(4,3), basic(5,4)))
}
cat(jsonlite::toJSON(lapply(versions, edition), auto_unbox = TRUE, pretty = TRUE))
