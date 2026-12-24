// Procedural relief and pen work, drawn once beneath the playable grid.
(() => {
  const {hexes,road}=Sand, W=1496,H=902,pad=330;
  const point=h=>[100+(h.c+(h.r&1)/2)*96,40+h.r*83.13844];
  const polygon=(x,y,r=55.4256)=>Array.from({length:6},(_,i)=>{
    const a=(i*60-30)*Math.PI/180;
    return [x+r*Math.cos(a),y+r*Math.sin(a)].map(v=>v.toFixed(2)).join(',');
  }).join(' ');
  const outline=[[-340,580],[-40,490],[12,449],[47,409],[53,365],[69,342],[97,316],[101,289],[119,258],[122,235],[146,209],[154,174],[175,157],[213,148],[239,129],[285,128],[312,138],[356,146],[399,171],[426,198],[453,207],[476,223],[524,232],[551,225],[598,241],[623,252],[653,249],[687,234],[709,244],[748,264],[771,284],[789,317],[814,327],[832,318],[841,307],[863,306],[887,311],[918,302],[932,317],[948,331],[959,335],[975,331],[994,319],[1015,308],[1044,317],[1077,314],[1121,337],[1147,332],[1166,317],[1208,311],[1244,293],[1285,294],[1310,284],[1338,263],[1364,261],[1389,253],[1404,231],[1438,216],[1478,207],[1524,223],[1580,246],[1860,253]];
  function draw(canvas){
    const ctx=canvas.getContext('2d',{alpha:false}), R=1.4;
    canvas.width=Math.round((W+2*pad)*R); canvas.height=Math.round((H+2*pad)*R);
    canvas.style.width=(W+pad*2)+'px';canvas.style.height=(H+pad*2)+'px';
    canvas.style.left=canvas.style.top=-pad+'px';
    let seed=93814;
    const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const values=Float32Array.from({length:65536},()=>rand()-.5);
    function noise(x,y){
      const ix=Math.floor(x),iy=Math.floor(y);
      let dx=x-ix,dy=y-iy;
      dx*=dx*(3-2*dx);dy*=dy*(3-2*dy);
      const n=(ix+317*iy)&65535;
      return (1-dy)*(values[n]*(1-dx)+values[(n+1)&65535]*dx)+dy*(values[(n+317)&65535]*(1-dx)+values[(n+318)&65535]*dx);
    }
    const coast=[];
    for(let i=0,j=0;i<canvas.width;i++){
      const x=i/R-pad;
      while(j<outline.length-2 && x>outline[j+1][0]) j++;
      const [x0,y0]=outline[j],[x1,y1]=outline[j+1];
      coast.push(y0+(y1-y0)*(x-x0)/(x1-x0)+noise(x/11,17)*10+noise(x/5,90)*6+noise(x/1.6,180)*3);
    }
    const image=ctx.createImageData(canvas.width,canvas.height), pixels=image.data;
    const prev=new Float32Array(canvas.width);
    let index=0;
    for(let j=0;j<canvas.height;j++){
      let left=0;
      const y=j/R-pad;
      for(let i=0;i<canvas.width;i++){
        const x=i/R-pad,dist=y-coast[i],g=(rand()-.5)*18;
        const large=noise(x/174,y/162),mid=noise(x/45,y/38),fine=noise(x/8,y/7);
        if(dist<0){
          const z=-dist, bright=26*Math.exp(-z/70);
          const light=g*.68+large*13+mid*6+fine*5+bright;
          pixels[index++]=91+light+bright;
          pixels[index++]=145+light+bright*.3;
          pixels[index++]=153+light;
        }else{
          const warp=noise(x/102,y/106);
          const raw=noise(x/38+warp*2,y/27+large*2)*.48+noise(x/18+mid,y/14+warp)*.29+fine*.12+noise(x/3.6,y/3.5)*.07;
          const elevation=1-Math.abs(raw+large*.54);
          const rugged=Math.max(.10,Math.min(.94,.25+noise(x/176+8,y/114)*1.1+((x<465&&y<460)||(x>758&&y>481&&y<680)?.23:0)));
          const slope=Math.max(-.095,Math.min(.095,left+prev[i]-elevation*2));
          const lines=Math.abs((elevation*13)%1-.5)<.048?5:0;
          const tone=(large*27+mid*14+fine*9+g)+(slope*830+(elevation-.91)*49-lines)*rugged;
          const shore=Math.max(0,1-dist/47);
          // A broken olive wash along the Jebel, fading into bare limestone.
          const green=x<560&&y<470 ? Math.max(0,Math.min(1,
            (1-((x-276)/265)**2-((y-250)/154)**2)*.65+mid*.6+fine*.22)) : 0;
          pixels[index++]=227+tone-shore*9-green*40;
          pixels[index++]=198+tone+shore*6-green*16;
          pixels[index++]=143+tone+shore*15+large*13-green*8;
          prev[i]=left=elevation;
        }
        pixels[index++]=255;
      }
    }
    ctx.putImageData(image,0,0);
    ctx.scale(R,R);ctx.translate(pad,pad);
    ctx.lineJoin='round';ctx.lineCap='round';
    function line(path,ink,width=1,dash=[],fill=null){
      ctx.beginPath();ctx.setLineDash(dash);
      if(typeof path==='string'){
        const p=new Path2D(path);
        if(fill){ctx.fillStyle=fill;ctx.fill(p);}
        if(ink){ctx.strokeStyle=ink;ctx.lineWidth=width;ctx.stroke(p);}
      }else{
        for(let i=0;i<path.length;i++)ctx[i?'lineTo':'moveTo'](...path[i]);
        if(fill){ctx.fillStyle=fill;ctx.fill();}
        if(ink){ctx.strokeStyle=ink;ctx.lineWidth=width;ctx.stroke();}
      }
      ctx.setLineDash([]);
    }
    function circle(x,y,r,fill,ink,w=1){
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
      if(fill){ctx.fillStyle=fill;ctx.fill();}
      if(ink){ctx.lineWidth=w;ctx.strokeStyle=ink;ctx.stroke();}
    }
    const withXY=(x,y,fn)=>{ctx.save();ctx.translate(x,y);fn();ctx.restore();};
    function print(t,x,y,font,color,spacing=0){
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;ctx.font=font;
      ctx.letterSpacing=spacing+'px';ctx.fillText(t,x,y);ctx.letterSpacing='0px';
    }
    const shore=coast.map((v,i)=>[i/R-pad,v]).filter((v,i)=>i%3===0);
    const land=[...shore,[W+pad,H+pad],[-pad,H+pad]];
    ctx.save();ctx.beginPath();
    for(const [x,y] of shore)ctx.lineTo(x,y);
    ctx.lineTo(W+pad,-pad);ctx.lineTo(-pad,-pad);ctx.clip();
    // Hydrographic chart, navigation marks and sea routes.
    for(let i=-2;i<10;i++)line([[i*194, -pad],[i*194,H]],'#233f4729',1);
    for(let i=-3;i<6;i++)line([[-pad,i*143],[W+pad,i*143]],'#233f4729',1);
    for(let x=-194;x<W+pad;x+=194)for(let y=0;y<470;y+=143){
      line([[x-5,y],[x+5,y]],'#213f4875',1.2);
      line([[x,y-5],[x,y+5]],'#213f4875',1.2);
    }
    for(let i=0;i<620;i++){
      const x=rand()*2000-210,y=rand()*640-200;
      line([[x,y],[x+rand()*17+5,y]],'#def2d838',.85);
    }
    for(const [width,color] of [[58,'#e5edcd17'],[36,'#d6edef3b'],[23,'#48808064'],[20,'#d1eed98a'],[9,'#faedc79a']])
      line(shore,color,width);
    for(let i=0;i<220;i++){
      const x=rand()*1590-40,y=coast[Math.round((x+pad)*R)]-rand()*37-3;
      line([[x,y],[x+4,y-.7],[x+10,y+.35],[x+17*rand()+11,y]],'#f1f2da6e',.96);
    }
    for(let i=0;i<48;i++){
      const x=rand()*1550,y=rand()*300;
      withXY(x,y,()=>{
        ctx.scale(.5+rand()*.48,.9);
        line('M-12 0q4 2 8 0t8 0t8 0 M-6 4q4 2 8 0t8 0','#234f553b',1.35);
      });
    }
    for(const path of ['M-20 -40 Q120 10 122 245','M350 -90 Q305 55 404 172','M477 -20 Q692 48 806 322','M1540 -65 Q1290 52 1160 326'])
      line(path,'#2b555987',1.9,[9,6]);
    function ship(x,y,angle,scale){
      withXY(x,y,()=>{
        ctx.rotate(angle);ctx.scale(scale,scale);
        line('M-53 -6 Q-33 -2 -14 -3 L-15 2 Q-29 1 -53 6 M-41 0 L-20 0','#edf5dfc7',1.6);
        line('M-22 -3 L-16 -5 13 -4 25 0 13 4 -16 5 -22 3Z','#edecdab0',.95,[],'#284a4d');
        line([[-15,0],[12,0]],'#abc3b3',2);
        for(const i of [-12,0,10])circle(i,0,2,'#284a4d');
        line([[-4,-4],[-4,4]],'#172f32',3);
      });
    }
    ship(661,117,.76,.95);ship(674,149,.79,.67);ship(1233,162,2.21,.77);
    withXY(957,138,()=>{
      ctx.rotate(.042);
      print('MEDITERRANEAN SEA',0,0,'italic 28px Georgia','#233f46c4',6);
    });
    withXY(1370,108,()=>{
      const ink='#233e43';
      ctx.globalAlpha=.83;
      for(const r of [39,43,48])circle(0,0,r,null,ink,r===43?1.4:.8);
      for(let i=0;i<72;i++){
        ctx.rotate(Math.PI/36);
        line([[0,39],[0,i%3===2?48:43]],ink,i%3===2?1.1:.65);
      }
      for(let i=0;i<8;i++){
        const r=i%2?35:58;
        line([[0,-r],[8,0],[-8,0],[0,-r]],ink,1,[],'#cbd2b3');
        line([[0,-r],[0,0],[-8,0]],null,1,[],ink);
        ctx.rotate(Math.PI/4);
      }
      circle(0,0,6,'#cbd2b3',ink,1.5);circle(0,0,3,ink);
      print('N',0,-71,'bold 19px Georgia',ink);
    });
    ctx.restore();
    line(shore,'#524420bb',2);
    // The local x axis follows each quay. Small dark vessels lie alongside.
    function harbour(x,y,angle,scale,variant){
      withXY(x,y,()=>{
        ctx.rotate(angle);ctx.scale(scale,scale);
        const jetty=[
          'M-23 4L-23 -14L-12 -26H3 M24 4L24 -17L17 -23H13 M-5 5V-13 M10 5V-10',
          'M-23 4L-23 -25H-12 M23 4L31 -12L23 -24H0 M-9 5V-15 M13 4V-9',
          'M-25 4L-30 -20L-9 -27H8 M24 4L27 -16 M-8 4V-15 M7 5V-14'
        ][variant];
        const lights=[[3,-26,13,-23],[-12,-25,0,-24],[8,-27,27,-16]][variant];
        line('M-26 6L-19 -11L0 -22L19 -14L25 6Z',null,1,[],'#82aaa7');
        line('M-24 5H25','#71583b',4);
        line('M-24 5H25','#f7e4bd',1.85);
        line(jetty,'#d9e1c67a',6);line(jetty,'#514733',3);line(jetty,'#fbe7b9',1.4);
        const berths=[[-11,0,16],[-15,7],[-13,-2,14]][variant];
        for(const a of berths)withXY(a,-5-rand()*4,()=>{
          ctx.rotate(a===16?-.15:.08);
          line('M0 -9L2.7 -4V7L0 8L-2.7 7V-4Z','#e3e5cc',.85,[],'#2b4944');
          line([[0,-3],[0,3]],'#e6daba',1.4);
          line([[-2,1],[2,1]],'#3a352d',1.5);
        });
        for(const i of [0,2])circle(lights[i],lights[i+1],1.8,'#fef1c7','#423b30',1);
        for(let i=-1;i<=1;i++){
          const u=i*11;
          line([[u-3,-32],[u+1,-31],[u+5,-32]],'#f5f3d6ae',1.1);
        }
      });
    }
    const ports=[[84,327,-.80,.94,2],[340,144,.29,.8,1],
      [853,310,-.07,.91,0],[1208,312,-.23,.78,1],[1431,219,-.35,1.12,2]];
    ports.forEach(args=>harbour(...args));
    ctx.save();ctx.beginPath();for(const xy of land)ctx.lineTo(...xy);ctx.clip();
    // Dry washes. Narrow secondary channels branch away from the coast.
    function wadi(x,y,length,width,angle){
      const points=[[x,y]];
      for(let d=0;d<length;d+=3.5){
        const a=angle+noise(x/17,y/23)*2.2+rand()*1.4-.7;
        x+=Math.sin(a)*3.5;y+=Math.cos(a)*3.5;
        points.push([x,y]);
      }
      line(points,'#84563033',width+1.7);
      line(points,'#fce1ad99',width);
      if(width>2)for(let i=9;i<points.length;i+=12){
        wadi(...points[i],length*(.15+rand()*.21),1.3,angle+(rand()>.5?1:-1)*.93);
      }
    }
    for(const args of [[238,116,125,3.6,-.21],[310,126,134,3,.14],[436,175,219,3.2,.24],
      [608,236,119,2.7,-.3],[723,241,160,2.9,-.14],[873,292,224,3.4,.14],
      [1100,305,138,3.1,-.43],[1304,270,154,3.4,.1],[1398,608,203,2.7,.87],
      [213,380,128,3,-.32],[61,425,156,3.5,.95]])wadi(...args);
    function olive(x,y,size){
      withXY(x,y,()=>{
        ctx.scale(size,size);
        line('M-4 1L3 -3L9 1L0 3',null,1,[],'#6d542956');
        line('M0 1v-4','#57432c',1.45);
        circle(0,-4,3.35,'#696332c9','#53532a96',.9);
        circle(-1.1,-5.2,1.9,'#b5ad61d2');
      });
    }
    for(let j=0;j<42;j++){
      const x=rand()*345+127,y=rand()*179+145;
      for(let i=0;i<3+rand()*8;i++){
        olive(x+(rand()-.5)*55,y+(rand()-.5)*24,.42+rand()*.45);
      }
    }
    // Escarpment, scree and sand symbols are attached to the engine terrain.
    for(let i=0;i<430;i++){
      const x=rand()*1900-200,y=rand()*1140;
      for(let j=0;j<4+rand()*12;j++){
        circle(x+rand()*36,y+rand()*19,rand()*1.3,'#73582948');
      }
    }
    function ridge(x,y,scale){
      withXY(x,y,()=>{
        ctx.rotate(rand()*.46-.23);ctx.scale(scale,scale);
        // Broken limestone ledge with a bright shoulder and hatched face.
        line('M-28 8L-17 -2L-11 -3L-5 -14L5 -15L9 -9L16 -8L21 -1L33 7L24 11L7 10L-4 13L-20 9Z',
          '#76542ecd',1.3,[],'#f5dfaf');
        line('M-24 8L-14 -1L-10 -1L-3 -10L7 -11L10 -6L15 -6L19 1L29 7L13 6L6 9L-2 7L-13 9Z',
          '#997047',.82,[],'#cfa366');
        line('M5 -15L9 -9L16 -8L21 -1L33 7L26 7L20 5L13 7L6 10L-4 7L2 1Z',
          null,1,[],'#82542ebe');
        for(let i=0;i<=13;i++){
          const u=-14+2.3*i, v=-10+Math.max(0,-u-2)*.8+Math.max(0,u-5)*.43;
          const dx=u<2?-1:1, base=5+rand()*5;
          line([[u,v+1],[u+dx*rand()*2,v+5],[u+dx*(rand()*5+1),base]],'#684220bb',.8+rand()*.4);
        }
        line('M-28 10L-12 11L1 14L13 12L25 12L34 8 M-9 -4L-3 -14 M3 -9L0 1L-6 5 M-7 7L-3 -3',
          '#795a3299',1);
        line('M-19 6L-12 1L-9 1L-3 -8 M-8 -2L-5 -5L-7 1 M-6 5L-2 1L0 -7 M7 6L9 2L7 -4 M16 5L13 -3',
          '#f9e0aaac',1.3);
        for(let i=0;i<16;i++)circle(rand()*66-31,8+rand()*8,rand()*1.25,'#76512b90');
      });
    }
    function dune(x,y,scale){
      withXY(x,y,()=>{
        ctx.rotate(rand()*.24-.38);ctx.scale(scale,scale*(.85+rand()*.32));
        line('M-25 5 Q-3 -16 24 6 Q3 -4 -25 5Z','#a7703475',1,[],'#be813eaa');
        line('M-19 1 Q-4 -15 17 -1 M-14 6 Q-3 1 6 4','#ffe4accc',1.8);
        line('M-15 6Q-4 2 10 4 M-7 8Q-1 6 5 7 M-22 0L-14 -5','#9f6b3292',.96);
        for(let i=-4;i<=4;i++){
          const d=i*3;
          line([[d,-4+.018*d*d],[d+3,-.5+.012*d*d]],'#935c28a8',.84);
        }
      });
    }
    for(const h of Object.values(hexes)){
      const [x,y]=point(h);
      if(h.terrain==='ridge'){
        const slope=rand()>.5?1:-1,offset=rand()*12-6;
        ctx.globalAlpha=.89;
        ridge(x-slope*11+offset,y-17,.56+rand()*.3);
        ridge(x-19,y-slope*8,.63+rand()*.29);
        ridge(x+16,y+slope*7,.74+rand()*.29);
        ridge(x+offset,y+12,.72+rand()*.21);
        ctx.globalAlpha=1;
      }
      if(h.terrain==='rough')for(let i=0;i<30;i++){
        const a=rand()*Math.PI*2,r=rand()*39,u=x+Math.cos(a)*r,v=y+Math.sin(a)*r;
        const t=rand()*5+1;
        line([[u-t,v],[u-t*.2,v-t*.66],[u+t*.6,v-t*.43],[u+t,v],[u-t,v]],'#8668359c',.8,[],'#f3dba4bb');
        line([[u,v-t*.55],[u+t,v],[u+t*1.6,v+1],[u-1,v]],null,1,[],'#805b32bd');
      }
      if(h.terrain==='dune')withXY(x,y,()=>{
        ctx.rotate(rand()*.65-.36);
        for(let i=-2;i<=2;i++){
          const u=rand()*21-10,v=i*12+rand()*6-3;
          const k=1-Math.abs(i)*.2;
          if(i===0||rand()>.12)dune(u-15*k,v+6,(.79+rand()*.36)*k);
          if(i===0||rand()>.20)dune(u+19*k,v-5,(.58+rand()*.38)*k);
        }
      });
    }
    // The border and secondary tracks have no game effect.
    line('M1008 269 L1012 350 L1034 401 L1021 484 L1044 525 L1043 1300','#845e4aaa',2.4,[13,5,2,5]);
    print('L I B Y A',319,734,'bold 33px Georgia','#77542880',11);
    print('E G Y P T',1286,745,'bold 33px Georgia','#77542880',9);
    const tracks=['M148 292 Q190 388 314 472 T490 566 T628 622','M389 208 Q460 346 489 387 T628 622 Q680 521 772 373','M628 622 Q808 569 850 609 Q927 654 1030 587 T1254 487 L1397 288','M628 622 L636 706 Q638 762 580 814 T430 1100'];
    for(const path of tracks){
      line(path,'#f7e0af80',5);line(path,'#78502ca8',1.7,[5,4]);
    }
    const links=['M88 331Q120 331 148 289','M343 147Q351 184 388 206',
      'M855 313Q850 355 772 372','M1208 316Q1173 326 1156 373','M1435 222Q1432 272 1396 289'];
    for(const path of links){line(path,'#8a623d99',2.7);line(path,'#ffdfadc2',1.45);}
    const highway=[[-100,643],[39,483],[110,407],...road.map(p=>point(hexes[p])),[1556,283],[1840,440]];
    let path='M'+highway[0].join(' ');
    for(let i=1;i<highway.length;i++){
      const [x,y]=highway[i],[px,py]=highway[i-1];
      const [ax,ay]=highway[Math.max(0,i-2)], [bx,by]=highway[Math.min(highway.length-1,i+1)];
      // Cubic interpolation through every road hex, including both bends.
      path+=' C'+[px+(x-ax)/6,py+(y-ay)/6+rand()*12-3,x-(bx-px)/6,y-(by-py)/6+rand()*12-3,x,y].join(' ');
    }
    for(const [w,color] of [[7,'#f7e1ac'],[4.5,'#89542e'],[2.1,'#f9dfac']])line(path,color,w);
    // Small port towns: walled blocks, towers and flat plaster roofs.
    function roof(u,v,w,h){
      ctx.fillStyle='#76513088';ctx.fillRect(u+2,v+3,w+2,h+1);
      ctx.fillStyle='#90623d';ctx.fillRect(u,v,w+1,h+3);
      ctx.fillStyle='#fff0ca';ctx.fillRect(u,v,w,h);
      ctx.fillStyle='#d6b17b';ctx.fillRect(u+1,v+1,w-2,h-2);
    }
    for(const [x,y,a,k] of ports)withXY(x,y,()=>{
      ctx.rotate(a);ctx.scale(k,k);
      for(const u of [-21,-13,5,17])roof(u,8,7,4);
    });
    function palm(x,y,k){
      withXY(x,y,()=>{
        ctx.scale(k,k);
        line('M-4 1h10l9 -2','#7047215a',2);
        line('M0 0Q-3 -9 1 -17','#6a492d',2.6);
        line('M-1 0Q-4 -10 0 -16','#f3d099',.83);
        for(let i=0;i<7;i++){
          const a=i*.65-1.95, r=8+rand()*5;
          const x=Math.sin(a)*r,y=-9-Math.cos(a)*r;
          const leaf='M1 -15Q'+x*.65+' '+(y-9)+' '+x+' '+y+'Q'+x*.75+' '+(y-4)+' 1 -15';
          line(leaf,'#51532bde',.82,[],i%2?'#687138':'#9a9446');
        }
      });
    }
    for(const [x,y,s] of [[167,340,.83],[208,169,.64],[342,226,.91],[473,278,.67],
      [741,345,.82],[909,378,.9],[1107,399,.94],[1300,332,.89],[1437,269,.8],
      [351,521,.82],[586,624,.86],[813,592,.68],[1087,554,.72],[1202,505,.95]]){
      palm(x,y,s);palm(x+9,y+2,s*.71);
    }
    for(const [x,y] of [[353,523],[582,626],[817,596],[1090,556],[1200,509]]){
      circle(x,y,4.1,'#e7c48b','#8a683a',1);circle(x,y,2,'#546154');
    }
    for(const p in hexes) if(hexes[p].name){
      const [x,y]=point(hexes[p]),port=hexes[p].port;
      withXY(x,y,()=>{
        ctx.rotate(rand()*.62-.31);
        if(port){
          const walls='M-29 -13H28V15H-29Z';
          line(walls,'#795331',4,[],'#b7824f9e');line(walls,'#f9dfac',1.8);
          for(const u of [-33,24])for(const v of [-17,11])roof(u,v,8,7);
        }
        for(let i=0;i<(port?40:19);i++){
          const u=(rand()-.5)*(port?79:59),v=(rand()-.5)*(port?43:30);
          if(Math.abs(v)<4)continue;
          roof(u-3,v-3,4+rand()*4,3+rand()*4);
        }
      });
    }
    ctx.restore();
  }
  globalThis.Chart={W,H,point,polygon,draw};
})();
