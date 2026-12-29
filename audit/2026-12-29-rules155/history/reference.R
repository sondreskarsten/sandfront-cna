# Extract IDs and values only. Resolve chart names against this Sandfront checkout.
args <- commandArgs(TRUE)
stopifnot(length(args) == 1L)
path <- normalizePath(args[1], winslash = "/", mustWork = TRUE)
git <- function(...) system2("git", c("-C", shQuote(path), ...), stdout = TRUE)
stopifnot(identical(git("rev-parse", "HEAD"), "b57ee7261769b31a1d77d0549f502fcc23e14b4c"),
          !length(git("status", "--porcelain", "--", "R", "data", "NAMESPACE", "inst/history")))
source("audit/2026-12-26-functions/load.R")
r <- load_rules(path)

# Use the pinned source data without installing a second copy of the package.
r$system.file <- function(..., package) {
  stopifnot(package == "sandfront")
  file.path(path, "inst", ...)
}
h <- r$history_script(continued = TRUE)
j <- r$reenactment_journal(h, dice = "live")
fixed <- r$reenactment_journal(h, dice = "scripted")$fixed
x <- j$script
stopifnot(h$scenario == "The Italian Campaign", identical(sort(x$id), as.numeric(1:105)),
          all(x$index == r$script_stage(x$turn, x$stage)), all(x$on_fail == "retry"),
          nrow(j$fixed) == 0L, all(fixed$site == "start_weather"),
          all(fixed$kind == c("d66", "d6")), nrow(fixed) == 18L,
          all(r$script_stage(fixed$turn, fixed$stage) == rep(x$index[x$action == "weather"], each = 2L)))

chart <- function(name) jsonlite::read_json(paste0("vendor/cna/data/", name, ".json"))
key <- function(n) gsub("[^a-z0-9]", "", tolower(sub("\\^.*", "", n)))
units <- function(n) {
  formations <- chart(paste0("oa/", n))$formations
  unlist(lapply(formations, "[[", "units"), recursive = FALSE)
}
oa <- c(units("it"), units("cw"))
roster <- data.frame(id = vapply(oa, "[[", "", "id"), name = vapply(oa, "[[", "", "name"))
one <- function(match) {
  hits <- which(match)
  stopifnot(length(hits) == 1L)
  hits
}
side <- function(s) ifelse(s == "commonwealth", "cw", s)
readers <- function(tab) lapply(seq_len(nrow(tab)), function(i) setdiff(r$row_units(tab[i, ]), c("", NA)))
actors <- readers(x)
strength <- readers(h$strength)
mobile <- !is.na(x$target) & startsWith(x$target, "unit:")
victims <- sub("^unit:", "", x$target[mobile])
named <- unique(c(unlist(actors), victims, unlist(strength)))
ships <- r$ship_arrivals()
deployed <- unlist(r$scenario_setup(h$scenario)$units)
arrivals <- r$arrival_dates(h$scenario)
oa_r <- r$order_of_battle
entry <- function(n) {
  if (n %in% ships$ship) {
    row <- ships[one(ships$ship == n), ]
    id <- paste0("ship:cw:", key(n))
    return(data.frame(ref = key(n), id = id, due = r$script_stage(row$turn, row$stage)))
  }
  row <- oa_r[one(oa_r$name == n), ]
  id <- roster$id[one(key(roster$name) == key(n))]
  stopifnot(startsWith(id, paste0("unit:", ifelse(row$side == "axis", "it", "cw"), ":")))
  due <- if (row$unit_id %in% deployed) 0 else {
    at <- arrivals[one(arrivals$unit_id == row$unit_id), ]
    r$script_stage(at$arrives_turn, at$arrives_stage)
  }
  data.frame(ref = as.character(row$unit_id), id = id, due = due)
}
links <- do.call(rbind, lapply(named, entry))
stopifnot(!anyDuplicated(links$id), !anyDuplicated(links$ref))
ref <- function(v) links$ref[match(v, named)]
refs <- function(v) lapply(v, function(n) I(ref(n)))

checkpoint <- h$checkpoints
front <- h$front
sites <- unique(c(x$target[!mobile & !is.na(x$target)], checkpoint$place, front$place))
hex <- function(v) unname(vapply(v, function(n) r$place_hex(j, n), ""))
places <- chart("map/places")$places
labels <- vapply(places, "[[", "", "name")
place_id <- function(n) {
  match <- which(tolower(labels) == tolower(n))
  if (!length(match)) return(NA_character_)
  places[[one(tolower(labels) == tolower(n))]]$id
}
location <- data.frame(hex = hex(sites), label = unname(vapply(sites, place_id, "")),
                       explicit = sites %in% h$places$place)
target <- rep(NA_character_, nrow(x))
target[mobile] <- ref(victims)
station <- !mobile & !is.na(x$target)
target[station] <- hex(x$target[station])
required <- lapply(x$requires, function(v) I(if (is.na(v)) numeric() else as.numeric(strsplit(v, ";")[[1]])))
orders <- data.frame(id = x$id, date = x$date, start = x$index, span = x$stages, grace = x$patience,
                     seat = side(x$side), action = x$action, actors = I(refs(actors)), target = target,
                     radius = x$within, outcome = x$outcome, requires = I(required), skip = x$on_blocked == "skip")
stamp <- function(tab) data.frame(date = tab$date, index = r$script_stage(tab$turn, tab$stage))
marks <- function(tab) data.frame(stamp(tab), hex = hex(tab$place))
facts <- list(revision = git("rev-parse", "HEAD"), calendar = r$turn_date(1:20), roster = links,
              locations = location, orders = orders, checkpoints = data.frame(marks(checkpoint), holder = checkpoint$holder),
              front = marks(front), strength = data.frame(stamp(h$strength), actors = I(refs(strength))))
# Determine legal first movers from actual source orders with controlled initiative.
base <- r$advance_to(r$game_new(r$example_map(),turn=1,stage=2,strict=FALSE),"declaration")
# Check random-player discretion and the non-holder and duplicate guards.
set.seed(11)
for (holder in c("axis","commonwealth")) {
  game <- base
  game$clock$initiative <- holder
  other <- r$other_side(holder)
  stopifnot(!length(r$random_player(game,"choose_player_a",other)))
  outcomes <- replicate(24,{
    pick <- r$random_player(game,"choose_player_a",holder)
    if (length(pick)) {
      accepted <- r$carry_out(game,pick[[1]])
      stopifnot(is.na(accepted$case),accepted$state$clock$player_a==other,
                !length(r$random_player(accepted$state,"choose_player_a",holder)))
    }
    length(pick)
  })
  stopifnot(setequal(outcomes,0:1))
}
player <- r$history_player(journal=j)
first <- function(t,s,owner) {
  game <- base
  game$clock[c("initiative","turn","stage")] <- list(owner,t,s)
  stopifnot(!length(player(game,"choose_player_a",r$other_side(owner))))
  choice <- player(game,"choose_player_a",owner)
  stopifnot(length(choice)==1L)
  result <- r$carry_out(game,choice[[1]])
  stopifnot(is.na(result$case), !length(player(result$state,"choose_player_a",owner)))
  side(result$state$clock$player_a)
}
cases <- expand.grid(i=0:nrow(h$first),owner=c("axis","commonwealth"),stringsAsFactors=FALSE)
cases$turn <- c(1,h$first$turn)[cases$i+1]
cases$stage <- c(1,h$first$stage)[cases$i+1]
cases$chosen <- mapply(first,cases$turn,cases$stage,cases$owner)
cases$owner <- side(cases$owner)
facts$initiative <- cases
# Derive the two new sites by comparison to the older game audit. Use
# identical pairs of battalion-sized counters in the control probes.
prior <- jsonlite::read_json("audit/2026-12-29-history56/facts.json",simplifyVector=TRUE)
added <- sort(setdiff(location$hex,prior$locations$hex))
stopifnot(length(added)==2L)
board <- r$game_new(r$printed_map(),strict=FALSE)
zones <- function(at,n,targets) {
  game <- board
  for (i in seq_len(n)) game <- r$add_custom_unit(game,paste0("Probe",i),
    "Commonwealth",at,r$strength_of("m",6,"Commonwealth"))
  data.frame(at=at,count=n,target=targets,possible=targets %in% r$enemy_controlled(game,"axis"))
}
facts$zones <- rbind(zones(added[2],2,c("C4704","C4706")),zones(added[2],1,c("C4704","C4706")),
                     zones(added[1],2,"B5924"),zones("B5824",2,"B5924"))
stopifnot(identical(facts$zones$possible,c(TRUE,TRUE,FALSE,FALSE,FALSE,TRUE)))
cat(jsonlite::toJSON(facts,auto_unbox=TRUE,na="null"))
