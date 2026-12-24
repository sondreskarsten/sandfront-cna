// Build the standalone game using only the Node standard library.
import './build-data.mjs'
import { readFile, writeFile } from 'node:fs/promises'
const load = async path => readFile(new URL(path, import.meta.url), 'utf8')
const data = async (path, type) => 'data:'+type+';base64,'+(await readFile(new URL(path, import.meta.url))).toString('base64')
let css=await load('style.css')+'\n'+await load('theatre.css')
const panorama=await data('gazala.png','image/png')
css=css.replaceAll('gazala.png',panorama)
for (const [,path] of css.matchAll(/url\('(fonts\/[\w.-]+\.woff2)'\)/g)) {
  css=css.replace(path,await data(path,'font/woff2'))
}
let html=(await load('classic.html')).replaceAll('favicon.svg',await data('favicon.svg','image/svg+xml'))
html=html.replace('<link rel="stylesheet" href="theatre.css">','').replace('<link rel="stylesheet" href="style.css">',()=>'<style>\n'+css+'\n</style>')
for(const [tag,path] of html.matchAll(/<script src="([\w.-]+\.js)"><\/script>/g)){
  const code=await load(path)
  if(/<\/script/i.test(code))throw Error('Inline script closing tag in '+path)
  html=html.replace(tag,()=>'<script>\n'+code+'\n</script>')
}
const licenses=await Promise.all(['oswald','ibm-plex-sans-condensed'].map(f=>load('fonts/'+f+'-LICENSE.txt')))
html=html.replace('</body>',()=>'<template id="font-licenses"><pre>'+licenses.join('\n\n').replaceAll('&','&amp;').replaceAll('<','&lt;')+'</pre></template>\n</body>')
const fontCss=(await load('style.css')).split('*{box-sizing')[0]
await writeFile(new URL('fonts.css',import.meta.url),fontCss)
let main=await load('index.html')
main=main.replace('favicon.svg',await data('favicon.svg','image/svg+xml'))
for(const [tag,path] of main.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)){
  let style=await load(path)
  for(const [,font] of style.matchAll(/url\('(fonts\/[\w.-]+\.woff2)'\)/g)) {
    style=style.replace(font,await data(font,'font/woff2'))
  }
  style=style.replaceAll('gazala.png',panorama).replaceAll('favicon.svg',await data('favicon.svg','image/svg+xml'))
  main=main.replace(tag,()=>'<style>\n'+style+'\n</style>')
}
for(const [tag,module,path] of main.matchAll(/<script( type="module")? src="([^"]+)"><\/script>/g)){
  let code=await load(path)
  code=code.replace(/<\/script/ig,'<\\/script')
  main=main.replace(tag,()=>'<script'+(module||'')+'>\n'+code+'\n</script>')
}
const wasm=(await readFile(new URL('land/src/pkg/cna_web_bg.wasm',import.meta.url))).toString('base64')
const extra=await Promise.all(['land/LICENSE','land/LICENSE-DATA','land/THIRD-PARTY.txt'].map(load))
const credits='<template id="engine-credits"><pre>'+[...licenses,...extra].join('\n\n').replaceAll('&','&amp;').replaceAll('<','&lt;')+'</pre></template>'
main=main.replace('</body>',()=>'<script>window.landWasm="'+wasm+'"<\/script>'+credits+'</body>')
// A single file with isolated documents for the simulation and Classic clients.
// The parser runs only the selected app. Avoid nesting live markup or scripts.
const escaped=x=>JSON.stringify(x).replaceAll('<','\\u003c')
const release='<!doctype html><meta charset="utf-8"><script>document.write(location.hash==="#classic"?'+escaped(html)+':'+escaped(main)+')<\/script>'
await writeFile(new URL('Sandfront.html',import.meta.url),release,'utf8')
console.log('Built Sandfront.html')
