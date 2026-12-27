// Only for comparing the mounted release with the original 400a5429 trace.
// The regular replay mode checks unmodified view bytes.
import assert from 'node:assert/strict'

// Compare the old view byte for byte after accounting for the single new
// counter-face field. Check the attributed counters before removing it.
export const mounts=new Set()
export function oldView(raw){
 const pieces=JSON.parse(raw).pieces
 let count=0
 for(const [key,p] of Object.entries(pieces||{})){
   if(!Object.hasOwn(p,'mount')) continue
   assert.equal(p.kind,'combat',key)
   assert.ok(['motorcycle-infantry','motorcycle-recce','camel'].includes(p.mount))
   const id=p.id||key
   if(id.startsWith('unit:')){
     if(p.mount==='camel')assert.match(id,/^unit:it:(meharisiti-camel-cavalry|[123]-sahariano-camel-bn)$/)
     else {
       assert.match(id,/(?:^unit:de:15-krad-bn|^unit:it:(?:3rd|8th|32nd)-bersaglieri-mitrg-bn|^unit:it:.*-bersaglieri-mitrg-coy)$/)
       assert.notEqual(id,'unit:it:57th-bersaglieri-mitrg-coy')
     }
   }
   mounts.add(id+' '+p.mount)
   count++
 }
 let removed=0
 let prior=raw.replace(/,"mount":"(?:motorcycle-infantry|motorcycle-recce|camel)"/g,()=>{removed++; return ''})
 assert.equal(removed,count,'changed field outside counter face')
 // The old view offered three 10 CP camel battalions as truck passengers.
 // Only undo this intentional removal for the comparison. The original
 // SHA-256 still has to match the resulting bytes for every view.
 for(const [id,p] of Object.entries(pieces||{})){
   if(!/^unit:it:[123]-sahariano-camel-bn$/.test(id)||!p.mount||!Object.hasOwn(p,'cp_spent'))continue
   assert.equal(p.mount,'camel')
   assert.ok(!Object.hasOwn(p,'carriable'))
   const offset=prior.indexOf(JSON.stringify(id)+':{',prior.indexOf('"pieces":{'))
   assert.ok(offset>=0)
   const tail=prior.slice(offset), pos=tail.search(/,"(?:cohesion|contact|cp_enemy_half|cp_spent)":/)
   assert.ok(pos>0&&pos<420)
   prior=prior.slice(0,offset+pos)+',"carriable":"infantry"'+tail.slice(pos)
 }
 return prior
}
