// Qualifications by original sheet (§42.41). Test the support menu and
// the game host separately so that neither can mask a mistake in the other.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from './land-runtime.mjs'

const load=path=>JSON.parse(readFileSync(new URL('./vendor/cna/data/'+path+'.json',import.meta.url),'utf8'))
const gaf=['i','ii','iii'].map(n=>'unit:it:'+n+'-32-gaf-s-di-c-bn')
const kroh='unit:de:i-kroh-bn', folgore='unit:it:v-186-bn'

test('The drop menu recognises each sheet without an HQ and rejects other troops with the same code',()=>{
  // Normalise side, combat strength and transport capacity to isolate the
  // printed qualification. The live host gates HQs and attachments below.
  const air=globalThis.SandAir,target='C4131'
  const c={group:1,scenario:'grazianis-offensive',phase:'air',stage:1,turn:1,side:'axis',
    logs:[],effects:[],bombed:[],view:{weather:'normal',pieces:{},initiative:'axis'},
    roll:max=>Math.min(max,3),emit:()=>{},effect:()=>{}}
  c.air=air.create(c)
  c.side='cw'
  c.map={hexes:load('map/hexes').hexes,edges:[]}
  c.airLandable=()=>true
  function add(id,name,nation,id_code,parent,hex='C3926'){
    c.view.pieces[id]={id,name,nation,id_code,parent,side:'cw',kind:'combat',
      location:{hex},toe:1,unit_type:'Infantry Bn-Eq'}
  }
  add('guard','Guard','cw','m',null,target)
  const expected=[], excluded=[]
  for(const nation of ['it','de','cw'])for(const sheet of load('oa/'+nation).formations)for(const p of sheet.units){
    const eligible=['185-folgore-div','fallschirmjaeger-bde-ramcke'].includes(sheet.id)||p.id==='unit:cw:sas'
    if(!eligible&&!gaf.includes(p.id)&&!p.id.includes('libyan-parachute'))continue
    // Losing a parent cannot erase training. Joining one cannot grant it.
    add(p.id,p.name,nation,p.id_code,eligible?null:'unit:it:185th-folgore-div-hq')
    if(eligible)expected.push(p.id)
    else excluded.push(p.id)
  }
  assert.equal(expected.length,17)
  assert.equal(excluded.length,5)
  air.act(c,'sector.'+target)
  const before=JSON.stringify(c.air)
  const options=air.options(c)
  const drops=options.map(o=>o.id).filter(id=>id.includes('.airdrop.'))
  assert.equal(JSON.stringify(c.air),before)
  for(const o of options){
    const hint=/On landing, spend 5 CP and wait 12 stages to drop again\./
    assert.equal(hint.test(o.detail),o.id.includes('.airdrop.'),o.id)
  }
  const offered=id=>drops.some(item=>item.endsWith('.'+id))
  for(const id of expected)assert.ok(offered(id),id)
  for(const id of excluded)assert.ok(!offered(id),id)
  c.airLandable=()=>false
  assert.ok(!air.options(c).some(o=>o.id.includes('.airdrop.')))
  assert.ok(!air.options(c).some(o=>o.detail?.includes('drop again')))
})

for(const [scenario,ids,eligible] of [
  ['grazianis-offensive',gaf,false],
  ['the-last-chance',[kroh,folgore],true]
]){
  test('Combined host preserves ordinary airlift and checks drop training · '+scenario,()=>{
    const g=Game.combinedGame(scenario,7n)
    try{
      let {view:v}=LandOrders.deploy(g)
      const send=order=>{
        const result=JSON.parse(g.apply(v.to_act,JSON.stringify(order)))
        assert.ok(result.ok,JSON.stringify({order,illegal:result.illegal}))
        v=JSON.parse(g.view())
      }
      const moving=()=>!v.support&&!v.pending&&v.clock.segment==='movement'&&v.to_act==='axis'
      for(let n=0;n<80&&!moving();n++){
        const choices=LandOrders.candidates(g,v)
        const chosen=choices.find(x=>x.order?.campaign==='end'||x.order==='pass'||
          x.order?.['declare-initiative']?.player_a==='axis')||choices[0]
        send(chosen.order)
      }
      assert.ok(moving())
      for(const id of ids){
        const p=v.pieces[id]
        assert.ok(p.location.hex)
        assert.ok(p.attached_to)
        assert.equal(g.raw.airLandable(id,'C4020',true),false,'Attached troops stay with their HQ')
        assert.equal(g.raw.airLandable(p.attached_to,'C4020',true),false,'HQ is not a landing force')
        send({detach:{piece:id}})
        const before=g.save()
        assert.equal(g.raw.airLandable(id,'C4020',false),true,id+' ordinary landing')
        assert.equal(g.raw.airLandable(id,'C4020',true),eligible,id+' parachute drop')
        assert.equal(g.raw.airLandable(id,p.location.hex,true),false,'Cannot land where already posted')
        assert.equal(g.save(),before)
      }
    }finally{g.free()}
  })
}

test('Airborne replacements retain the two-point cost after HQ loss (§20.3)',()=>{
  const p=globalThis.SandProduction
  for(const [id,nation,stock,remaining] of [
    [kroh,'de','de0',0],[folgore,'it','it0',0],[gaf[0],'it','it0',1]
  ]){
    const piece={kind:'combat',id,side:'axis',nation,unit_type:'Infantry Bn-Eq',
      location:{hex:'C4807'},toe:3,parent:id===gaf[0]?'unit:it:186th-airborne-regt-hq':null}
    const c={scenario:'campaign-game',group:1,turn:98,stage:1,phase:'replacement',side:'axis',
      view:{pieces:{[id]:piece},replacement_room:{[id]:2}},roll:()=>1,emit:()=>{},effect:()=>{}}
    c.convoys=globalThis.SandConvoys.create(c)
    c.production=p.create(c)
    c.production.axis.stocks=[]
    c.production.axis.orders[stock]={96:2}
    p.land(c,'C4807',{[stock]:2})
    c.turn=99
    p.begin(c)
    const order='attach-'+stock+'-'+id+'-1'
    assert.ok(p.options(c).some(o=>o.id===order),order)
    p.act(c,order)
    const left=c.production.axis.stocks.filter(r=>r.id===stock).reduce((n,r)=>n+r.n,0)
    assert.equal(left,remaining,id)
  }
})
