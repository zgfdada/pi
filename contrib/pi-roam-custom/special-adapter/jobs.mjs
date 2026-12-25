import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const terminal=new Set(['completed','failed','cancelled']);
const fail=error=>({isError:true,content:[{type:'text',text:error}],structuredContent:{error}});
const ok=value=>({isError:false,content:[{type:'text',text:JSON.stringify(value)}],structuredContent:value});
async function folder(root){await fs.mkdir(root,{recursive:true});return fs.realpath(root)}
async function jobFile(root,id){if(typeof id!=='string'||!idPattern.test(id))throw Error('Invalid job ID');return path.join(await folder(root),id+'.json')}
async function read(root,id){return JSON.parse(await fs.readFile(await jobFile(root,id),'utf8'))}
async function write(root,id,obj,initial=false){
 const dest=await jobFile(root,id);if(initial){await fs.writeFile(dest,JSON.stringify(obj),{flag:'wx'});return}
 const tmp=dest+'.'+randomUUID()+'.tmp';await fs.writeFile(tmp,JSON.stringify(obj),{flag:'wx'});await fs.rename(tmp,dest)
}
async function cancellation(root,id){return (await jobFile(root,id))+'.cancel'}
async function cancelled(root,id){try{await fs.access(await cancellation(root,id));return true}catch{return false}}
function render(state){
 const meta={job_id:state.id,status:state.status,tool:state.tool};
 if(terminal.has(state.status)){
  const r=state.result??fail('Job ended without result; do not retry automatically.');
  return {isError:!!r.isError||state.status!=='completed',content:[{type:'text',text:JSON.stringify(meta)},...(r.content??[])],structuredContent:{...meta,...(r.structuredContent??{})}};
 }
 const elapsed=(Date.now()-state.created_ms)/1000;
 if(elapsed>360)return ok({...meta,status:'unknown',message:'Job did not report a terminal status. The upstream operation may have been billed. Do not automatically retry; inspect job/output and request status.'});
 return ok({...meta,message:'Job accepted. Poll job_status with this job_id (wait_seconds up to 12). Do not call the original tool again.'})
}
export function createJobs({root,worker,base,spawnChild=spawn,validate,allowed}){
 async function status(id,waitSeconds=0){
  if(!Number.isInteger(waitSeconds)||waitSeconds<0||waitSeconds>12)return fail('wait_seconds must be 0–12');
  try{const deadline=Date.now()+waitSeconds*1000;let state=await read(root,id);while(!terminal.has(state.status)&&Date.now()<deadline){await sleep(Math.min(400,Math.max(1,deadline-Date.now())));state=await read(root,id)}return render(state)}catch{return fail('Job not found or status could not be read. Do not automatically retry.')}}
 async function enqueue(tool,args,workingDirectory){
  if(!allowed.has(tool))return fail('Tool cannot be queued');
  try{validate(tool,args)}catch(e){return fail(e.message||'Invalid job arguments')}
  const id=randomUUID(),state={id,tool,args,...(workingDirectory?{workingDirectory}:{}),created_ms:Date.now(),status:'queued'};
  try{await write(root,id,state,true);
   const child=spawnChild(process.execPath,[worker,root,id,base],{windowsHide:true,detached:true,stdio:'ignore'});
   child.on('error',async()=>{try{const now=await read(root,id);if(now.status==='queued')await write(root,id,{id,tool,created_ms:state.created_ms,status:'failed',result:fail('Could not start local job worker; no API retry')})}catch{}});
   child.unref();
   return await status(id,6)
  }catch{return fail('Could not queue adapter job; check saved status before any retry')}
 }
 async function cancel(id){
  try{const state=await read(root,id);if(terminal.has(state.status))return render(state);await fs.writeFile(await cancellation(root,id),'cancel requested',{flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e});return ok({job_id:id,status:'cancel_requested',message:'Cancellation requested. If the API accepted the operation it may still bill; no automatic retry.'})}
  catch{return fail('Job not found or cancellation not recorded')}
 }
 return {status,enqueue,cancel}
}
export async function workerMain(root,id,run){
 const lock=(await jobFile(root,id))+'.lock'; let handle;
 try{handle=await fs.open(lock,'wx')}catch(e){if(e.code==='EEXIST')return;throw e}
 let state;try{state=await read(root,id);if(state.status!=='queued'){await handle.close();await fs.unlink(lock);return}}catch(e){await handle.close();await fs.unlink(lock).catch(()=>{});throw e}
 const meta={id,tool:state.tool,created_ms:state.created_ms,started_ms:Date.now()};
 const controller=new AbortController();
 let polling=false;
 const check=async()=>{if(polling)return;polling=true;try{if(await cancelled(root,id))controller.abort()}finally{polling=false}};
 const interval=setInterval(check,400);
 try{
  if(await cancelled(root,id))controller.abort();
  await write(root,id,{...meta,status:'running',pid:process.pid});
  const r=controller.signal.aborted?fail('Cancelled before request'):await run(state.tool,state.args,controller.signal,state.workingDirectory);
  await write(root,id,{...meta,status:controller.signal.aborted?'cancelled':r.isError?'failed':'completed',finished_ms:Date.now(),result:r})
 }catch{try{await write(root,id,{...meta,status:'failed',finished_ms:Date.now(),result:fail('Local worker failed; upstream may have received request. No automatic retry.')})}catch{}}
 finally{clearInterval(interval);try{await fs.unlink(await cancellation(root,id))}catch{};await handle.close().catch(()=>{});await fs.unlink(lock).catch(()=>{})}
}
