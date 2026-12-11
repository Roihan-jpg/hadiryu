export function assertResourceGroup({parent,cpuMax,memoryMax,members}) {
  if(!/^\/[a-zA-Z0-9/_-]+$/.test(parent)||parent==='/')throw new Error('Invalid resource parent');
  const [quota,period]=cpuMax.trim().split(/\s+/).map(Number);
  if(!Number.isFinite(quota)||quota/period!==2||Number(memoryMax)!==3*1024**3)throw new Error('Aggregate limits are not 2 CPU / 3 GiB');
  if(!members.length||members.some(path=>!path.startsWith(parent+'/')))throw new Error('A service is outside the resource group');
}
export function assertOwned(labels,run) {
  if(labels?.['hadiryu.load.run']!==run)throw new Error('Resource is not owned by this test run');
}
export function summarize(results) {
  if(results.some(result=>result.ok&&(!Number.isFinite(result.ms)||result.ms<0)))throw new Error('Invalid successful timing');
  const times=results.filter(result=>result.ok).map(result=>result.ms).sort((a,b)=>a-b);
  const percentile=p=>times.length?times[Math.max(0,Math.ceil(times.length*p)-1)]:null;
  const failures=Object.create(null);
  for(const result of results.filter(value=>!value.ok)){
    const code=/^[A-Z][A-Z0-9_]{0,63}$/.test(result.code??'')?result.code:'UNCLASSIFIED';failures[code]=(failures[code]??0)+1;
  }
  return {attempts:results.length,success:times.length,failures,p50Ms:percentile(.5),p95Ms:percentile(.95),p99Ms:percentile(.99)};
}
