# Run from the Sandfront root with a path to the sandfront-rules checkout.
args <- commandArgs(TRUE)
stopifnot(length(args)==1L)
pin <- system2("git",c("-C",shQuote(args[[1]]),"rev-parse","HEAD"),stdout=TRUE)
stopifnot(identical(pin,"de6548af9c1bcf41949cb8fa3475272d0b9eb062"))
source("audit/2026-12-26-functions/load.R")
r <- load_rules(args[[1]])
with(r,{
  # Keep the whole named formation in the TOE calculation, then check
  # attendance separately. The HQ has no TOE and each battalion has six.
  indian <- 272:275
  india <- game_new(example_map(),turn=13,stage=3,strict=FALSE) |>
    add_units(indian,"E1730")
  stopifnot(all(india$units$max_toe==c(0,6,6,6)))
  for(i in 1:3){
    x <- india
    absent <- c(272L,275L,275L)[i]
    n <- c(6,2,1)[i]
    x$units$hex[x$units$unit_id==274L] <- "E3613"
    x$units$hex[x$units$unit_id==absent] <- "E1430"
    x$strength$toe[x$strength$unit_id==275L] <- n
    stopifnot(formation_share(x,indian)==(12+n)/18)
    y <- withdraw_formations(x)
    sent <- indian!=absent & n>=2
    stopifnot(all(get_mark(y,indian,"sent away")==sent),!any(y$units$active))
    y$clock[c("turn","stage")] <- list(28,3)
    back <- return_formations(y)
    stopifnot(all(back$units$active[match(indian,back$units$unit_id)]==sent))
  }

  # F79 is a provisional reading in reinforcements.json. The compiled R
  # schedule excludes all four counters of 4 NZ from the second withdrawal.
  nz <- 341:361
  brigade <- 342:345
  x <- game_new(example_map(),turn=72,stage=2,strict=FALSE) |>
    add_units(nz,"E3613")
  due <- withdrawals_listed(x)
  stopifnot(nrow(due)==1L,setequal(due$units[[1]],setdiff(nz,brigade)),
            due$truck_points==107,due$motorization_points==90)
  y <- withdraw_formations(x)
  stopifnot(setequal(y$units$unit_id[y$units$active],brigade),
            all(get_mark(y,nz,"sent away")==(!nz%in%brigade)))
  y$clock[c("turn","stage")] <- list(85,2)
  back <- return_formations(y)
  units <- back$units[match(nz,back$units$unit_id),]
  stopifnot(all(units$active),all(units$hex==ifelse(nz%in%brigade,"E3613","E1730")))
  message("R confirms partial attendance, the GT28.3 returns and the F79 exclusion through GT85.2.")

  # Two separate named battalions on one dated line, one transport charge.
  units <- c(134L,135L)
  essex <- game_new(example_map(),turn=38,stage=2,strict=FALSE) |>
    add_units(units,"E1730")
  stopifnot(all(essex$units$max_toe==6),all(withdrawals_listed(essex)$motorization_points==15))
  for(a in c(3,6))for(b in c(3,6)){
    x <- essex
    amounts <- c(a,b)
    x$strength$toe[match(units,x$strength$unit_id)] <- amounts
    y <- withdraw_formations(x)
    stopifnot(all(get_mark(y,units,"sent away")==(amounts==6)))
    y$clock[c("turn","stage")] <- list(51,3)
    back <- return_formations(y)
    stopifnot(all(back$units$active[match(units,back$units$unit_id)]==(amounts==6)))
  }
  message("R confirms separate strength checks for Essex and Durham at GT38.2 and their GT51.3 returns.")

  # Start with deployed 4 Indian. Its 1st Field Artillery and 7th Brigade
  # enter separately. Advance the dated windows, keeping the same roster.
  div <- 271:287
  seventh <- 276:279
  eleventh <- 280:283
  x <- game_new(example_map(),turn=3,stage=3,strict=FALSE) |>
    add_units(setdiff(div,c(285L,seventh)),"E1730")
  phases <- sequence_of_play()
  land <- function(s,turn,stage){
    s$clock[c("turn","stage","step")] <- list(turn,stage,phases$step[phases$key=="arrival"&phases$stage==stage])
    arrive(s,units=div)
  }
  x <- land(x,3,3)
  stopifnot(285L%in%x$units$unit_id,!any(seventh%in%x$units$unit_id))
  x <- land(x,5,1)
  stopifnot(setequal(x$units$unit_id,div))
  for(i in 1:3){
    x$clock[c("turn","stage")] <- list(c(13L,14L,15L)[i],c(3L,3L,2L)[i])
    x <- withdraw_formations(x)
  }
  stopifnot(all(get_mark(x,div,"sent away")==1))
  x <- land(x,28,3)
  stopifnot(setequal(x$units$unit_id[x$units$active],setdiff(div,c(seventh,eleventh))))
  x <- land(x,30,1)
  stopifnot(setequal(x$units$unit_id[x$units$active],setdiff(div,seventh)))
  x <- land(x,30,2)
  stopifnot(setequal(x$units$unit_id[x$units$active],div))
  message("R confirms all 17 counters and the three return dates.")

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
