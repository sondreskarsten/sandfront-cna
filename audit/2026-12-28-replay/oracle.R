source("audit/2026-12-26-functions/load.R")
path <- commandArgs(TRUE)[1]
r <- load_rules(path)
rows <- read.csv("audit/2026-12-28-functions/changes.csv")
names <- rows$name[rows$review=="replay"]
# Mark entry without wrapping calls, preserving the stack used by dice_site.
r$observed <- new.env()
for (name in names) {
  f <- r[[name]]
  body(f) <- substitute({observed[[key]] <- TRUE; original},list(key=name,original=body(f)))
  r[[name]] <- f
}
f <- r$carry_out
r$paths <- new.env()
body(f) <- substitute({
  if (order$action == "move_unit") {
    id <- order$arguments[[1]]
    if (unit_of(state,id)$name == "Maletti Div HQ") {
      names <- c("2nd Bn, 1 Arty Rgppmnto","3rd Bn, 1 Arty Rgppmnto","4th Bn, 1 Arty Rgppmnto",
                 "XXI Corps Artillery Regt","XXVI Corps Artillery Regt")
      paths$gunners <- state$units$hex[match(names,state$units$name)]
      paths$sp <- c(stack_points(state,"C3919"),stack_points(state,"C3617",units=with_attached(state,id)))
    }
    if (unit_of(state,id)$name == "1st RNF MG Bn") {
      stock <- supply_units(state,"commonwealth")
      paths$local <- stock[stock$hex=="C3922",c("hex","motorization","ammunition","fuel")]
      paths$rnf <- c(unit_cpa(state,id),nrow(supply_in_range(state,id)),get_mark(state,id,"starting fuel"))
      me <- unit_of(state,id)
      paths$capacity <- list(points=motorization_points(me$light,me$medium,me$heavy),spare=empty_points(state,id),
                             ammo=get_mark(state,id,"starting ammunition"),fuel=get_mark(state,id,"starting fuel"))
    }
    paths[[unit_of(state,id)$name]] <- list(hexes=order$arguments[[2]],aside=as.list(order$arguments$off_road))
  }
  original
},list(original=body(f)))
r$carry_out <- f
# Capture the separate flexible truck allocation before and after all
# four historical setup orders, before the generic player uses leftovers.
f <- r$script_setup
body(f) <- substitute({
  row <- pool_of(state,"commonwealth",script$setup$pool[1])
  paths$pool <- state$setup_pools[row,c("area","light","medium","heavy")]
  on.exit({
    paths$pool$remaining <- state$setup_pools$medium[row]
    stock <- supply_units(state,"commonwealth")
    paths$initial <- stock[stock$hex=="C3922",c("hex","motorization","ammunition","fuel")]
  })
  original
},list(original=body(f)))
r$script_setup <- f
s <- r$history_script(file.path(path,"inst/history/italian-campaign"))
p <- r$reenact_game(s,dice="live",stages=1,moves=20)
stopifnot(is.null(p$stall),p$run$ok,p$run$stages==1,nrow(p$overrides)==0,!any(p$rolls$scripted))
moves <- lapply(seq_len(nrow(p$orders)), function(i) {
  x <- p$orders[i,]
  list(row=x$row,unit=x$unit,result=x$result,path=r$paths[[x$unit]]$hexes,aside=r$paths[[x$unit]]$aside)
})
after <- p$run$game
rnf <- r$find_unit(after,"1st RNF MG Bn")
setup <- list(pool=r$paths$pool,initial=r$paths$initial,capacity=r$paths$capacity,gunners=r$paths$gunners,sp=r$paths$sp,local=r$paths$local,rnf=r$paths$rnf,
              remaining=r$get_mark(after,rnf,"starting fuel"),loads=p$setup[,c("hex","supply_units")])
opening <- names[names %in% ls(r$observed)]
# Independent live encounter. No search, fixed dice or campaign save edits.
set.seed(19)
s$orders <- s$orders[1:2,]
s$orders$side <- "commonwealth"
s$orders$action <- c("barrage","assault")
s$orders$unit <- c("Battery","Scout")
s$orders$target <- "unit:Guard"
s$orders$outcome <- c(NA,"destroyed")
s$orders$on_fail <- c("retry","withdraw:C2001")
s$orders$stages <- 1
j <- r$reenactment_journal(s,"live")
g <- r$game_new(r$example_map(),strict=FALSE) |>
  r$add_custom_unit("Scout","Commonwealth","C2002",r$strength_of("m",2,"Commonwealth")) |>
  r$add_custom_unit("Battery","Commonwealth","C2103",r$strength_of("25-pounder Gun",4)) |>
  r$add_custom_unit("Guard","Italian","C2003",r$strength_of("m",8,"Italian")) |>
  r$advance_to("barrage","commonwealth")
r$open_rows(j,g)
r$dice_box$read <- r$dice_reader(j)

rides <- r$rides_along(g,"Scout")
g <- r$reenact_order(g,1,"Battery","barrage",j)
g <- r$advance_to(g,"assault","commonwealth")
g <- r$reenact_order(g,2,"Scout","assault",j)
r$settle_script(j,g)
dice <- r$roll_2d6(3)
r$dice_box$read <- NULL
stopifnot(!rides, all(dice %in% 2:12),length(j$overrides)==0, all(vapply(j$orders,function(x)x$result=="played",logical(1))))
out <- list(setup=setup,moves=moves, measures=p$measures[1,c("due","done","open","checkpoints","checkpoints_met")],
            hits=opening, additional=setdiff(names[names %in% ls(r$observed)],opening),
            encounter=j$script[,c("action","status","result","index","target")])
cat(jsonlite::toJSON(out,auto_unbox=TRUE,null="null",pretty=TRUE))
