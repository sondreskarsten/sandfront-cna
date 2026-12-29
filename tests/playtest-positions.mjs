// node tests/playtest-positions.mjs <new private folder>
// Only fresh local saves. Each contains both sides' private information.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,view} from './video-tools.mjs'

const dir=process.argv[2]
assert.ok(dir && process.argv.length===3,'Usage: node tests/playtest-positions.mjs <new folder>')
mkdirSync(dir,{mode:0o700})
const game=Game.combinedGame('grazianis-offensive',7n)
const end={campaign:'end'}
const move=(pieces,...path)=>({move:{pieces,path}})
const infantry=['unit:cw:3-cldgds'], tanks=['unit:cw:1-rtr']
const others=['unit:cw:1-krrc','unit:cw:4-rha','unit:cw:7-med']

function save(g,name){
  writeFileSync(join(dir,name+'.json'),g.save(),{flag:'wx',mode:0o600})
}

function branch(action){
  const copy=game.fork()
  try{action(copy)}finally{copy.free()}
}

// §9.14, as in cycle.rs. The tank's last step invokes a concealed breakdown
// roll. Reverse the order for a second trial with a public move forecast.
function stacking(hidden){
  branch(g=>{
    const cw=order=>issue(g,'cw',order)
    const preview=order=>JSON.parse(g.preview('cw',JSON.stringify(order)))
    const name=hidden?'tank':'guards'
    const pieces=hidden?tanks:infantry
    if(hidden){
      cw(move([...infantry,...others],'C3821','C3721'))
      cw(move(tanks,'C3620'))
    }else{
      cw(move(tanks,'C3620','C3721'))
      cw(move(others,'C3821','C3721'))
      cw(move(infantry,'C3821'))
    }
    assert.ok(preview('end-segment').ok)
    const last=move(pieces,'C3721')
    if(hidden)assert.deepEqual(preview(last),{hidden:'dice'})
    else assert.ok(preview(last).ok)
    save(g,name)
    cw(last)
    for(const exit of ['pass','end-segment']){
      const {illegal}=preview(exit)
      assert.equal(illegal.case,'9.14')
      assert.match(illegal.reason,/C3721 holds 7 SP, over the clear ceiling of 6/)
    }
    save(g,name+'-done')
  })
}

const empty={'gun-positions':{forward:[]},barrage:{fires:[]},'assign-forces':{assignments:[]}}
const choice=(g,id)=>LandOrders.candidates(g,view(g)).find(o=>o.id===id).order
const commit=assignments=>({'assign-forces':{assignments}})

try{
  LandOrders.deploy(game)
  const found=[]
  for(let n=0;n<80;n++){
    const v=view(game), side=v.to_act, step=v.pending?.sealed?.step
    if(!v.pending && !v.support && v.clock.segment==='movement' && side==='cw'){
      stacking(false)
      stacking(true)
      found.push('movement')
    }
    if(step==='assign-forces' && v.clock.half==='A'){
      if(side==='cw'){
        // Two targets in one suggestion. Keep only C3419 and reduce the
        // tank commitment. The browser must produce this exact sealed save.
        const attack=choice(game,'commit')
        const tank=points=>({piece:'unit:cw:1-rtr',close_assault:[{target:'C3419',points}]})
        const rifles={piece:'unit:cw:2-rflbde',close_assault:[{target:'C3419',points:6}]}
        assert.deepEqual(attack,commit([tank(7),{piece:'unit:cw:11-hus',close_assault:[{target:'C3019',points:6}]},rifles]))
        save(game,'attack')
        branch(g=>{
          issue(g,side,commit([tank(4),rifles]))
          assert.equal(view(g).to_act,'axis')
          save(g,'attack-done')
        })
        found.push('attack')
        // Same defenders should see the same advice whether CW attacks or withholds.
        branch(g=>{
          issue(g,'cw',attack)
          const reply=view(g)
          assert.equal(reply.to_act,'axis')
          save(g,'sealed')
          const rows=choice(g,'commit')[step].assignments.filter(row=>reply.pieces[row.piece].location.hex!=='C4807')
          assert.equal(rows.length,108)
          const battalion=rows.find(row=>row.piece==='unit:it:1-saharan-libyan-bn')
          assert.deepEqual(battalion.close_assault,[{points:5}])
          battalion.close_assault[0].points=3
          issue(g,'axis',commit(rows))
          save(g,'sealed-done')
        })
      }else{
        const defend=choice(game,'commit')
        const rows=defend['assign-forces'].assignments
        assert.equal(new Set(rows.map(r=>r.piece)).size,122)
        assert.equal(new Set(rows.map(r=>v.pieces[r.piece].location.hex)).size,20)
        save(game,'defend')
        branch(g=>{
          issue(g,side,defend)
          save(g,'defend-done')
        })
        found.push('defend')
      }
    }
    if(v.clock.phase==='patrol' && !v.pending && !v.support){
      const name='patrol-'+side
      const order=choice(game,'patrol-0')
      save(game,name)
      branch(g=>{
        issue(g,side,order)
        save(g,name+'-done')
      })
      found.push(name)
      if(side==='axis')break
    }
    const order=v.support?end
      :v.clock.phase==='initiative-declaration'?{'declare-initiative':{player_a:'cw'}}
      :v.pending?.['declare-zoc']?{'declare-zoc':{exerting:[]}}
      :step?{[step]:empty[step]}
      :v.clock.segment==='movement'?'end-segment':'pass'
    issue(game,side,order)
  }
  assert.deepEqual(found,['movement','attack','defend','patrol-cw','patrol-axis'])
  console.log('Created legal positions and reference outcomes for',found.join(', '))
}finally{
  game.free()
}
