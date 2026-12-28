# Isolate the two-hex score; simulate no travel or intervening play.
# Recreate the same five objectives as the browser-engine fixture.
source("audit/2026-12-26-functions/load.R")
path <- normalizePath(commandArgs(TRUE)[1], winslash = "/", mustWork = TRUE)
stopifnot(identical(system2("git", c("-C", shQuote(path), "rev-parse", "HEAD"), stdout = TRUE),
                    "3f63afc7269c91f9be59c247e828d5851f3bb624"))
r <- load_rules(path)
pass <- r$hexes_of("Halfaya Pass, both hexes")
stopifnot(identical(unname(pass), c("C3922", "C3821")))
g <- r$game_new(r$example_map(), turn = 65, strict = FALSE, logistics = FALSE)
g$options$scenario <- "Operation Crusader"
g$options$logistics <- TRUE
place <- function(s, hex, side = "axis", supplied = TRUE) {
  nation <- if (side == "axis") "German" else "Commonwealth"
  s <- r$add_custom_unit(s, paste("Bn", hex), nation, hex, r$strength_of("m", 6, "Commonwealth"))
  if (supplied) s <- r$add_dump(s, hex, side, ammunition = 800, fuel = 2550, stores = 725, water = 1000)
  s
}
for (place_name in c("Bardia", "Sollum", "Tobruk", "Giarabub oasis")) {
  side <- if (place_name %in% c("Bardia", "Sollum")) "axis" else "commonwealth"
  g <- place(g, r$hexes_of(place_name)[1], side)
}
one <- place(g, pass[1])
two <- place(one, pass[2])
checks <- list(empty = g, first = one, second = place(g, pass[2]),
               dry_second = place(one, pass[2], supplied = FALSE),
               split = place(one, pass[2], "commonwealth"), both = two,
               cw = place(place(g, pass[1], "commonwealth"), pass[2], "commonwealth"))
for (id in names(checks)) {
  answer <- r$victory(checks[[id]])
  expected <- c(axis = if (id == "both") 5 else 4, commonwealth = if (id == "cw") 6 else 5)
  print(c(id, answer$winner, answer$level, answer$points))
  stopifnot(all(answer$points == expected),
            if (id == "both") answer$level == "draw" else answer$winner == "commonwealth" && answer$level == "tactical")
}
