import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import test from 'node:test'

const root=process.env.SANDFRONT_RULES_135
export function compare(area,expected){
  test('R fb6ee28 | '+area+' controls',{skip:!root},()=>{
    const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim()
    assert.equal(git('rev-parse','HEAD'),'fb6ee2800846183cc8c0ea66e2fec4f9807ddc3c')
    assert.equal(git('status','--porcelain','--','R','NAMESPACE','data','inst/variants'),'')
    const file=fileURLToPath(new URL('./oracle.R',import.meta.url))
    const output=execFileSync(process.env.RSCRIPT||'Rscript',['--vanilla',file,root],{encoding:'utf8'})
    assert.deepEqual(JSON.parse(output)[area],expected)
  })
  return expected
}
