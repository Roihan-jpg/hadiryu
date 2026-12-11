import {parseArgs} from 'node:util';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {setInterval,clearInterval} from 'node:timers';
import {resolve} from 'node:path';
import {z} from 'zod';
import {IsolatedEnvironment,pause} from './environment.mjs';
import {registration} from './model.mjs';
import {loadAuthorizedPortrait} from './source.mjs';
import {summarize} from './core.mjs';
import {renderReport} from './report.mjs';
import {securityScenarios} from './security.mjs';
import {SimpleFaceSessionSchema,SimpleFaceAttendanceResultSchema} from '@absensi/contracts';

const {values}=parseArgs({options:{nip:{type:'string'},'prepare-only':{type:'boolean'},'security-only':{type:'boolean'},'reuse-test-image':{type:'boolean'}}});
let nip=values.nip;
if(!nip){const {createInterface}=await import('node:readline/promises');const prompt=createInterface({input:process.stdin,output:process.stdout});try{nip=await prompt.question('Username/NIP akun yang diizinkan (tanpa password): ');}finally{prompt.close();}}
z.string().trim().min(1).max(64).parse(nip);
const env=new IsolatedEnvironment(),samples=[];
const report={schemaVersion:1,startedAt:new Date().toISOString(),environment:'local-conservative-not-a-VPS-benchmark',
  limits:{cpu:2,memoryGiB:3},source:'one-authorized-enrollment-photo-reused-not-camera-or-identity-accuracy',
  phases:[],security:[],samples,complete:false,cleanup:false};
let photo=null,frame=null,timer=null,sampling=null,cancelled=false,origin=null;
const expectedRecords=new Map();
const fixtureTokens=[];
process.once('SIGINT',()=>{cancelled=true;env.cancelled=true;});process.once('SIGTERM',()=>{cancelled=true;env.cancelled=true;});
const notify=message=>process.stdout.write(message+'\n');
async function sample(){try{const value=await env.sampleAsync();samples.push({at:new Date().toISOString(),...value});}catch{report.telemetryFailed=true;}}
async function waitReady(){for(let i=0;i<120;i++){if(cancelled)throw new Error('CANCELLED');try{if(env.control('/ready').ready)return;}catch{ /* Startup can precede the private control listener. */ }await pause(1000);}throw new Error('Isolated API/inference not ready');}
async function settleRateLimit(){notify('Menunggu jendela rate limit existing selesai.');for(let i=0;i<61;i++){if(cancelled)throw new Error('CANCELLED');await pause(1000);}}
async function call(path,user,body,options={}){
  if(cancelled)throw new Error('CANCELLED');
  const started=performance.now();
  try{
    const response=await fetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'XMLHttpRequest',Cookie:'absensi_session='+user.token},
      body:JSON.stringify(body),signal:AbortSignal.timeout(35000)});
    if(options.discardBody){await response.body?.cancel();return {ok:response.ok,ms:performance.now()-started,status:response.status,code:null};}
    const data=await response.json();
    return {ok:response.ok,ms:performance.now()-started,status:response.status,code:data.error?.code??null,data};
  }catch{return {ok:false,ms:performance.now()-started,status:0,code:'TRANSPORT_TIMEOUT'};}
}
function metadata(result){return {ok:result.ok,ms:result.ms,status:result.status,code:result.code};}
async function attendance(user,action='CHECK_IN'){
  expectedRecords.set(user.id,0);
  const started=performance.now(),session=await call('/api/attendance/face/sessions',user,{action});
  if(!session.ok)return {...metadata(session),stage:'session'};
  const parsed=SimpleFaceSessionSchema.safeParse(session.data);if(!parsed.success)throw new Error('Invalid session response');
  const result=await call('/api/attendance/face/submit',user,{sessionId:parsed.data.sessionId,frame,location:{latitude:0,longitude:0,accuracyMeters:10}});
  if(result.ok&&!SimpleFaceAttendanceResultSchema.safeParse(result.data).success){result.ok=false;result.code='INVALID_ATTENDANCE_RESPONSE';}
  expectedRecords.set(user.id,result.ok?1:0);
  return {...metadata(result),ms:performance.now()-started,stage:'submission'};
}
function schedule(boundary='23:59'){
  env.sql(`insert into public.schedule_rules(schedule_type,check_in_open,work_start,check_in_close,checkout_open,work_end,checkout_close,target_minutes,effective_from)
    values('WEEKDAY','00:00','00:00','${boundary}','${boundary}','23:59','23:59',1,(clock_timestamp() at time zone 'Asia/Jakarta')::date)
    on conflict(id) do nothing;`);
}
try{
  if(!values['reuse-test-image'])execFileSync('docker',['build','-f','scripts/face-load/Dockerfile','-t','hadiryu-face-load:local','.'],{stdio:'inherit',windowsHide:true});
  notify('Memverifikasi batas sumber daya bersama…');await env.open();report.aggregateAllocationProbeBytes=env.allocationProbeBytes;
  notify('Menyiapkan salinan schema tanpa data pengguna…');await env.prepareDatabase();report.schemaSha256=env.schemaSha256;
  const model=await registration();report.modelVersion=model.id;
  env.startInference();env.startBackend(model);await waitReady();
  env.verify([env.database,env.rest,env.inference,env.api]);report.isolationVerified=true;
  report.databaseGuards=JSON.parse(env.sql(`select json_build_object('rls',bool_and(relrowsecurity),'browserTemplateRead',has_table_privilege('authenticated','public.biometric_templates','SELECT'),
    'browserPortraitRead',has_table_privilege('authenticated','public.face_enrollment_portraits','SELECT')) from pg_class where oid in('public.biometric_templates'::regclass,'public.face_enrollment_portraits'::regclass,'public.face_attendance_sessions'::regclass,'public.attendance_records'::regclass);`));
  if(!report.databaseGuards.rls||report.databaseGuards.browserTemplateRead||report.databaseGuards.browserPortraitRead)throw new Error('Isolated database security differs from expected guards');
  origin=env.origin();
  const index=await fetch(origin+'/');if(!index.ok||!(await index.text()).includes('<app-root'))throw new Error('Frontend fixture not available');
  report.frontendServed=true;
  env.phase='reading-approved-photo';
  photo=await loadAuthorizedPortrait(nip);frame={mimeType:photo.mimeType,data:photo.bytes.toString('base64')};photo.bytes.fill(0);photo=null;
  env.phase='creating-fixtures';
  let users=z.object({users:z.array(z.object({id:z.uuid(),token:z.string().min(16)}))}).parse(env.control('/fixtures',{frame,count:values['prepare-only']?1:60})).users;
  fixtureTokens.push(...users.map(user=>user.token));
  notify('Model nyata siap, foto hanya di memori, akun beban terisolasi dibuat.');
  timer=setInterval(()=>{if(!sampling)sampling=sample().finally(()=>{sampling=null;});},1000);await sample();
  if(values['prepare-only']){report.preparationOnly=true;}
  else{
    // Synthetic fixture geofence/calendar. Server clocks and account guards remain unchanged.
    env.sql(`insert into public.geofence_rules(latitude,longitude,radius_meters,max_accuracy_meters,effective_from) values(0,0,1000,20,(clock_timestamp() at time zone 'Asia/Jakarta')::date);
      insert into public.calendar_exceptions(work_date,exception_type,name,schedule_type) values((clock_timestamp() at time zone 'Asia/Jakarta')::date,'WORKING_DAY','Declared load fixture','WEEKDAY');`);
    schedule();
    await settleRateLimit();
    const securityUsers=z.object({users:z.array(z.object({id:z.uuid(),token:z.string()}))}).parse(env.control('/fixtures',{count:8})).users;
    fixtureTokens.push(...securityUsers.map(user=>user.token));
    await securityScenarios(env,securityUsers,frame,call,notify,report.security);
    env.sql("update public.schedule_rules set check_in_close='23:59',checkout_open='23:59'");
    if(!values['security-only']){
    await settleRateLimit();
    const warm=[];for(let i=0;i<20;i++)warm.push(env.control('/warm',frame));report.warmModel=summarize(warm);
    const sequential=[];
    for(let i=0;i<20;i++){
      if(i===10)await settleRateLimit();sequential.push(await attendance(users[i]));
      notify('Baseline berurutan '+(i+1)+'/20 selesai.');
    }
    report.phases.push({kind:'sequential',concurrency:1,...summarize(sequential),requests:sequential});
    for(let repeat=1;repeat<=3;repeat++){
      users=z.object({users:z.array(z.object({id:z.uuid(),token:z.string()}))}).parse(env.control('/fixtures',{count:60})).users;
      fixtureTokens.push(...users.map(user=>user.token));
      let offset=0;
      for(const concurrency of [5,10,20]){
        await settleRateLimit();const results=await Promise.all(users.slice(offset,offset+concurrency).map(user=>attendance(user)));offset+=concurrency;
        report.phases.push({kind:'same-IP-burst',repeat,concurrency,...summarize(results),requests:results});
        notify(`Burst ${concurrency} pengguna, putaran ${repeat}: ${results.filter(r=>r.ok).length}/${concurrency} berhasil.`);
      }
    }
    }else{report.securityOnly=true;}
    report.integrity={unexpectedRecords:0};
    for(const [id,expected] of expectedRecords){const actual=Number(env.sql(`select count(*) from public.attendance_records where teacher_id='${id}'`));if(actual!==expected)report.integrity.unexpectedRecords++;}
    report.securityComplete=true;
    report.complete=!report.securityOnly;
  }
  report.metrics=env.control('/metrics');
  report.records=JSON.parse(env.sql(`select json_build_object('records',count(*),'duplicateTeacherDates',(select count(*) from (select teacher_id,work_date from public.attendance_records group by teacher_id,work_date having count(*)>1) d)) from public.attendance_records;`));
  const logs=env.names.map(name=>{const captured=spawnSync('docker',['logs',name],{encoding:'utf8',windowsHide:true});if(captured.status!==0)throw new Error('Privacy log capture failed');return {service:name.slice(env.name('').length),text:captured.stdout+captured.stderr};});
  const credentials=[{kind:'service-role-token',value:env.secretToken()},{kind:'database-password',value:env.password},
    {kind:'template-key',value:env.key.toString('base64')},...fixtureTokens.map(value=>({kind:'fixture-session-token',value}))];
  const credentialMatches=credentials.flatMap(({kind,value})=>logs.filter(log=>log.text.includes(value)).map(log=>({kind,service:log.service})));
  report.privacy={rawPhotoDetected:logs.some(log=>log.text.includes(frame.data)),credentialDetected:credentialMatches.length>0,credentialMatches};
  if(report.privacy.rawPhotoDetected||report.privacy.credentialDetected)process.exitCode=2;
  report.passed=report.complete&&!report.telemetryFailed&&report.phases.every(phase=>phase.success===phase.attempts)
    &&report.security.every(test=>test.passed)&&report.records.duplicateTeacherDates===0&&report.integrity?.unexpectedRecords===0
    &&!report.privacy.rawPhotoDetected&&!report.privacy.credentialDetected;
  if(!report.passed&&!report.preparationOnly&&!report.securityOnly)process.exitCode=2;
  if(report.securityOnly&&report.security.some(test=>!test.passed))process.exitCode=2;
}catch(error){
  const diagnostic=env.phase==='restoring-schema-only'?error.diagnostic?.split('\n').find(line=>/^ERROR:/.test(line))?.slice(0,200):undefined;
  report.failure={phase:env.phase??'preflight',code:error.message,...(diagnostic?{schemaDiagnostic:diagnostic}:{})};
  notify('Uji dihentikan: '+error.message+(diagnostic?' — '+diagnostic:''));process.exitCode=1;
}
finally{
  clearInterval(timer);if(sampling)await sampling;
  if(env.parent){try{report.finalResources=env.sample();}catch{report.telemetryFailed=true;}}
  try{env.close();report.cleanup=true;}catch{report.cleanup=false;process.exitCode=1;}
  env.key.fill(0);photo?.bytes.fill(0);frame=null;
  report.noOom=!!report.finalResources&&!/oom(?:_kill|_group_kill)? [1-9]/.test(report.finalResources.memoryEvents);
  report.passed=report.passed&&report.noOom&&report.cleanup&&!report.telemetryFailed;
  if((!report.noOom||report.telemetryFailed)&&!process.exitCode)process.exitCode=2;
  report.finishedAt=new Date().toISOString();
  const directory=resolve('.cache','face-load',env.run);await mkdir(directory,{recursive:true});
  await writeFile(resolve(directory,'report.json'),JSON.stringify(report,null,2));
  await writeFile(resolve(directory,'report.md'),renderReport(report));notify('Laporan metadata: '+resolve(directory,'report.json'));
}
