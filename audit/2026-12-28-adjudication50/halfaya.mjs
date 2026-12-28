// Finishing a controlled saved position checks the player-facing result.
// It is not a claim to have played through every turn to get there.
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../../land-runtime.mjs'
import {issue,view,roundTrip} from '../../tests/video-tools.mjs'

export function patrol(open=Game.combinedWithReadings.bind(Game)){
  const g=open('operation-crusader',5n,true,{})
  try{
    LandOrders.deploy(g)
    for(let i=0;i<45;i++){
      const v=view(g)
      if(!v.support&&v.player_a)break
      issue(g,v.to_act,v.support?{campaign:'end'}:{'declare-initiative':{player_a:'cw'}})
    }
    assert.equal(view(g).clock.phase,'organisation')
    assert.equal(view(g).player_a,'cw')
    const s=JSON.parse(g.save())
    Object.assign(s.clock,{game_turn:65,stage:1,phase:'patrol',half:'B',segment:null})
    return s
  }finally{g.free()}
}

const pass=['C3922','C3821']
export function finish(start,occupation){
  const s=structuredClone(start)
  const cw=Object.values(s.pieces).filter(p=>p.kind==='combat'&&p.side==='cw'&&p.toe>=5
    &&p.location.hex&&!['C4807','C1014','C4131'].includes(p.location.hex)).map(p=>p.id)
  const post=(id,h,stock=true)=>{
    const p=s.pieces[id]
    const army=s.sandfront.logistics[p.side]
    p.location.hex=h
    army.units[id].issueHex=h
    if(stock)army.dumps[h]={ammo:800,fuel:2550,stores:725,water:1000}
    else delete army.dumps[h]
  }
  post('unit:de:12-oasis-koy','C4021')
  s.sandfront.logistics.axis.dumps.C4321={ammo:800,fuel:2550,stores:725,water:1000}
  for(const [i,side] of occupation.entries()){
    if(!side)continue
    const axis=['unit:de:15-krad-bn','unit:de:2-mg-bn']
    post(side==='cw'?cw[i]:axis[i],pass[i],side!=='dry')
  }
  const g=Game.load(JSON.stringify(s))
  try{
    issue(g,'axis','pass')
    const report=view(g).over
    assert.ok(report?.points)
    if(occupation.length===2&&occupation.every(x=>x==='axis'))roundTrip(g)
    return report
  }finally{g.free()}
}

export const checks={
  empty:[],first:['axis'],second:[null,'axis'],dry_second:['axis','dry'],
  split:['axis','cw'],both:['axis','axis'],cw:['cw','cw']
}
if(import.meta.main){
  const state=patrol()
  for(const [key,row] of Object.entries(checks)){
    const report=finish(state,row)
    const {axis,cw}=report.points
    console.log(key,axis,cw,report.cw??'draw')
    const scored=report.scored.find(x=>x.objective==='C3922')
    assert.deepEqual(scored.hexes,['C3922'])
    assert.deepEqual([axis,cw],[4+Number(row[0]==='axis'),5+Number(row[0]==='cw')])
    assert.equal(report.cw,axis===cw?null:'tactical')
  }
}
