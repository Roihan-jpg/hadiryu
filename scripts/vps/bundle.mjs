import {readFile,mkdir,writeFile,copyFile,cp} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {z} from 'zod';

function run(command,args){
  const result=spawnSync(command,args,{stdio:'inherit',windowsHide:true});
  if(result.status!==0)throw new Error('VPS bundle step failed: '+command);
}
const root=resolve('.cache/vps-build');await mkdir(root,{recursive:true});
const source='services/face-inference/';
const manifest=JSON.parse(await readFile(source+'simple-model-manifest.json','utf8'));
const hash=createHash('sha256');
for(const name of ['simple-model-manifest.json','simple_pipeline.py','policy.py','identity.py','requirements.lock']){
  hash.update(await readFile(source+name));hash.update('\0');
}
const pipeline=hash.digest('hex');manifest.modelVersion+='-'+pipeline.slice(0,16);
const model=manifest.models.recognition;
const registration={id:manifest.modelVersion,recognition_name:model.name,recognition_version:model.version,
  recognition_weights_version:model.weightsVersion,recognition_weights_sha256:model.sha256,pad_name:null,pad_version:null,
  pad_weights_version:null,pad_weights_sha256:null,verification_mode:'SIMPLE_LOCAL',runtime_name:'opencv-dnn',
  runtime_version:JSON.stringify(manifest.runtimes),embedding_dimensions:128,preprocessing_version:manifest.preprocessingVersion,
  status:'EVALUATION',full_manifest:manifest,pipeline_sha256:pipeline};
await writeFile(resolve(root,'model.json'),JSON.stringify(registration));
const release=resolve('.cache','vps-releases','pilot-'+randomUUID().slice(0,8));
await mkdir(resolve(release,'models'),{recursive:true});
// This allowlist intentionally excludes every local enrollment image, key and environment file.
for(const entry of Object.values(manifest.models)){
  const item=z.strictObject({file:z.enum(['sface.onnx','yunet.onnx']),sha256:z.string().regex(/^[a-f0-9]{64}$/)}).parse({file:entry.file,sha256:entry.sha256});
  const weights=resolve('.cache/face/models',item.file);
  if(createHash('sha256').update(await readFile(weights)).digest('hex')!==item.sha256)throw new Error('Model checksum mismatch');
  await copyFile(weights,resolve(release,'models',item.file));
}
for(const name of ['compose.yaml','Caddyfile','.env.example','prepare.py','README.md'])await copyFile('deploy/vps/'+name,resolve(release,name));
await writeFile(resolve(release,'model.env'),'FACE_MODEL_VERSION='+manifest.modelVersion+'\n');
await cp('apps/web/dist/web/browser',resolve(release,'web'),{recursive:true});
run('docker',['build','--platform','linux/amd64','-f','deploy/vps/Dockerfile.api','-t','hadiryu-api:vps','.']);
let inferenceDockerfile='deploy/vps/Dockerfile.inference';
// Reuse installed, locked native packages from the existing local image when available.
const cached=spawnSync('docker',['run','--rm','--pull=never','--entrypoint','python','hadiryu-face:local','-c',
  "import hashlib,pathlib,json,importlib.metadata as m; print(json.dumps({'lock':hashlib.sha256(pathlib.Path('/app/requirements.lock').read_bytes()).hexdigest(),'versions':{n:m.version(n) for n in ('numpy','opencv-contrib-python','Pillow')}}))"],{encoding:'utf8',windowsHide:true});
if(cached.status===0){
  const metadata=z.strictObject({lock:z.string(),versions:z.record(z.string(),z.string())}).parse(JSON.parse(cached.stdout));
  const locked=createHash('sha256').update(await readFile(source+'requirements.lock')).digest('hex');
  if(metadata.lock!==locked||Object.entries(metadata.versions).some(([name,version])=>manifest.runtimes[name]!==version))throw new Error('Cached runtime does not match locked dependencies');
  const paths=['numpy','numpy.libs','numpy-2.5.3.dist-info','cv2','opencv_contrib_python.libs','opencv_contrib_python-4.13.0.92.dist-info','PIL','pillow.libs','pillow-12.3.0.dist-info'];
  const base='/usr/local/lib/python3.12/site-packages/';
  const copies=paths.map(name=>`COPY --from=runtime-cache ${base+name} ${base+name}`).join('\n');
  const original=await readFile(inferenceDockerfile,'utf8');
  inferenceDockerfile=resolve(root,'Dockerfile.inference');
  await writeFile(inferenceDockerfile,'FROM hadiryu-face:local AS runtime-cache\n'+original.replace('COPY services/face-inference/requirements.lock .','COPY services/face-inference/requirements.lock .\n'+copies));
  await copyFile('deploy/vps/Dockerfile.inference.dockerignore',inferenceDockerfile+'.dockerignore');
}
run('docker',['build','--platform','linux/amd64','-f',inferenceDockerfile,'-t','hadiryu-inference:vps','.']);
const images={};
for(const name of ['hadiryu-api:vps','hadiryu-inference:vps']){
  const result=spawnSync('docker',['image','inspect',name,'--format','{{.Id}}'],{encoding:'utf8',windowsHide:true});
  if(result.status!==0)throw new Error('Image identity unavailable');
  images[name]=result.stdout.trim();
}
await writeFile(resolve(release,'release.json'),JSON.stringify({modelVersion:manifest.modelVersion,pipelineSha256:pipeline,
  runtimes:manifest.runtimes,models:manifest.models,images},null,2));
run('docker',['save','-o',resolve(release,'images.tar'),'hadiryu-api:vps','hadiryu-inference:vps']);
const archive=release+'.tar.gz';
run('tar',['-czf',archive,'-C',release,'.']);
process.stdout.write('Paket tanpa credential: '+archive+'\n');
