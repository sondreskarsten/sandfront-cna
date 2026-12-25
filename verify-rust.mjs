// Compare real, seeded campaign decisions in two independent Node processes.
// Supply an extracted v1 release directory. No save or map is modified.
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readdirSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

const [reference,steps='48']=process.argv.slice(2)
const root=fileURLToPath(new URL('.',import.meta.url))
if(!reference)throw Error('Usage: node verify-rust.mjs <v1 release directory> [steps per scenario]')
if(reference==='--trace'){
  const folder=process.argv[3],limit=Number(process.argv[4])
  const {Game,LandOrders,brief}=await import(pathToFileURL(resolve(folder,'land-runtime.mjs')))
  const sorted=x=>Array.isArray(x)?x.map(sorted):x&&typeof x==='object'?
    Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x
  const hash=s=>createHash('sha256').update(JSON.stringify(sorted(JSON.parse(s)))).digest('hex')
  const trace={}
  for(const file of readdirSync(resolve(folder,'vendor/cna/data/scenarios')).filter(f=>f.endsWith('.json')).sort()){
    const slug=file.slice(0,-5),rows=trace[slug]=[]
    let game=Game.combinedGame(slug,7n)
    try{
      LandOrders.deploy(game)
      for(let n=0;n<=limit;n++){
        const view=game.view(),v=JSON.parse(view),saved=game.save()
        const order=n===limit||v.over?null:LandOrders.candidates(game,v)[0].order
        const row={save:hash(saved),view:hash(view),brief:hash(JSON.stringify(brief(game))),order}
        rows.push(row)
        if(!order)break
        const result=game.apply(v.to_act,JSON.stringify(order))
        assert.ok(JSON.parse(result).ok,slug+' order '+n)
        row.events=hash(result)
        if(n%12===11){
          const restored=Game.load(game.save())
          assert.equal(hash(restored.save()),hash(game.save()))
          game.free()
          game=restored
        }
      }
    }finally{game.free()}
  }
  process.stdout.write(JSON.stringify(trace))
}else{
  assert.ok(Number.isSafeInteger(Number(steps))&&Number(steps)>0)
  assert.notEqual(resolve(reference),resolve(root))
  function trace(dir){
    const child=spawnSync(process.execPath,[process.argv[1],'--trace',dir,steps],{encoding:'utf8',maxBuffer:64*1024*1024})
    if(child.status!==0)throw Error(child.stderr||child.error)
    return JSON.parse(child.stdout)
  }
  const base=trace(reference),current=trace(root)
  assert.deepEqual(Object.keys(base),Object.keys(current))
  assert.equal(Object.keys(base).length,9)
  for(const [slug,rows] of Object.entries(base)){
    assert.equal(current[slug].length,rows.length,slug)
    rows.forEach((step,n)=>assert.deepEqual(current[slug][n],step,slug+' decision '+n))
    console.log('PASS',slug,rows.length-1,'orders plus deployment, views, briefs, events and saves')
  }
}
