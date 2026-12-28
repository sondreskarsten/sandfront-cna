import {test} from 'node:test'
import assert from 'node:assert/strict'
import {LandOrders} from '../../land-runtime.mjs'
import {campaign,issue,reopen,view} from '../../tests/video-tools.mjs'
const ids={axis:['114th-infantry-bn','116th-infantry-bn','118th-infantry-bn'].map(x=>'unit:it:'+x),
  cw:['1-6-rajrf','1-a-s','1-buffs'].map(x=>'unit:cw:'+x)}
for(const side of ['axis','cw'])test('Two independent close assaults for '+side,t=>{
  const other=side==='axis'?'cw':'axis'
  const [a,b,c]=ids[side],[d,e]=ids[other]
  const s=JSON.parse(campaign(t,'campaign-game',19n).save())
  s.clock={game_turn:1,stage:1,phase:'movement-combat',half:'A',segment:'movement'}
  s.initiative=s.player_a=side
  s.pending=null
  s.sandfront.queue=[]
  const sites={[a]:'C3426',[b]:'C3426',[c]:'C3726',[d]:'C3427',[e]:'C3727'}
  s.pieces=Object.fromEntries(Object.entries(s.pieces).filter(([id])=>sites[id]))
  for(const p of Object.values(s.pieces)){
    p.location={hex:sites[p.id]}
    p.parent=null
    delete p.attached_to
  }
  const l=s.sandfront.logistics[side]
  l.units[a].ammo=l.units[b].ammo=0
  l.dumps={C3426:{fuel:0,ammo:s.pieces[a].toe,water:0,stores:0}}
  const g=reopen(t,JSON.stringify(s))
  for(let i=0;i<16;i++){
    const v=view(g),pick=LandOrders.candidates(g,v)[0].order

    if(v.to_act===side&&pick['assign-forces']){
      const options=JSON.parse(g.sealedOptions(side)).ok['assign-forces'].units
      const row=u=>({piece:u.piece,close_assault:[{target:u.close_assault_targets[0],points:u.close_max}]})
      assert.deepEqual(options.map(u=>u.piece),[a,b,c])
      const points=s.pieces[a].toe
      const order=indices=>({'assign-forces':{assignments:indices.map(i=>row(options[i]))}})
      const testOrder=indices=>{
        const trial=g.fork()
        try{return JSON.parse(trial.apply(side,JSON.stringify(order(indices))))}
        finally{trial.free()}
      }
      for(const ix of [[0,1,2],[0,1]]){
        const error=testOrder(ix).illegal
        assert.equal(error.case,'50.')
        assert.equal(error.reason,'§50. C3426 needs '+2*points+' ammo and has '+points+'.')
      }
      const close=options.filter(u=>u.close_assault_targets.length&&!u.ammo_short&&u.close_max>0).length
      assert.equal(close,3)
      const save=g.save()
      function resolve(first){
        const game=reopen(t,save),targets=[]
        let last
        issue(game,side,first)
        for(let j=0;j<12;j++){
          const v=view(game)
          if(v.support||v.clock.segment==='movement')break
          const order=LandOrders.candidates(game,v)[0].order
          if(order.assault)last=order.assault.target
          const events=issue(game,v.to_act,order)
          if(events.some(e=>e.assault))targets.push(last)
        }
        return targets
      }
      // The historical policy retries only a prefix. Report the running
      // selection too, so later improvements can replay the same example.
      assert.deepEqual(resolve(order([0])),['C3427'])
      assert.deepEqual(resolve(order([0,2])),['C3427','C3727'])
      console.log(JSON.stringify({side,close,
        chosen:pick['assign-forces'].assignments.filter(a=>a.close_assault?.length).length,resolved:resolve(pick)}))
      return
    }
    issue(g,v.to_act,pick)
  }
  assert.fail('No phasing assignment')
})
