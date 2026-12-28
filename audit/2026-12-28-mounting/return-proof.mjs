// Verify an old, legal opening and the exact extra offer after a whole mount.
// The expected digests were captured on 40baba6. Do not update them just
// because a newer simulation produces different decisions.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../../land-runtime.mjs'
import {approve} from './study.mjs'

const prior=process.argv.includes('--prior')
const json=file=>JSON.parse(readFileSync(new URL(file,import.meta.url)))
const digest=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex')
const archive=json('../2026-12-26-play/open-choices-frozen.json')
const unit='unit:it:1-saharan-libyan-bn',release='dismount-'+unit
const game=Game.combinedGame('campaign-game',7n)
const result={}
const view=g=>JSON.parse(g.view())
function reload(raw){
  const g=Game.load(raw)
  assert.equal(digest(g.save()),digest(raw))
  return g
}
try{
  LandOrders.deploy(game)
  // Reuse the recorded commands on a fresh deployment, not its archived
  // save. The standard replay separately checks all historical deployments.
  for(const {order} of archive['campaign-game'].slice(0,18))approve(game,view(game),order)
  assert.equal(view(game).to_act,'axis')
  assert.equal(view(game).support.phase,'logistics')
  assert.equal(LandOrders.candidates(game)[0].order.campaign,'end')
  result.start=digest(game.save())
  for(const [id,whole] of [['T31',true],['T34',false]]){
    const g=game.fork()
    try{
      const campaign='mount-'+unit+'-'+id
      const mount=approve(g,view(g),{campaign})
      const raw=g.save(),v=view(g)
      const rider=g.state.logistics.axis.trucks.find(t=>t.rider===unit)
      assert.ok(rider&&rider.attached===unit)
      assert.equal(rider.id===id,whole)
      const before=v.support.commands.find(x=>x.id===release)
      assert.equal(!!before,!prior||!whole)
      // Isolate the voluntary threshold. This fixture changes only cohesion.
      for(const level of [-4,-5]){
        const position=JSON.parse(raw)
        position.pieces[unit].cohesion.level=level
        const check=Game.load(JSON.stringify(position))
        try{
          const legal=!!before&&level>-5
          assert.equal(view(check).support.commands.some(x=>x.id===release),legal)
          const saved=check.save()
          const r=JSON.parse(check.apply('axis',JSON.stringify({campaign:release})))
          assert.equal(!!r.ok,legal)
          if(!legal)assert.equal(digest(check.save()),digest(saved))
        }finally{check.free()}
      }
      const old=structuredClone(v)
      if(whole)old.support.commands=old.support.commands.filter(x=>x.id!==release)
      const ordinary=LandOrders.candidates(g,v)[0].order
      assert.deepEqual(ordinary,{campaign:'end'})
      // Old saved states remain identical and can continue to the same
      // next decision when the player ignores the optional return.
      const record=result[id]={carrier:rider.id,mount:digest(mount),saved:digest(raw),
        priorView:digest(old),finished:digest(approve(g,v,ordinary)),next:digest(g.save())}
      assert.ok(!view(g).support?.commands.some(x=>x.id===release))
      assert.ok(JSON.parse(g.apply('axis',JSON.stringify({campaign:release}))).illegal)
      assert.equal(digest(g.save()),record.next)
      const restored=reload(raw)
      try{
        assert.equal(digest(view(restored)),digest(v))
        if(!before){
          assert.ok(JSON.parse(restored.apply('axis',JSON.stringify({campaign:release}))).illegal)
          assert.equal(digest(restored.save()),record.saved)
          continue
        }
        const action={campaign:release}
        assert.ok(JSON.parse(restored.apply('cw',JSON.stringify(action))).illegal)
        assert.equal(digest(restored.save()),record.saved)
        const events=approve(restored,v,action)
        const now=view(restored)
        assert.ok(!now.pieces[unit].motorised)
        const t=restored.state.logistics.axis.trucks.find(t=>t.id===rider.id)
        assert.ok(t.attached===unit&&!t.rider)
        assert.deepEqual([t.count,t.fuel,t.cargo],[rider.count,rider.fuel,rider.cargo])
        assert.ok(!now.support.commands.some(x=>x.id===release||x.id.startsWith('mount-'+unit+'-')))
        const saved=restored.save()
        const after=reload(saved)
        after.free()
        assert.ok(JSON.parse(restored.apply('axis',JSON.stringify(action))).illegal)
        assert.equal(digest(restored.save()),digest(saved))
        if(!whole)record.reversed=[digest(events),digest(saved)]
      }finally{restored.free()}
    }finally{g.free()}
  }
  assert.equal(digest(game.save()),result.start)
}finally{game.free()}
assert.deepEqual(result,json('./return-before.json'))
console.log(prior?'Original split-only return reproduced.':'Whole and partial returns verified.')
console.log('Both historical mounts, saves, old menus, ordinary finishes and the partial dismount match the earlier build.')
