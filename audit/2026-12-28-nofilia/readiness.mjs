// Isolate supply and draft decisions on the same western formations.
// The map, weather, calendar-dependent land rules and opposition stay fixed.
// Check the ability of each unit to pay independently, not all at once.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../../land-runtime.mjs'
import {relay} from './relay.mjs'

const save=readFileSync(process.argv[2],'utf8')
const {clock}=JSON.parse(save)
assert.deepEqual([clock.game_turn,clock.stage],[30,2])
const L=globalThis.SandLogistics,P=globalThis.SandProduction
const snap=(g,turn,stage,phase)=>g.ctx({side:'axis',phase,turn,stage})

function runFrozen(g,mode) {
 const mem={},targets=Object.values(g.board.pieces).filter(p=>p.side==='axis'&&p.kind==='combat'&&p.toe>0&&p.location.hex?.startsWith('A'))
 for(let i=0;i<12;i++){
   const turn=30+Math.floor((i+1)/3),stage=1+(i+1)%3
   const phases=i?(stage===1?['stores','logistics','convoy','drafts']:['logistics','convoy','drafts']):['convoy','drafts']
   for(const phase of phases){
     const m=phase==='drafts'?P:L,c=snap(g,turn,stage,phase)
     m.begin(c)
     for(let n=0;n<80;n++){
       const v=g.presentation()
       v.clock={...v.clock,game_turn:turn,stage}
       v.support={phase,commands:m.options(c),title:phase,lines:[]}
       const ordinary=LandOrders.candidates(g,v)[0].order
       const change=mode!=='control'&&relay(g,v,ordinary,mem,mode)
       const id=change?change.id:ordinary.campaign
       if(id==='end')break
       m.act(c,id)
       if(change)Object.assign(mem,change.remember)
       if(n===79)throw Error('phase did not end')
     }
     m.finish(c)
   }
   if(![7,8,10,11].includes(i))continue
   const c=snap(g,turn,stage,'convoy')
   const a=g.state.logistics.axis
   let unrestricted=0,canPay=0,armed=0,dry=0,short=0
   for(const p of targets){
     const ids=[p.id],h=p.location.hex,unit=a.units[p.id]
     if(unit?.dry>0)dry++
     if(unit?.short>0)short++
     const r=L.restrictions(c,ids)
     if(r.noMove||r.noAssault)continue
     unrestricted++
     const rate=L.fireCost(c,ids,{close_assault:{points:1}})
     if(!(rate>0)||L.available(c,h,'ammo',ids)<rate)continue
     armed++
     if(L.available(c,h,'fuel',ids)>=L.movementCost(c,ids,1))canPay++
   }
   console.log(JSON.stringify({mode,turn,stage,targets:targets.length,unrestricted,armed,canPay,dry,short}))
 }
}
for(const mode of ['control','metered','reserve']){
 const g=Game.load(save)
 try{
   assert.equal(g.presentation().to_act,'axis')
   runFrozen(g,mode)
 }finally{g.free()}
}
