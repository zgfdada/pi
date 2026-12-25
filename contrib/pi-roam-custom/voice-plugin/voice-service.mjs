import path from "node:path";
import {spawnSync} from "node:child_process";
const ROOT="https://api.openai.com/v1/realtime/calls";
const ID=/^rtc_[A-Za-z0-9_-]{1,200}$/;
// ASR is a separate model from the realtime read-aloud connection. Put language
// and vocabulary hints in its own transcription settings, not the voice model instructions.
export function makeRealtimeSession(){
 return {
  type:"realtime",model:"gpt-realtime-2.1-mini",
  instructions:"You are a speech transcription and rendering connection for Pi. Never answer independently. Only transcribe microphone input and render a supplied final Pi Agent answer when explicitly requested. Do not sing or call tools.",
  output_modalities:["audio"],
  audio:{input:{
   noise_reduction:{type:"near_field"},
   transcription:{
    model:"gpt-transcribe",languages:["zh","en"],
    prompt:"中国大陆普通话日常对话，使用简体中文，可能夹杂英文产品名、技术术语、数字及文件名。口语有停顿、重复、自我修正。忠实保留实际说出的词语、名称、数字和否定，不补写未说出口的内容；只添加自然标点，不翻译或润色。",
    // These are optional recognition hints, not required transcript output.
    keywords:["Pi Roam","Hermes","MCP","API","GPT","Windows","NAS","Agent","会话","工作目录","上下文","口播稿","生成物","纯音频","纯视频","音视频合成","实时转写","自动发送","语音朗读","文件资源管理器"]
   },
   // Longer clauses and more pre-roll avoid cutting off soft syllables and short Mandarin pauses.
   turn_detection:{type:"server_vad",threshold:0.45,prefix_padding_ms:500,silence_duration_ms:1200,create_response:false,interrupt_response:false}
  },output:{voice:"alloy"}}
 };
}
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
 async function start(sdp,signal){
  if(typeof sdp!=="string"||sdp.length>64000||!sdp.startsWith("v=0")||!sdp.includes("m=audio ")||!sdp.includes("m=application "))throw Error("Invalid microphone SDP");
  if(starting||active)throw Error("Voice call already active");
  starting=true;
  try{
   const data=new FormData();
   data.set("sdp",sdp);
   data.set("session",JSON.stringify(makeRealtimeSession()));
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
