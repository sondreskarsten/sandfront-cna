# Run from the Sandfront root with a path to the sandfront-rules checkout.
args <- commandArgs(TRUE)
stopifnot(length(args)==1L)
source("audit/2026-12-26-functions/load.R")
r <- load_rules(args[[1]])
with(r,{
  stopifnot(all(training_stages(c("gun","infantry","tank","recce","armored car"))==c(1,3,6,6,6)))
  # Each call starts with a new five-point group, then closes one stage.
  credit <- function(hex,item="Infantry",nation="Commonwealth",teacher="m",at=hex,green=FALSE) {
    x <- game_new(example_map(),strict=FALSE)
    x <- add_replacements(x,nation,item,5,hex)
    if(!is.null(teacher)){
      x <- add_custom_unit(x,"Teacher",nation,at,strength_of(teacher,6,nation),
                           stacking=1,basic_morale=1)
      if(green)x <- edit_unit(x,"Teacher",morale=0)
    }
    train_replacements(x)$units$training[1]
  }
  stopifnot(credit("E1430",teacher=NULL)==0,credit("E1430")==1,
            credit("E1430",green=TRUE)==0,credit("E1430",at="E1730")==0,
            credit("E1430","Matilda")==0,credit("E1430","Matilda",teacher="Matilda Mk.II")==1,
            credit("E1430","Armored recce/armored car")==1,
            credit("E1430","Armored recce/armored car",teacher="Matilda Mk.II")==0,
            credit("E1430","25-pounder",teacher=NULL)==1)
  # C2001 is a major city in the small R example map.
  for(h in c("Tripoli","C2001")){
    stopifnot(credit(h,nation="German",teacher=NULL)==0,credit(h,nation="German")==1,
              credit(h,"Pz II","German")==0,credit(h,"5cm Pak38","German",NULL)==1)
  }
  stopifnot(credit("C2001")==0,credit("E1730")==1,credit("Tunisia","149mm (Fr.)","Italian",NULL)==0)
  message("R confirms duration, location, instructor class and absence, and gun uncrating.")
})
