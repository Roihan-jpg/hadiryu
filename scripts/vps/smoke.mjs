import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

function docker(args){return execFileSync('docker',args,{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:180_000});}
const name='hadiryu-vps-smoke-'+randomUUID();
const volume=name+'-secrets';
const model=JSON.parse(readFileSync('.cache/vps-build/model.json','utf8'));
try{
  docker(['volume','create',volume]);
  process.stdout.write(docker(['run','--rm','--entrypoint','python','hadiryu-inference:vps','-c',
    "import cv2,platform,importlib.metadata as m,importlib.util as u,json; assert u.find_spec('mediapipe') is None and u.find_spec('onnxruntime') is None; print(json.dumps({'python':platform.python_version(),'opencv':cv2.__version__,'numpy':m.version('numpy'),'Pillow':m.version('Pillow')}))"]));
  docker(['run','--rm','--user','0','--mount',`type=volume,source=${volume},target=/output`,'hadiryu-inference:vps','python','prepare.py']);
  docker(['run','--rm','--user','0','--mount',`type=bind,source=${resolve('deploy/vps')},target=/tests,readonly`,'-w','/tests','hadiryu-inference:vps','python','-B','-m','unittest','-v','test_prepare']);
  docker(['run','-d','--name',name,'--read-only','--cap-drop','ALL','--security-opt','no-new-privileges:true','--pids-limit','64',
    '--memory','768m','--cpus','0.8','--tmpfs','/tmp:rw,noexec,nosuid,size=32m','-e','FACE_PIPELINE_MODE=SIMPLE_LOCAL',
    '--mount',`type=volume,source=${volume},target=/certs,volume-subpath=server,readonly`,
    '--mount',`type=bind,source=${resolve('.cache/face/models')},target=/models,readonly`,'hadiryu-inference:vps']);
  const probe=`
    import assert from 'node:assert/strict';
    import {readFile} from 'node:fs/promises';
    import {request} from 'node:https';
    import {setTimeout as pause} from 'node:timers/promises';
    import {PrivateFaceInferenceClient} from './apps/api/dist/face-inference-client.js';
    import {createApp} from './apps/api/dist/app.js';
    const tls={ca:await readFile('/certs/ca.pem'),cert:await readFile('/certs/client.pem'),key:await readFile('/certs/client.key')};
    const client=new PrivateFaceInferenceClient('https://127.0.0.1:9443',tls,${JSON.stringify(model.id)});
    let ready=false;const deadline=Date.now()+75_000;
    while(Date.now()<deadline){try{await client.ready();ready=true;break;}catch{await pause(500);}}
    assert.ok(ready,'model readiness');
    await assert.rejects(new PrivateFaceInferenceClient('https://127.0.0.1:9443',tls,'other-model').ready(),error=>error.code==='MODEL_VERSION_MISMATCH');
    await assert.rejects(new Promise((resolve,reject)=>{const req=request('https://127.0.0.1:9443/ready',{ca:tls.ca},resolve);req.on('error',reject);req.setTimeout(5000,()=>req.destroy(new Error('timeout')));req.end();}));
    await assert.rejects(client.simple({sessionId:'00000000-0000-4000-8000-000000000001',operation:'VERIFICATION',modelVersion:${JSON.stringify(model.id)},frames:[{mimeType:'image/jpeg',data:'dGVzdA=='}]},AbortSignal.timeout(12000)),error=>error.code==='INVALID_IMAGE');
    assert.ok((await readFile('report-template.xlsx')).length>1000);
    const server=createApp({readiness:()=>client.ready()}).listen(0,'127.0.0.1');
    await new Promise(resolve=>server.once('listening',resolve));
    assert.equal((await fetch('http://127.0.0.1:'+server.address().port+'/health')).status,200);
    await new Promise(resolve=>server.close(resolve));
    console.log('PASS: pinned model warm-up, private API client, no-cert denial, wrong-version denial, corrupt-image denial, packaged API health and Excel template');
  `;
  process.stdout.write(docker(['run','--rm','--network','container:'+name,'--mount',`type=volume,source=${volume},target=/certs,volume-subpath=private,readonly`,
    '--entrypoint','node','hadiryu-api:vps','--input-type=module','-e',probe]));
  process.stdout.write(docker(['stats',name,'--no-stream','--format','{{json .}}']));
  process.stdout.write(docker(['inspect',name,'--format','OOM={{.State.OOMKilled}} ports={{json .HostConfig.PortBindings}}']));
}finally{
  try{docker(['rm','-f',name]);}catch{/* A failed startup may not create the container. */}
  docker(['volume','rm',volume]);
}
