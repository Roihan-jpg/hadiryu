import {randomBytes,createHmac,createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {ResourceGroup,docker} from './resources.mjs';
import {Buffer} from 'node:buffer';
import {setTimeout as pause} from 'node:timers/promises';

export {pause};
export class IsolatedEnvironment extends ResourceGroup {
  database=null;api=null;inference=null;rest=null;
  password=randomBytes(24).toString('hex');jwtSecret=randomBytes(32).toString('hex');key=randomBytes(32);
  secretToken(){
    if(this.jwt)return this.jwt;
    const part=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
    const payload=part({alg:'HS256',typ:'JWT'})+'.'+part({role:'service_role',iss:'isolated-face-load',exp:Math.floor(Date.now()/1000)+86400});
    this.jwt=payload+'.'+createHmac('sha256',this.jwtSecret).update(payload).digest('base64url');return this.jwt;
  }
  sql(statement){
    if(!this.database)throw new Error('Isolated database not initialized');
    return docker(['exec','-i',this.database,'psql','-U','supabase_admin','-d','face_load','-v','ON_ERROR_STOP=1','-At'],statement);
  }
  async prepareDatabase(){
    this.phase='starting-postgres';
    const image=JSON.parse(docker(['inspect','supabase_db_absensi-guru']))[0].Config.Image;
    if(!image.startsWith('public.ecr.aws/supabase/postgres:17.'))throw new Error('Unexpected database source image');
    this.database=this.start('db',image,['--cgroupns','host','--network','container:'+this.parent,
      // Bootstrap psql must not log the image's password-changing DDL. Runtime PostgREST uses a separate environment.
      '--env','PGOPTIONS=-c log_statement=none',
      '--env','POSTGRES_PASSWORD='+this.password,'--env','POSTGRES_DB=postgres','--volume','/var/lib/postgresql/data']);
    let ready=false;
    for(let attempt=0;attempt<90;attempt++){
      if(this.cancelled)throw new Error('CANCELLED');
      try{docker(['exec',this.database,'pg_isready','-h','127.0.0.1','-U','postgres']);ready=true;break;}catch{await pause(1000);}
    }
    if(!ready)throw new Error('Isolated PostgreSQL startup failed');
    this.phase='creating-isolated-database';
    const roles=JSON.parse(docker(['exec','supabase_db_absensi-guru','psql','-U','postgres','-d','postgres','-At','-c',
      "select json_agg(json_build_object('name',rolname,'bypass',rolbypassrls)) from pg_roles where rolname !~ '^pg_' "]));
    const quote=value=>"'"+value.replaceAll("'","''")+"'";
    const identifiers=value=>'"'+value.replaceAll('"','""')+'"';
    const roleSql=roles.map(role=>`do $$ begin if not exists(select 1 from pg_roles where rolname=${quote(role.name)}) then create role ${identifiers(role.name)} nologin ${role.bypass?'bypassrls':'nobypassrls'}; end if; end $$;`).join('\n');
    docker(['exec','-i',this.database,'psql','-U','supabase_admin','-d','postgres','-v','ON_ERROR_STOP=1'],roleSql);
    docker(['exec',this.database,'psql','-U','supabase_admin','-d','postgres','-v','ON_ERROR_STOP=1','-c','create database face_load template template0']);
    this.phase='reading-schema-only';
    const schema=docker(['exec','supabase_db_absensi-guru','pg_dump','-U','postgres','-d','postgres','--schema-only','--no-owner','--no-comments','--no-publications','--no-subscriptions']);
    this.schemaSha256=createHash('sha256').update(schema).digest('hex');
    this.phase='restoring-schema-only';this.sql(schema);
    const restImage=JSON.parse(docker(['inspect','supabase_rest_absensi-guru']))[0].Config.Image;
    if(!restImage.startsWith('public.ecr.aws/supabase/postgrest:'))throw new Error('Unexpected PostgREST image');
    this.rest=this.start('rest',restImage,['--network','container:'+this.parent,'--cgroupns','host',
      '--env',`PGRST_DB_URI=postgres://postgres:${this.password}@127.0.0.1:5432/face_load`,
      '--env','PGRST_DB_SCHEMAS=public','--env','PGRST_DB_ANON_ROLE=anon',
      '--env','PGRST_SERVER_PORT=3001','--env','PGRST_JWT_SECRET='+this.jwtSecret,'--env','PGRST_DB_POOL=10']);
    this.verify([this.database,this.rest]);
    this.phase='database-ready';
  }
  startInference(){
    this.phase='starting-inference';
    const root=resolve('.cache','face');
    this.inference=this.start('inference','hadiryu-face:local',['--network','container:'+this.parent,'--cgroupns','host',
      '--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--pids-limit','64',
      '--tmpfs','/tmp:rw,noexec,nosuid,size=32m','--env','FACE_PIPELINE_MODE=SIMPLE_LOCAL',
      '--mount',`type=bind,source=${resolve(root,'models')},target=/models,readonly`,
      '--mount',`type=bind,source=${resolve(root,'server')},target=/certs,readonly`,
      '--mount',`type=bind,source=${resolve('services/face-inference')},target=/app,readonly`]);
    this.verify([this.database,this.rest,this.inference]);
  }
  startBackend(model){
    this.phase='starting-backend';
    this.api=this.start('api','hadiryu-face-load:local',['--network','container:'+this.parent,'--cgroupns','host',
      '--read-only','--tmpfs','/run/load:rw,noexec,nosuid,size=4m',
      '--mount',`type=bind,source=${resolve('.cache/face/private')},target=/private,readonly`,
      '--mount',`type=bind,source=${resolve('scripts/face-load')},target=/workspace/scripts/face-load,readonly`]);
    docker(['exec','-i',this.api,'node','-e',"const fs=require('fs');let b='';process.stdin.on('data',v=>b+=v);process.stdin.on('end',()=>fs.writeFileSync('/run/load/config.json',b,{mode:0o600}))"],
      JSON.stringify({secretKey:this.secretToken(),templateKey:this.key.toString('base64'),model}));
    this.verify([this.database,this.rest,this.inference,this.api]);
  }
  control(path,body){
    const input=JSON.stringify({path,body});
    try{return JSON.parse(docker(['exec','-i',this.parent,'python','-c',
      "import json,sys,urllib.request,urllib.error; v=json.load(sys.stdin); data=json.dumps(v['body']).encode() if v.get('body') is not None else None; r=urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:8001'+v['path'],data=data,headers={'Content-Type':'application/json'}),timeout=35); print(r.read().decode())"],input));}
    catch(error){
      if(/timed out|TimeoutError/.test(error.diagnostic??''))throw new Error('TEST_CONTROL_TIMEOUT',{cause:error});
      const status=error.diagnostic?.match(/HTTP Error (\d{3}):/)?.[1];
      if(status)throw new Error('TEST_CONTROL_HTTP_'+status,{cause:error});
      throw error;
    }
  }
  origin(){
    const bindings=this.inspect(this.parent).NetworkSettings.Ports['8000/tcp'];
    if(bindings?.length!==1||bindings[0].HostIp!=='127.0.0.1'||!/^\d+$/.test(bindings[0].HostPort))throw new Error('Test API is not loopback-only');
    return 'http://127.0.0.1:'+bindings[0].HostPort;
  }
}
