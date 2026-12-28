// F207 begins at setup. No F206 timing or rolling-stock order is changed.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync,readdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,view,roundTrip} from './video-tools.mjs'

const names={
  'grazianis-offensive':"Graziani's Offensive",
  'italian-campaign':'The Italian Campaign',
  'rommels-arrival':'The Race for Tobruk',
  'operation-crusader':'Operation Crusader',
  'the-last-chance':'The Last Chance',
  'the-long-retreat':'The Long Retreat',
  'campaign-game':'Full campaign',
  'short-campaign-game':'Short campaign',
  'desert-fox-campaign':null // No separate R scenario of this name.
}
const root=new URL('../audit/2026-12-28-rail127/',import.meta.url)
const lines=text=>text.trim().split(/\r?\n/).map(line=>JSON.parse(line))
const oracle=lines(readFileSync(new URL('openings.jsonl',root),'utf8'))
const matched=JSON.parse(readFileSync(new URL('matched.json',root),'utf8'))
const rules=process.env.SANDFRONT_RULES_127
if(rules)test('F207 | regenerate default and alternative from clean R scenarios',()=>{
  const git=(...args)=>execFileSync('git',['-C',rules,...args],{encoding:'utf8'}).trim()
  assert.equal(git('rev-parse','HEAD'),'f12ea7437c367747acb0814c368a6b9841635979')
  assert.equal(git('status','--porcelain','--','R','data','inst/variants','NAMESPACE','data-raw/json'),'')
  const run=file=>execFileSync(process.env.RSCRIPT||'Rscript',['--vanilla',fileURLToPath(new URL(file,root)),rules],{encoding:'utf8'})
  assert.deepEqual(JSON.parse(run('matched.R')),matched)
  assert.deepEqual(lines(run('openings.R')),oracle)
})
const printed=JSON.parse(readFileSync(new URL('../vendor/cna/data/map/hexsides.json',import.meta.url))).hexsides
  .filter(e=>e.features.includes('railroad')).flatMap(e=>[e.a,e.b]).filter(Boolean)
const military=h=>/^[CD]/.test(h)||h.startsWith('E')&&(+h.slice(3)<=13||h==='E3714')
const x=h=>33*(h.charCodeAt(0)-65)+Number(h.slice(3))
const occupied=(v,side)=>Object.values(v.pieces)
  .filter(p=>p.side===side&&['hq','combat'].includes(p.kind)&&/^[A-E]\d{4}$/.test(p.location?.hex))
  .map(p=>p.location.hex)

// The production refresh drops stock on stretches shorter than five. Put a
// marker at each site on a disposable copy to ask which stretches survive.
// Neither the campaign nor the R scenario starts with these markers.
function viable(g,rails,override){
  const c=g.ctx({side:'axis'})
  const d={scenario:c.scenario,group:c.group,turn:c.turn,stage:c.stage,side:'axis',phase:'logistics',
    view:structuredClone(c.view),logistics:structuredClone(c.logistics),works:[],emit(){},effect(){},
    roll:()=>assert.fail('No dice in a railway refresh')}
  const a=d.logistics.axis
  if(override)a.rail=Object.fromEntries(override.map(h=>[h,true]))
  a.rolling=Object.fromEntries(rails.map(h=>[h,900]))
  globalThis.SandLogistics.refresh(d)
  return Object.keys(a.rolling).sort()
}

test('F207 | all combined starts and all supplied R scenarios are accounted for',()=>{
  assert.deepEqual(readdirSync(new URL('../vendor/cna/data/scenarios/',import.meta.url)).filter(f=>f.endsWith('.json')).sort(),
    Object.keys(names).map(s=>s+'.json').sort())
  assert.deepEqual(oracle.map(row=>row.name).sort(),Object.values(names).filter(Boolean).sort())
})

for(const [slug,name] of Object.entries(names))test('F207 | '+slug,t=>{
  const g=Game.combinedGame(slug,7n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  const v=view(g),late=v.clock.game_turn===102
  const rails=[...new Set([...printed,...(v.built_hexsides?.railroads||[]).flat()])].filter(military).sort()
  const axis=occupied(v,'axis'),cw=occupied(v,'cw')
  const broken=v.destroyed_railroads||[]
  const usable=rails.filter(h=>!cw.includes(h)&&!broken.includes(h))
  const front=Math.max(...axis.map(x))
  const a=usable.filter(h=>axis.includes(h))
  const b=usable.filter(h=>axis.includes(h)||x(h)<front)
  assert.deepEqual(a,late?['D3231','D3232','D3325','D3326','D3327','D3328','D3714']:[])
  assert.equal(b.length,late?89:0)
  assert.equal(b.find(h=>!a.includes(h)),late?'C3226':undefined)
  if(late){
    assert.ok(axis.includes('E3133'))
    const site=id=>v.pieces['unit:'+id].location.hex
    assert.deepEqual(['it:iii-133-fanterie-bn','de:528-arty-bn','cw:94-haa'].map(site),['D3231','D3714','E3102'])
    assert.deepEqual(a,matched.A.held)
    assert.deepEqual(b,matched.B.held)
  }
  const before=g.save()
  assert.deepEqual(viable(g,rails),late?matched.A.viable:[])
  assert.deepEqual(viable(g,rails,a),[])
  const alternative=viable(g,rails,b)
  assert.equal(alternative.length,late?87:0)
  if(late)assert.deepEqual(alternative,matched.B.viable)
  assert.equal(alternative.includes('C3226'),late)
  assert.ok(g.save()===before)
  // The first Axis supply phase writes occupied sites into the passage
  // ledger. Rail usability also excludes broken track, including D3133.
  for(let i=0;!g.state.logistics.axis.stage&&i<8;i++){
    const w=view(g)
    issue(g,w.to_act,w.support?{campaign:'end'}:w.clock.phase==='initiative-declaration'?{'declare-initiative':{player_a:'axis'}}:'pass')
  }
  assert.ok(g.state.logistics.axis.stage)
  const marked=Object.keys(g.state.logistics.axis.rail).sort()
  assert.deepEqual(marked,rails.filter(h=>axis.includes(h)&&!cw.includes(h)))
  assert.deepEqual(marked.filter(h=>!broken.includes(h)),a)
  roundTrip(g)
  if(!name)return
  const ref=oracle.find(row=>row.name===name)
  assert.equal(ref.default.reading,'A')
  assert.equal(ref.alternative.reading,'B')
  assert.equal(ref.default.longest,late?4:0)
  assert.deepEqual(ref.default.held,ref.default.occupied)
  assert.equal(ref.alternative.held.length,late?206:0)
  assert.equal(ref.alternative.longest,late?129:0)
  // Free placement differs between the two setup players. Distinguish it
  // from the effect of the F207 choice and the wider R railway network.
  assert.deepEqual(a.filter(h=>!ref.default.held.includes(h)),late?['D3231','D3714']:[])
  assert.deepEqual(ref.default.held.filter(h=>!a.includes(h)),[])
  assert.deepEqual(b.filter(h=>!ref.alternative.held.includes(h)),late?['E3004']:[])
  assert.deepEqual(ref.alternative.held.filter(h=>rails.includes(h)&&!b.includes(h)),[])
})
