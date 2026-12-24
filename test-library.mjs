import test from 'node:test';
import assert from 'node:assert/strict';
import './sim-data.js';
import './sim-library.js';

const {search,read}=globalThis.SimLibrary;
const all=search('',Infinity);

test('all source files indexed with distinct keys and valid links',()=>{
  const keys=new Set(all.map(r=>r.key));
  assert.equal(keys.size,all.length);
  const counts={},files=new Set();
  let references=0;
  for (const {key,kind} of all) {
    counts[kind]=(counts[kind]||0)+1;
    const x=read(key);
    assert.equal(x.key,key);
    files.add(x.file);
    for (const k of x.links) assert.ok(keys.has(k),key+' links '+k);
    for (const c of [...x.flags,...x.corrections]) assert.ok(keys.has(c.key));
    if (kind==='rule') for (const id of x.record.refs||[]) {
      references++;
      assert.ok(x.links.includes('rule:'+id)||x.links.includes('chart:'+id),id);
    }
  }
  assert.equal(files.size,20);
  assert.equal(references,1763);
  assert.deepEqual(counts,{
    rule:1730,chart:77,setup:5,scenario:9,sheet:87,unit:1034,type:124,
    aircraft:78,weapon:81,place:31,schedule:286,amendment:158,flag:98,source:20
  });
});

test('base records, corrections, sequence and annotated gaps remain distinct',()=>{
  assert.equal(read('8.17').record.params.printed_limit,.5);
  assert.equal(read('8.17').corrections[0].params.max_voluntary_cp_factor,1.5);
  assert.equal(read('4.44').corrections.length,2);
  assert.equal(read('15.56').kind,'amendment');
  assert.equal(read('3.61').kind,'amendment');
  assert.ok(read('5.2').record.game_turn.length);
  assert.ok(read('5.2').links.includes('rule:7.0'));
  assert.equal(read('8.37').kind,'chart');
  assert.ok(read('chart:15.79').flags.find(f=>f.id==='F22'));
  assert.ok(read('20.67').flags.find(f=>f.id==='F99'));
  assert.ok(read('32.59').links.includes('chart:58.5'));
  assert.ok(read('60.22').links.includes('scenario:1.1'));
  assert.ok(read('unit:1.1').links.includes('sheet:1'));
  assert.ok(read('unit:1.1').links.some(k=>k.startsWith('weapon:')));
  assert.equal(read('missing'),null);
});

test('exact keys and text searches work without a browser',()=>{
  assert.equal(search('15.79',1)[0].key,'chart:15.79');
  assert.equal(search('§8.17')[0].key,'rule:8.17');
  assert.equal(search('chart:8.37').length,1);
  assert.equal(search('1st armored division',1)[0].kind,'sheet');
  assert.equal(search('15',1)[0].key,'rule:15.0');
  assert.equal(search('Graziani',2).length,2);
  assert.equal(search('not-a-possible-result',0).length,0);
});
