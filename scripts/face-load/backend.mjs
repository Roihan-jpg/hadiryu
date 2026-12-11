import express from 'express';
import {request as httpRequest} from 'node:http';
import {createServer} from 'node:http';
import {readFile,unlink} from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {FaceTemplateCipher} from '../../apps/api/dist/face-template.js';
import {PrivateFaceInferenceClient} from '../../apps/api/dist/face-inference-client.js';
import {SupabaseSimpleFaceService} from '../../apps/api/dist/simple-face.js';
import {SupabaseAuthService,hashPassword} from '../../apps/api/dist/supabase-auth.js';
import {faceSessionHash} from '../../apps/api/dist/supabase-face-enrollment.js';
import {SupabaseAttendanceRepository} from '../../apps/api/dist/supabase-attendance.js';
import {createAttendanceService,jakartaDateTime} from '../../apps/api/dist/attendance.js';
import {createApp} from '../../apps/api/dist/app.js';
import {z} from 'zod';
import {FaceEnrollmentFrameSchema} from '@absensi/contracts';
import {Buffer} from 'node:buffer';
import {performance} from 'node:perf_hooks';
import {setTimeout as pause} from 'node:timers/promises';

let configuration;
for(let attempt=0;attempt<300;attempt++){
  try{configuration=JSON.parse(await readFile('/run/load/config.json','utf8'));break;}catch{await pause(200);}
}
if(!configuration)throw new Error('Isolated configuration not supplied');
await unlink('/run/load/config.json');
const config=z.strictObject({secretKey:z.string(),templateKey:z.string(),model:z.record(z.string(),z.unknown())}).parse(configuration);
const dbConfig={url:'http://127.0.0.1:8000',publishableKey:config.secretKey,secretKey:config.secretKey};
const client=createClient(dbConfig.url,config.secretKey,{auth:{persistSession:false,autoRefreshToken:false}});
const key=Buffer.from(config.templateKey,'base64');
const cipher=new FaceTemplateCipher('load-test',key);
const inference=new PrivateFaceInferenceClient('https://127.0.0.1:9443',{
  ca:await readFile('/private/ca.pem'),cert:await readFile('/private/client.pem'),key:await readFile('/private/client.key'),
},config.model.id);
const metrics={model:[],rpc:[]};
const originalSimple=inference.simple.bind(inference);
inference.simple=async(input,signal)=>{
  const start=performance.now();
  try{const result=await originalSimple(input,signal);metrics.model.push({ok:true,ms:result.durationMs,transportMs:performance.now()-start});return result;}
  catch(error){metrics.model.push({ok:false,ms:performance.now()-start,code:error.code??'INFERENCE_UNAVAILABLE'});throw error;}
};
const service=new SupabaseSimpleFaceService(dbConfig,config.model.id,inference,cipher);
const rpc=service.rpc.bind(service);
service.rpc=async(name,args)=>{
  const start=performance.now();
  try{const result=await rpc(name,args);metrics.rpc.push({name,ok:true,ms:performance.now()-start});return result;}
  catch(error){metrics.rpc.push({name,ok:false,ms:performance.now()-start,code:error.code??'FACE_STORAGE_FAILED'});throw error;}
};
createApp({authService:new SupabaseAuthService(dbConfig),simpleFaceService:service,
  attendanceService:createAttendanceService(new SupabaseAttendanceRepository(dbConfig)),secureCookies:false}).listen(3000,'127.0.0.1');

function proxy(port,path,req,res){
  const forwarded=httpRequest({hostname:'127.0.0.1',port,path,method:req.method,headers:req.headers},upstream=>{
    res.writeHead(upstream.statusCode,upstream.headers);upstream.pipe(res);
  });
  forwarded.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end();});
  res.on('close',()=>{if(!res.writableFinished)forwarded.destroy();});req.pipe(forwarded);
}
const gateway=express();
gateway.use('/rest/v1',(req,res)=>proxy(3001,req.originalUrl.slice('/rest/v1'.length)||'/',req,res));
gateway.use('/api',(req,res)=>proxy(3000,req.originalUrl,req,res));
gateway.use(express.static('/workspace/apps/web/dist/web/browser'));
gateway.use((_req,res)=>res.sendFile('/workspace/apps/web/dist/web/browser/index.html'));
gateway.listen(8000,'0.0.0.0');

let vector=null;
async function insert(table,values){const result=await client.from(table).insert(values);if(result.error)throw new Error('Fixture insert failed: '+table);}
const frameSchema=FaceEnrollmentFrameSchema;
const control=express();control.use(express.json({limit:'400kb'}));
control.get('/ready',async(_req,res)=>{try{await inference.ready();const query=await client.from('profiles').select('id').limit(1);res.status(query.error?503:200).json({ready:!query.error});}catch{res.status(503).json({ready:false});}});
control.get('/metrics',(_req,res)=>res.json(metrics));
control.post('/fixtures',async(req,res)=>{
  try{
    const input=z.strictObject({frame:frameSchema.optional(),count:z.number().int().min(1).max(60)}).parse(req.body);
    if(!vector){
      if(!input.frame)throw new Error('Source frame required');
      const result=await inference.simple({sessionId:randomUUID(),modelVersion:config.model.id,operation:'ENROLLMENT',frames:[input.frame,input.frame,input.frame]},AbortSignal.timeout(30000));
      vector=result.embedding;await insert('face_model_versions',config.model);
    }
    const passwordHash=await hashPassword('Load1234'),users=[],profiles=[],accounts=[],sessions=[],templates=[];
    for(let index=0;index<input.count;index++){
      const id=randomUUID(),token=randomBytes(32).toString('base64url'),template=randomUUID();users.push({id,token});
      profiles.push({id,nip:'load-'+id,full_name:'Synthetic Load Fixture',role:'USER',is_active:true,must_change_password:false});
      accounts.push({profile_id:id,password_hash:passwordHash});
      sessions.push({profile_id:id,token_hash:faceSessionHash(token),expires_at:new Date(Date.now()+3600000).toISOString()});
      templates.push({id:template,user_id:id,model_version:config.model.id,status:'ACTIVE',...cipher.encrypt({userId:id,templateId:template,modelVersion:config.model.id},vector)});
    }
    await insert('profiles',profiles);await insert('app_accounts',accounts);await insert('app_sessions',sessions);await insert('biometric_templates',templates);
    res.json({users});
  }catch(error){res.status(500).json({error:error instanceof z.ZodError?'INVALID_FIXTURE':error.message});}
});
control.post('/warm',async(req,res)=>{
  try{const frame=frameSchema.parse(req.body);const result=await inference.simple({sessionId:randomUUID(),modelVersion:config.model.id,operation:'VERIFICATION',frames:[frame]},AbortSignal.timeout(30000));result.embedding.fill(0);res.json({ok:true,ms:result.durationMs});}
  catch(error){res.status(422).json({ok:false,code:error.code??'INFERENCE_UNAVAILABLE'});}
});
control.get('/date',(_req,res)=>res.json(jakartaDateTime(new Date())));
createServer(control).listen(8001,'127.0.0.1');
process.once('SIGTERM',()=>{vector?.fill(0);key.fill(0);process.exit(0);});
