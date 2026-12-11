import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderReport} from './report.mjs';

test('an incomplete run cannot produce a capacity recommendation',()=>{
  const text=renderReport({complete:false,cleanup:true,failure:{code:'Fixture startup failed'}});
  assert.match(text,/Belum dapat menyimpulkan kapasitas/);
  assert.doesNotMatch(text,/KVM-3 layak/);
});
test('security-only and preparation-only runs cannot produce a capacity recommendation',()=>{
  for(const mode of ['securityOnly','preparationOnly']){
    const text=renderReport({complete:true,[mode]:true,cleanup:true});
    assert.match(text,/Belum dapat menyimpulkan kapasitas/);
    assert.doesNotMatch(text,/KVM-3 layak/);
  }
});
test('report includes failures and never copies extra sensitive fields',()=>{
  const text=renderReport({complete:true,isolationVerified:true,cleanup:true,noOom:true,modelVersion:'fixture',
    phases:[{kind:'same-IP-burst',repeat:1,concurrency:5,attempts:5,success:1,failures:{INFERENCE_BUSY:4},p95Ms:200}],
    security:[{name:'parallel-one-record',passed:true}],metrics:{rpc:[]},samples:[],finalResources:{peakMemoryBytes:512*1024**2},
    secretKey:'private-credential',frame:{data:'private-image'},embedding:['private-vector']});
  assert.match(text,/INFERENCE_BUSY/);assert.match(text,/1\/5/);assert.match(text,/perbaikan aplikasi/i);
  for(const value of ['private-credential','private-image','private-vector'])assert.ok(!text.includes(value));
});
