import {Game,LandOrders,brief} from '../land-runtime.mjs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {roundTrip,issue,view,reopen} from './video-tools.mjs'

const tank='unit:cw:6-rtr',hq='unit:cw:4th-armored-bde-hq',guns='unit:cw:3-rha'
const move={move:{pieces:[tank],path:['D3613']}}
const routes=(game,id=tank,side='cw')=>JSON.parse(game.reachable(side,JSON.stringify([id]),'move'))
const truck=(army,id)=>army.trucks.find(t=>t.id===id)
function start(){
  const g=Game.combinedGame('campaign-game',1n)
  try{
    LandOrders.deploy(g)
    for(let i=0;i<42;i++){
      const v=view(g)
      if(!v.support&&v.clock.segment==='movement'){
        if(v.to_act==='cw')return JSON.parse(g.save())
        issue(g,'axis',{'declare-zoc':{exerting:[]}})
        continue
      }
      if(!v.support&&v.clock.phase==='organisation'&&v.to_act==='cw'&&v.pieces[tank].attached_to)
        issue(g,'cw',{detach:{piece:tank}})
      issue(g,v.to_act,v.support?{campaign:'end'}:v.clock.phase==='initiative-declaration'?{'declare-initiative':{player_a:'cw'}}:'pass')
    }
    assert.fail('Could not reach the CW movement segment')
  }finally{g.free()}
}
const baseline=start()
// Vary supply records after legal deployment and detachment, preserving the entire board.
function fixture(mode){
  const s=structuredClone(baseline),cw=s.sandfront.logistics.cw
  const [unit,id]=mode==='front'?[guns,'T6']:[tank,'T15']
  const load=truck(cw,id)
  assert.equal(load.hex,s.pieces[unit].location.hex)
  assert.equal(load.cargo.fuel,0)
  if(mode!=='private'){
    load.cargo.fuel=mode==='empty'?0:cw.units[unit].fuel
    cw.units[unit].fuel=0
  }
  if(mode==='convoy')load.attached=null
  return s
}
if(process.argv[2]==='--fixtures'){
  const dir=process.argv[3]
  mkdirSync(dir,{recursive:true})
  for(const mode of ['first','convoy','empty','front','private']){
    const game=Game.load(JSON.stringify(fixture(mode)))
    try{
      roundTrip(game)
      writeFileSync(join(dir,mode+'.json'),game.save())
    }finally{game.free()}
  }
}else{
  test('§49.16 | 6 RTR can fund the same map from T15 as from its own tank',t=>{
    const g=reopen(t,JSON.stringify(fixture('first'))),save=g.save()
    const control=reopen(t,JSON.stringify(fixture('private')))
    const result=routes(g),base=routes(control)
    assert.equal(base.ok.length,645)
    assert.equal(result.fuel_shortfall,undefined)
    assert.deepEqual(result.ok.map(({fuel_source,...r})=>{
      assert.deepEqual(fuel_source,{tank:0,dump:0,trucks:[{id:'T15',owner:hq,fuel:r.fuel}]})
      return r
    }),base.ok)
    const preview=JSON.parse(g.preview('cw',JSON.stringify(move)))
    assert.deepEqual(preview.fuel_source,result.ok.find(r=>r.hex==='D3613').fuel_source)
    assert.equal(JSON.parse(control.preview('cw',JSON.stringify(move))).fuel_source,undefined)
    assert.doesNotMatch(JSON.stringify(routes(g,tank,'axis')),/fuel_source|fuel_shortfall|T15/)
    assert.doesNotMatch(g.preview('axis',JSON.stringify(move)),/fuel_source|fuel_shortfall|T15/)
    assert.ok(g.save()===save)
    assert.deepEqual(issue(g,'cw',move).filter(e=>e.moved),preview.ok)
    assert.equal(truck(g.state.logistics.cw,'T15').cargo.fuel,54)
    assert.equal(view(g).pieces[hq].location.hex,'D3612')
    roundTrip(g)
  })
  test('§49.16 | convoy, empty and underfilled loads explain the cheapest legal move',t=>{
    for(const mode of ['convoy','empty','partial']){
      const s=fixture(mode),n=mode==='partial'?9:0
      if(n)truck(s.sandfront.logistics.cw,'T15').cargo.fuel=n
      const g=reopen(t,JSON.stringify(s)),save=g.save()
      assert.deepEqual(routes(g),{ok:[],fuel_shortfall:{need:10,available:n,short:10-n}})
      assert.equal(JSON.parse(g.preview('cw',JSON.stringify(move))).illegal.case,'49.16')
      assert.ok(g.save()===save)
    }
  })
  test('§49.16 | surplus private fuel cannot fund another unit, and attachment refusals stay distinct',t=>{
    const s=fixture('empty'),other='unit:cw:7-hus'
    assert.equal(s.sandfront.logistics.cw.units[other].fuel,64)
    const stack=JSON.stringify([tank,other])
    const reach=()=>JSON.parse(reopen(t,JSON.stringify(s)).reachable('cw',stack,'move'))
    const attached=reach()
    assert.equal(attached.illegal?.case,'19.4x')
    assert.equal(attached.fuel_shortfall,undefined)
    delete s.pieces[other].attached_to
    assert.deepEqual(reach(),{ok:[],fuel_shortfall:{need:20,available:10,short:10}})
    s.sandfront.logistics.cw.units[tank].fuel=10
    const funded=reach()
    assert.equal(funded.ok.find(r=>r.hex==='D3613').fuel,20)
    assert.equal(funded.fuel_shortfall,undefined)
  })
  test('§49.16 | a mixed bill quotes only the actual debits',t=>{
    const s=fixture('first'),cw=s.sandfront.logistics.cw
    truck(cw,'T15').cargo.fuel=4
    cw.units[tank].fuel=3
    cw.dumps.D3612={fuel:3,water:0,ammo:0,stores:0}
    const g=reopen(t,JSON.stringify(s)),r=routes(g)
    assert.equal(r.fuel_shortfall,undefined)
    const source={tank:3,dump:3,trucks:[{id:'T15',owner:hq,fuel:4}]}
    assert.deepEqual(r.ok.find(r=>r.hex==='D3613').fuel_source,source)
    assert.deepEqual(JSON.parse(g.preview('cw',JSON.stringify(move))).fuel_source,source)
    issue(g,'cw',move)
    const a=g.state.logistics.cw
    assert.deepEqual([a.units[tank].fuel,a.dumps.D3612?.fuel??0,truck(a,'T15').cargo.fuel],[0,0,0])
    roundTrip(g)
  })
  test('§49.16 | nearby cargo appears only when spent and only on disclosed steps',t=>{
    for(const mode of ['multi','own','dice']){
      const s=fixture('first'),army=s.sandfront.logistics.cw
      if(mode==='multi'){
        truck(army,'T13').cargo.fuel=4
        truck(army,'T15').cargo.fuel-=4
      }
      if(mode==='own'){
        Object.assign(army.units[tank],{ownFirst:true,fuel:10})
        truck(army,'T15').cargo.fuel-=10
      }
      if(mode==='dice')s.pieces[tank].breakdown_halves=6
      const g=reopen(t,JSON.stringify(s)),save=g.save()
      const forecast=JSON.parse(g.preview('cw',JSON.stringify(move)))
      assert.ok(g.save()===save)
      if(mode==='dice'){
        assert.deepEqual(forecast,{hidden:'dice'})
        continue
      }
      const quote=routes(g).ok.find(r=>r.hex==='D3613').fuel_source
      assert.deepEqual(quote,mode==='own'?undefined:{tank:0,dump:0,trucks:[
        {id:'T13',owner:hq,fuel:4},{id:'T15',owner:hq,fuel:6}
      ]})
      assert.deepEqual(forecast.fuel_source,quote)
      issue(g,'cw',move)
      const a=g.state.logistics.cw
      assert.deepEqual([a.units[tank].fuel,truck(a,'T13').cargo.fuel,truck(a,'T15').cargo.fuel],[0,0,54])
    }
  })
  test('§49.16 | the commander can execute a front-line route funded by 1 RNF',t=>{
    const g=reopen(t,JSON.stringify(fixture('front')))
    const picks=game=>LandOrders.candidates(game,view(game)).filter(p=>p.order.move?.pieces.includes(guns))
    const options=picks(g),control=reopen(t,JSON.stringify(baseline))
    assert.deepEqual(options.map(p=>p.order),picks(control).map(p=>p.order))
    const choice=options.find(p=>p.order.move.path.at(-1)==='C4021')
    assert.ok(choice)
    assert.equal(brief(g).legal[choice.id],choice.description)
    assert.match(choice.description,/12 from .*T6/)
    const forecast=JSON.parse(g.preview('cw',JSON.stringify(choice.order)))
    assert.deepEqual(forecast.fuel_source,{tank:0,dump:0,trucks:[{id:'T6',owner:'unit:cw:1-rnf',fuel:12}]})
    issue(g,'cw',choice.order)
    assert.equal(view(g).pieces[guns].location.hex,'C4021')
    assert.equal(truck(g.state.logistics.cw,'T6').cargo.fuel,5)
    roundTrip(g)
  })
}
