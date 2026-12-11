import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {FaceTemplateCipher} from '../../apps/api/dist/face-template.js';

// This read-only utility never loads hosted credentials or exports other accounts.
export async function loadAuthorizedPortrait(nip) {
  z.string().trim().min(1).max(64).parse(nip);
  const status=JSON.parse(execFileSync(process.execPath,['node_modules/supabase/dist/supabase.js','status','-o','json'],
    {encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}));
  if(!['127.0.0.1','localhost'].includes(new URL(status.API_URL).hostname))throw new Error('Source must be local');
  const client=createClient(status.API_URL,status.SECRET_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  const owner=await client.from('profiles').select('id').eq('nip',nip.trim().toLowerCase()).eq('role','USER').eq('is_active',true).single();
  if(owner.error||!owner.data)throw new Error('Approved source account was not found or is inactive');
  const template=await client.from('biometric_templates').select('id,model_version').eq('user_id',owner.data.id).eq('status','ACTIVE').single();
  if(template.error||!template.data)throw new Error('Approved source account has no active enrollment');
  const photo=await client.from('face_enrollment_portraits').select('ciphertext,nonce,auth_tag,key_id,encryption_version,mime_type')
    .eq('template_id',template.data.id).eq('user_id',owner.data.id).single();
  if(photo.error||!photo.data)throw new Error('Approved enrollment has no reference photo');
  const row=z.strictObject({ciphertext:z.string(),nonce:z.string(),auth_tag:z.string(),key_id:z.string(),encryption_version:z.string(),
    mime_type:z.enum(['image/jpeg','image/png'])}).parse(photo.data);
  const key=await readFile('.cache/face/template.key');
  try{
    const cipher=new FaceTemplateCipher('local-'+createHash('sha256').update(key).digest('hex').slice(0,24),key);
    return {mimeType:row.mime_type,bytes:cipher.decryptPortrait({userId:owner.data.id,templateId:template.data.id,modelVersion:template.data.model_version},row.mime_type,row)};
  }finally{key.fill(0);}
}
