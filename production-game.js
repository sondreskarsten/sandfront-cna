// Replacement production (§20, §64.74) and morale training (§17.3) for the
// page and the other support modules. The rules are in pools.rs and
// training.rs of crates/cna-support/src.
(() => {
  'use strict'
  const call=(c,name,args)=>globalThis.SandLogistics.call(c,'production.'+name,args)
  const school=(c,name,args)=>globalThis.SandLogistics.call(c,'training.'+name,args)
  globalThis.SandProduction=Object.freeze({
    create:c=>globalThis.SandLogistics.make(c,'production.create'),
    begin:c=>{call(c,'begin')},
    options:c=>call(c,'options'),
    act:(c,id)=>{call(c,'act',[id])},
    finish:c=>{call(c,'finish')},
    summary:c=>call(c,'summary'),
    validate:production=>globalThis.SandLogistics.check('production',production),
    score:c=>call(c,'score'),
    arrivals:c=>{call(c,'arrivals')},
    product:id=>call({},'product',[id]),
    land:(c,hex,cargo)=>{call(c,'land',[hex,cargo])},
    maltaAA:c=>call(c,'maltaAA'),
    sendMaltaAA:(c,uid)=>call(c,'sendMaltaAA',[uid]),
    trainingOptions:c=>school(c,'options'),
    trainingAct:(c,id)=>{school(c,'act',[id])},
    trainingSummary:c=>school(c,'summary'),
    closeStage:c=>{school(c,'closeStage')},
    validateTraining:training=>training===undefined||globalThis.SandLogistics.check('training',training)
  })
})()
