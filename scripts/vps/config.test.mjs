import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,copyFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';

async function removeTemp(directory){
  const target=resolve(directory);
  if(!target.startsWith(resolve(tmpdir())+'\\')&&!target.startsWith(resolve(tmpdir())+'/'))throw new Error('Unexpected temp path');
  await rm(target,{recursive:true,force:true});
}

test('only the edge publishes ports, secrets stay out of inference and certificate volumes persist',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'hadiryu-vps-config-'));
  try{
    await copyFile('deploy/vps/compose.yaml',join(directory,'compose.yaml'));
    await copyFile('deploy/vps/.env.example',join(directory,'.env'));
    await writeFile(join(directory,'model.env'),'FACE_MODEL_VERSION=fixture\n');
    const config=JSON.parse(execFileSync('docker',['compose','--env-file',join(directory,'.env'),'-f',join(directory,'compose.yaml'),'config','--format','json'],{encoding:'utf8',stdio:['ignore','pipe','pipe'],windowsHide:true}));
    assert.equal(config.services.api.network_mode,'service:inference');
    for(const name of ['api','inference'])assert.ok(!config.services[name].ports?.length);
    assert.deepEqual(config.services.gateway.ports.map(port=>Number(port.published)).sort((a,b)=>a-b),[80,443]);
    assert.deepEqual(Object.keys(config.services.inference.environment),['FACE_PIPELINE_MODE']);
    assert.equal(config.services.api.environment.FACE_DEPLOYMENT,'VPS');
    assert.equal(config.services.api.environment.NODE_ENV,'production');
    assert.deepEqual(config.services.inference.tmpfs,['/tmp:rw,noexec,nosuid,size=32m']);
    assert.deepEqual(config.services.api.tmpfs,['/tmp:rw,noexec,nosuid,size=64m']);
    assert.ok(!('SUPABASE_SECRET_KEY' in config.services.gateway.environment));
    assert.equal(config.volumes.caddy_data.external,true);
    assert.equal(config.volumes.caddy_data.name,'hadiryu_caddy_data');
    assert.ok(['api','inference','gateway'].reduce((total,name)=>total+Number(config.services[name].mem_limit),0)<1.5*1024**3);
  }finally{
    // Native cleanup stays within the uniquely created OS temp directory.
    await removeTemp(directory);
  }
});

test('release image contexts allow no runtime credentials or enrollment data',async()=>{
  for(const name of ['api','inference']){
    const dockerfile=await readFile('deploy/vps/Dockerfile.'+name,'utf8');
    const ignore=await readFile('deploy/vps/Dockerfile.'+name+'.dockerignore','utf8');
    assert.ok(ignore.startsWith('**\n'));
    assert.doesNotMatch(ignore,/!.*(?:\.env|\.key|\.pem|portraits|template\.key)/);
    assert.doesNotMatch(dockerfile,/COPY \. \.|SUPABASE_SECRET|FACE_TEMPLATE_KEY/);
  }
});
