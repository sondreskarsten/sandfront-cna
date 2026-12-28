import test from 'node:test'
import assert from 'node:assert/strict'
import {compare} from '../audit/2026-12-28-air135/compare.mjs'
import '../land-runtime.mjs'
const air=globalThis.SandAir
const expected=compare('air',{remaining:10,down:[8,0],trials:40})

function flight(first,second){
  const rolls=[]
  const c={scenario:'operation-crusader',group:3,phase:'air',turn:57,stage:3,
    side:'axis',logs:[],effects:[],view:{weather:'normal',initiative:'cw',pieces:{}},
    roll:max=>{rolls.push(max);return max===12?first:max===11?second:max},emit:x=>c.logs.push(x),effect:x=>c.effects.push(x)}
  c.air=air.create(c)
  c.air.start--
  const q=Object.assign(c.air.cw.squadrons[0],{nation:'cw',model:5,base:'C4807',qty:12,armed:12,ready:12,fuelled:12,pilots:[4]})
  c.air.cw.squadrons=[q]
  assert.equal(globalThis.SimData.aircraft.aircraft[q.model].name,'Hurricane Mk. I')
  const stock=base=>({dumps:{[base]:{fuel:100,ammo:100,stores:100,water:100}},units:{},pipe:{},trucks:[],dummies:[]})
  c.logistics={axis:stock('C4409'),cw:stock('C4807')}
  c.view.pieces.gun={id:'gun',side:'axis',nation:'de',kind:'combat',toe:6,location:{hex:'C4409'},unit_type:'Anti-air Bn-Eq',weapons:[{weapon:'Heavy (88mm Flak)',points:6}]}
  air.begin(c)
  air.finish(c)
  c.side='cw'
  c.lastSide=true
  air.begin(c)
  air.act(c,'sector.C4409')
  air.act(c,'C1.strafe-dump.day.C4409')
  air.finish(c)
  assert.ok(c.logs.includes('C4409 · 18 AA vs Commonwealth low · 2 down, 0 aborted (§46.3)'))
  assert.deepEqual(rolls.slice(0,4),[6,6,12,11])
  assert.equal(c.air.cw.losses,2)
  assert.equal(c.air.cw.squadrons[0].qty,expected.remaining)
  return c.air.cw.squadrons[0].pilots
}

test('§45.66 F150 A | flak can take a rated pilot on either draw or leave him flying',()=>{
  // The pilot occupies seat one, and each casualty removes a seat.
  // Enumerate both draws without replacement. This does not rely on R
  // and the engine using the same pseudorandom number stream.
  let down=0
  for(let first=1;first<=12;first++)for(let second=1;second<=11;second++){
    const pilots=flight(first,second)
    assert.deepEqual(pilots,first===1||second===1?[]:[4])
    if(!pilots.length)down++
  }
  assert.equal(down,22)
  assert.ok(expected.down[0]>0&&expected.down[0]<expected.trials)
  assert.equal(expected.down[1],0) // Optional R reading B, no native switch.
})
