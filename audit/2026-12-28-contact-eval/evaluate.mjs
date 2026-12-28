// Compare a complete seed pair. Keep cumulative campaign totals separate
// from the local counts in the probe. Never infer a target from adjacency.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {summarize} from '../2026-12-27-play/summarize.mjs'

const [dir,...selected]=process.argv.slice(2)
assert.ok(dir,'Expected campaign20 directory, then optional seeds, --tables or --verify')
const mode=['--tables','--verify'].includes(selected[0])?selected.shift():null
const builds={
  policy:['65bc71356d6a25881d626982086533564364f31d','7fa80ed1d577dcc1f11a40dcabc04f3a8c7c330267770e145a259c20c43227f8'],
  contact:['593e429618ed016bffe8f0d2d366a6c48cf99385','3435e99a971b5e5e6ba83d2d4e185b1bbea2aca5c379d35200c27d73518d1f5b']
}
function read(seed,build){
  const file=name=>readFileSync(join(dir,build,'campaign-'+seed,name),'utf8').trim()
  const [rev,runner]=builds[build]
  const [id,node,...files]=file('provenance.txt').split(/\r?\n/)
  assert.equal(id,rev)
  assert.equal(node,'v24.22.3')
  assert.equal(files.length,4)
  assert.deepEqual(Object.fromEntries(files.map(f=>f.split(/\s+/).reverse())),{
    'test-computer-play.mjs':runner,
    'land-orders.js':'4311f532e9a7ddfa3db57172ed90521e93cba9a8f6aaec802ae22d6757ddc5bb',
    'campaign.js':'1b792efffe8b39cd0290e076117cb8b5afe6317391d3a486dfe57169c767dbc7',
    'land/src/pkg/cna_web_bg.wasm':'40872deabe04d07e105155f165a20ecd3d8a431a17df465edb6f7f0418261ce6'
  })
  const rows=file('stages.jsonl').split(/\r?\n/).map(JSON.parse)
  assert.equal(rows.length,333)
  assert.deepEqual(summarize(rows,seed),JSON.parse(file('outcome.json')))
  return rows
}
function audit(seed){
  const reference=read(seed,'policy'),rows=read(seed,'contact')
  for(const [i,{contact,...base}] of rows.entries()){
    assert.deepEqual(base,reference[i])
    assert.deepEqual(Object.keys(contact).sort(),['axis','cw'])
    for(const o of Object.values(contact)){
      for(const section of Object.values(o))for(const n of Object.values(section))assert.ok(Number.isFinite(n)&&n>=0)
      const a=o.attack||{}
      assert.equal(a.nativeTargets||0,(a.filtered||0)+(a.targets||0))
      assert.equal(a.targets||0,(a.close||0)+(a.atOnly||0)+(a.unusable||0))
      assert.ok((a.close||0)>=(a.closeChosen||0))
      assert.equal(a.adjacent||0,['combatOpposite','guardOpposite','hqOpposite','otherOpposite'].reduce((n,k)=>n+(a[k]||0),0))
      for(const key of ['noAmmo','noLocalFuel','noAssault','dry','noMove'])assert.ok((a[key]||0)<=(a.filtered||0))
      assert.ok((o.move?.dry||0)<=(o.move?.atCombat||0))
    }
  }
  function period(side,start){
    const out={move:{},attack:{},barrage:{},stages:{},closeShortlist:[],closeStages:[]}
    const inc=k=>out.stages[k]=(out.stages[k]||0)+1
    for(const row of rows.slice(start-1)){
      const report=row.contact[side],a=report.attack||{},m=report.move||{}
      for(const [k,o] of Object.entries(report))for(const [key,n] of Object.entries(o))out[k][key]=(out[k][key]||0)+n
      if(m.ended)inc('movementEnd')
      if(m.atCombat)inc('adjacent')
      if(m.twoFromCombat)inc('twoAway')
      if(m.zoc&&!m.chosen)inc('zocWithoutMove')
      if(!a.windows)inc('noAssignmentWindow')
      else if(!a.nativeTargets)inc('noNativeTargets')
      else if(!a.targets)inc('allFiltered')
      else if(!a.close)inc('noClose')
      else {
        inc('close')
        out.closeStages.push(row.completed)
      }
      if((a.close||0)>(a.closeChosen||0))out.closeShortlist.push([row.completed,a.close,a.closeChosen||0,a.atOnly||0,a.atChosen||0])
    }
    const delta=k=>rows.at(-1).totals[side][k]-(rows[start-2]?.totals[side][k]||0)
    out.orders=delta('assaults')
    out.withSurrender=delta('assaultOrdersWithSurrender')
    out.shots=delta('batteries')
    out.resolved=delta('resolvedAssaults')
    return out
  }
  const side=s=>({all:period(s,1),late:period(s,223),final:period(s,333)})
  const contactSha=createHash('sha256').update(JSON.stringify(rows.map(row=>row.contact))).digest('hex')
  return {seed,contactSha,axis:side('axis'),cw:side('cw')}
}

const seeds=selected.length?selected.map(Number):[7,19,23,41]
assert.equal(new Set(seeds).size,seeds.length)
const samples=seeds.map(audit)

function tables(){
  const lines=[]
  const row=cells=>lines.push('| '+cells.join(' | ')+' |')
  const sides=['axis','cw']
  const n=(a,k)=>a[k]||0
  const ratio=(a,b)=>b?(a||0)+'/'+b+' ('+(100*(a||0)/b).toFixed(1)+'%)':'—'
  const records=samples.flatMap(s=>sides.map(side=>[s.seed,side,s[side]]))
  function total(items){
    const result={orders:0,resolved:0,move:{},attack:{},stages:{}}
    for(const {all} of items){
      result.orders+=all.orders
      result.resolved+=all.resolved
      for(const k of ['move','attack','stages'])for(const [key,v] of Object.entries(all[k]))result[k][key]=n(result[k],key)+v
    }
    return result
  }
  row(['Seed','Side','Orders','Resolved','Filtered / targeted','Dry / filtered','No ammo / filtered','Chosen / close'])
  row(['---','---','---:','---:','---:','---:','---:','---:'])
  const totals=sides.map(side=>['All',side,{all:total(samples.map(s=>s[side]))}])
  for(const [seed,side,{all:v}] of [...records,...totals]){
    const a=v.attack
    row([seed,side,v.orders,v.resolved,ratio(a.filtered,a.nativeTargets),ratio(a.dry,a.filtered),
      ratio(a.noAmmo,a.filtered),ratio(a.closeChosen,a.close)])
  }
  lines.push('')
  row(['Seed','Side','Adjacent stages','Dry / adjacent','No window','No target','All filtered','Only AT or unusable','Close stages','Final contact','Final filtered / targeted'])
  row(['---','---','---:','---:','---:','---:','---:','---:','---:','---:','---:'])
  for(const [seed,side,{late:{move:m,stages:s},final:f}] of records){
    row([seed,side,n(s,'adjacent'),ratio(m.dry,m.atCombat),n(s,'noAssignmentWindow'),n(s,'noNativeTargets'),
      n(s,'allFiltered'),n(s,'noClose'),n(s,'close'),n(f.move,'atCombat'),n(f.attack,'filtered')+'/'+n(f.attack,'nativeTargets')])
  }
  return lines.join('\n')
}
if(mode==='--verify'){
  assert.deepEqual(seeds,[7,19,23,41])
  const report=readFileSync(new URL('README.md',import.meta.url),'utf8').replaceAll('\r\n','\n')
  assert.ok(report.includes(tables()),'Report tables changed')
  assert.deepEqual(Object.fromEntries(samples.map(s=>[s.seed,s.contactSha])),
    JSON.parse(readFileSync(new URL('contact-hashes.json',import.meta.url),'utf8')))
  console.log('Verified all eight campaigns, 2664 stage reports and both tables.')
}else if(mode==='--tables') console.log(tables())
else console.log(JSON.stringify(samples,null,2))
