// Replay the exact 48 historical orders per scenario. The later recording
// ends two orders earlier in six scenarios because both combatants now get
// a choice after their aircraft meet. No computer suggestions are used.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {Game} from '../../land-runtime.mjs'

const read=name=>readFileSync(new URL(name,import.meta.url))
const sha=x=>createHash('sha256').update(x).digest('hex')
function archive(file,digest){
  const raw=read(file)
  assert.equal(sha(raw),digest,'Source mismatch in '+file)
  return JSON.parse(raw)
}
const old=archive('order-of-play-frozen.json','66ec7df6a9eeaf5cfc0084f5310161cc572071b5b8b7cfd84c4fc7400d36166a')
const choices=archive('open-choices-frozen.json','e58f456efe134abb493ff492435328a07e315a024efb6ba250f56821f7c39f56')

// Zero-based index of the next original order after both sides finish
// their missions. No other stage, actor, deployment or option may advance.
const joined={
  'campaign-game':42,'grazianis-offensive':41,'italian-campaign':41,
  'desert-fox-campaign':31,'rommels-arrival':31,'short-campaign-game':31,
}
const setup=['campaign-game','grazianis-offensive','italian-campaign']
// The command trace recorded at f8d2322 with all 432 pre-order save
// hashes checked against the older file. Each character is the acting
// side. The digest also binds the turn, stage, half, phase, segment,
// support window and pending decision at every original order.
const clocks={
  'campaign-game':['accccaaaccccaaaccaaccaccacccaaaaaaacccccccaaaaaa',
    '18b87fae8bba9d92b36117ab95a627759678a852df833ad05b98fd02ce000e95'],
  'desert-fox-campaign':['aaaaaaaaaacccacacaaaaaaacccccccaaaaaacacaaacacca',
    '0821d1ac2206d3a8f326323338526ffe528c294a2194d447983aaed084d44e15'],
  'grazianis-offensive':['accccaaaccccaaaccaaccaccaccaaaaaaacccccccaaaaaac',
    '7b567f5f262614a81dee2af79aabc13461c0f206d67b6e76f7a6908bc8cdd249'],
  'italian-campaign':['accccaaaccccaaaccaaccaccaccaaaaaaacccccccaaaaaac',
    '43a6db777bc1b89845238492a20aa251fa975755db6cdc3bddaf45bc22577889'],
  'operation-crusader':['aaaaaaaaaaaacaaccaccccaaaccaaaaaaaccccccccacaccc',
    '8905c6a6ce81640b56f54868b5b1cb9cb0e80205e0ed1ab021099cdefb7fd885'],
  'rommels-arrival':['aaaaaaaaaacccacacaaaaaaacccccccaaaaaacacaaacacca',
    '0821d1ac2206d3a8f326323338526ffe528c294a2194d447983aaed084d44e15'],
  'short-campaign-game':['aaaaaaaaaacccacacaaaaaaacccccccaaaaaacacaaacacca',
    '0821d1ac2206d3a8f326323338526ffe528c294a2194d447983aaed084d44e15'],
  'the-last-chance':['cccaaaaccaccaacccacccaaaaaaacccccccacaacaaacacca',
    '0dd56d5a992442bebb759bd8dcad4f2a21a383d3c182f4d7786593f32623f77c'],
  'the-long-retreat':['cccccccaaaaaaccaccaacccacaacccccaaaaaaacccccccac',
    '5c940138128b50a431d62296ed8aa3889700cb284fbff4a824ea1b557d08fb48'],
}
function position(v){
  const {game_turn,stage,phase,segment,half}=v.clock
  return [v.to_act,game_turn,stage,phase,segment,half,v.support?.phase||null,Object.keys(v.pending||{})[0]||null]
}
function apply(g,side,order,where,events){
  const answer=g.apply(side,JSON.stringify(order)), result=JSON.parse(answer)
  assert.ok(result.ok,`Refused ${where} · ${side} · ${JSON.stringify(order)} · ${JSON.stringify(result.illegal)}`)
  assert.equal(sha(answer),events,'Response drift at '+where)
}
function begin(slug){
  if(setup.includes(slug)){
    const raw=gunzipSync(read('openings/'+slug+'.json.gz')).toString()
    assert.equal(sha(raw),old[slug][0].save,'Source mismatch in archived opening '+slug)
    return Game.load(raw)
  }
  // These six scenarios previously deployed from the live seed. Preserve
  // that exact input across changes in airfield setup and train timing.
  const raw=gunzipSync(read('openings/choices-'+slug+'.json.gz')).toString()
  assert.equal(sha(raw),choices[slug][0].save,'Source mismatch in opening '+slug)
  return Game.load(raw)
}

let original=0,extra=0,changed=0
assert.deepEqual(Object.keys(clocks),Object.keys(old).filter(k=>old[k].length===49))
for(const [slug,[actors,digest]] of Object.entries(clocks)){
  const rows=old[slug],later=choices[slug],at=joined[slug],timeline=[]
  assert.equal(actors.length,48,slug+' actors')
  let g=begin(slug)
  try{
    for(let i=0;i<48;i++){
      const where=slug+' original '+(i+1)
      if(i===at){
        for(const [offset,side] of ['axis','cw'].entries()){
          const v=JSON.parse(g.view()),action=later[i+offset]
          const label=slug+' inserted air decision '+side+' before '+(i+1)
          assert.deepEqual([v.to_act,v.support?.phase,g.state.air.joined],[side,'scramble',true],label)
          assert.deepEqual(action.order,{campaign:'end'},'Source mismatch at '+label)
          apply(g,side,action.order,label,action.events)
          extra++
        }
      }
      const v=JSON.parse(g.view()),side=actors[i]==='a'?'axis':'cw'
      assert.ok(!g.state.air.joined,'Unexpected air decision at '+where)
      assert.equal(v.to_act,side,'Actor drift at '+where)
      timeline.push(position(v))
      const row=rows[i], sample=later[i+(i>=at?2:0)]
      if(!at || i<46)assert.deepEqual(row.order,sample.order,'Source mismatch at '+where)
      // The response to closing air missions moved to the extra battle
      // windows. El Alamein also changed the opening stores distribution.
      const revised=i+1===at || slug==='the-last-chance'&&i===3 || slug==='the-long-retreat'&&i===9
      if(revised){
        assert.equal(row.order.campaign,i+1===at?'end':'auto-stores',where)
        assert.notEqual(sample.events,row.events,where)
        changed++
      }
      apply(g,side,row.order,where,revised?sample.events:row.events)
      original++
      if(i%12===11){
        const save=g.save(),view=g.view(),next=Game.load(save)
        g.free();g=next
        assert.equal(g.save(),save,'Reloaded save differs after '+where)
        assert.equal(g.view(),view,'Reloaded menu differs after '+where)
      }
    }
    assert.equal(sha(JSON.stringify(timeline)),digest,'Clock or decision drift in '+slug)
    console.log('PASS',slug,48,'original orders +',at?2:0,'air decisions')
  }finally{g.free()}
}
assert.deepEqual([original,extra,changed],[432,12,8])
console.log({original,extra,unchangedResponses:original-changed,changedResponsesCheckedAgainstLaterArchive:changed})
