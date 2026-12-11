import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
export async function registration(){
  const source='services/face-inference/',manifest=JSON.parse(await readFile(source+'simple-model-manifest.json','utf8'));
  const hash=createHash('sha256');
  for(const file of ['simple-model-manifest.json','simple_pipeline.py','policy.py','identity.py','requirements.lock']){
    hash.update(await readFile(source+file));hash.update('\0');
  }
  const sha256=hash.digest('hex');manifest.modelVersion+='-'+sha256.slice(0,16);
  const model=manifest.models.recognition;
  return {id:manifest.modelVersion,recognition_name:model.name,recognition_version:model.version,
    recognition_weights_version:model.weightsVersion,recognition_weights_sha256:model.sha256,pad_name:null,pad_version:null,
    pad_weights_version:null,pad_weights_sha256:null,verification_mode:'SIMPLE_LOCAL',runtime_name:'opencv-dnn',
    runtime_version:JSON.stringify(manifest.runtimes),embedding_dimensions:128,preprocessing_version:manifest.preprocessingVersion,
    status:'EVALUATION',full_manifest:manifest,pipeline_sha256:sha256};
}
