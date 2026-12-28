// Re-run the historical comparisons against ONE explicitly named later R tree.
// Neither the frozen test files nor their ordinary execution path are modified.
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../../',import.meta.url))
const audit=fileURLToPath(new URL('./',import.meta.url))
const pins=['3a7317f801a2e5466500f9679fcfa5083a1d14fc','f12ea7437c367747acb0814c368a6b9841635979']
const current=pins.find(pin=>pin.slice(0,7)===process.argv[2])
assert.ok(current,'Specify 3a7317f or f12ea74')
const parity='de6548af9c1bcf41949cb8fa3475272d0b9eb062'
const round20='15c342cad04e06f800bce5d1847d7692d3af5384'
assert.ok(process.env.SANDFRONT_RULES,'Set SANDFRONT_RULES to the selected checkout')
const rules=resolve(process.env.SANDFRONT_RULES)
function verify(){
  const git=(...args)=>execFileSync('git',['-C',rules,...args],{encoding:'utf8'}).trim()
  assert.equal(git('rev-parse','HEAD'),current)
  assert.equal(git('status','--porcelain'),'','Use a clean checkout')
}
verify()
const files=readdirSync(join(root,'tests')).filter(f=>/^rules-parity.*\.mjs$/.test(f))
assert.deepEqual(files.sort(), [
  ...'ammo calendar construction convoy crusader dumps fleet guidance ports production-labels rail-water sea stages water'
    .split(' ').map(key=>'rules-parity-'+key+'.mjs'), 'rules-parity.mjs'
].sort())
const guidance='rules-parity-guidance.mjs'
assert.ok(files.includes(guidance))
files.push('rules-round20.mjs','recovery-round20.mjs')
console.log('Separate comparison at R '+current+' · 16 R suites and one guidance control')
const dir=mkdtempSync(join(audit,'probe-'))
try {
  const jobs=files.map(file=>{
    const raw=readFileSync(join(root,'tests',file),'utf8')
    const original=execFileSync('git',['show','HEAD:tests/'+file],{cwd:root,encoding:'utf8'})
    assert.equal(raw.replaceAll('\r\n','\n'),original.replaceAll('\r\n','\n'),file+' differs from HEAD')
    let copy=raw
    if(file!==guidance){
      const pin=file.endsWith('round20.mjs')?round20:parity
      const lines=raw.split('\n').filter(line=>line.includes(pin))
      assert.equal(lines.length,1,file)
      assert.ok(lines[0].trim().startsWith("assert.equal(git(") && lines[0].includes("'rev-parse','HEAD'"),file)
      // Require exact equality in the independent copy too. Historical inputs,
      // expected values, live data clean checks and test bodies are retained.
      copy=raw.replace(pin,current).replace(/^(if \(rules\) test\('[^']*R )15c342c/gm,(_,prefix)=>prefix+current.slice(0,7))
    }
    // The disposable sibling lives two levels deeper than tests/.
    copy=copy.replace(/^(import (?:.* from )?'|.*?new URL\(')\.\.\//gm,'$1../../../')
      .replace(/^(import .* from ')\.\/video-tools\.mjs'/gm,"$1../../../tests/video-tools.mjs'")
    const path=join(dir,file)
    writeFileSync(path,copy,{flag:'wx'})
    return path
  })
  const run=spawnSync(process.execPath,['--test','--test-concurrency=2','--test-reporter=spec',...jobs],
    {cwd:root,stdio:'inherit',env:{...process.env,SANDFRONT_RULES:rules}})
  if(run.error)throw run.error
  verify()
  process.exitCode=run.status??1
} finally {
  rmSync(dir,{recursive:true,force:true})
}
