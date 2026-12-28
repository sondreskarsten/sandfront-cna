# Run from the game root with a checkout of sandfront-rules as argument.
source("audit/2026-12-26-functions/load.R")
r <- load_rules(commandArgs(TRUE)[1])
due <- subset(r$arrival_dates(), arrives_turn == 1 & arrives_stage == 3 & nation == "Commonwealth")
stopifnot(identical(as.integer(due$unit_id), 426:433))
# Isolate the arrival step and the Commonwealth assault step of the same stage.
s <- r$game_new(r$printed_map(), logistics = TRUE, strict = TRUE)
steps <- r$sequence_of_play(s$options$logistics, s$options$air)
s$clock$stage <- 3
s$clock$player_a <- "axis"
s$clock$initiative <- "axis"
s$clock$step <- subset(steps, stage == 3 & key == "arrival")$step
s <- r$arrive(s, units = due$unit_id)
stopifnot(setequal(s$units$unit_id, due$unit_id), all(s$units$hex == "E1730"))
s$clock$step <- subset(steps, stage == 3 & key == "assault" & player == "B")$step
s <- r$add_dump(s, "E1730", "commonwealth", ammunition = 11, water = 13, stores = 17, fuel = 19)
blast <- function(id, n, x = s) {
  r$demolish_dump(x, id, extra_thirds = n - 1, roll = 4, enemy_cp = 21)
}
cost <- function(id, n) {
  tryCatch(r$unit_of(blast(id, n), id)$cp_spent, rule_violation = function(e) {
    stopifnot(e$case == "54.14")
    NA_real_
  })
}
bills <- sapply(1:3, function(n) vapply(due$unit_id, cost, numeric(1), n = n))
print(data.frame(name = due$name, bills))
stopifnot(all.equal(unname(bills), rbind(c(10,20,30), c(4,8,10), c(4,8,10), c(4,8,10),
  c(3,6,8), c(15,30,45), c(NA,NA,NA), c(NA,NA,NA))))
remaining <- t(sapply(1:3, function(n) {
  after <- blast(431L, n)
  stopifnot(tryCatch({ blast(431L, 1, after); FALSE }, rule_violation = function(e) e$case == "54.14"))
  with(after$supplies, c(ammo = ammunition, fuel = fuel, stores = stores, water = water))
}))
print(remaining)
stopifnot(all.equal(unname(remaining), rbind(c(9,17,15,11), c(8,15,13,10), c(7,12,11,8))))
