import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {campaign,issue,reopen,roundTrip,view} from './video-tools.mjs'

test('3:07:33 | one defensive shift when either or both stacks occupy a defending minefield',t=>{
  // Keep the rolled attack and pending assignments. Change only field
  // ownership after the movement and barrage decisions are complete.
  const g=campaign(t,'grazianis-offensive',23n)
  const orders=JSON.parse(readFileSync(new URL('../theatre3d/test-field-battle.json',import.meta.url)))
  const apply=(game,i)=>issue(game,view(game).to_act,orders[i])
  const attack=orders.findIndex(o=>o.assault?.target==='C3922')
  assert.ok(attack>0)
  for(let i=0;i<attack;i++)apply(g,i)
  assert.deepEqual(orders.slice(attack+1,attack+3),['pass','pass'])
  const before=g.save()
  const cw={side:'cw',real:true},axis={side:'axis',real:true}
  let first
  for(const [fields,benefit] of [
    [{},false],
    [{C3922:cw},true],
    [{C3921:cw},true],
    [{C4021:cw,C3921:cw,C3922:cw},true],
    [{C3922:axis,C3921:axis},false],
    [{C3922:{side:'cw',real:false}},true], // unrevealed dummy still in play
  ]){
    const save=JSON.parse(before)
    if(Object.keys(fields).length)save.minefields={...save.minefields,...fields}
    const trial=reopen(t,JSON.stringify(save))
    const events=[attack,attack+1,attack+2].flatMap(i=>apply(trial,i))
    const a=events.find(e=>e.assault)?.assault
    assert.ok(a)
    first??=a
    assert.deepEqual(a.attackers,first.attackers)
    assert.deepEqual([a.attacker_raw,a.defender_raw,a.basic],[73,first.defender_raw,4])
    assert.deepEqual([a.attacker.reading,a.defender.reading],[53,first.defender.reading])
    // The headings are not consecutive integers. One shift is +9 to +7.
    assert.deepEqual([a.shifts,a.column],benefit?[2,'+7']:[3,'+9'])
    roundTrip(trial)
  }
  assert.equal(g.save(),before)
})
