// Relief, shoreline and engraved terrain marks derived solely from the map data.
// Only visible cells receive detailed inkwork. No geometry here accepts orders.
import { centre, corners, W, PITCH } from "./geom";
import { geography, THEATRE_BOUNDS } from "./map";
import { scale, toMap, type ViewBox, type Port } from "./viewport";

function random(seed: number) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}

// A registered, seamlessly repeating grain. Shimmer-free on every revisit.
function paper(water: boolean) {
  const n=640, tile=document.createElement("canvas");
  tile.width=tile.height=n;
  // Keep this small, immutable source in CPU memory where supported.
  const c=tile.getContext("2d",{willReadFrequently:true});
  if (!c) return null;
  const image=c.createImageData(n,n);
  const rng=random(water?542:993), field=new Float32Array(n*n);
  for (const [size,amp] of [[128,24],[32,12],[10,9],[4,6],[2,6]]) {
    const m=n/size, a=Float32Array.from({length:m*m},()=>rng()-.5);
    for (let y=0;y<n;y++) {
      const j=Math.floor(y/size),b=j*m,d=(j+1)%m*m;
      let v=(y%size)/size;v*=v*(3-2*v);
      for (let x=0;x<n;x++) {
        const l=Math.floor(x/size),r=(l+1)%m;
        let t=(x%size)/size;t*=t*(3-2*t);
        field[y*n+x]+=amp*((1-v)*(a[b+l]*(1-t)+a[b+r]*t)+v*(a[d+l]*(1-t)+a[d+r]*t));
      }
    }
  }
  const [r,g,b]=water?[82,139,151]:[232,203,152];
  for(let k=0;k<n*n;k++){
    const shade=(rng()-.5)*21+field[k];
    const tone=water?shade*.64:shade+(field[k]-field[(k+n+1)%(n*n)])*2;
    image.data.set([r+tone,g+tone,b+tone,255],4*k);
  }
  c.putImageData(image,0,0);
  return tile;
}

const ports = new Set(geography.places.filter(p=>p.port).map(p=>p.hex));
const cells = geography.hexes.map((h,i)=>{
  const [x,y]=centre(h.id);
  return {...h,x,y,seed:35827*i+214,port:ports.has(h.id),outline:corners([x,y])};
});
type Tile = typeof cells[number];
const key=(x:number,y:number)=>Math.round(x*2/W)+Math.round(y/PITCH)*1000;
const positions=new Map(cells.map(q=>[key(q.x,q.y),q]));
// Edges are clockwise from the east side. Include open water north of the
// printed sea hexes without creating any clickable positions beyond the rim.
function shores(q:Tile){
  const sea:number[]=[];
  for(let i=0;i<6;i++){
    const angle=i*Math.PI/3;
    const p=positions.get(key(q.x+W*Math.cos(angle),q.y+W*Math.sin(angle)));
    if(p?.terrain==="sea"||(!p&&(q.coastal||q.sheet==="M")))sea.push(i);
  }
  return sea;
}

export function mapDetail(canvas:HTMLCanvasElement) {
  const surface=canvas.getContext("2d",{alpha:false});
  if (!surface || surface.isContextLost?.()) return null;
  const ctx=surface;
  function texture(water:boolean) {
    const source=paper(water);
    const pattern=source && ctx.createPattern(source,"repeat");
    pattern?.setTransform(new DOMMatrix().scale(.36));
    return pattern;
  }
  const sand=texture(false), ocean=texture(true);
  const land=cells.filter(q=>q.terrain!=="sea");
  const shore=land.map(q=>({q,sides:shores(q)})).filter(x=>x.sides.length);
  const line=(path:string|Path2D,color:string|undefined,width=.45,fill?:string)=>{
    const d=typeof path==="string"?new Path2D(path):path;
    if(fill){ctx.fillStyle=fill;ctx.fill(d);}
    if(color){ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke(d);}
  };
  function dot(x:number,y:number,r:number,color:string) {
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
  }
  function at(x:number,y:number,fn:()=>void,angle=0,k=1) {
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(k,k);fn();ctx.restore();
  }
  function label(t:string,x:number,y:number,s:number,color:string,angle=0){
    at(x,y,()=>{
      ctx.textAlign="center";ctx.font="italic "+s+"px Georgia,serif";
      ctx.fillStyle=color;ctx.fillText(t,0,0);
    },angle);
  }
  const cliffs=[
    new Path2D("M-27 9L-13 -4L-9 -4L-4 -13L5 -12L11 -6L18 -3L28 8L21 11L2 9L-5 12Z"),
    new Path2D("M-18 7L-5 -1L-1 -9L6 -9L9 -5L17 -2L25 7L9 6L-6 10Z"),
    new Path2D("M4 -11L11 -5L18 -2L26 8L10 7L1 9L5 2Z"),
    new Path2D("M-25 10L-2 15L19 13M-18 6L-8 0L-4 -9 M-14 8L-5 -1L-1 -11 M-9 9L-2 2L0 -9 M-5 8L2 2L2 -4 M6 -7L8 2L13 8M10 -5L12 1L20 8 M15 -3L23 7"),
    new Path2D("M-19 4L-12 -1L-8 -1L-3 -11M-7 4L-2 0 M5 0L9 7M13 0L18 6")
  ];
  function ridge() {
    line(cliffs[0],"#795431",1.3,"#f4dda7");
    line(cliffs[1],undefined,0,"#c08e53");line(cliffs[2],undefined,0,"#936539");
    line(cliffs[3],"#654325b8",1.1);line(cliffs[4],"#ffe1a3ca",1.2);
  }
  const wind=new Path2D("M-7 1Q-1 -4.5 7 1Q1 -1 -7 1Z M-4 1.8Q0 1 3 1.5");
  const palms=new Path2D("M-4 -2Q-1 -5 0 -3Q3 -5 4 -2 M-2 0Q-2 -2 0 -3Q3 -2 3 0M0 -3L-1 -5");
  const marsh=new Path2D("M-4 0Q-2 1 0 0T4 0 M-2 1.5Q0 2 2 1.5");
  function palm(){
    line("M0 3Q-1 0 0 -3","#664124",.9);
    line(palms,"#536034",1);
  }
  function town(q:Tile,r:()=>number) {
    if(q.settlement!=="bir"&&q.settlement!=="oasis"){
      const major=q.settlement==="major-city";
      for(let i=0;i<(major?45:19);i++){
        const x=(r()-.5)*(major?24:15),y=(r()-.5)*(major?15:10),w=1.3+r()*2.6;
        at(x,y,()=>{
          ctx.fillStyle="#724325d9";ctx.fillRect(0,0,w,w*.7);
          ctx.fillStyle="#fff0ce";ctx.fillRect(-.5,-.75,w-.4,w*.5);
          ctx.fillStyle="#ae7345";ctx.fillRect(0,-.5,w-.98,w*.39);
        },r()*.67-.33);
      }
    }
    for(let i=0;i<(q.settlement==="oasis"?7:3);i++)at((i%2?1:-1)*(5+r()*6),2+r()*5,palm,r()*.43-.21,.6+r()*.45);
    if(q.port){
      at(9,-5,()=>{
        line("M0 -5V4 M-5 1Q0 9 5 1 M-6 3L-5 0L-3 2M6 3L5 0L3 2 M-3 -2H3","#f8e9bf",2.5);
        line("M0 -5V4 M-5 1Q0 9 5 1 M-6 3L-5 0L-3 2M6 3L5 0L3 2 M-3 -2H3","#2b4749",1.15);
        dot(0,-5,1.4,"#2b4749");dot(0,-5,.5,"#f8e9bf");
      },0,.8);
    }
  }
  function detail(q:Tile) {
    const r=random(q.seed),qty=q.terrain==="gravel"?38:10;
    for(let i=0;i<qty;i++){
      const x=r()*26-13,y=r()*23-11.5;
      const size=r()*(qty>10 ? .93 : .44)+.1;
      if(size>.56)dot(x-.36,y-.3,size,"#fff3c088");
      dot(x,y,size,"#79553165");
    }
    switch(q.terrain){
      case "desert":
        for(let i=-2;i<=2;i++)at((r()-.5)*10,i*4+r()*1.5,()=>line(wind,"#a16a339c",.4,"#ad773678"),r()*.38-.41,.68+r()*.58);
        break;
      case "mountain":
        at(2,-4,ridge,r()*.4-.2,.38);
        at(-6,3,ridge,r()*.4-.2,.33);
        at(5,6,ridge,r()*.4-.2,.31);break;
      case "rough":
        at(-5,1,ridge,r()*.4-.2,.27);at(5,-3,ridge,r()*.4-.2,.23);
        for(let i=0;i<18;i++)dot((r()-.5)*23,4+r()*6,r()*.77,"#7647258a");
        break;
      case "salt-marsh":case "swamp":
        for(let i=-1;i<=1;i++)at((r()-.5)*15,i*5,()=>line(marsh,"#4a725f8b",.56));
        break;
      case "heavy-vegetation":case "delta":
        for(let i=0;i<(q.terrain==="delta"?5:11);i++)at(r()*20-10,r()*17-7,palm,r()*.3-.15,.45+r()*.4);
        break;
    }
    if(q.settlement)town(q,r);
  }
  const graticule=new Path2D(),waves=new Path2D();
  for(let x=0;x<6000;x+=74){graticule.moveTo(x,0);graticule.lineTo(x,1950);}
  for(let y=0;y<1950;y+=56){graticule.moveTo(0,y);graticule.lineTo(6000,y);}
  const rng=random(4823);
  for(let i=0;i<4900;i++){
    const x=rng()*6000,y=rng()*950;
    waves.moveTo(x,y);waves.lineTo(x+rng()*6+1,y-.14);
  }
  function compass() {
    const ink="#193e42bd";
    for(const n of [13,14,16]){
      ctx.beginPath();ctx.arc(0,0,n,0,Math.PI*2);
      ctx.strokeStyle=ink;ctx.lineWidth=.36;ctx.stroke();
    }
    for(let i=0;i<48;i++){
      ctx.rotate(Math.PI/24);line(i%3?"M0 14V15":"M0 13V16",ink,.35);
    }
    for(let i=0;i<8;i++){
      ctx.rotate(Math.PI/4);
      at(0,0,()=>{
        line("M0 -20L-3 -1L0 0L3 -1Z","#25434a",.44,"#ccd1a9");
        line("M0 -20L-3 -1L0 0Z",undefined,0,"#25434a");
      },0,i%2?1:.57);
    }
    dot(0,0,2,"#ceccad");dot(0,0,1,"#24494e");
    label("N",0,-22,6,"#1b4145");
  }
  function ship() {
    line("M-19 -2L-6 -1V1L-19 2 M-14 0H-7","#f2f4dd97",.55);
    line("M-7 -1L-5 -2L6 -1L10 0L6 1L-5 2L-7 1Z","#eff4d58d",.45,"#294e55");
    line("M-5 0H6","#b8c9ae",.65);dot(0,0,1.3,"#1a3637");
  }
  return (vb:ViewBox,port:Port)=>{
    if(port.width<2||port.height<2)return;
    const dpr=Math.min(2,window.devicePixelRatio||1);
    const z=scale(vb,port),[l,t]=toMap(vb,port,0,0);
    const [right,bottom]=toMap(vb,port,port.width,port.height);
    if(canvas.width!==Math.round(port.width*dpr))canvas.width=Math.round(port.width*dpr);
    if(canvas.height!==Math.round(port.height*dpr))canvas.height=Math.round(port.height*dpr);
    ctx.setTransform(z*dpr,0,0,z*dpr,-l*z*dpr,-t*z*dpr);
    ctx.lineJoin="round";ctx.lineCap="round";
    ctx.fillStyle="#27332e";ctx.fillRect(l-2,t-2,right-l+4,bottom-t+4);
    ctx.save();
    const B=THEATRE_BOUNDS;
    ctx.beginPath();ctx.rect(B.x,B.y,B.width,B.height);ctx.clip();
    // A lost texture source may paint transparent even when the main
    // canvas is healthy. Keep a solid coastline under both patterns.
    ctx.fillStyle="#528b97";ctx.fillRect(B.x,B.y,B.width,B.height);
    if(ocean){ctx.fillStyle=ocean;ctx.fillRect(B.x,B.y,B.width,B.height);}
    line(graticule,"#17394638",.42);line(waves,"#ecf5cf42",.48);
    // Egypt, Libya and the Sahara continue outside the playable rectangle.
    // Neutral trim here avoids inventing coastlines along those three rims.
    ctx.fillStyle="#373f35";
    const [wWest,yWest]=centre("A2801"), [xEast,yEast]=centre("E4033");
    ctx.fillRect(B.x,yWest,wWest-B.x,B.height);
    ctx.fillRect(xEast,yEast,B.x+B.width-xEast,B.height);
    ctx.fillRect(B.x,centre("C0101")[1],B.width,40);
    const [gx,gy]=centre("C4021");
    label("G U L F   O F   S O L L U M",gx+100,gy-55,6.6,"#1e4751",.05);
    label("M E D I T E R R A N E A N    S E A",gx-160,gy-355,20,"#1e4751");
    label("M A L T A",146,56,13,"#1e4751");
    at(gx+158,gy-110,compass);
    at(gx+88,gy-110,ship,2.54,.91);at(gx+78,gy-118,ship,2.54,.67);
    const visible=(q:Tile)=>q.x>=l-34&&q.x<=right+34&&q.y>=t-34&&q.y<=bottom+34;
    const inView=land.filter(visible);
    const beach=new Path2D();
    for(const {q,sides} of shore){
      if(!visible(q))continue;
      const r=random(q.seed+31);
      for(const i of sides){
        const [x,y]=q.outline[i],[u,v]=q.outline[(i+1)%6];
        beach.moveTo(x,y);
        for(let k=1;k<16;k++)beach.lineTo(x+(u-x)*k/16+r()*1.4-.7,y+(v-y)*k/16+r()*1.4-.7);
        beach.lineTo(u,v);
      }
    }
    for(const [width,color] of [[27,"#d7e6cd29"],[18,"#cadfcf43"],[11,"#a9cfcc70"],[8,"#4d87896e"],[6,"#c6e2cfa3"],[3,"#f3eac6c2"]] as const)line(beach,color,width);
    const mass=new Path2D();
    for(const q of inView){
      mass.moveTo(...q.outline[0]);
      for(let i=1;i<6;i++)mass.lineTo(...q.outline[i]);
      mass.closePath();
    }
    ctx.fillStyle="#e8cb98";ctx.fill(mass);
    if(sand){ctx.fillStyle=sand;ctx.fill(mass);}
    line(beach,"#4c4d32c4",.72);
    if(z>.58)for(const q of inView)at(q.x,q.y,()=>detail(q));
    ctx.restore();
  };
}
