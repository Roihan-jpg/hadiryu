import {describe,it,expect,vi} from 'vitest';
import {createClient} from '@supabase/supabase-js';
import request from 'supertest';
import {ensureVpsFaceState} from './face-registry.js';
import {createApp} from './app.js';

const model={id:'fixture',pipeline_sha256:'a'.repeat(64),recognition_name:'SFace',recognition_version:'2021dec',
  recognition_weights_version:'2021dec-fp32',recognition_weights_sha256:'b'.repeat(64),pad_name:null,pad_version:null,
  pad_weights_version:null,pad_weights_sha256:null,verification_mode:'SIMPLE_LOCAL',runtime_name:'opencv-dnn',runtime_version:'{}',
  embedding_dimensions:128,preprocessing_version:'fixture',status:'EVALUATION',full_manifest:{}};
function fixture(state:{mismatch?:boolean;existing?:boolean;changed?:boolean;wrongWeights?:boolean;unavailable?:boolean}={}){
  const writes:unknown[]=[];
  const client=createClient('https://fixture.supabase.co','fixture-backend-key',{global:{fetch:vi.fn(async(input,init)=>{
    const path=String(input),method=init?.method??'GET';
    if(state.unavailable)return new Response('{}',{status:400});
    if(method==='POST'){writes.push(JSON.parse(String(init?.body)));return new Response(null,{status:201});}
    const body=path.includes('biometric_templates')?(state.mismatch?[{id:'old-template'}]:[]):path.includes('face_model_versions')
      ?(state.existing||writes.length?[Object.fromEntries(Object.entries({...model,pipeline_sha256:state.changed?'c'.repeat(64):model.pipeline_sha256,recognition_weights_sha256:state.wrongWeights?'d'.repeat(64):model.recognition_weights_sha256}).filter(([key])=>key!=='full_manifest'))]:[]):[];
    return Response.json(body);
  })}});
  return {client,writes};
}
describe('VPS model registry and key preflight',()=>{
  it('inserts a new model once and never overwrites an existing registry',async()=>{
    for(const existing of [true,false]){const test=fixture({existing});await ensureVpsFaceState(test.client,model,'fixture','key');
      expect(test.writes).toHaveLength(existing?0:1);}
  });
  it('refuses unreadable templates, registry drift and schema/backend failure',async()=>{
    for(const {state,code} of [
      {state:{mismatch:true},code:'FACE_TEMPLATE_KEY_MISMATCH'},
      {state:{existing:true,changed:true},code:'FACE_MODEL_REGISTRY_MISMATCH'},
      {state:{existing:true,wrongWeights:true},code:'FACE_MODEL_REGISTRY_MISMATCH'},
      {state:{unavailable:true},code:'FACE_SCHEMA_NOT_READY'},
    ]){
      const test=fixture(state);await expect(ensureVpsFaceState(test.client,model,'fixture','key')).rejects.toThrow(code);
      expect(test.writes).toHaveLength(0);
    }
  });
  it('rejects a model artifact with another identity before database access',async()=>{
    const test=fixture();await expect(ensureVpsFaceState(test.client,model,'other','key')).rejects.toThrow();
    expect(test.writes).toHaveLength(0);
  });
  it('health reflects readiness without leaking an internal error',async()=>{
    const app=createApp({readiness:async()=>{throw new Error('private-credential');}});
    const response=await request(app).get('/health');
    expect(response.status).toBe(503);expect(response.text).not.toContain('private-credential');
    expect((await request(createApp({readiness:async()=>{}})).get('/health')).status).toBe(200);
  });
});
