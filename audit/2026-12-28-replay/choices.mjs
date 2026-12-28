// Local JSON-lines model interface. Give the model only the current brief.
// Supply a trusted Game separately when replaying a custom desktop scenario.
import {createInterface} from 'node:readline'
import {pathToFileURL} from 'node:url'
import {Game,LandOrders,brief,apply} from '../../land-runtime.mjs'

export function choose(game, reply) {
  const b=brief(game)
  if(!reply || typeof reply!=='object' || Object.keys(reply).sort().join(' ')!=='id ply side')
    throw Error('Expected exactly side, ply and id')
  const {side,ply,id}=reply
  if(!b.side || b.side!==side) throw Error('Wrong side')
  if(b.ply!==ply) throw Error('Stale ply')
  if(typeof id!=='string'||!Object.hasOwn(b.legal,id)) throw Error('Unavailable choice')
  return apply(game,{side,ply,ids:[id]})
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [, ,scenario='italian-campaign',seed='1']=process.argv
  const game=Game.newGame(scenario,BigInt(seed))
  try {
    if (!process.argv.slice(4).includes('--setup')) LandOrders.deploy(game)
    console.log(JSON.stringify(brief(game)))
    for await (const line of createInterface({input:process.stdin,crlfDelay:Infinity})) {
      choose(game,JSON.parse(line))
      const next=brief(game)
      console.log(JSON.stringify(next))
      if(next.over) break
    }
  } finally {game.free()}
}
