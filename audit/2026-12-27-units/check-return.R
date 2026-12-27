# Read the supplied tables directly. No package installation or network calls.
args <- commandArgs(trailingOnly = TRUE)
stopifnot(length(args) == 1L)
load(file.path(args[1], "data", "formation_moves.rda"))
load(file.path(args[1], "data", "order_of_battle.rda"))
ids <- function(action, turn, stage) {
  selected <- formation_moves$action == action & formation_moves$turn == turn & formation_moves$stage == stage
  sort(unlist(formation_moves$unit_ids[selected], use.names = FALSE))
}
away <- ids("withdraw", 46, 3)
back <- ids("return", 75, 3)
stopifnot(all(away == c(293:297, 306:308)), length(away) == 8,
          all(back == c(293:297, 306)), length(back) == 6,
          307 %in% ids("return", 73, 1), !308 %in% back)
roster <- as.data.frame(order_of_battle)
print(roster[match(away, roster$unit_id), c("unit_id", "name")])
cat("Return 75/3", back, "\n")
