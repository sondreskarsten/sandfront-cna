# Rscript audit/video-examples/sequence.R /path/to/rules
source("audit/2026-12-26-functions/load.R")
rules <- load_rules(commandArgs(TRUE)[[1]])
for (logistics in c(FALSE, TRUE)) for (air in c(FALSE, TRUE)) {
  x <- rules$sequence_of_play(logistics, air)
  rows <- paste(x$step, x$stage, x$player, x$key, sep = "/")
  bytes <- paste0(paste(rows, collapse = "\n"), "\n")
  path <- tempfile()
  writeBin(charToRaw(bytes), path)
  js <- "console.log(require('node:crypto').createHash('sha256').update(require('node:fs').readFileSync(process.argv[1])).digest('hex'))"
  hash <- system2("node", c("-e", shQuote(js), shQuote(path)), stdout = TRUE)
  unlink(path)
  stopifnot(length(hash) == 1L, grepl("^[a-f0-9]{64}$", hash))
  cat(logistics, air, nrow(x), hash, "\n")
}
