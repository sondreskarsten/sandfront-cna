// Observed deployment plus prospective schedule. See README for boundaries.
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../../land-runtime.mjs'

const data = file => JSON.parse(readFileSync(new URL('../../vendor/cna/data/'+file+'.json',import.meta.url)))
const roster = ['cw','de','it'].flatMap(n=>data('oa/'+n).formations.flatMap(f=>f.units))
const units = new Map(roster.map(u=>[u.id,u]))
assert.equal(units.size,roster.length)
const children = new Map()
for(const u of roster){
  if(!children.has(u.parent)) children.set(u.parent,[])
  children.get(u.parent).push(u)
}
const rows = data('tables/reinforcement-schedule').rows
for(const patch of data('errata/E-035').patches){
  if(patch.op==='add' && /^\/rows\/\d+$/.test(patch.path)) rows.splice(Number(patch.path.split('/')[2]),0,patch.value)
}
const stage = t => t?.game_turn ? 3*t.game_turn+t.opstage : 0
const when = t => t.game_turn+'/'+t.opstage
function scenario(slug){
  const s=data('scenarios/'+slug)
  return s.extends ? {...scenario(s.extends.slice('scenario:'.length)),...s} : s
}

// Apply the printed head, cut-off, “less” and HQ restrictions independently
// of arrival.rs. An explicit scenario placement supersedes the track.
export function* sheet(head,cut,less=[],alone=false){
  if(less.includes(head)) return
  const u=units.get(head)
  assert.ok(u,head)
  yield u
  if(!alone) for(const child of children.get(head)||[]){
    if(stage(child.arrives)<=cut) yield* sheet(child.id,cut,less)
  }
}
function dates(s){
  const due=new Map(), reserved=new Set()
  const inPlay=t=>stage(s.start)<=stage(t)&&stage(t)<=stage(s.end)
  function add(u,t,source){
    if(!inPlay(t)) return
    if(!due.has(u.id)||stage(t)<stage(due.get(u.id).t)) due.set(u.id,{t,source})
  }
  for(const side of Object.values(s.sides)) for(const r of side.arrivals||[]){
    for(const head of r.units){
      for(const u of sheet(head,Infinity)) reserved.add(u.id)
      for(const u of sheet(head,Math.max(stage(r.at),stage(units.get(head).arrives)))) add(u,r.at,'scenario '+head)
    }
  }
  for(const u of roster) if(u.replaces && stage(u.arrives)) add(u,u.arrives,'replaces '+u.replaces)
  for(const r of rows){
    if(r.kind!=='arrives'||!inPlay(r)) continue
    for(const head of r.units) for(const u of sheet(head,stage(r),r.less,r.hq_only?.includes(head))){
      if(!reserved.has(u.id) && !(u.replaces&&!u.arrives)) add(u,r,'schedule '+head)
    }
  }
  return due
}

export function inventory(slug,seed=19n){
  const s=scenario(slug),due=dates(s)
  const game=Game.combinedGame(slug,seed)
  try{
    LandOrders.deploy(game)
    const {pieces}=JSON.parse(game.view())
    for(const id of Object.keys(pieces)) if(id.startsWith('unit:')&&!units.has(id)){
      assert.match(id,/^unit:(cw|it|de):(guard|sgsu)-\d+$/)
    }
    return roster.map(u=>{
      const p=pieces[u.id],d=due.get(u.id)
      let status,detail
      if(p){
        assert.ok(!p.location.pending,u.id)
        status=p.location==='eliminated'?'eliminated':'deployed'
        detail=JSON.stringify(p.location)
      }else if(d){
        status='later'
        detail=when(d.t)+' '+d.source
      }else if(u.echelon==='battle-group'||u.raider){
        status='optional'
        detail=u.raider?'27.13 raider':'19.71 battle group'
      }else if(u.replaces&&!u.arrives&&due.has('unit:de:21-pz-div-hq')){
        status='conditional'
        detail='21 Panzer reassignment replaces '+u.replaces
      }else{
        status='absent'
        detail=stage(u.arrives)?'sheet '+when(u.arrives):u.arrives||'undated'
      }
      return {slug,id:u.id,name:u.name,status,detail}
    })
  }finally{ game.free() }
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  const seed=BigInt(process.argv[2]||19)
  console.log('scenario\tid\tname\tstatus\tdetail')
  for(const {slug} of JSON.parse(Game.scenarios())){
    const entries=inventory(slug,seed)
    const counts={}
    for(const r of entries){
      counts[r.status]=(counts[r.status]||0)+1
      console.log([slug,r.id,r.name,r.status,r.detail].join('\t'))
    }
    console.error(slug,JSON.stringify(counts))
  }
}
