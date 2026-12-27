import test from 'node:test'
import assert from 'node:assert/strict'
import './land-orders.js'

// An empty route must not lock the remaining units at the same origin.
function scan({first=8,dp=0,dry=0,short=0,pin=false,guard=false,refused=false,
    interrupt=false,hex='C4022',passive=false}={}){
  const pieces={enemy:{id:'enemy',side:'cw',kind:'combat',location:{hex:'C4026'}}}
  const units={}
  for(let i=1;i<=15;i++){
    const id='r'+i
    pieces[id]={id,side:'axis',kind:'combat',toe:5,unit_type:guard && i>7?'Infantry guard':'Infantry',location:{hex:'C4021'}}
    units[id]={ammo:3,fuel:10,dry:i>7?dry:0,short:i>7?short:0}
  }
  const v={scenario:'scenario:campaign-game',combined:true,to_act:'axis',moved:[],
    clock:{phase:'movement-combat',segment:'movement',game_turn:1,stage:1},pieces,
    field:{units,markers:[],pins:pin?Object.keys(units).slice(7):[]}}
  const probes=[]
  const ok='{"ok":[]}'
  const model={
    view:()=>JSON.stringify(v),fork:()=>model,free(){},
    apply:()=>refused?'{"illegal":{"reason":"stacking"}}':ok,preview:()=>ok,
    reachable(side,ids,purpose){
      if(purpose!=='move')return ok
      probes.push(JSON.parse(ids)[0])
      if(probes.length<first)return ok
      return JSON.stringify({ok:[{hex,path:[hex],cp:2,dp,fuel:1,may_be_interrupted:interrupt}]})
    }
  }
  if(passive)v.moved=Object.keys(units).slice(0,5)
  const rows=globalThis.LandOrders.candidates(model,v)
  return {probes,move:rows[0]?.order?.move,all:rows.filter(r=>r.order?.move)}
}

test('A stalled march gets up to four more reserve probes, never the entire army',()=>{
  const found=scan()
  assert.deepEqual(found.probes,['r1','r2','r3','r4','r5','r6','r7','r8'])
  assert.deepEqual(found.move?.pieces,['r8'])
  const noRoute=scan({first:12})
  assert.equal(noRoute.probes.length,11)
  assert.equal(new Set(noRoute.probes).size,11)
  assert.equal(noRoute.move,undefined)
  assert.equal(scan({first:11}).move?.pieces[0],'r11')
  assert.equal(scan({passive:true}).probes.length,0)
})
test('Ordinary options and forbidden reserves end the extra search',()=>{
  assert.deepEqual(scan({first:1}).move?.pieces,['r1'])
  assert.deepEqual(scan({first:1}).probes,['r1'])
  for(const opts of [{pin:true},{guard:true},{dry:1},{refused:true},{dp:1}]){
    const result=scan(opts)
    assert.equal(result.all.length,0,JSON.stringify(opts))
    assert.ok(result.probes.length<=11)
  }
})
test('Short stores permit a safe advance but no exposed or backward reserve march',()=>{
  assert.deepEqual(scan({short:1}).move?.pieces,['r8'])
  for(const opts of [{interrupt:true},{hex:'C4020'},{hex:'C4025'}]){
    assert.equal(scan({short:1,...opts}).all.length,0,JSON.stringify(opts))
  }
})
