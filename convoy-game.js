// Convoys, ports and coastal shipping (§§30, 55, 56) for the page and the
// other support modules. The rules are in crates/cna-support/src/sea.rs.
(() => {
  'use strict'
  const call=(c,name,args)=>globalThis.SandLogistics.call(c,'convoys.'+name,args)
  globalThis.SandConvoys=Object.freeze({
    create:c=>globalThis.SandLogistics.make(c,'convoys.create'),
    begin:c=>{call(c,'begin')},
    finish:c=>{call(c,'finish')},
    closeStage:c=>{call(c,'closeStage')},
    options:c=>call(c,'options'),
    act:(c,id)=>{call(c,'act',[id])},
    summary:c=>call(c,'summary'),
    validate:convoys=>globalThis.SandLogistics.check('convoys',convoys),
    ports:c=>call(c,'ports'),
    damage:(c,hex,levels,kind)=>call(c,'damage',[hex,levels,kind]),
    lanes:(c,turn)=>call(c,'lanes',[turn]),
    airDistance:(base,lane)=>call({},'airDistance',[base,lane])??Infinity,
    laneReach:(c,turn)=>call(c,'laneReach',[turn]),
    builders:c=>call(c,'builders'),
    forecast:(c,turn)=>call(c,'forecast',[turn]),
    distance:(a,b)=>call({},'distance',[a,b])
  })
})()
