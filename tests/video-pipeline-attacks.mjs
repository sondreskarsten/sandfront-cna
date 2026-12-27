import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {campaign,issue,reopen,roundTrip,view} from './video-tools.mjs'

const {SandAir:air,SandLogistics:L,SandRaids:raids}=globalThis
const cut='C4708',end='C4608'

function position(){
  // Isolate the printed ground at Tobruk. Give the Axis two laid segments,
  // the attacker a nearby base and no intervening fighters or ground AA.
  const c={scenario:'operation-crusader',group:3,phase:'air',turn:57,stage:3,
    side:'axis',logs:[],effects:[],view:{weather:'normal',initiative:'cw',pieces:{}},
    emit:x=>c.logs.push(x),effect:x=>c.effects.push(x),roll:n=>n}
  c.air=air.create(c)
  c.air.start--
  c.air.axis.squadrons=[]
  c.air.cw.squadrons=[Object.assign(c.air.cw.squadrons[0],{
    nation:'cw',model:5,base:'C4807',qty:12,armed:12,ready:12,fuelled:12,pilots:[]
  })]
  assert.ok(air.validate(c.air))
  const stock=()=>({dumps:{},units:{},pipe:{},trucks:[],dummies:[]})
  c.logistics={axis:stock(),cw:stock()}
  c.logistics.cw.dumps.C4807={fuel:100,ammo:100,stores:100,water:100}
  c.logistics.axis.pipeline={[cut]:true,[end]:true}
  L.refresh(c)
  assert.equal(L.available(c,end,'water'),Infinity)
  return c
}

function check(c,broken){
  const row=c.logistics.axis
  assert.equal(row.pipeline[cut],broken?undefined:true)
  assert.equal(row.pipeline[end],true)
  assert.equal(L.available({...c,side:'axis'},end,'water'),broken?0:Infinity)
}

test('2:30:55 | twelve Hurricanes need two hits to interrupt the pipeline',()=>{
  const chart=JSON.parse(readFileSync(new URL('../vendor/cna/data/tables/strafing.json',import.meta.url)))
  const strength=12*globalThis.SimData.aircraft.aircraft[5].configurations[0].tacair
  assert.equal(strength,48)
  const col=chart.columns.findIndex(x=>strength>=x.from&&strength<=(x.to??Infinity))
  assert.deepEqual(chart.rows.slice(1,3).map(r=>[r.result,r.dice[col]]),
    [[1,{from:11,to:46}],[2,{from:51,to:64}]])
  for(const [a,b,broken] of [[4,6,false],[5,1,true]]){
    const c=position()
    air.begin(c)
    air.finish(c)
    c.side='cw'
    c.lastSide=true
    air.begin(c)
    air.act(c,'sector.'+cut)
    air.act(c,'C1.strafe-pipe.day.'+cut)
    const dice=[a,b]
    c.roll=max=>dice.shift()??max
    air.finish(c)
    assert.equal(c.air.cw.sorties,12)
    assert.ok(c.logs.some(s=>s.includes((broken?'pipeline destroyed':'no effect')+' (§40.67)')))
    check(c,broken)
  }
})

test('2:30:55 | an unguarded pipeline is a five CP raider target under §27.52',()=>{
  const patrol='unit:cw:lrdg-1',sas='unit:cw:sas'
  for(const [id,guard,die] of [[patrol,-1,4],[patrol,-1,5],[patrol,0,4],[sas,-1,4]]){
    const c=position()
    // The host stipulates a movable party and the presence or absence
    // of a guard. The native order checks the unit type, die and repeat.
    Object.assign(c,{side:'cw',phase:'movement-combat',raids:{},roll:()=>die,raidAllowed:()=>true,raidGuard:()=>guard})
    c.view.to_act=c.side
    c.view.clock={phase:c.phase,segment:'movement',half:'A'}
    c.view.pieces[id]={id,side:'cw',nation:'cw',kind:id===sas?'combat':'raider',toe:4,location:{hex:cut}}
    const cmd=id+'.pipe.'+cut
    const offered=()=>raids.options(c).some(o=>o.id===cmd)
    if(id===sas||guard>=0){
      assert.ok(!offered())
      check(c,false)
      continue
    }
    assert.ok(offered())
    raids.act(c,cmd)
    assert.deepEqual(c.effects,[{kind:'raid',piece:id,amount:5}])
    assert.ok(!offered())
    check(c,die===4)
  }
})

test('2:30:55 | moving the 64th Catanzaro division into the upstream hex cuts service',t=>{
  const g=campaign(t,'grazianis-offensive',9n)
  for(let i=0;i<30;i++){
    const v=view(g)
    if(!v.support&&v.clock.segment==='movement'&&v.to_act==='axis')break
    const order=v.support?{campaign:'end'}:v.clock.phase==='initiative-declaration'
      ?{'declare-initiative':{player_a:'axis'}}:'pass'
    issue(g,v.to_act,order)
  }
  // Use the existing division, movement, fuel and dice. Add only an
  // opposing pipeline so the original Axis forces can occupy the site.
  const id='unit:it:64th-catanzaro-div-hq',s=JSON.parse(g.save())
  const stock=s.sandfront.logistics.cw
  stock.pipeline={[cut]:true,[end]:true}
  for(const h of [cut,end])stock.pipe[h]=true
  const z=reopen(t,JSON.stringify(s))
  const water=()=>L.available(z.ctx({side:'cw'}),end,'water')
  L.refresh(z.ctx({side:'cw'}))
  assert.equal(water(),Infinity)
  assert.equal(view(z).pieces[id].location.hex,'C4707')
  const next=JSON.parse(z.reachable('axis',JSON.stringify([id]),'move')).ok.find(r=>r.hex===cut)
  assert.deepEqual([next.cp,next.fuel,next.path],[2,16,[cut]])
  issue(z,'axis',{move:{pieces:[id],path:[cut],assault:false}})
  assert.equal(view(z).pieces[id].location.hex,cut)
  assert.deepEqual(z.state.logistics.cw.pipeline,{[end]:true})
  assert.equal(water(),0)
  roundTrip(z)
})
