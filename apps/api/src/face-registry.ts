import {z} from 'zod';
import type {SupabaseClient} from '@supabase/supabase-js';

const digest=z.string().regex(/^[a-f0-9]{64}$/);
const label=z.string().min(1).max(1000);
const ModelSchema=z.strictObject({
  id:label,pipeline_sha256:digest,recognition_name:z.literal('SFace'),recognition_version:z.literal('2021dec'),
  recognition_weights_version:label,recognition_weights_sha256:digest,pad_name:z.null(),pad_version:z.null(),
  pad_weights_version:z.null(),pad_weights_sha256:z.null(),verification_mode:z.literal('SIMPLE_LOCAL'),
  runtime_name:z.literal('opencv-dnn'),runtime_version:label,embedding_dimensions:z.literal(128),
  preprocessing_version:label,status:z.literal('EVALUATION'),full_manifest:z.record(z.string(),z.unknown()),
});
const StoredModelSchema=ModelSchema.omit({full_manifest:true});

export async function ensureVpsFaceState(client:SupabaseClient,input:unknown,expectedVersion:string,keyId:string):Promise<void>{
  const model=ModelSchema.parse(input);
  if(model.id!==expectedVersion)throw new Error('FACE_MODEL_ARTIFACT_MISMATCH');
  // Read metadata only: existing encrypted templates are never moved, deleted or re-keyed at startup.
  const keys=await client.from('biometric_templates').select('id').in('status',['ACTIVE','DISABLED']).neq('key_id',keyId).limit(1);
  if(keys.error)throw new Error('FACE_SCHEMA_NOT_READY');
  if(keys.data.length)throw new Error('FACE_TEMPLATE_KEY_MISMATCH: restore the existing encryption key before deployment');
  for(const table of ['face_enrollment_portraits','face_enrollment_sessions','face_attendance_sessions']){
    const schema=await client.from(table).select(table==='face_enrollment_portraits'?'template_id':'id').limit(0);
    if(schema.error)throw new Error('FACE_SCHEMA_NOT_READY');
  }
  const lookup=()=>client.from('face_model_versions').select(Object.keys(StoredModelSchema.shape).join(',')).eq('id',model.id).maybeSingle();
  let stored=await lookup();
  if(stored.error)throw new Error('FACE_SCHEMA_NOT_READY');
  if(!stored.data){
    const inserted=await client.from('face_model_versions').insert(model);
    if(inserted.error&&inserted.error.code!=='23505')throw new Error('FACE_MODEL_REGISTRATION_FAILED');
    stored=await lookup();
  }
  const parsed=StoredModelSchema.safeParse(stored.data);
  if(stored.error||!parsed.success||Object.entries(parsed.data).some(([key,value])=>model[key as keyof typeof model]!==value))
    throw new Error('FACE_MODEL_REGISTRY_MISMATCH');
}
