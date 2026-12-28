import assert from 'node:assert/strict'
import test from 'node:test'
import {Game,LandOrders} from '../land-runtime.mjs'
import {approve,inventory,offers,run,sample,verifyPair} from '../audit/2026-12-28-mounting/study.mjs'

// Distributing the same transport must not make the reverse order depend
// on whether a truck split created a new row. The original behaviour is
// pinned separately by audit/2026-12-28-mounting/return-proof.mjs.
function returnProbe(g,v,x){
  const copy=g.fork(),side=v.to_act
  try{
    const own=()=>copy.state.logistics[side].trucks
    const stats=()=>own().reduce((a,row)=>[a[0]+row.count,a[1]+row.fuel],[0,0])
    const prior=stats()
    approve(copy,v,{campaign:x.id})
    assert.deepEqual(stats(),prior)
    const updated=JSON.parse(copy.view())
    assert.equal(updated.pieces[x.unit].motorised,updated.pieces[x.unit].toe)
    assert.ok(JSON.parse(copy.preview(side,JSON.stringify({campaign:x.id}))).illegal)
    const id='dismount-'+x.unit,rider=own().find(t=>t.rider===x.unit).id
    const canReturn=updated.support.commands.some(q=>q.id===id)
    assert.ok(canReturn,x.id)
    approve(copy,updated,{campaign:id})
    assert.deepEqual(stats(),prior)
    const after=JSON.parse(copy.view())
    assert.ok(!after.pieces[x.unit].motorised)
    assert.ok(!after.support.commands.some(q=>q.id.startsWith('mount-'+x.unit+'-')))
    return x.truck+' → '+rider+' immediate dismount '+canReturn
  }finally{copy.free()}
}

test('Real logistics orders stay optional. The pilot uses only dedicated empty trucks',tcase=>{
  const g=Game.combinedGame('campaign-game',7n)
  try{
    let v=LandOrders.deploy(g).view
    const seen=[]
    for(let i=0;i<32&&seen.length<2;i++){
      const choices=LandOrders.candidates(g,v),ordinary=choices[0].order,side=v.to_act
      if(v.support?.phase==='logistics'&&ordinary.campaign==='end'){
        seen.push(side)
        const before=g.save(),t=g.situation(),x=sample(v,t,ordinary),all=offers(v,t)
        const axis=side==='axis'
        assert.equal(x.id,axis?'mount-unit:it:ii-libyan-bn-T9':'mount-unit:cw:1-rnf-T6')
        assert.equal(x.otherFoot,axis?5:0)
        assert.equal(x.count,axis?5:3)
        assert.equal(x.cpa,20)
        const table=inventory(v,t,choices)
        assert.equal(table.legal,axis?77:53)
        assert.equal(table.units,axis?50:21)
        assert.deepEqual(table.priority,[-1])
        assert.equal(table.inMenu,1)
        assert.ok(all.some(x=>!x.dedicated))
        assert.equal(sample(v,t,{campaign:'auto-logistics'}),undefined)
        assert.equal(sample(v,{...t,side:axis?'cw':'axis'},ordinary),undefined)
        assert.equal(sample({...v,support:null},t,ordinary),undefined)
        for(const row of t.pages.transport)row.label='0 CP spent'
        assert.equal(sample(v,t,ordinary),undefined,'hands off the unassigned pool')
        for(const row of t.pages.transport){row.label='Attached';row.detail='12 fuel'}
        assert.equal(sample(v,t,ordinary),undefined,'hands off freight')
        assert.ok(g.save()===before)

        tcase.diagnostic(returnProbe(g,v,x))
        if(axis)for(const id of ['T31','T34']){
          tcase.diagnostic(returnProbe(g,v,all.find(q=>q.id==='mount-unit:it:1-saharan-libyan-bn-'+id)))
        }
        assert.ok(g.save()===before)
      }
      assert.ok(JSON.parse(g.apply(side,JSON.stringify(ordinary))).ok)
      v=JSON.parse(g.view())
    }
    assert.deepEqual(seen,['axis','cw'])
  }finally{g.free()}
})

// Each study takes six independent openings through stage two. Make it
// explicit so the routine suite never starts a long autoplay job.
for(const seed of [7,53])test('Mounted march compared with first-ranked orders, seed '+seed,
  {skip:process.env.SANDFRONT_MOUNT!=='1'},()=>{
  const control=run(seed)
  for(const side of ['axis','cw'])verifyPair(control,run(seed,side))
})
