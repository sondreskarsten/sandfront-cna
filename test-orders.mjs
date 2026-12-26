import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import init,{Game} from './land/src/pkg/cna_web.js';
import './land-orders.js';

await init({module_or_path:readFileSync(new URL('./land/src/pkg/cna_web_bg.wasm',import.meta.url))});
const {brief,candidates,choose,deploy}=globalThis.LandOrders;
const read=g=>JSON.parse(g.view());
function play(g,v,choice){
  const result=JSON.parse(g.apply(v.to_act,JSON.stringify(choice.order)));
  assert.ok(result.ok,JSON.stringify({scenario:v.scenario,clock:v.clock,id:choice.id,error:result.illegal}));
}

test('Every embedded scenario can finish deployment after one manual placement',()=>{
  const scenarios=JSON.parse(Game.scenarios());
  assert.equal(scenarios.length,9);
  for(const {slug} of scenarios){
    const game=Game.newGame(slug,7n);
    try{
      const v=read(game), choice=candidates(game,v).find(c=>c.order.place);
      assert.ok(choice);
      const {piece,hex}=choice.order.place;
      if(slug==='grazianis-offensive') assert.equal(hex,'C4118');
      play(game,v,choice);
      let applied=0;
      const onOrder=(side,order,events)=>{
        assert.ok(['axis','cw'].includes(side));
        assert.ok(order && Array.isArray(events));
        applied++;
      };
      const {count,view}=deploy(game,read(game),onOrder);
      assert.equal(count,applied);
      assert.ok(count>0);
      assert.equal(view.pieces[piece].location.hex,hex);
      assert.equal(view.pending,null,slug);
      assert.equal(view.clock.phase,'initiative-declaration');
      assert.equal(deploy(game,view).count,0);
    } finally {game.free()}
  }
});

test('A single-side deployment stops at the seat change',()=>{
  const game=Game.newGame('grazianis-offensive',8n);
  try{
    const v=read(game);
    const {view}=deploy(game,v,null,v.to_act);
    assert.notEqual(view.to_act,v.to_act);
    assert.ok(view.pending['set-up']);
  } finally {game.free()}
});

test('The current-side brief, legal orders and autoplay agree through an entire stage',()=>{
  const game=Game.newGame('grazianis-offensive',7n);
  const seen=new Set();
  try{
    let {view:v}=deploy(game);
    for(let n=0;n<100 && v.clock.stage===1;n++){
      const before=game.save();
      const b=brief(game,v), a=candidates(game,v);
      assert.equal(game.save(),before);
      assert.equal(b.side,v.to_act);
      assert.ok(a.length>0);
      assert.equal(choose(game,v),a[0].id);
      assert.equal(b.recommended,a[0].id);
      assert.equal(Object.keys(b.legal).length,a.length);
      assert.ok(JSON.stringify(b).length<3500);
      for(const {id,description,order} of a){
        assert.equal(description,b.legal[id]);
        const trial=JSON.parse(game.preview(v.to_act,JSON.stringify(order)));
        assert.ok(!trial.illegal,JSON.stringify({id,error:trial.illegal}));
        if(trial.hidden==='sealed'){
          const copy=Game.load(before);
          try{play(copy,v,{id,order})}finally{copy.free()}
        }
      }
      seen.add(b.pending || b.segment || b.phase);
      play(game,v,a[0]);
      v=read(game);
    }
    assert.equal(v.clock.stage,2);
    for(const key of ['movement','assign-forces','barrage','close-assault']) assert.ok(seen.has(key),key);
  } finally {game.free()}
});

test('A substitute that is chosen for a withdrawal (20.85) is not changed again and again',()=>{
  const game=Game.newGame('grazianis-offensive',7n);
  try{
    let {view:v}=deploy(game);
    while(v.clock.segment!=='movement' || v.pending){
      play(game,v,candidates(game,v)[0]);
      v=read(game);
    }
    const [piece,by,other]=Object.keys(v.pieces).filter(id=>v.pieces[id].side===v.to_act && v.pieces[id].kind==='combat');
    // A player who must move first can end the segment and cannot pass.
    const preview=(side,order)=>order==='"pass"'?JSON.stringify({illegal:{rule:'8.0',reason:'must move'}}):game.preview(side,order);
    const held=new Proxy(game,{get:(g,key)=>key==='preview'?preview:typeof g[key]==='function'?g[key].bind(g):g[key]});
    const list=chosen=>candidates(held,{...v,substitute_options:[{piece,candidates:[by,other],by:chosen}]}).map(e=>e.id);
    const open=list(undefined), done=list(by);
    assert.ok(open.indexOf('substitute-'+piece+'-'+by)<open.indexOf('end'));
    assert.ok(done.includes('substitute-'+piece+'-'+other) && done.includes('substitute-'+piece));
    for(const id of done.filter(id=>id.startsWith('substitute-'))) assert.ok(done.indexOf('end')<done.indexOf(id),id);
  } finally {game.free()}
});

test('No move ends in a hex over the stacking limit (9.14, 9.31), and a stack that stands in one may join friends elsewhere',()=>{
  const game=Game.newGame('grazianis-offensive',7n);
  try{
    let {view:v}=deploy(game);
    while(v.clock.segment!=='movement' || v.pending){
      play(game,v,candidates(game,v)[0]);
      v=read(game);
    }
    const full=hex=>JSON.stringify({illegal:{case:'9.14',reason:hex+' holds 7 SP, over the clear ceiling of 6'}});
    const as=change=>new Proxy(game,{get:(g,key)=>key in change?change[key]:typeof g[key]==='function'?g[key].bind(g):g[key]});
    const ends=list=>list.filter(e=>e.order.move).map(e=>e.order.move.path.at(-1));
    const hex=ends(candidates(game,v))[0];
    const trial={apply:()=>'{"ok":[]}',preview:()=>full(hex),free(){}};
    const without=ends(candidates(as({fork:()=>trial}),v));
    assert.ok(hex && without.length && !without.includes(hex),without.join());

    const mine=Object.values(v.pieces).filter(p=>p.side===v.to_act && p.location?.hex && !p.attached_to && !p.garrison_of && p.kind==='combat');
    const from=mine[0].location.hex, to=mine.find(p=>p.location.hex!==from).location.hex;
    const way={cp:1,dp:0,ends_in_zoc:false,fuel:0,hex:to,may_be_interrupted:false,path:[to],short:0};
    const over=as({preview:(side,order)=>order==='"end-segment"'?full(from):game.preview(side,order),
      reachable:()=>JSON.stringify({ok:[way]}),fork:()=>({...trial,preview:()=>'{"ok":[]}'})});
    assert.ok(ends(candidates(over,v)).includes(to));
    // Units there without fuel do not keep the one that can leave from being asked.
    const idle=Object.fromEntries([1,2,3,4,5].map(i=>['idle:'+i,{...mine[0],id:'idle:'+i}]));
    const some=as({preview:(side,order)=>order==='"end-segment"'?full(from):game.preview(side,order),
      reachable:(side,ids)=>JSON.stringify({ok:ids.includes('idle:')?[]:[way]}),fork:()=>({...trial,preview:()=>'{"ok":[]}'})});
    assert.ok(ends(candidates(some,{...v,pieces:{...idle,...v.pieces}})).includes(to));
    // While another hex is over the limit too, only a hex without friends is sure to have room.
    const near=[1,2,3,4].map(i=>({...way,hex:to,path:['X000'+i,to]})), empty={...way,dp:40,hex:'E0101',path:['E0101']};
    const both=as({preview:(side,order)=>order==='"end-segment"'?full(from):game.preview(side,order),
      reachable:()=>JSON.stringify({ok:[...near,empty]}),fork:()=>({...trial,preview:()=>full(from)})});
    assert.deepEqual([...new Set(ends(candidates(both,v)))],['E0101']);
  } finally {game.free()}
});

test('Optional full two-seat run ends with an engine result and an empty legal list',
  {skip:!process.env.LAND_LONG_TEST},()=>{
    const game=Game.newGame('grazianis-offensive',7n);
    try{
      let {view}=deploy(game);
      for(let i=0;i<1800 && !view.over;i++){
        const choice=candidates(game,view)[0];
        assert.ok(choice,JSON.stringify(view.clock));
        play(game,view,choice);
        view=read(game);
      }
      assert.ok(view.over);
      assert.deepEqual(brief(game,view).legal,{});
      assert.equal(choose(game,view),null);
    }finally{game.free()}
  });

test('A forced retreat goes toward the nearest own dump or major city (15.82)',()=>{
  const piece=(side,kind,hex)=>({side,kind,location:{hex}});
  const paths=['C2203','C2005','C2010'].map(hex=>({hex,path:[hex],short:0,dp:0,cp:2}));
  const game={reachable:()=>JSON.stringify({ok:paths}),preview:()=>'{}'};
  const first=(extra,field)=>candidates(game,{scenario:'scenario:campaign-game',to_act:'axis',clock:{phase:'operations',segment:'combat'},
    pieces:{a:piece('axis','combat','C2007'),e:piece('cw','combat','C2107'),...extra},field,
    pending:{'forced-retreat':{pieces:['a'],from:'C2007',hexes:2,reason:'assault'}}})[0].id;
  assert.equal(first({},{markers:[{hex:'M0101',dump:9},{hex:'C1904',dump:5}]}),'retreat-C2005');
  assert.equal(first({},{markers:[{hex:'C1911',dump:5}]}),'retreat-C2010');
  assert.equal(first({s:piece('axis','supply-unit','C1904')},{markers:[]}),'retreat-C2005');
  assert.equal(first({s:piece('axis','dummy-supply-unit','C1904')},{markers:[]}),'retreat-C2010');
  assert.equal(first({s:piece('cw','supply-unit','C1904')},{markers:[]}),'retreat-C2010');
});
