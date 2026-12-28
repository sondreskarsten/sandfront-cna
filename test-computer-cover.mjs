import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {Game,LandOrders} from './land-runtime.mjs'

// Local campaign checkpoint only. The test never modifies or logs the save.
const file=process.env.SANDFRONT_GT20
test('GT20.3 | one short march covers the garrison before it withdraws',{skip:!file},()=>{
  const raw=readFileSync(file,'utf8')
  assert.equal(createHash('sha256').update(raw).digest('hex'),
    'ec870f654f758a1b59a9e7bc8e3bd0d8f5435bab101998a945d131772580d116')
  const context={}
  runInNewContext(execFileSync('git',['show','65bc71356d6a25881d626982086533564364f31d:land-orders.js'],
    {cwd:new URL('.',import.meta.url),encoding:'utf8'}),context)
  const gun='unit:it:4th-bn-1-arty-rgppmnto',garrison='unit:it:mechili-garrison-bn'
  function play(staff){
    const game=Game.load(raw),moves=[],orders=[],events=[]
    try{
      for(let i=0;i<30;i++){
        const v=JSON.parse(game.view())
        if(v.support||v.clock.segment===null)break
        const before=i===0?game.save():null
        const {order}=staff.candidates(game,v)[0]
        if(!i)assert.ok(before===game.save())
        const result=JSON.parse(game.apply(v.to_act,JSON.stringify(order)))
        assert.ok(result.ok,JSON.stringify(result.illegal))
        if(order.move){
          const steps=result.ok.flatMap(e=>e.moved?[e.moved]:[])
          moves.push([order.move.pieces[0],steps.at(-1)?.to,steps.reduce((s,e)=>s+e.cost,0)])
        }
        orders.push(order)
        events.push(...result.ok)
      }
      assert.ok(orders.length>0&&orders.length<30)
      return {moves,orders,events}
    }finally{game.free()}
  }
  const prior=play(context.LandOrders),next=play(LandOrders)
  assert.equal(prior.moves.length,1)
  assert.ok(prior.orders.some(o=>o['assign-forces']?.assignments.length===0))
  assert.ok(!prior.orders.some(o=>o.assault))
  assert.deepEqual(next.moves,[[gun,'C4028',3],[garrison,'C4020',12],...prior.moves])
  assert.ok(next.events.some(e=>e.campaign?.includes('3 fuel for 3 movement CP')))
  assert.ok(next.orders.some(o=>o['assign-forces']?.assignments.some(a=>
    a.piece===gun&&a.close_assault?.some(x=>x.target==='C4029'))))
  assert.ok(next.orders.some(o=>o.assault?.target==='C4029'))
  assert.ok(next.events.some(e=>e.surrendered?.pieces.length))
  assert.ok(!next.events.some(e=>e.assault))
})

// Force seven empty overlays before a short, armed reserve can help.
// Keep the same position for each commander and vary just one condition.
function select(side,{guard=false,stock=0,pinned=false,dry=0,ammo=3,fuel=6,
    cp=3,dp=0,carrier=0,interrupt=false,refused=false,prisoners=false}={}){
  const pieces={},units={},queries=[]
  function add(id,hex,load={}){
    pieces[id]={id,side,kind:'combat',toe:3,location:{hex}}
    units[id]={ammo:0,fuel:0,...load}
  }
  add('front','C4028')
  for(let i=0;i<7;i++)add('idle'+i,'C3926')
  add('ready','C3926',{short:1,ammo,fuel,dry})
  pieces.enemy={id:'enemy',side:side==='cw'?'axis':'cw',kind:'combat',
    unit_type:guard?'Infantry guard':'Infantry',location:{hex:'C4029'}}
  const v={to_act:side,scenario:'campaign-game',combined:true,pieces,moved:[],
    clock:{game_turn:1,stage:1,phase:'movement-combat',segment:'movement'},
    field:{units,pins:pinned?['ready']:[],markers:[{hex:'C4028',ammo:stock}]},
    prisoners:prisoners?{[side]:{C4028:1}}:{}}
  const ok='{"ok":[]}'
  const model={fork:()=>model,free(){},preview:()=>ok,
    apply:()=>refused?'{"illegal":{"case":"9.14"}}':ok,
    reachable(s,ids){
      const [id]=JSON.parse(ids)
      queries.push(id)
      if(id!=='ready')return ok
      return JSON.stringify({ok:[{hex:'C4028',path:['C3927','C4027','C4028'],cp,dp,
        fuel:3,carrier_fuel:carrier,may_be_interrupted:interrupt}]})
    }}
  const choice=LandOrders.candidates(model,v)[0]
  assert.ok(queries.length<=11)
  return {move:choice.order.move,queries}
}

for(const side of ['axis','cw'])test(side+' | safe cover uses a reserve query without forcing exposed marches',()=>{
  const {move,queries}=select(side)
  assert.equal(queries.length,8)
  assert.deepEqual(move?.pieces,['ready'])
  for(const option of [{guard:true},{stock:3},{pinned:true},{dry:1},{ammo:0},{fuel:5},
    {cp:4},{dp:1},{carrier:1},{interrupt:true},{refused:true},{prisoners:true}]){
    assert.equal(select(side,option).move,undefined,JSON.stringify(option))
  }
})
