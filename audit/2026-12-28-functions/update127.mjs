// Compare the four listed assignment rows with the R setup probe.
// The original 26d differences are recorded in update127.md.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../../land-runtime.mjs'

const bytes=readFileSync(new URL('../../land/src/pkg/cna_web_bg.wasm',import.meta.url))
console.log('Native SHA256',createHash('sha256').update(bytes).digest('hex'))
const rows={
  'operation-crusader':{
    'unit:cw:4th-armored-bde-hq':null,
    'unit:cw:22-armd-bde-hq':'unit:cw:7th-armored-div-hq'
  },
  'the-long-retreat':{'unit:de:104-schutzen-regt-hq':'unit:de:21-pz-div-hq'},
  'the-last-chance':{'unit:de:104-schutzen-regt-hq':'unit:de:21-pz-div-hq'}
}
for(const [slug,expected] of Object.entries(rows)){
  const game=Game.combinedGame(slug,7n)
  try{
    const first=JSON.parse(game.save())
    LandOrders.deploy(game)
    const s=JSON.parse(game.save())
    for(const [id,r] of Object.entries(expected)){
      assert.equal(first.pieces[id].parent,r,slug+' before deployment '+id)
      assert.equal(s.pieces[id].parent,r,slug+' after deployment '+id)
      console.log(slug,id,'parent',r??'independent')
    }
    if(slug==='operation-crusader'){
      assert.deepEqual([s.clock.game_turn,s.clock.stage],[57,3])
      assert.equal(s.pieces['unit:cw:2-sa-div-hq'].location.hex,'C3532')
    }else if(slug==='the-last-chance'){
      const p=s.pieces['unit:de:288-pzjg-bn']
      assert.deepEqual(p.weapons,[{weapon:'5cm',points:2}])
      assert.equal(p.pace,'15')
      console.log('288 Panzerjaeger',p.location.hex,'effective pace',p.pace,'row CPA',p.cpa)
    }
  }finally{game.free()}
}
