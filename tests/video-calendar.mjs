import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game} from '../land-runtime.mjs'
import {campaign, issue, roundTrip, view} from './video-tools.mjs'

const source=name=>JSON.parse(readFileSync(new URL('../'+name+'.json',import.meta.url),'utf8'))

// Windows are inclusive. The last number is the count of playable operations stages.
const windows=[
  [5,'campaign-game',1,1,111,3,333],
  [5,'short-campaign-game',26,3,111,3,256],
  [4,'the-last-chance',102,1,102,3,3],
  [4,'the-long-retreat',102,1,110,3,27],
  [3,'operation-crusader',57,3,65,1,23],
  [2,'rommels-arrival',26,3,38,3,37],
  [2,'desert-fox-campaign',26,3,111,3,256],
  [1,'grazianis-offensive',1,1,6,3,18],
  [1,'italian-campaign',1,1,20,3,60]
]

test('13:40, 29:21–33:26 | five campaign groups share a map, with explicit start and end stages',()=>{
  const ids=source('vendor/cna/data/map/hexes').hexes.map(h=>h.id)
  assert.equal(new Set(ids).size,7073)
  assert.ok(ids.includes('C3922'))
  const hexes=new Set(ids)
  const seams=source('vendor/cna/data/map/seams').seams
  assert.deepEqual(seams.map(x=>x.west+x.east),['AB','BC','CD','DE'])
  for(const seam of seams) {
    assert.ok(seam.pairs.length>0)
    for(const {west,east} of seam.pairs) {
      assert.ok(hexes.has(west)&&hexes.has(east),west+' / '+east)
      assert.equal(west.slice(-2),'33')
      assert.equal(east.slice(-2),'01')
    }
  }
  assert.ok(!ids.some(id=>/^E\d\d00$/.test(id)), 'D33 is not duplicated on E')
  const options=new Set(JSON.parse(Game.scenarios()).map(x=>x.slug))
  for(const [group,slug,start,s1,end,s2,count] of windows) {
    assert.ok(options.has(slug),slug)
    const scenario=source('vendor/cna/data/scenarios/'+slug)
    assert.equal(scenario.group,group,slug)
    assert.deepEqual(scenario.start,{game_turn:start,opstage:s1},slug)
    assert.deepEqual(scenario.end,{game_turn:end,opstage:s2},slug)
    assert.equal(3*(end-start)+s2-s1+1,count,slug)
  }
})

test('32:03–32:20 | Crusader opens on the third stage of turn 57, with only one stage on turn 65',t=>{
  const g=campaign(t,'operation-crusader')
  const {clock,support,to_act}=view(g)
  assert.equal(clock.game_turn,57)
  assert.equal(clock.stage,3)
  assert.ok(support?.phase)
  assert.ok(['axis','cw'].includes(to_act))
  issue(g,to_act,{campaign:'end'})
  roundTrip(g)
  const stages=[]
  for(let turn=57;turn<=65;turn++){
    for(let s=turn===57?3:1;s<=(turn===65?1:3);s++) stages.push([turn,s])
  }
  assert.equal(stages.length,23)
  assert.equal(new Set(stages.map(x=>x[0])).size,9)
  assert.equal(stages.filter(x=>x[0]===65).length,1)
})
