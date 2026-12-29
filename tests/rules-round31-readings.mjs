import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,roundTrip} from './video-tools.mjs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'

const hq='unit:cw:11-in-hq',bn='unit:cw:1-6-rajrf',at='unit:it:1st-libyan-anti-tank-coy',foe='unit:it:viii-libyan-bn'
const target='C3823'
function position(){
  const g=Game.newGame('campaign-game',5n)
  let s
  try{LandOrders.deploy(g);s=JSON.parse(g.save())}finally{g.free()}
  for(const p of Object.values(s.pieces))if(p.location.hex)p.location.hex=p.side==='cw'?'D3615':'B1705'
  for(const id of [hq,bn,at,foe,'supply:cw:1','supply:axis:1']){
    const p=s.pieces[id]
    p.location={hex:p.side==='cw'?'C3824':target}
    if(id!==bn)delete p.attached_to
  }
  s.pieces[hq].morale=2
  s.pieces[bn].morale=-2
  s.pieces[foe].morale=0
  s.clock={game_turn:1,stage:1,phase:'movement-combat',half:'A',segment:'position-determination'}
  s.player_a='cw'
  s.cycle=1
  s.pending={sealed:{step:'gun-positions',waiting:['cw','axis']}}
  s.modules.loss_choices=false
  return s
}
function fight(s,front){
  const g=Game.load(JSON.stringify(s))
  try{
    issue(g,'cw',{'gun-positions':{forward:[]}})
    const included=s.ruleset.F118===2
    const before=g.save(),brief=LandOrders.brief(g)
    assert.equal(brief.gunLosses,included?'included in assault losses':'additional to assault losses')
    assert.match(brief.legal.forward,included?/share assault losses/:/risk extra assault losses/)
    assert.equal(before,g.save())
    if(front&&process.env.SANDFRONT_GUN_SAVES)
      writeFileSync(join(process.env.SANDFRONT_GUN_SAVES,included?'shared.json':'additional.json'),before)
    issue(g,'axis',{'gun-positions':{forward:front?[at]:[]}})
    issue(g,'axis','pass')
    const assign=assignments=>({'assign-forces':{assignments}})
    issue(g,'cw',assign([{piece:bn,close_assault:[{points:6,target}]}]))
    issue(g,'axis',assign([{piece:foe,close_assault:[{points:5}]}]))
    assert.equal(LandOrders.brief(g).gunLosses,brief.gunLosses)
    const events=issue(g,'cw',{assault:{target}})
    const result=events.find(e=>e.assault)?.assault?.defender
    const after=JSON.parse(g.save())
    roundTrip(g)
    return [result.reading,result.raw_lost,result.toe_lost,s.pieces[foe].toe-after.pieces[foe].toe,s.pieces[at].toe-after.pieces[at].toe]
  }finally{g.free()}
}

test('F118 | forward gun casualties count once under B, rear guns leave both readings equal',()=>{
  // Same seeded battle and forces as tests/rules-combat.mjs. The isolated
  // land board supplies both sides, so only the gun's exposure changes.
  const s=position()
  for(const alt of [false,true]){
    const game=Game.combinedWithReadings('campaign-game',5n,true,{F118:alt})
    try{
      const {ruleset}=JSON.parse(game.save())
      s.ruleset.F118=ruleset.F118
    }finally{game.free()}
    assert.deepEqual(fight(s,true),[14,1,alt?1:2,alt?0:1,1])
    assert.deepEqual(fight(s,false),[14,1,1,1,0])
  }
})

const L=globalThis.SandLogistics
function remains(game,strength=[12,12,12],separate=false){
  const pieces=strength.map((toe,i)=>({id:'p'+i,name:'Infantry',unit_type:'Infantry Bn-Eq',
    equivalent:'battalion',kind:'combat',side:'axis',nation:'de',toe,cp_spent:0,cpa:'10',
    location:{hex:separate&&i===2?'C3920':'C3919'}}))
  const {map,group,scenario,hungerByHex}=game.ctx()
  const c={map,group,scenario,hungerByHex,side:'axis',turn:1,stage:1,phase:'stores',
    view:{pieces:Object.fromEntries(pieces.map(p=>[p.id,p])),weather:'normal',zoc:{}},
    effect(e){if(e.kind==='loss')this.view.pieces[e.piece].toe-=e.amount},
    emit(){},roll(){throw Error('unexpected roll')}}
  c.logistics=L.create(c)
  for(const side of ['axis','cw'])Object.assign(c.logistics[side],{dumps:{},trucks:[],dummies:[]})
  for(c.turn=1;c.turn<=2;c.turn++){
    L.begin(c)
    L.finish(c)
  }
  return pieces.map(p=>p.toe)
}

test('F122 | issue stores twice using the selected campaign setting after reload',()=>{
  for(const alt of [false,true]){
    const game=Game.combinedWithReadings('campaign-game',7n,true,{F122:alt})
    let reopened
    try{reopened=Game.load(game.save())}finally{game.free()}
    try{
      assert.equal(reopened.ctx().hungerByHex,alt)
      assert.deepEqual(remains(reopened),alt?[11,12,12]:[12,12,12])
      assert.deepEqual(remains(reopened,[12,12,12],true),[12,12,12])
      assert.deepEqual(remains(reopened,[12,62,13]),alt?[12,61,12]:[12,61,13])
    }finally{reopened.free()}
  }
})

test('F122 | new starts combine small losses only within a side and hex, including after reload',()=>{
  for(const [readings,byHex] of [[{},true],[{F122:false},false]]){
    const g=Game.combinedCampaign('campaign-game',7n,true,readings)
    let saved
    try{saved=g.save()}finally{g.free()}
    const game=Game.load(saved)
    try{
      assert.equal(game.ctx().hungerByHex,byHex)
      assert.deepEqual(remains(game),byHex?[11,12,12]:[12,12,12])
      assert.deepEqual(remains(game,[12,12,12],true),[12,12,12])
    }finally{game.free()}
  }
})

test('F75 | the land opening honors the map D boundary and shared four-counter limit',()=>{
  const game=Game.newGame('the-long-retreat',7n)
  try{
    const place=(id,hex,accept=true)=>{
      const order={place:{piece:'supply:axis:'+id,hex}}
      if(accept)return issue(game,'axis',order)
      const before=game.save()
      const result=JSON.parse(game.apply('axis',JSON.stringify(order)))
      assert.equal(result.illegal?.case,'59.2')
      assert.ok(before===game.save())
    }
    place(1,'D2833')
    place(15,'D2833',false)
    place(2,'C3822')
    place('dummy-1','C3823')
    place(3,'C3921')
    place(4,'C4021')
    place(5,'C4121',false)
    place('dummy-2','C4121',false)
    place(15,'C4121')
    roundTrip(game)
  }finally{game.free()}
})
