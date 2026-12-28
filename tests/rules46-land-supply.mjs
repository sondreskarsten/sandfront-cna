// Node 24. Optional SANDFRONT_FUEL_SAVES exports only live browser-engine positions.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {execFileSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders,apply} from '../land-runtime.mjs'
import {issue,view,roundTrip,reopen} from './video-tools.mjs'

const slug='grazianis-offensive',piece='supply:axis:16',second='supply:axis:17',hex='C4218'
const path=['C4217'],ids=JSON.stringify([piece])
const order=from=>({move:{pieces:[piece],path,assault:false,...(from?{fuel_from:from}:{})}})
const at=g=>view(g).pieces[piece]
const carriers=g=>JSON.parse(g.fuelSources('axis',ids))
const quote=(g,h)=>JSON.parse(g.reachable('axis',ids,'move')).ok.find(x=>x.hex===h)
const preview=(g,o)=>JSON.parse(g.preview('axis',JSON.stringify(o)))
const fuelEvents=result=>result.ok.filter(e=>e['fuel-spent']).map(e=>e['fuel-spent'])
const stage=process.env.SANDFRONT_FUEL_SAVES

function publish(g,key){
  if(!stage)return
  mkdirSync(stage,{recursive:true})
  writeFileSync(join(stage,key+'.json'),g.save(),{flag:'wx'})
}

function convoy(t,method){
  const g=Game[method](slug,53n)
  t.after(()=>g.free())
  issue(g,'axis',{'place-starting-trucks':{pool:2,hex,trucks:{light:0,medium:35,heavy:25}}})
  issue(g,'axis',{place:{piece,hex}})
  LandOrders.deploy(g)
  issue(g,'axis',{'declare-initiative':{player_a:'axis'}})
  issue(g,'axis',{'transfer-supply-transport':{piece,convoy:1,points:30}})
  issue(g,'axis',{'transfer-supply-transport':{piece:second,convoy:1,points:30}})
  for(let i=0;i<22;i++){
    const v=view(g)
    if(v.clock.phase==='truck-convoy')return g
    if(v.pending?.sealed){
      const answer={'gun-positions':'back',barrage:'hold','assign-forces':'withhold'}[v.pending.sealed.step]
      apply(g,[answer])
    }else issue(g,v.to_act,v.clock.segment==='movement'?'end-segment':'pass')
  }
  assert.fail('Truck convoy phase not reached')
}

test('§32.24 | nine fresh Land openings differ from legacy only by the rule bit',()=>{
  const scenarios=JSON.parse(Game.scenarios())
  assert.equal(scenarios.length,9)
  for(const {slug} of scenarios){
    const old=Game.newGame(slug,53n),fresh=Game.landWithSupplyFuel(slug,53n)
    try{
      assert.equal(view(fresh).modules.supply_move_fuel,true)
      assert.ok(!view(old).modules.supply_move_fuel)
      assert.ok(fresh.save().replace(/,?\n\s*"supply_move_fuel": true/,'')===old.save(),slug)
    }finally{old.free();fresh.free()}
  }
  const hq=Game.landWithAttachedTrucks(slug,53n),combined=Game.combinedGame(slug,53n)
  try{
    assert.equal(view(hq).modules.supply_move_fuel,true)
    assert.ok(!view(combined).modules.supply_move_fuel)
  }finally{hq.free();combined.free()}
})

test('§32.24 | legacy Land orders reload with no migration or new fuel debit',t=>{
  const g=convoy(t,'newGame'),copy=reopen(t,g.save())
  publish(copy,'legacy')
  assert.equal(quote(copy,path[0]).fuel,0)
  assert.deepEqual(carriers(copy),[])
  issue(copy,'axis',order())
  assert.equal(at(copy).location.hex,path[0])
  assert.equal(at(copy).load.fuel,50)
})

test('§32.24 | preview, automatic draw, second payer, refusal and once per stage after reload',t=>{
  const g=convoy(t,'landWithSupplyFuel'),before=g.save()
  publish(g,'fresh')
  assert.equal(quote(g,path[0]).fuel,1)
  assert.deepEqual(carriers(g),[piece,second,'supply:axis:18'])
  const pair=JSON.parse(g.reachable('axis',JSON.stringify([piece,second]),'move')).ok
  assert.equal(pair.find(x=>x.hex===path[0]).fuel,2)
  assert.deepEqual(fuelEvents(preview(g,order())),[{piece,from:piece,fuel:1}])
  assert.deepEqual(fuelEvents(preview(g,order(second))),[{piece,from:second,fuel:1}])
  for(const pick of ['supply:axis:1','supply:cw:1']){
    const wrong=order(pick)
    const result=preview(g,wrong)
    assert.equal(result.illegal.case,'32.24')
    assert.deepEqual(JSON.parse(g.apply('axis',JSON.stringify(wrong))),result)
  }
  assert.ok(before===g.save())
  const other=reopen(t,before)
  issue(other,'axis',order(second))
  assert.equal(at(other).load.fuel,50)
  assert.equal(view(other).pieces[second].load.fuel,49)
  assert.equal(at(other).fuelled,true)
  issue(g,'axis',order())
  assert.deepEqual(at(g).load,{ammo:40,fuel:49})
  assert.equal(at(g).location.hex,path[0])
  const again=reopen(t,g.save())
  assert.equal(quote(again,hex).fuel,0)
  assert.deepEqual(carriers(again),[])
  issue(again,'axis',{move:{pieces:[piece],path:[hex],assault:false}})
  assert.equal(at(again).location.hex,hex)
  assert.deepEqual(at(again).load,{ammo:40,fuel:49})
  roundTrip(again)
})

test('§32.24 | land CLI applies the charge only to fresh Land games',t=>{
  const dir=mkdtempSync(join(tmpdir(),'sandfront-fuel-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const executable=fileURLToPath(new URL('../land.mjs',import.meta.url))
  for(const [key,args,want] of [['managed',['--land'],true],['manual',['--land','--manual'],true],
    ['combined',['--manual'],false]]){
    const file=join(dir,key+'.json')
    execFileSync(process.execPath,[executable,'new',file,slug,'53',...args],{windowsHide:true,timeout:60000})
    const g=reopen(t,readFileSync(file,'utf8')),v=view(g)
    assert.equal(!!v.modules.supply_move_fuel,want)
    assert.equal(!!v.pending?.['set-up'],args.includes('--manual'))
  }
})
