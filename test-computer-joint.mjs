import test from 'node:test'
import assert from 'node:assert/strict'
import './sim-data.js'
import './land-orders.js'

// Only the yes/no result is public. One individually affordable row
// has to yield to a stronger shot from the same dump.
function choose(side,step,mode){
  const fire=step==='barrage', key=fire?'fires':'assignments'
  const pieces={},units={},rows=[]
  for(const [id,h,n,load] of [['a','C3426',1,0],['b','C3426',4,0],['c','C3726',3,0],
      ['d','C3426',2,10],['e','C3726',2,0],['f','C4026',6,0]]){
    pieces[id]={id,kind:'combat',side,location:{hex:h},toe:n}
    units[id]={ammo:load}
    const row={piece:id,points:n,ammo:n*(fire?4:1)}
    rows.push(fire?{...row,targets:['blind:'+h+':gun:'+id]}:
      {...row,close_assault_targets:[h.slice(0,4)+'7'],anti_armour_targets:[],close_max:n})
  }
  const opt={phasing:true,[fire?'firers':'units']:rows}
  const v={to_act:side,combined:true,pieces,clock:{phase:'movement-combat'},scenario:'campaign-game',
    pending:{sealed:{step}},field:{units,markers:[{hex:'C3726',ammo:20}]}}
  const tried=[]
  let freed=0
  const game={
    constructor:{load(){}},save(){throw Error('Use only the fork')},
    sealedOptions(actor){
      assert.equal(actor,side)
      return JSON.stringify({ok:{[step]:opt}})
    },
    fork(){return {
      apply(actor,raw){
        assert.equal(actor,side)
        const ids=JSON.parse(raw)[step][key].map(r=>r.piece).join('')
        tried.push(ids)
        return (mode==='refuse'&&ids.length>1)||(mode==='shared'&&ids.includes('a')&&ids.includes('b'))?
          '{"illegal":{"reason":"private"}}':'{"ok":[{"private":1}]}'
      },
      free(){freed++}
    }}
  }
  const menu=globalThis.LandOrders.candidates(game,v)
  assert.ok(!JSON.stringify(menu).includes('private'))
  assert.equal(freed,tried.length)
  // Combined mode separately revalidates every menu item in reverse.
  assert.deepEqual(tried.splice(-menu.length).sort(),menu.map(x=>x.order[step][key].map(r=>r.piece).join('')).sort())
  assert.ok(tried.length<=3)
  return [menu[0].order[step][key].map(r=>r.piece).join(''),tried]
}
for(const step of ['barrage','assign-forces'])test(step+' preserves independent paid orders within three trials',()=>{
  for(const side of ['axis','cw']){
    assert.deepEqual(choose(side,step,'full'),['abcdef',['abcdef']])
    assert.deepEqual(choose(side,step,'shared'),['bcdef',['abcdef','bcdef']])
    assert.equal(choose(side,step,'refuse')[0].length,1)
  }
})
