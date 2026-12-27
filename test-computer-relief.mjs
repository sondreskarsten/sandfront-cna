import test from 'node:test'
import assert from 'node:assert/strict'
import './land-orders.js'

// Small policy fixture for negative cases. Use test-computer-play --relief
// separately to check real engine costs, stacking, movement and cover.
function suggest({guard=false,ammo=0,withdrawal=false,blocked=false,interrupt=false,refused=false}={}){
  const piece=(id,kind,attached_to)=>({id,side:'axis',kind,attached_to,toe:1,location:{hex:'C4021'}})
  const view={scenario:'scenario:campaign-game',combined:true,to_act:'axis',
    clock:{phase:'movement-combat',segment:'movement',game_turn:8,stage:3},moved:[],
    pieces:{
      division:piece('division','hq'),first:piece('first','hq','division'),second:piece('second','hq','division'),
      a:piece('a','combat','first'),b:{...piece('b','combat','second'),unit_type:guard?'Infantry guard':'Infantry'},
      enemy:{id:'enemy',side:'cw',kind:'combat',location:{hex:'C3922'}}
    },withdrawals_due:withdrawal?{b:true}:{},
    field:{units:{a:{ammo},b:{ammo:0}},markers:[{hex:'C4218',dump:30,ammo:10,stores:10,water:10}]}}
  const route={hex:'C4218',path:['C4020','C4019','C4119','C4218'],cp:9,dp:0,may_be_interrupted:interrupt}
  let splits=0
  function model(v){
    return {
      view:()=>JSON.stringify(v),
      fork:()=>model(structuredClone(v)),free(){},
      preview:()=>'{"ok":[]}',
      reachable:()=>JSON.stringify({ok:blocked?[]:[route]}),
      apply(side,raw){
        const {detach}=JSON.parse(raw)
        if(detach){
          assert.notEqual(v,view)
          assert.equal(++splits,1,'Repeated detachment search')
          if(refused)return '{"illegal":{"reason":"No CP"}}'
          delete v.pieces[detach.piece].attached_to
        }
        return '{"ok":[]}'
      }
    }
  }
  return globalThis.LandOrders.candidates(model(view),view).some(x=>x.id.startsWith('relief-'))
}

test('A quiet front can split one exhausted formation only for a safe depot visit',()=>{
  assert.equal(suggest(),true)
  for(const key of ['guard','ammo','withdrawal','blocked','interrupt','refused'])
    assert.equal(suggest({[key]:true}),false,key)
})
