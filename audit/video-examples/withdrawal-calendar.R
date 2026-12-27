# Run from the Sandfront root with a path to the sandfront-rules checkout.
args <- commandArgs(TRUE)
stopifnot(length(args)==1L)
pin <- system2("git",c("-C",shQuote(args[[1]]),"rev-parse","HEAD"),stdout=TRUE)
stopifnot(identical(pin,"c62ff7e52f1923270bcadf5a9d7b40dfd5faf295"))
source("audit/2026-12-26-functions/load.R")
r <- load_rules(args[[1]])
with(r,{
  x <- game_new(example_map(),turn=97,stage=2,strict=FALSE)
  for(i in 1:4)x <- add_custom_unit(x,paste0("Bn",i),"Commonwealth","E1730",strength_of("m",6,"Commonwealth"),stacking=1)
  x$strength$toe <- 4:1
  id <- x$units$unit_id
  stopifnot(withdrawals_listed(x)$any_infantry==3,all(x$units$max_toe==6))
  stopifnot(withdrawal_ok(9,12),!withdrawal_ok(8,12),!withdrawal_ok(9,12,FALSE))
  stopifnot(all(chosen_battalions(x,3)==id[1:3]))
  stopifnot(withdrawal_choice(c(4,3,2,1)/6)==1,withdrawal_choice(c(1,3,2)/6)==2,
            withdrawal_choice(c(1,2)/6)==2)
  orders <- rbind(c(1,2,3),c(1,3,2),c(2,1,3),c(2,3,1),c(3,1,2),c(3,2,1))
  for(i in seq_len(nrow(orders))){
    y <- withdraw_formations(x,infantry=id[orders[i,]])
    stopifnot(all(get_mark(y,id,"sent away")==c(1,1,1,0)))
  }
  # Explicit ids bypass withdrawal_choice() in R, even a weaker pick.
  y <- withdraw_formations(x,infantry=id[c(1,2,4)])
  stopifnot(all(get_mark(y,id,"sent away")==c(1,1,0,1)))
  message("R confirms the cutoff, strongest-first choice, six permutations and the explicit-id exception.")
})
