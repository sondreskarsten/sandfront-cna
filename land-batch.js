// Trial-run complete replies on a private game. A rejected order cannot leak
// earlier changes, and no model gets to place orders for the opposing seat.
(() => {
  'use strict'
  const {parse,stringify}=JSON
  function validate(game,batch,phase=null) {
    const direct=Array.isArray(batch?.orders)
    const ids=direct?batch.orders:Array.isArray(batch)?batch:batch?.ids
    if(!Array.isArray(ids)||!ids.length||ids.length>24)throw Error('Expected between 1 and 24 orders.')
    const save=game.fork?null:game.save()
    const count=game.logSize?game.logSize():parse(save).log.length
    if(batch?.ply!==undefined&&batch.ply!==count+(game.ply||0))throw Error('Stale order sequence. Request a fresh brief.')
    const trial=game.fork?game.fork():game.constructor.load(save)
    const first=parse(trial.view()).to_act
    const out=[]
    try{
      if(batch?.side!==undefined && batch.side!==first)throw Error('Wrong commander for this decision.')
      for(const id of ids){
        const v=parse(trial.view())
        if(!v.to_act||first!==v.to_act)throw Error('Stop before the other side acts or the game ends.')
        if(phase&&phase!==v.support?.phase)throw Error('Finish the current support window before requesting more orders.')
        let choice=direct?{order:id,id:'direct',description:'Direct order'}:
          LandOrders.candidates(trial,v).find(x=>x.id===id)
        if(!choice&&v.support&&typeof id==='string'&&id.startsWith('campaign-')){
          const item=v.support.commands.find(c=>'campaign-'+c.id===id)
          if(item)choice={id,order:{campaign:item.id},description:item.title}
        }
        if(!choice)throw Error('Order '+(out.length+1)+' is not available. Review the latest legal choices.')
        const response=parse(trial.apply(first,stringify(choice.order)))
        if(response.illegal)throw Error('§'+response.illegal.case+' '+response.illegal.reason)
        out.push(choice)
      }
      return out
    }finally{trial.free()}
  }
  function deploy(game){
    const copy=game.fork?game.fork():game.constructor.load(game.save())
    try{
      const result=LandOrders.deploy(copy)
      return {count:result.count,save:copy.save()}
    }finally{copy.free()}
  }
  globalThis.LandBatch={validate,deploy}
})()
