import {describe,it,expect} from 'vitest';
import {assertFaceDatabase,resolveFaceRuntime} from './face-runtime.js';

const local='http://127.0.0.1:54321';
const hosted='https://fixture.supabase.co';
const vps={NODE_ENV:'production',FACE_VERIFICATION_MODE:'SIMPLE_LOCAL',FACE_DEPLOYMENT:'VPS',
  CORS_ALLOWED_ORIGINS:'https://178.83.188.117',TRUST_PROXY_HOPS:'1'};

describe('explicit VPS face runtime',()=>{
  it('preserves disabled and local defaults',()=>{
    expect(resolveFaceRuntime({},hosted).enabled).toBe(false);
    expect(resolveFaceRuntime({FACE_VERIFICATION_MODE:'SIMPLE_LOCAL'},local).deployment).toBe('LOCAL');
    expect(()=>resolveFaceRuntime({FACE_VERIFICATION_MODE:'SIMPLE_LOCAL'},hosted)).toThrow();
    expect(()=>resolveFaceRuntime({FACE_VERIFICATION_MODE:'SIMPLE_LOCAL',NODE_ENV:'production'},local)).toThrow();
  });
  it('opts in to hosted simple recognition with production edge settings',()=>{
    expect(resolveFaceRuntime(vps,hosted)).toMatchObject({enabled:true,simple:true,deployment:'VPS',host:'0.0.0.0'});
    expect(()=>assertFaceDatabase(hosted)).toThrow();
    expect(()=>assertFaceDatabase(hosted,'VPS')).not.toThrow();
  });
  it('fails closed for insecure or ambiguous VPS settings',()=>{
    for(const changes of [{NODE_ENV:'development'},{FACE_VERIFICATION_MODE:''},{SESSION_COOKIE_SECURE:'false'},
      {CORS_ALLOWED_ORIGINS:'http://178.83.188.117'},{CORS_ALLOWED_ORIGINS:'*'},
      {CORS_ALLOWED_ORIGINS:'https://a.example,https://b.example'},{TRUST_PROXY_HOPS:'2'},{FACE_DEPLOYMENT:'OTHER'}]){
      expect(()=>resolveFaceRuntime({...vps,...changes},hosted)).toThrow();
    }
    for(const url of ['http://fixture.supabase.co','https://user:password@fixture.supabase.co',
      'https://fixture.supabase.co/path','https://127.0.0.1','https://fixture.supabase.co?token=x']){
      expect(()=>resolveFaceRuntime(vps,url)).toThrow();
    }
  });
});
