// Time unmodified ranking, without the recording proxy. A new top-level
// presentation per call prevents a WeakMap hit. Both runs share the same
// position. Alternate order after a warm-up pair.
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {performance} from 'node:perf_hooks'
import {Game,LandOrders} from '../../land-runtime.mjs'
import assert from 'node:assert/strict'

export function bench(file,reference,n=11){
  const g=Game.load(readFileSync(file,'utf8'))
  const rows=[]
  try{
    for(let i=0;i<8;i++){
      const v=g.presentation()
      const ref=reference.candidates(g,v)[0]
      const a=[],b=[]
      const sample=(api,times)=>{
        const start=performance.now()
        const selected=api.candidates(g,{...v})[0]
        times.push(performance.now()-start)
        return selected.id
      }
      const before=g.save()
      let old,current
      for(let j=0;j<n+1;j++){
        if(j%2===0)old=sample(reference,a)
        current=sample(LandOrders,b)
        if(j%2===1)old=sample(reference,a)
      }
      assert.ok(g.save()===before)
      rows.push({old,current,before:a.slice(1),after:b.slice(1)})
      if(!ref.order.move)break
      assert.ok(JSON.parse(g.apply(v.to_act,JSON.stringify(ref.order))).ok)
    }
    return rows
  }finally{g.free()}
}

// Isolate the repeated WASM work eliminated by the dry-vehicle gate.
// This is only a component of a decision, never a total speedup.
export function emptyQuotes(file,n=21){
  const g=Game.load(readFileSync(file,'utf8'))
  try{
    const commands=JSON.parse(readFileSync(new URL('./commands.json',import.meta.url),'utf8'))
    const steps=commands[g.presentation().clock.game_turn]
    return steps.map(({choice,blocked},i)=>{
      const v=g.presentation(),saved=g.save(),samples=[]
      for(let j=0;j<=n;j++){
        const start=performance.now()
        for(const id of blocked){
          const answer=JSON.parse(g.reachable(v.to_act,JSON.stringify([id]),'move'))
          assert.equal(answer.ok?.length,0)
        }
        if(j)samples.push(performance.now()-start)
      }
      assert.ok(g.save()===saved)
      if(i+1<steps.length){
        const selected=LandOrders.candidates(g,v)[0]
        assert.equal(selected.id,choice)
        assert.ok(JSON.parse(g.apply(v.to_act,JSON.stringify(selected.order))).ok)
      }
      return {choice,queries:blocked.length,samples}
    })
  }finally{g.free()}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [file,base,n]=process.argv.slice(2)
  if(!base)console.log(JSON.stringify(emptyQuotes(file)))
  else{
    await import(pathToFileURL(base).href)
    const ref=globalThis.LandOrders
    globalThis.LandOrders=LandOrders
    assert.notEqual(ref,LandOrders,'Supply the original land-orders.js from another checkout')
    console.log(JSON.stringify(bench(file,ref,Number(n)||11)))
  }
}
