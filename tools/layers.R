# Rscript tools/layers.R path/to/tidescape outdir [earlier shore_types.rds] : tide types, usual weather, sites and time zones, for tools/pack.py
a<-commandArgs(TRUE); setwd(a[1]); out<-normalizePath(a[2],mustWork=FALSE)
pkgload::load_all(".",quiet=TRUE); dir.create(out,FALSE)
x<-readRDS("inst/extdata/shore_types.rds"); id<-cumsum(x$d_id)
# points of the earlier layer that the new one leaves out stay, with their earlier values and type, marked as doubtful: people still need tides there. Values that the new one lacks (hardly any tide) come from it too
if(length(a)>2){e<-readRDS(a[3]);ie<-cumsum(e$d_id);k<-which(!ie%in%id);o<-order(c(id,ie[k]));lev<-sort(unique(c(x$levels,e$levels[e$code[k]])));stopifnot(identical(x$scale,e$scale))
  x$code<-match(c(x$levels[x$code],e$levels[e$code[k]]),lev)[o];x$levels<-lev;x$flag<-c(x$flag,bitwOr(e$flag[k],2L))[o];for(v in names(x$values))x$values[[v]]<-c(x$values[[v]],e$values[[v]][k])[o];id<-c(id,ie[k])[o];for(v in names(x$values)){g<-which(is.na(x$values[[v]]));x$values[[v]][g]<-e$values[[v]][match(id[g],ie)]};cat(length(k),"points kept from the earlier layer\n")}
w<-function(v,f,s=4L){con<-file(file.path(out,f),"wb");writeBin(as.integer(v),con,size=s,endian="little");close(con)}
w(id,"id");w(x$code-1L,"code",2L);w(x$flag,"flag",1L);for(v in names(x$values)){q<-x$values[[v]];cat(v,range(q,na.rm=TRUE),sum(is.na(q)),"\n");q[is.na(q)]<- -32768L;w(q,v,2L)}
n<-length(id); p<-data.frame(lat=id%/%10800/30-90,lon=((id%%10800)/30+180)%%360-180); g<-split(seq_len(n),cut(seq_len(n),4))
tz<-unlist(parallel::mclapply(g,function(i)suppressWarnings(sub(";.*","",lutz::tz_lookup_coords(p$lat[i],p$lon[i],method="fast",warn=FALSE))),mc.cores=4),use.names=FALSE)
u<-sort(unique(tz));w(match(tz,u)-1L,"tz",2L);cat(length(u),sum(is.na(tz)),setdiff(u,OlsonNames()),"\n")
e<-readRDS("inst/extdata/shore_weather.rds");e$key<-cumsum(e$key);w(e$key,"wkey");for(k in names(e)[-1]){q<-e[[k]];q[is.na(q)]<- -32768L;w(q,paste0("w_",k),2L)}
s<-cctbon_sites(); s2<-cctbon_sites(planned=TRUE); print(table(s2$status)); s<-s2
js<-list(levels=x$levels,scale=as.list(x$scale),years=x$years,tz=u,weather=names(e)[-1],sites=s,legend=shore_layer()$legend,limits=shore_layer()$limits,colours=as.list(group_colours),source=x$source)
writeLines(jsonlite::toJSON(js,auto_unbox=TRUE,digits=6,na="null"),file.path(out,"meta.json"))
