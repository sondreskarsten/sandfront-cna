import {build} from 'esbuild'
import {readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {dirname,join} from 'node:path'
import assert from 'node:assert/strict'
const dir=dirname(fileURLToPath(import.meta.url)),root=dirname(dir)
const load=path=>readFile(join(dir,path),'utf8')
const source=await load('../Sandfront.html')
const start=source.lastIndexOf(':"\\u003c!doctype'),end=source.lastIndexOf(')</script>')
assert.ok(start>0&&end>start,'Build the standard Sandfront first')
const page=JSON.parse(source.slice(start+1,end))
const result=await build({absWorkingDir:dir,entryPoints:['layer.js'],bundle:true,write:false,target:'es2022',minify:true,
  format:'iife',legalComments:'inline'})
const js=result.outputFiles[0].text.replace(/<\/script/ig,'<\\/script')
const atlasCSS=await load('atlas.css')+'\n'+await load('hex-panel.css')
const css=await load('layer.css')+'\n'+atlasCSS+'\n'+await load('world.css')+'\n'+await load('service.css')
const license=await load('node_modules/three/LICENSE')
const add='<style id="sf3-styles">'+css+'</style><script id="sf3-layer">'+js+'</script><template id="sf3-license"><pre>'+license+'</pre></template>'
const pos=page.lastIndexOf('</body>')
assert.ok(pos>0)
// Observe the same local presentation the UI receives. The client stays
// playable even if the visualization is absent. Never read the game save.
const originalView='async view(){return JSON.parse(this.game.view())}'
// The field report omits coastal ships. Project the current Axis roster and
// port conditions here, never orders, saves or the opposing commander's plans.
const observingView=`async view(){const v=JSON.parse(this.game.view());
globalThis.sandfrontUnitView?.(v,()=>this.game.situation(),()=>{
 const c=v.to_act==='axis'&&v.combined&&!v.over&&this.game.state?.convoys;
 if(!c)return null;
 return {ships:c.ships.map(({id,hex,kind,cp,amount,to,remaining,travelled})=>({id,hex,kind,cp,amount,to,remaining,travelled})),
 ports:c.ports.map(({name,hex,hexes,owner,max,damage,blocked,mines,tons,used})=>({name,hex,hexes,owner,max,damage,blocked,mines,tons,used}))}
});return v}`
function observe(source){
  assert.equal(source.split(originalView).length,2,'Changed LocalEngine view, check the visual binding')
  // The base list contains counters only. Squadrons and coastal vessels
  // may be present even when this list has no entries.
  return source.replace(originalView,observingView).replace('>Nothing here.</p>','>No counters here.</p>')
}
const enhanced=observe(page.slice(0,pos)+add+page.slice(pos))
assert.equal(enhanced.replace(add,'').replace(observingView,originalView).replace('>No counters here.</p>','>Nothing here.</p>'),page)
const release=source.slice(0,start+1)+JSON.stringify(enhanced).replaceAll('<','\\u003c')+source.slice(end)
await writeFile(join(root,'Sandfront-3D.html'),release)
// The server uses the original CSP. Keep the enhancement external there.
const base=await load('../index.html')
const land=observe(await load('../land/dist/land.js')).replaceAll('cna_web_bg.wasm','../land/dist/cna_web_bg.wasm')
await writeFile(join(dir,'land-client.js'),land)
const client=base.replace('src="land/dist/land.js"','src="theatre3d/land-client.js"').replace('</head>','<link rel="stylesheet" href="theatre3d/layer.css"><link rel="stylesheet" href="theatre3d/atlas.css"><link rel="stylesheet" href="theatre3d/hex-panel.css"><link rel="stylesheet" href="theatre3d/world.css"><link rel="stylesheet" href="theatre3d/service.css"></head>')
  .replace('</body>','<script src="theatre3d/view.js"></script></body>')
assert.ok(client.includes('theatre3d/view.js'))
await writeFile(join(dir,'view.js'),'/*! '+license+' */\n'+result.outputFiles[0].text)
await writeFile(join(dir,'index.html'),client)
const original=await load('../server.mjs')
const server=original.replace('const staticFiles = new Set([',"const staticFiles = new Set(['theatre3d/land-client.js','theatre3d/index.html','theatre3d/layer.css','theatre3d/atlas.css','theatre3d/hex-panel.css','theatre3d/world.css','theatre3d/service.css','theatre3d/view.js',")
 .replace("path === '/' ? 'index.html'","path === '/' ? 'theatre3d/index.html'")
 .replace('Try node server.mjs ','Try node server-3d.mjs ')
assert.ok(server.includes("path === '/' ? 'theatre3d/index.html'"))
await writeFile(join(root,'server-3d.mjs'),server)
console.log('Built offline and served 3D view, linked local unit presentation and inspector.')
const atlas=await build({absWorkingDir:dir,entryPoints:['standalone.js'],bundle:true,write:false,target:'es2022',minify:true,format:'iife'})
let fonts=(await load('../fonts.css')).split(':root')[0]
for(const [url,name] of fonts.matchAll(/url\('fonts\/([^']+)'\)/g)){
  fonts=fonts.replace(url,"url(data:font/woff2;base64,"+(await readFile(join(root,'fonts',name))).toString('base64')+")")
}
await writeFile(join(root,'Sandfront-Atlas.html'),`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sandfront · Field atlas</title><style>body{margin:0}${fonts}${atlasCSS}</style><main></main><script>${atlas.outputFiles[0].text}</script></html>`)
console.log('Built standalone atlas.')
