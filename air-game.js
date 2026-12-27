// Air operations (§§33–46) for the page and the other support modules.
// The rules are in crates/cna-support/src/air.
(() => {
  'use strict'
  const call=(c,name,args,after)=>globalThis.SandLogistics.call(c,'air.'+name,args,after)
  globalThis.SandAir={
    create:c=>globalThis.SandLogistics.make(c,'air.create'),
    begin:c=>{call(c,'begin')},
    deliver:c=>{call(c,'deliver')},
    options:c=>call(c,'options'),
    act:(c,id)=>{call(c,'act',[id])},
    finish:c=>{call(c,'finish')},
    summary:c=>call(c,'summary'),
    validate:air=>globalThis.SandLogistics.check('air',air),
    builders:c=>call(c,'builders'),
    completeWorks:(c,before,pins=[],finish=false)=>{call(c,'completeWorks',[pins,finish],before)},
    emergency:(c,before)=>{call(c,'emergency',[],before)},
    ready:(c,squadron)=>call(c,'ready',[squadron.id]),
    // The same for each squadron of the acting side, in order.
    readiness:c=>call(c,'readiness'),
    targets:(c,side,kind)=>call(c,'targets',[side,kind]),
    raidTargets:(c,side,hex,sas)=>call(c,'raidTargets',[side,hex,!!sas]),
    raidDamage:(c,side,hex,kind,model,pct)=>call(c,'raidDamage',[side,hex,kind,model,pct]),
    artillery:(c,side,hex,kind,points,shift)=>call(c,'artillery',[side,hex,kind,points,shift]),
    convoyPlanes:c=>call(c,'convoyPlanes'),
    flyConvoy:(c,id,count,losses,recon,mission)=>{call(c,'flyConvoy',[id,count,losses,!!recon,mission])},
    flak:(c,aa,count,fighters,night)=>call(c,'flak',[aa,count,!!fighters,!!night])
  }
})()
