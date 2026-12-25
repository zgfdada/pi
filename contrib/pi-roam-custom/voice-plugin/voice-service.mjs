import path from "node:path";
import {spawnSync} from "node:child_process";
const ROOT="https://api.openai.com/v1/realtime/calls";
const ID=/^rtc_[A-Za-z0-9_-]{1,200}$/;
export function localKey(){
 const configured=process.env.OPENAI_API_KEY?.trim(); if(configured){if(!/^sk-[A-Za-z0-9_-]+$/.test(configured))throw Error("Invalid OPENAI_API_KEY");return configured;}
 const windows=process.env.SystemRoot??"C:\\Windows", secret=process.env.PI_ROAM_OPENAI_DPAPI_FILE??path.join(process.env.LOCALAPPDATA??"","Pi","credentials","hermes-openai.dpapi");
 const mod=path.join(windows,"System32","WindowsPowerShell","v1.0","Modules","Microsoft.PowerShell.Security","Microsoft.PowerShell.Security.psd1");
 const quote=v=>"'"+v.replaceAll("'","''")+"'";
 const ps="Import-Module "+quote(mod)+" -ErrorAction Stop; [Console]::Write([System.Net.NetworkCredential]::new([string]::Empty,(Get-Content -LiteralPath "+quote(secret)+" -Raw | ConvertTo-SecureString)).Password)";
 const r=spawnSync(path.join(windows,"System32","WindowsPowerShell","v1.0","powershell.exe"),["-NoProfile","-NonInteractive","-EncodedCommand",Buffer.from(ps,"utf16le").toString("base64")],{encoding:"utf8",timeout:10000,windowsHide:true,maxBuffer:65536});
 const key=(r.stdout??"").trim(); if(r.status!==0||!/^sk-[A-Za-z0-9_-]+$/.test(key))throw Error("Local credential unavailable"); return key;
}
export function createVoiceService({keyProvider=localKey,fetcher=fetch,maxMs=10*60*1000}={}){
 let active=null,starting=false,timer;
 async function request(url,body,signal){
  let res;
  try{res=await fetcher(url,{method:"POST",headers:{Authorization:"Bearer "+keyProvider()},body,redirect:"error",signal:signal?AbortSignal.any([signal,AbortSignal.timeout(25000)]):AbortSignal.timeout(25000)});}
  catch{throw Error("Realtime connection failed; no retry");}
  if(!res.ok)throw Error("Realtime HTTP "+res.status);
  return res;
 }
 async function stop(callId){
  if(!ID.test(callId)||active!==callId)return false;
  clearTimeout(timer);
  try{await request(ROOT+"/"+callId+"/hangup"); return true;}
  catch(e){console.warn("zt.hermes-voice hangup:",e instanceof Error?e.message:"failed");return false;}
  finally{if(active===callId)active=null;}
 }
 async function start(sdp,signal,mode="standalone"){
  if(typeof sdp!=="string"||sdp.length>64000||!sdp.startsWith("v=0")||!sdp.includes("m=audio ")||!sdp.includes("m=application "))throw Error("Invalid microphone SDP");
  if(starting||active)throw Error("Voice call already active");
  starting=true;
  try{
   const data=new FormData();
   data.set("sdp",sdp);
   data.set("session",JSON.stringify({type:"realtime",model:"gpt-realtime-2.1-mini",instructions:"You are a helpful spoken conversational assistant. Answer in the user's language, concisely. Do not impersonate or claim to perform local actions. No singing or music. If asked to do local work, tell the user to transfer the transcript to Pi chat.",output_modalities:["audio"],audio:{input:{noise_reduction:{type:"near_field"},transcription:{model:"gpt-transcribe"},turn_detection:{type:"server_vad",threshold:0.5,prefix_padding_ms:300,silence_duration_ms:650,create_response:mode!=="agent",interrupt_response:mode!=="agent"}},output:{voice:"alloy"}}}));
   const res=await request(ROOT,data,signal);
   const location=res.headers.get("location")??"", callId=location.split("/").at(-1);
   if(!ID.test(callId))throw Error("Realtime response missing call identifier");
   active=callId;
   timer=setTimeout(()=>void stop(callId),maxMs);timer.unref?.();
   try{const answer=await res.text();if(!answer.startsWith("v=0")||answer.length>64000)throw Error("Invalid SDP answer");return {sdp:answer,callId};}
   catch(e){await stop(callId);throw e;}
  }finally{starting=false;}
 }
 return {start,stop};
}
