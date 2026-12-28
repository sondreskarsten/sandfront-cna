// Set SANDFRONT_RULES to regenerate and check the pinned R results as well.
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'

const dir='audit/2026-12-28-score/'
const oracle=JSON.parse(readFileSync(new URL('../'+dir+'unused.json',import.meta.url)))
assert.equal(oracle.pin,'3a7317f801a2e5466500f9679fcfa5083a1d14fc')
if(process.env.SANDFRONT_RULES){
  const out=execFileSync(process.env.RSCRIPT||'Rscript',
    ['--vanilla',dir+'unused.R',process.env.SANDFRONT_RULES],{encoding:'utf8'})
  assert.deepEqual(JSON.parse(out),oracle)
}
const P=globalThis.SandProduction, V=globalThis.SandConvoys
const sides=['axis','cw']
const score=c=>sides.map(side=>P.score({...c,side}))
const classes=['infantry','recce','gun','tank']
const campaigns=[
  ['campaign-game',1,oracle.full,{de:[400,25,227,131],it:[1200,25,281,204],cw:[0,90,536,332]}],
  ['short-campaign-game',2,oracle.short,{de:[400,25,227,131],it:[1150,25,247,196],cw:[0,75,501,302]}]
]

for(const [scenario,group,ref,expected] of campaigns){
  // Isolated native production decisions. All purchases must be offered.
  // Three d6 of 3 for the trucks and 3+3 for the infantry in both engines.
  function planning(turn,side){
    const c={scenario,group,turn,stage:3,phase:'production',side,
      view:{pieces:{},replacement_room:{}},roll:()=>3,emit(){},effect(){}}
    c.convoys=V.create(c)
    c.production=P.create(c)
    return c
  }

  test('§64.74 | '+scenario+' untouched combined game and every chart balance',t=>{
    const g=Game.combinedGame(scenario,7n)
    t.after(()=>g.free())
    LandOrders.deploy(g)
    const sums={de:[0,0,0,0],it:[0,0,0,0],cw:[0,0,0,0]}
    assert.equal(Object.keys(ref.rows).length,67)
    for(const [id,row] of Object.entries(ref.rows)){
      const product=P.product(id)
      assert.equal(product.nation,id.slice(0,2))
      assert.equal(product.side,product.nation==='cw'?'cw':'axis')
      // Native recce display names consolidate three chart spellings.
      if(product.kind==='recce')assert.match(row.item,/^Armored recce/)
      else assert.equal(product.name,row.item)
      const amount=scenario==='campaign-game'?product.total:product.reduced
      assert.equal(amount,row.available,id)
      sums[product.nation][classes.indexOf(product.kind)]+=amount
    }
    assert.deepEqual(sums,expected)
    const sum=ns=>ns.reduce((a,b)=>a+b)
    assert.deepEqual([sum(sums.de)+sum(sums.it),sum(sums.cw)],ref.opening)
    for(const side of sides){
      assert.deepEqual(g.state.production[side].orders,{})
      assert.ok(g.state.air[side].squadrons.length && g.state.logistics[side].trucks.length)
      assert.equal(P.score(g.ctx({side})),ref.opening[sides.indexOf(side)])
    }
    assert.equal(P.product('cwInf').total,0)
    // Neither the air nor the road module contributes to the chart sum.
    assert.deepEqual(score({scenario,group,phase:'production',turn:g.board.clock.game_turn,
      stage:g.board.clock.stage,view:{pieces:{}},production:g.state.production}),ref.opening)
  })

  test('§64.74 | '+scenario+' book one of each row, preserve exempt draws, reject a second Churchill',()=>{
    const seen=new Set()
    for(const sample of ref.buys){
      const c=planning(sample.turn,'axis')
      assert.deepEqual(score(c),ref.opening)
      if(c.turn===55){
        c.phase='arrivals'
        const truck='order-medium-1'
        assert.ok(V.options(c).some(o=>o.id===truck))
        V.act(c,truck)
        assert.equal(c.convoys.truckTotal.medium,1)
        c.phase='production'
      }
      for(const side of sides){
        c.side=side
        P.begin(c)
        if(side==='cw'){
          const {draws,infantry}=c.production.cw.roll
          assert.deepEqual([...draws,infantry],sample.draw)
        }
      }
      assert.deepEqual(sample.exempt,ref.opening)
      assert.deepEqual(score(c),sample.exempt)
      for(const id of sample.booked){
        assert.ok(!seen.has(id),id)
        seen.add(id)
        c.side=P.product(id).side
        const order='buy-'+id+'-1'
        const offer=P.options(c).find(o=>o.id===order)
        assert.ok(offer,order)
        assert.ok(offer.detail.includes('1 VP · '+ref.rows[id].available+' left'),offer.detail)
        const before=score(c)
        P.act(c,order)
        assert.equal(c.production[c.side].orders[id][c.turn],1)
        assert.deepEqual(score(c),before.map((v,i)=>v-Number(sides[i]===c.side)),id)
      }
      assert.deepEqual(score(c),sample.after)
      if(sample.turn===103){
        assert.ok(!P.options(c).some(o=>o.id==='buy-cw23-1'))
        const before=structuredClone(c.production)
        assert.throws(()=>P.act(c,'buy-cw23-1'),/currently legal replacement order/)
        assert.deepEqual(c.production,before)
        assert.deepEqual(score(c),sample.after)
      }
    }
    assert.deepEqual([...seen].sort(),Object.keys(ref.rows).sort())
  })

  test('§64.74 | '+scenario+' Crusader I leaves 17 from 35 across four monthly planning windows',()=>{
    const c=planning(31,'cw')
    for(const [i,amount] of [5,5,5,3].entries()){
      c.turn=31+4*i
      P.begin(c)
      for(let j=0;j<amount;j++){
        assert.ok(P.options(c).some(o=>o.id==='buy-cw15-1'))
        P.act(c,'buy-cw15-1')
      }
      assert.equal(c.production.cw.orders.cw15[c.turn],amount)
      assert.deepEqual(score(c),[ref.opening[0],ref.crusader[i]])
    }
    assert.equal(ref.rows.cw15.available,35)
    assert.equal(ref.opening[1]-P.score(c),18)
    assert.match(P.options(c).find(o=>o.id==='buy-cw15-1').detail,/17 left/)
  })
}

test('§64.53 | short campaign pre-play orders for turn 27 survive reload',t=>{
  const g=Game.combinedGame('short-campaign-game',7n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  const credits=game=>sides.map(side=>P.score(game.ctx({side})))
  const orders=['buy-it16-5','buy-it0-25']
  assert.deepEqual(oracle.short.preplay,[[2396,878],[2371,878]])
  for(const [i,id] of orders.entries()){
    const v=JSON.parse(g.view())
    assert.equal(v.to_act,'axis')
    assert.equal(v.support.phase,'production')
    const offer=v.support.commands.find(o=>o.id===id)
    assert.match(offer.detail,/Turn 27/)
    const order=JSON.stringify({campaign:id})
    const before=g.save()
    assert.ok(JSON.parse(g.preview('cw',order)).illegal)
    assert.deepEqual(JSON.parse(g.preview('axis',order)),{hidden:'sealed'})
    assert.ok(before===g.save())
    assert.ok(JSON.parse(g.apply('axis',order)).ok)
    assert.deepEqual(credits(g),oracle.short.preplay[i])
  }
  assert.deepEqual(g.state.production.axis.orders,{it16:{25:5},it0:{25:25}})
  const saved=g.save(),copy=Game.load(saved)
  t.after(()=>copy.free())
  assert.ok(copy.view()===g.view() && copy.save()===saved)
  assert.deepEqual(credits(copy),oracle.short.preplay.at(-1))
})
