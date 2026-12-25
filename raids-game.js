// Desert raids (§27). The rules are in crates/cna-support; see logistics-game.js.
(() => {
  'use strict'
  const {call,check}=globalThis.SandLogistics
  globalThis.SandRaids=Object.freeze({
    options:c=>call(c,'raids.options'),
    act:(c,id)=>{call(c,'raids.act',[id])},
    validate:raids=>check('raids',raids)
  })
})()
