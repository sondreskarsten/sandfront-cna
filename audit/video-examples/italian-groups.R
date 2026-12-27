# Run from the Sandfront root with a path to the sandfront-rules checkout.
args <- commandArgs(TRUE)
stopifnot(length(args)==1L)
source("audit/2026-12-26-functions/load.R")
r <- load_rules(args[[1]])
with(r,{
  x <- game_new(example_map(),strict=FALSE)
  for(i in 1:5){
    x <- add_custom_unit(x,paste0("Bn",i),"Italian","C2001",strength_of("s",6,"Italian"))
  }
  empty <- add_custom_unit(x,"Empty HQ","Italian","C2102",category="headquarters",stacking=2)
  stopifnot(unit_cpa(empty,"Empty HQ")==30,unit_cpa(x,"Bn1")==10)
  x <- form_battle_group(x,c("Bn1","Bn2"),"A")
  row <- function(g,id) g$units[g$units$name==id,]
  stopifnot(unit_cpa(x,"A")==10,row(x,"A")$cp_spent==4,row(x,"A")$cohesion==0)
  x <- form_battle_group(x,"Bn3","B")
  stopifnot(unit_cpa(x,"B")==10,row(x,"B")$cp_spent==2)
  refusal <- tryCatch(form_battle_group(x,"Bn4","C"),rule_violation=function(e) e$case)
  stopifnot(identical(refusal,"19.73"),unit_mover(x,"A")=="foot")
  out <- move_unit(x,"A","C2101")
  for(id in c("A","Bn1","Bn2")){
    stopifnot(row(out,id)$hex=="C2101",row(out,id)$cp_spent==row(x,id)$cp_spent+2,
              row(out,id)$cohesion==0)
  }
  stopifnot(row(out,"B")$hex=="C2001",row(out,"Bn3")$hex=="C2001")
  message("R confirms the initial allowance, two-group cap, attachment and a two-CP move.")
})
