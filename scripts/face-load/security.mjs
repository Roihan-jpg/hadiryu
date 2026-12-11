import {pause} from './environment.mjs';

export async function securityScenarios(env,users,frame,call,notify,results=[]){
  const location={latitude:0,longitude:0,accuracyMeters:10};
  const check=(name,passed)=>{results.push({name,passed});notify((passed?'PASS':'FAIL')+' — '+name);};
  const issue=async user=>{
    const result=await call('/api/attendance/face/sessions',user,{action:'CHECK_IN'});
    if(!result.ok)throw new Error('Security fixture session failed: '+result.code);return result.data.sessionId;
  };
  const submit=(user,id)=>call('/api/attendance/face/submit',user,{sessionId:id,frame,location});
  const count=user=>Number(env.sql(`select count(*) from public.attendance_records where teacher_id='${user.id}'`));
  // Each actor exists only in the isolated database; no attendance timestamp is rewritten.
  const id=await issue(users[0]);
  const before=env.control('/metrics').model.length;
  const parallel=await Promise.all([submit(users[0],id),submit(users[0],id)]);
  const after=env.control('/metrics').model.length;
  check('parallel-single-session-one-inference-one-record',parallel.some(value=>value.ok)&&count(users[0])===1&&after-before===1
    &&parallel.every(value=>value.ok||value.code==='SESSION_USED'));
  const replay=await submit(users[0],id);
  check('successful-session-replay-is-idempotent',replay.ok&&count(users[0])===1&&env.control('/metrics').model.length===after);
  const owned=await issue(users[1]);
  const wrongOwner=await submit(users[2],owned);check('different-owner-rejected',wrongOwner.code==='SESSION_NOT_FOUND'&&count(users[2])===0);
  env.sql(`update public.face_attendance_sessions set created_at=now()-interval '120 seconds',expires_at=now()-interval '30 seconds' where id='${owned}'`);
  const expired=await submit(users[1],owned);check('expired-session-no-record',expired.code==='SESSION_EXPIRED'&&count(users[1])===0);
  const auditId=await issue(users[3]);
  env.sql(`create function private.load_fail_audit() returns trigger language plpgsql as $$ begin
    if new.actor_id='${users[3].id}' and new.action='FACE_ATTENDANCE_SUCCEEDED' then raise exception 'LOAD_AUDIT_UNAVAILABLE'; end if; return new; end $$;
    create trigger load_fail_audit before insert on public.audit_logs for each row execute function private.load_fail_audit();`);
  try{
    const failed=await submit(users[3],auditId);
    check('audit-error-rolls-back-attendance-and-session-success',failed.code==='FACE_STORAGE_FAILED'&&count(users[3])===0
      &&env.sql(`select state from public.face_attendance_sessions where id='${auditId}'`)==='FAILED');
  }finally{env.sql('drop trigger load_fail_audit on public.audit_logs;drop function private.load_fail_audit();');}
  const lostId=await issue(users[4]);
  const lost=await call('/api/attendance/face/submit',users[4],{sessionId:lostId,frame,location},{discardBody:true});
  const restored=await submit(users[4],lostId);
  check('response-body-discarded-then-replayed-without-duplicate',lost.ok&&restored.ok&&count(users[4])===1
    &&env.sql(`select id from public.attendance_records where teacher_id='${users[4].id}'`)===restored.data?.id);
  const outsideId=await issue(users[5]);
  const outside=await call('/api/attendance/face/submit',users[5],{sessionId:outsideId,frame,location:{...location,latitude:1}});
  check('synthetic-outside-geofence-no-record',outside.code==='OUTSIDE_GEOFENCE'&&count(users[5])===0);

  // Use a real next-minute fixture boundary, never a changed clock or fabricated checkout.
  const boundary=JSON.parse(env.sql(`select json_build_object('time',to_char(clock_timestamp() at time zone 'Asia/Jakarta'+interval '1 minute','HH24:MI'),
    'epoch',extract(epoch from date_trunc('minute',clock_timestamp())+interval '1 minute')*1000);`));
  if(boundary.time==='00:00')throw new Error('Cannot run checkout fixture across midnight');
  env.sql(`update public.schedule_rules set check_in_close='${boundary.time}',checkout_open='${boundary.time}'`);
  const checkoutUser=users[6],checkinId=await issue(checkoutUser),checkin=await submit(checkoutUser,checkinId);
  check('checkout-fixture-checkin-uses-real-server-time',checkin.ok);
  if(checkin.ok){
    notify('Menunggu batas checkout fixture berdasarkan waktu server sebenarnya.');
    while(Date.now()<boundary.epoch+150){if(env.cancelled)throw new Error('CANCELLED');await pause(Math.min(1000,boundary.epoch-Date.now()+150));}
    const checkoutSession=await call('/api/attendance/face/sessions',checkoutUser,{action:'CHECKOUT'});
    const checkout=checkoutSession.ok?await submit(checkoutUser,checkoutSession.data.sessionId):checkoutSession;
    check('checkout-commits-once',checkout.ok&&checkout.data?.status==='COMPLETED'&&count(checkoutUser)===1);
    if(checkout.ok){const repeated=await submit(checkoutUser,checkoutSession.data.sessionId);check('checkout-replay-is-idempotent',repeated.ok&&repeated.data.id===checkout.data.id&&count(checkoutUser)===1);}
  }
  return results;
}
