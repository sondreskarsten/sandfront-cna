// Compare the stage artifacts from play-campaign.yml using the same
// reducer for both runs.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual} from 'node:util'
import {summarize} from './summarize.mjs'

const game='land/src/pkg/cna_web_bg.wasm',policy='land-orders.js'
const bridge='campaign.js',runner='test-computer-play.mjs'
const files=[game,policy,bridge,runner]
export const seeds=[7,23,41,19]
export function provenance(raw){
  const [commit,node,...lines]=raw.trim().split(/\r?\n/)
  assert.match(commit,/^[0-9a-f]{40}$/)
  assert.match(node,/^v\d+\.\d+\.\d+$/)
  const hashes=new Map(lines.map(line=>{
    const m=line.match(/^([a-f0-9]{64})\s+(.+)$/)
    assert.ok(m,'Malformed provenance')
    return [m[2],m[1]]
  }))
  assert.ok(lines.length===files.length&&files.every(name=>hashes.has(name)),'Missing or repeated file')
  return {commit,node,hashes}
}

function run(base,seed){
  const read=file=>readFileSync(join(base,'campaign-'+seed,file),'utf8')
  const rows=read('stages.jsonl').trim().split(/\r?\n/).map(JSON.parse)
  const outcome=summarize(rows,seed)
  const recorded=JSON.parse(read('outcome.json'))
  // Older reducers expose fewer fields. Check the original measurements.
  assert.partialDeepStrictEqual(outcome,recorded)
  return {rows,build:provenance(read('provenance.txt')),outcome}
}

export function checkPair(before,after,axis){
  assert.ok(axis==='calendar'||axis==='commander','Expected calendar or commander')
  assert.equal(before.node,after.node,'Node version changed')
  assert.notEqual(before.commit,after.commit,'Same commit on both sides')
  const changed=axis==='calendar'?game:policy
  for(const name of files){
    const same=before.hashes.get(name)===after.hashes.get(name)
    // The calendar run added a reporting field to the staff harness.
    if(axis==='calendar'&&name===runner&&!same){
      assert.equal(before.hashes.get(name),'d348044038fafe25e4ff584bd300c21f219c503b9a554368535e4478edb3ba63')
      assert.equal(after.hashes.get(name),'7fa80ed1d577dcc1f11a40dcabc04f3a8c7c330267770e145a259c20c43227f8')
      continue
    }
    assert.equal(same,name!==changed,'Unexpected comparison for '+name)
  }
}

export function firstDifference(left,right){
  // Preserve every measurement present in both builds.
  const comparable=(row,other)=>{
    const copy=structuredClone(row)
    for(const side of ['axis','cw']){
      if(!Object.hasOwn(other.totals[side],'assaultOrdersWithSurrender')){
        delete copy.totals[side].assaultOrdersWithSurrender
      }
    }
    return copy
  }
  for(let i=0;i<Math.min(left.length,right.length);i++){
    const a=left[i],b=right[i]
    if(isDeepStrictEqual(a,b))continue
    if(isDeepStrictEqual(comparable(a,b),comparable(b,a)))continue
    return i+1
  }
  return left.length===right.length?null:Math.min(left.length,right.length)+1
}

export function compare(axis,left,right){
  const samples=seeds.map(seed=>{
    const a=run(left,seed),b=run(right,seed)
    checkPair(a.build,b.build,axis)
    return {seed,source:[a.build,b.build],firstDifferentReport:firstDifference(a.rows,b.rows),
      before:a.outcome,after:b.outcome}
  })
  for(const i of [0,1])for(const sample of samples)assert.deepEqual(sample.source[i],samples[0].source[i],'Mixed campaign builds')
  return {axis,builds:samples[0].source.map(({commit,node,hashes})=>({commit,node,hashes:Object.fromEntries(hashes)})),
    samples:samples.map(({source,...rest})=>rest)}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [, ,axis,left,right]=process.argv
  assert.ok(axis&&left&&right,'Expected calendar|commander and two artifact directories')
  console.log(JSON.stringify(compare(axis,left,right),null,2))
}
