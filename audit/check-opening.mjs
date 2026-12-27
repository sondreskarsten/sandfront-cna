// Opening comparisons against the deployed Combined game and its shipping implementation.
import assert from 'node:assert/strict'
import { Game, LandOrders } from '../land-runtime.mjs'
const {SandConvoys:C, SimData:d, SandLogistics:L}=globalThis
const table=id=>d.tables_01.tables.find(t=>t.id===id)
const g=Game.combinedGame('campaign-game',7n)
try {
 const v=LandOrders.deploy(g).view
 assert.equal(g.state.group,1)
 assert.deepEqual([v.clock.game_turn,v.clock.stage,v.clock.phase,v.initiative],[1,1,'initiative-declaration','axis'])
 for(const [id,h] of Object.entries({'it:1st-libyan-infantry-hq':'C4020','it:2nd-libyan-infantry-hq':'C3920',
   'cw:3-rha':'C3721','cw:11-hus':'C3020','cw:1-krrc':'C3922'})) assert.equal(v.pieces['unit:'+id].location.hex,h)
 console.log('Opening · 5 deployment sites, clock and initiative verified')
 const sum=(a,k)=>a.reduce((n,x)=>n+x[k],0)
 for(const [side,expected] of [['axis',[36,394,127,0]],['cw',[19,174,130,31]]]){
   const a=g.state.air[side].squadrons
   assert.deepEqual([a.length,sum(a,'qty'),sum(a,'ready'),sum(a.filter(x=>/^M\d/.test(x.base)),'qty')],expected)
   console.log(side, 'squadrons, total, ready, Malta',expected.join(' / '))
 }
 assert.equal(d.aircraft.aircraft.filter(a=>a.nation==='Commonwealth').length,45)
 assert.deepEqual(g.state.queue.map(x=>x.side+'.'+x.phase),['axis.air-plan','cw.air-plan','axis.strategic-air','cw.strategic-air','axis.convoys','cw.convoys','axis.lanes','cw.lanes','axis.stores','cw.stores'])
 const later=g.fork()
 try {
  for(let v=JSON.parse(later.view());!(v.support?.phase==='production'&&v.to_act==='cw');v=JSON.parse(later.view()))
   assert.ok(JSON.parse(later.apply(v.to_act,JSON.stringify(v.support?{campaign:'end'}:LandOrders.candidates(later,v)[0].order))).ok)
  assert.equal(later.state.production.cw.roll.due,5)
  console.log('CW production opened GT1 for GT5')
 } finally {later.free()}
 const ctx=g.ctx()
 // Copies of the campaign's records take the scripted dice below.
 const records=Object.fromEntries(['logistics','air','convoys','production','training'].map(k=>[k,structuredClone(ctx[k])]))
 const c={...ctx,...records,side:'axis',phase:'convoys',roll:()=>2,emit:()=>{}}
 for(const side of ['axis','cw'])for(const q of c.air[side].squadrons)q.assigned=c.turn
 C.begin(c)
 assert.equal(C.lanes(c).map(l=>l.lane).join(','),'2,3,6')
 assert.equal(table('56.18').rows.length,6)
 assert.deepEqual([table('54.5').tons['ammunition point'],table('54.5').tons['fuel point']],[4,.125])
 assert.equal(C.airDistance('C4807',6),59)
 for(const p of [c.convoys.scheduled[1],c.convoys.scheduled[2]])assert.deepEqual([p.rate,p.die,p.tons],['B',2,10000])
 C.act(c,'dispatch-1-front')
 C.finish(c)
 c.side='cw'
 C.begin(c)
 console.log('GT1 and GT2 · B × roll 2 gives 10,000 t. C4807 → lane 6 costs 59 via Derna.')
 const search=C.options(c).find(x=>x.id.startsWith('recon-6-')&&x.id.endsWith('-8')&&x.detail.includes('Sunderland'))
 assert.ok(search)
 const q=c.air.cw.squadrons.find(x=>search.id==='recon-6-'+x.id+'-8')
 assert.ok(q)
 // Limit one reconnaissance squadron for the film’s four-aircraft example.
 Object.assign(q,{qty:4,ready:4,armed:4,fuelled:4})
 for(const [a,b,want] of [[4,1,'missed'],[3,2,'small']]){
   const seq=[a,b]
   const lane={...c,convoys:structuredClone(c.convoys),air:structuredClone(c.air),roll:()=>seq.shift()??1}
   const choice=search.id.slice(0,-1)+'4'
   assert.ok(C.options(lane).some(x=>x.id===choice))
   C.act(lane,choice)
   assert.equal(lane.convoys.reports[6],want)
   C.finish(lane)
   lane.phase='lanes';C.begin(lane)
   assert.equal(C.options(lane).some(x=>x.id.startsWith('strike-6-')),want!=='missed')
   console.log('4 scouts · d66',a*10+b,'limit',table('42.53').success[3],want)
 }
 for(const [side,turn,left] of [['cw',46,87],['cw',47,90],['axis',1,90]]){
   const x={...ctx,side,turn,stage:1,phase:'stores',view:{pieces:{},weather:'hot'},logistics:structuredClone(c.logistics),emit:()=>{},effect:()=>{}}
   const stock=L.deposit(x,'C3919',{fuel:100,water:100})
   stock.fuel=stock.water=100
   L.begin(x);L.finish(x)
   x.phase='logistics';L.begin(x)
   assert.deepEqual([stock.water,stock.fuel],[left,left])
   console.log(side,'GT'+turn,'100 each after stores and one hot stage',stock.water,stock.fuel)
 }
} finally {g.free()}
