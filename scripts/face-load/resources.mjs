import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {assertOwned,assertResourceGroup} from './core.mjs';

export function docker(args,input) {
  try{return execFileSync('docker',args,{encoding:'utf8',input,windowsHide:true,maxBuffer:64*1024**2,stdio:['pipe','pipe','pipe']}).trim();}
  catch(error){const failure=new Error('Docker operation failed: '+args[0]);Object.defineProperty(failure,'diagnostic',{value:error.stderr?.toString()??''});throw failure;}
}
export class ResourceGroup {
  run=randomUUID();names=[];parent=null;path=null;
  name(suffix){return 'hadiryu-load-'+this.run.slice(0,8)+'-'+suffix;}
  inspect(name){return JSON.parse(docker(['inspect',name]))[0];}
  start(suffix,image,args=[],command=[]) {
    const name=this.name(suffix);this.names.push(name);
    docker(['run','-d','--name',name,'--label','hadiryu.load.run='+this.run,
      ...(this.path?['--cgroup-parent',this.path]:[]),...args,image,...command]);
    assertOwned(this.inspect(name).Config.Labels,this.run);return name;
  }
  async open(){
    const info=JSON.parse(docker(['info','--format','{{json .}}']));
    if(info.CgroupDriver!=='cgroupfs'||info.CgroupVersion!=='2')throw new Error('This runner requires Docker cgroupfs v2');
    this.parent=this.start('group','hadiryu-face:local',['--cpus','2','--memory','3g','--memory-swap','3g','--cgroupns','host','--network','bridge','--publish','127.0.0.1::8000','--read-only'],
      ['python','-c','import time; time.sleep(86400)']);
    this.path=this.readPath(this.parent);
    const child=this.start('probe','hadiryu-face:local',['--cgroupns','host','--network','container:'+this.parent,'--read-only'],['python','-c','import time; time.sleep(86400)']);
    this.verify([child]);
    const before=this.sample();
    docker(['exec',child,'python','-c','b=bytearray(64*1024*1024); b[-1]=1']);
    const after=this.sample();
    if(after.peakMemoryBytes-before.peakMemoryBytes<32*1024**2)throw new Error('Child allocation is not reflected in aggregate memory');
    this.allocationProbeBytes=after.peakMemoryBytes-before.peakMemoryBytes;
    return after;
  }
  readPath(name){return docker(['exec',name,'cat','/proc/self/cgroup']).split('\n').find(line=>line.startsWith('0::')).slice(3);}
  readFile(file){return docker(['exec',this.parent,'cat','/sys/fs/cgroup'+this.path+'/'+file]);}
  verify(names){
    const members=names.map(name=>{
      const item=this.inspect(name);assertOwned(item.Config.Labels,this.run);
      if(item.HostConfig.CgroupParent!==this.path||!item.State.Running)throw new Error('Service not running in the resource group');
      const path=this.path+'/'+item.Id;
      return path;
    });
    assertResourceGroup({parent:this.path,cpuMax:this.readFile('cpu.max'),memoryMax:this.readFile('memory.max'),members});
  }
  sample(){return {memoryBytes:Number(this.readFile('memory.current')),peakMemoryBytes:Number(this.readFile('memory.peak')),
    cpu:this.readFile('cpu.stat'),memoryEvents:this.readFile('memory.events')};}
  async sampleAsync(){
    const script="import json,pathlib; p=pathlib.Path('/sys/fs/cgroup')/"+JSON.stringify(this.path.slice(1))+"; print(json.dumps({k:(p/v).read_text() for k,v in {'memoryBytes':'memory.current','peakMemoryBytes':'memory.peak','cpu':'cpu.stat','memoryEvents':'memory.events'}.items()}))";
    const {stdout}=await promisify(execFile)('docker',['exec',this.parent,'python','-c',script],{encoding:'utf8',windowsHide:true});
    const result=JSON.parse(stdout);result.memoryBytes=Number(result.memoryBytes);result.peakMemoryBytes=Number(result.peakMemoryBytes);return result;
  }
  close(){
    const errors=[];
    for(const name of [...this.names].reverse()){
      try{const item=this.inspect(name);assertOwned(item.Config.Labels,this.run);docker(['rm','-f','-v',name]);}
      catch{errors.push(name);}
    }
    if(errors.length)throw new Error('Test resource cleanup incomplete: '+errors.join(','));
  }
}
