import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertResourceGroup, summarize, assertOwned} from './core.mjs';

test('requires an aggregate cgroup limit, not independent limits per container',()=>{
  const input={parent:'/docker/fixture',cpuMax:'200000 100000',memoryMax:'3221225472',members:['/docker/fixture/a','/docker/fixture/b']};
  assert.doesNotThrow(()=>assertResourceGroup(input));
  for(const change of [{cpuMax:'max 100000'},{memoryMax:'max'},{members:['/docker/other/a']},{members:[]}]){
    assert.throws(()=>assertResourceGroup({...input,...change}));
  }
});
test('counts failures separately and excludes fast failures from success percentiles',()=>{
  const report=summarize([{ok:true,ms:100},{ok:true,ms:200},{ok:false,ms:1,code:'INFERENCE_BUSY'},
    {ok:false,ms:2,code:'RATE_LIMITED'}]);
  assert.equal(report.success,2);assert.equal(report.failures.INFERENCE_BUSY,1);
  assert.equal(report.failures.RATE_LIMITED,1);assert.equal(report.p95Ms,200);
  assert.equal(summarize([{ok:false,ms:1,code:'INFERENCE_TIMEOUT'}]).p95Ms,null);
});
test('rejects invalid successful timings instead of reporting misleading percentiles',()=>{
  for(const ms of [NaN,Infinity,-1])assert.throws(()=>summarize([{ok:true,ms}]));
});
test('cleanup refuses another run or an unlabelled resource',()=>{
  assert.doesNotThrow(()=>assertOwned({'hadiryu.load.run':'one'},'one'));
  assert.throws(()=>assertOwned({'hadiryu.load.run':'two'},'one'));
  assert.throws(()=>assertOwned({},'one'));
});
