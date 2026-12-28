// Ask the native preview for the reason behind an empty move list.
// Do this only at the first ordinary movement stop of a supplied position.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {Game} from '../../land-runtime.mjs'
import {rank,free,at,distance} from './approach.mjs'

const {hexes}=JSON.parse(readFileSync(new URL('../../vendor/cna/data/map/hexes.json',import.meta.url),'utf8'))

function reasons(g,v,q){
  const p=v.pieces[q.ids[0]],h=at(p),cases={},blocked=new Set()
  const neighbors=hexes.filter(x=>distance(x.id,h)===1)
  for(const {id} of neighbors){
    const order={move:{pieces:q.ids,path:[id]}}
    const result=JSON.parse(g.preview(v.to_act,JSON.stringify(order)))
    const rule=result.illegal?.case||result.hidden||'accepted'
    cases[rule]=(cases[rule]||0)+1
    if(rule==='52.5'){
      // Report a dry or pinned counter only if the public reason identifies
      // the exact friendly piece and the acting side can verify its status.
      const unit=result.illegal.reason.split(' ')[0]
      if(v.pieces[unit]?.side===v.to_act)blocked.add(unit)
    }
  }
  const water=[...blocked].map(id=>({id,dry:v.field.units[id]?.dry,pinned:v.field.pins.includes(id)}))
  return {head:p.abbreviation||p.id,hex:h,cases,water}
}

function inspect(snapshot){
  const g=Game.load(snapshot)
  try{
    for(let i=0;i<100;i++){
      const v=g.presentation(),side=v.to_act,{first,queries}=rank(g,v)
      if(free(v)&&['pass','end-segment'].includes(first.order)){
        const before=g.save()
        const failures=queries.filter(q=>!q.ok?.length).map(q=>reasons(g,v,q))
        assert.ok(before===g.save(),'Probing refusals changed the game')
        return {snapshot:createHash('sha256').update(snapshot).digest('hex'),
          stage:v.clock.game_turn+'.'+v.clock.stage,side,priorOrders:i,asked:queries.length,failures}
      }
      const answer=JSON.parse(g.apply(side,JSON.stringify(first.order)))
      assert.ok(answer.ok,JSON.stringify(answer.illegal))
    }
    assert.fail('No movement stop within 100 decisions')
  } finally {g.free()}
}

assert.ok(process.argv.length>2,'Provide a saved campaign position')
for(const file of process.argv.slice(2))console.log(JSON.stringify(inspect(readFileSync(file,'utf8'))))
