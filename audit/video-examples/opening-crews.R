# From the game root, provide the reference checkout and the opening save
# produced by SANDFRONT_CREW_OPENING in tests/video-supply-chain.mjs.
args <- commandArgs(trailingOnly = TRUE)
stopifnot(length(args) == 2)
source("audit/2026-12-26-functions/load.R")
r <- load_rules(args[1])
save <- jsonlite::read_json(args[2])
planes <- jsonlite::read_json("sandfront-rules/aircraft.json")$aircraft
air <- save$sandfront$air
state <- r$scenario_game("Graziani's Offensive", r$printed_map(), logistics = TRUE, air = TRUE)

# Replay the exact model, squadron, quantity, base and deployment order.
# Malta has its own fixed deployment in the reference engine.
for (side in c("cw", "axis")) {
  nation <- if (side == "cw") "commonwealth" else "axis"
  for (q in air[[side]]$squadrons) {
    if (!grepl("^[A-E][0-9]{4}$", q$base)) next
    plane <- planes[[q$model + 1]]$name
    state <- r$place_setup_planes(state, nation, plane, q$base, q$qty, q$id, TRUE)
    row <- state$planes[state$planes$squadron == q$id, ]
    stopifnot(nrow(row) == 1L, row$count == q$qty, row$refitted == q$ready)
    has_crew <- any(state$units$category == "sgsu" & state$units$name == q$id)
    if (has_crew != !is.null(q$crew)) stop(sprintf("%s crew assignment differs at %s", q$id, q$base))
  }
}
crews <- state$units[state$units$category == "sgsu", ]
stopifnot(sum(state$setup_planes$left) == 0, sum(crews$nation == "Italian") == 36,
          sum(crews$nation == "Commonwealth") == 14)
# Controlled maintenance window, beyond the opening prohibition of §59.36.
state$clock$stage <- 2
state$clock$step <- which(r$sequence_of_play(TRUE, TRUE)$key == "air maintenance")[2]
reason <- tryCatch({
  r$ready_planes(state, "C15", roll = 1)
  "accepted"
}, error = conditionMessage)
stopifnot(startsWith(reason, "[35.17]"), grepl("D3416", reason, fixed = TRUE))
cat("Every initial on-map squadron agrees. C15 has its aircraft and no crew at D3416.\n")
