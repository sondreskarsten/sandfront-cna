// Check both Crusader setup modes, including undo and existing saves.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game,LandOrders} from '../../land-runtime.mjs'
import {roundTrip} from '../../tests/video-tools.mjs'

const tanks=['unit:it:iiim-tank-bn','unit:it:liim-tank-bn']
const trieste='unit:it:101st-trieste-div-hq'
const hosts={C4407:'unit:it:17th-pavia-div-hq',C4608:'unit:it:25th-bologna-div-hq',C4804:'unit:it:27-brescia-div-hq'}
const place=(piece,hex)=>({place:{piece,hex}})
const undo=piece=>({unplace:{piece}})
const pieces=g=>JSON.parse(g.save()).pieces
function issue(g,order,legal=true){
  const before=g.save()
  for(const method of ['preview','apply']){
    const result=JSON.parse(g[method]('axis',JSON.stringify(order)))
    if(legal)assert.ok(result.ok,JSON.stringify({method,order,result}))
    else assert.equal(result.illegal?.case,'62.41',JSON.stringify({method,order,result}))
    if(!legal||method==='preview')assert.ok(before===g.save(),'unexpected mutation')
  }
}
function attached(g,id,host){
  const p=pieces(g)
  assert.equal(p[id].parent,null)
  assert.equal(p[id].attached_to,host)
  assert.equal(p[id].location.hex,p[host].location.hex)
}
for(const mode of ['newGame','combinedGame']){
  const g=Game[mode]('operation-crusader',7n)
  try{
    const initial=g.save()
    for(const id of tanks){
      for(const h of ['C4108','A1816'])issue(g,place(id,h),false)
      for(const [hex,host] of Object.entries(hosts)){
        issue(g,place(id,hex))
        attached(g,id,host)
        issue(g,undo(id))
      }
    }
    issue(g,place(trieste,'B4432'))
    for(const id of tanks)issue(g,place(id,'B4432'))
    roundTrip(g)
    const saved=JSON.parse(g.save())
    assert.equal(saved.modules.dated_division_assignments,true)
    delete saved.modules.dated_division_assignments
    const prior=Game.load(JSON.stringify(saved))
    try{
      issue(prior,undo(trieste))
      assert.equal(pieces(prior)[tanks[0]].attached_to,undefined)
      roundTrip(prior)
    }finally{prior.free()}
    for(const id of tanks){
      issue(g,undo(trieste),false)
      attached(g,id,trieste)
      issue(g,undo(id))
    }
    issue(g,undo(trieste))
    issue(g,place(trieste,'C4303'))
    for(const id of tanks)issue(g,place(id,'C4303'))
    LandOrders.deploy(g)
    for(const id of tanks)attached(g,id,trieste)
    roundTrip(g)
    const auto=Game.load(initial)
    try{
      LandOrders.deploy(auto)
      for(const id of tanks)attached(auto,id,trieste)
      roundTrip(auto)
      console.log(mode,'§62.41 verified, automatic hex',pieces(auto)[trieste].location.hex)
    }finally{auto.free()}
  }finally{g.free()}
}
if(process.argv[2]==='--fixtures'){
  const g=Game.combinedGame('operation-crusader',7n)
  try{
    for(const id of [trieste,...tanks])issue(g,place(id,'B4432'))
    issue(g,undo(trieste),false)
    roundTrip(g)
    const dir=process.argv[3]
    mkdirSync(dir,{recursive:true})
    writeFileSync(join(dir,'tanks135.json'),g.save())
  }finally{g.free()}
}
