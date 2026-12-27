// Field engineering (§24). The rules are in crates/cna-support; see logistics-game.js.
(() => {
  'use strict'
  const {call,check}=globalThis.SandLogistics
  const run=(c,name,...args)=>call(c,'works.'+name,args)
  globalThis.SandWorks=Object.freeze({
    options:c=>run(c,'options'),
    act:(c,id)=>{run(c,'act',id)},
    stops:c=>run(c,'stops'),
    summary:c=>run(c,'summary'),
    build:(c,order)=>{run(c,'build',order)},
    validate:works=>check('works',works),
    complete:(c,before,pins=[],finish=false)=>{run(c,'complete',pins,finish)},
    markers:c=>run(c,'markers'),
    busy:c=>run(c,'busy'),
    aims:(c,side)=>run(c,'aims',side)
  })
})()
