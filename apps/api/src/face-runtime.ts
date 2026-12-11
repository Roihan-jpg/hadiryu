import {z} from 'zod';

export type FaceDeployment='LOCAL'|'VPS';
const DeploymentSchema=z.enum(['LOCAL','VPS']);

function publicHttps(value:string):URL {
  const url=new URL(z.url().parse(value));
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash
    ||['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw new Error('VPS requires a public HTTPS origin');
  return url;
}

export function assertFaceDatabase(value:string,deployment:FaceDeployment='LOCAL'):void {
  const mode=DeploymentSchema.parse(deployment);
  if(mode==='LOCAL'){
    if(!['localhost','127.0.0.1'].includes(new URL(value).hostname))throw new Error('Face enrollment requires local Supabase');
  }else{
    const url=publicHttps(value);
    if(!/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname)||url.port)throw new Error('VPS requires the configured hosted Supabase project URL');
  }
}

export function resolveFaceRuntime(env:Record<string,string|undefined>,databaseUrl:string){
  const deployment=DeploymentSchema.parse(env['FACE_DEPLOYMENT']??'LOCAL');
  const simple=env['FACE_VERIFICATION_MODE']==='SIMPLE_LOCAL';
  const enabled=simple||env['FACE_ENROLLMENT_LOCAL']==='true';
  if(deployment==='VPS'){
    if(!simple||env['NODE_ENV']!=='production'||(env['SESSION_COOKIE_SECURE']!==undefined&&env['SESSION_COOKIE_SECURE']!=='true')
      ||env['TRUST_PROXY_HOPS']!=='1')throw new Error('VPS requires production simple face, secure cookies and one trusted proxy');
    const origin=publicHttps(env['CORS_ALLOWED_ORIGINS']??'');
    if(origin.origin!==env['CORS_ALLOWED_ORIGINS'])throw new Error('VPS requires one exact public origin');
  }else if(enabled&&env['NODE_ENV']==='production')throw new Error('Local face enrollment is not a production mode');
  if(enabled)assertFaceDatabase(databaseUrl,deployment);
  return {enabled,simple,deployment,host:enabled&&deployment==='LOCAL'?'127.0.0.1':'0.0.0.0'};
}
