// No runtime packages, no screenshots, no interpolation of saved u64 values.
import {readFile,writeFile,rename,unlink} from 'node:fs/promises'
import {Game,brief,apply,LandOrders} from './land-runtime.mjs'
import {planLand} from './server.mjs'
const [op,file,...args]=process.argv.slice(2)
const output=x=>console.log(JSON.stringify(x))
const help='node land.mjs list | sequence [land|land-air|land-logistics|combined] | new FILE [scenario] [seed] [--land] [--manual] | brief FILE | report FILE [ground|supplies|transport|air|works] [search] [--page=N] | options FILE [search] [--page=N] | play FILE JSON | run FILE [steps] [--axis=model] [--cw=model] [--staff] | deploy FILE | preview FILE JSON | reach FILE PIECES_JSON [purpose] | inspect FILE | search WORDS | rule ID'
async function save(game,exclusive=false){
  if(exclusive)return writeFile(file,game.save(),{flag:'wx'})
  const path=file+'.'+process.pid+'.tmp'
  await writeFile(path,game.save(),{flag:'wx'})
  try{await rename(path,file)}catch(e){await unlink(path);throw e}
}
async function main(){
  if(op==='sequence'){
    const mode=file??'combined'
    if(!['combined','land','land-air','land-logistics'].includes(mode)||args.length)throw Error(help)
    const logistics=mode==='combined'||mode==='land-logistics'
    const air=mode==='combined'||mode==='land-air'
    return output({mode,playable:air===logistics,steps:JSON.parse(Game.turnSequence(logistics,air))})
  }
  if(op==='list')return output({rules:Game.rulesCommit(),scenarios:JSON.parse(Game.scenarios())})
  if(!file)throw Error(help)
  if(['rule','search'].includes(op)){
    await import('./sim-data.js')
    await import('./sim-library.js')
    return output(op==='rule'?SimLibrary.read(file):SimLibrary.search([file,...args].join(' '),12))
  }
  const params=args.filter(x=>!x.startsWith('--'))
  function start(){
    const slug=params[0]||'grazianis-offensive',seed=BigInt(params[1]||'7')
    return args.includes('--land')?Game.landWithMonthlyTransport(slug,seed):Game.combinedCampaign(slug,seed,true)
  }
  const game=op==='new'?start():Game.load(await readFile(file,'utf8'))
  const view=()=>JSON.parse(game.view())
  try{
    if(op==='new'||op==='deploy'){
      if(!args.includes('--manual'))LandOrders.deploy(game)
      await save(game,op==='new')
    }else if(op==='play'){
      const body=args.join(' ')
      apply(game,JSON.parse(body.startsWith('@')?await readFile(body.slice(1),'utf8'):body))
      await save(game)
    }else if(op==='run'){
      const count=Number(params[0]||1)
      if(!Number.isInteger(count)||count<1||count>100000)throw Error('Choose 1–100000 decisions.')
      for(let i=0;i<count;i++){
        const v=view(),side=v.to_act
        if(!side||args.includes('--'+side+'=human'))break
        if(args.includes('--'+side+'=model')&&!(v.support&&args.includes('--staff'))){
          const batch=await planLand(game.save())
          const ids=batch.ids.slice(0,count-i)
          apply(game,{...batch,ids})
          i+=ids.length-1
        }else{
          const next=LandOrders.candidates(game,v)[0]
          if(!next)throw Error('No automatic suggestion. Use play with a direct order.')
          const result=JSON.parse(game.apply(side,JSON.stringify(next.order)))
          if(!result.ok)throw Error(JSON.stringify(result.illegal))
        }
        await save(game)
      }
    }else if(op==='report'||op==='options'){
      const v=view(),page=Number(args.find(k=>k.startsWith('--page='))?.slice(7)||1)
      if(!v.combined||!v.field||v.over)throw Error('Select an active combined campaign after deployment.')
      if(!Number.isSafeInteger(page)||page<1||page>100000)throw Error('Page must be a positive integer.')
      const search=params.slice(op==='report'?1:0).join(' ').toLowerCase().trim().split(/\s+/)
      const result={side:v.to_act,ply:game.logSize()+game.ply,page}
      let rows
      if(op==='report'){
        const {pages,...summary}=game.situation()
        const tab=params[0]||'ground'
        if(!Object.hasOwn(pages,tab))throw Error('Choose ground, supplies, transport, air or works.')
        Object.assign(result,{...summary,tab})
        rows=pages[tab]
      }else{
        if(!v.support)throw Error('Use brief or reach for a ground decision.')
        rows=v.support.commands
        result.phase=v.support.phase
      }
      const found=rows.filter(row=>search.every(part=>Object.values(row).join(' ').toLowerCase().includes(part)))
      return output({...result,count:found.length,pages:Math.ceil(found.length/12),rows:found.slice((page-1)*12,page*12)})
    }else if(op==='inspect')return console.log(game.view())
    else if(op==='preview')return console.log(game.preview(view().to_act,args.join(' ')))
    else if(op==='reach')return console.log(game.reachable(view().to_act,args[0],args[1]||'move'))
    else if(op!=='brief')throw Error(help)
    output(brief(game))
  }finally{game.free()}
}
main().catch(e=>{output({error:e.message});process.exitCode=1})
