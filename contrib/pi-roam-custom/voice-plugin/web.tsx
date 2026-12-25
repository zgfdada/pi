import {defineFacet,uuidv7} from "@earendil-works/pi-roam/v1";
import {useHeld,useAction,useMe} from "@earendil-works/pi-roam/v1/web";
import {AgentConversation} from "@earendil-works/pi-roam/v1/sessions";
import {inputAuthor,saidParts} from "@earendil-works/pi-roam/v1/harness";
import {composerPart,type ComposerButtonProps} from "@earendil-works/pi-roam/v1/web/transcript";
import {useEffect,useRef,useState} from "react";
import {Voice} from "./contract.ts";
import {resolveTurn,speechEvent,targetMatches} from "./agent-turn.mjs";
import styles from "./voice.module.css";
export default defineFacet((_host,self)=>composerPart(self,{slot:"controls",part:"zt.hermes-voice.mic",component:VoiceButton}));
type Mode="agent"|"standalone";
type Log={id:string;role:string;text:string};
type Pending={baseline:number;person:string;text:string;requestId:string};
type Active={pc:RTCPeerConnection;stream?:MediaStream;dc?:RTCDataChannel;callId?:string;closed:boolean;timer?:number;connectTimer?:number;turnTimer?:number;endRemote?:(id:string)=>Promise<void>;mode:Mode;boundTarget?:{session:string;conversation:string};boundPerson?:string;muted:boolean;processing:boolean;seen:Set<string>;pending?:Pending;speechId?:string;responseId?:string;readAloud:boolean};
const textOf=(parts:any)=>typeof parts==="string"?parts:Array.isArray(parts)?parts.filter(p=>p?.type==="text").map(p=>p.text).join("\n\n"):"";
function normalized(view:any){
 return (Array.isArray(view?.entries)?view.entries:[]).flatMap((e:any)=>{
  const m=e.model?.[0];if(!m||typeof e.id!=="number")return [];
  if(m.role==="user"){
   const who=inputAuthor(e);
   return [{id:e.id,role:"user",person:who?.kind==="person"?who.person:"",text:Array.isArray(m.content)&&who?textOf(saidParts(m.content,e)):textOf(m.content)}];
  }
  if(m.role==="assistant")return [{id:e.id,role:"assistant",text:textOf(m.content),stopReason:m.stopReason}];
  return [];
 });
}
const isBusy=(view:any)=>view?.docs?.["pi.live"]?.run!==undefined||(view?.docs?.["pi.inbox"]?.items?.length??0)>0;
function VoiceButton({insert,focus,where}:ComposerButtonProps){
 const me=useMe(), owner=me?.kind==="person"&&me.owner;
 const target=where.session&&where.conversation?{session:where.session,conversation:where.conversation}:undefined;
 const [panel,setPanel]=useState(false);
 const [mode,setMode]=useState<Mode>(target?"agent":"standalone");
 const [readAloud,setReadAloud]=useState(()=>{try{return localStorage.getItem("zt.hermes-voice.read-aloud")!=="false"}catch{return true}});
 function changeReadAloud(value:boolean){setReadAloud(value);if(active.current)active.current.readAloud=value;try{localStorage.setItem("zt.hermes-voice.read-aloud",String(value))}catch{}}
 const hold=useHeld(Voice,owner?{}:undefined,[]);
 const held=hold.kind==="ready"?hold.held:undefined;
 const action=useAction(held);
 const feedHold=useHeld(AgentConversation,owner&&panel&&target?target:undefined,["view"]);
 const feed=feedHold.kind==="ready"?feedHold.held:undefined;
 const feedAction=useAction(feed);
 const view=feed?.data.view;
 const latest=useRef<any>(undefined);
 latest.current={view,feed,feedAction,person:me?.kind==="person"?me.person:undefined,target};
 const active=useRef<Active|undefined>(undefined), audio=useRef<HTMLAudioElement|null>(null);
 const [phase,setPhase]=useState("idle"),[muted,setMuted]=useState(false),[logs,setLogs]=useState<Log[]>([]),[status,setStatus]=useState(""),[incoming,setIncoming]=useState(false),[turn,setTurn]=useState("idle");
 function mic(a:Active){for(const t of a.stream?.getAudioTracks()??[])t.enabled=!a.muted&&!a.processing&&!a.closed;}
 function releaseTurn(a:Active,message:string){
  clearTimeout(a.turnTimer);a.pending=undefined;a.responseId=undefined;a.speechId=undefined;a.processing=false;mic(a);setTurn("listening");setStatus(message);
 }
 function teardown(a:Active){
  if(a.closed)return;a.closed=true;
  clearTimeout(a.timer);clearTimeout(a.connectTimer);clearTimeout(a.turnTimer);
  a.pending=undefined;a.processing=false;a.stream?.getTracks().forEach(t=>t.stop());
  if(a.callId&&a.endRemote){const close=()=>a.pc.close();void a.endRemote(a.callId).finally(close);window.setTimeout(close,6000);}else a.pc.close();
  if(audio.current)audio.current.srcObject=null;
  if(active.current===a)active.current=undefined;
 }
 useEffect(()=>{setPhase("idle");setTurn("idle");setPanel(false);setMuted(false);setIncoming(false);return ()=>{if(active.current)teardown(active.current)}},[where.session,where.conversation]);
 useEffect(()=>{if(!owner&&active.current){teardown(active.current);setPhase("idle");setTurn("idle");}},[owner]);
 function end(message="通话已结束"){if(active.current)teardown(active.current);setPhase("idle");setTurn("idle");setMuted(false);setIncoming(false);setStatus(message)}
 function log(id:string,role:string,text:string,append=false){
  if(!text)return;
  setLogs(old=>{const i=old.findIndex(x=>x.id===id&&x.role===role);if(i<0)return [...old,{id,role,text:text.slice(0,12000)}].slice(-40);return old.map((x,j)=>j===i?{...x,text:(append?x.text+text:text).slice(0,12000)}:x)});
 }
 async function submitTranscript(a:Active,id:string,text:string){
  if(a.closed||a.seen.has(id)||!text.trim())return;
  a.seen.add(id);if(a.seen.size>1000){end("达到通话转写上限。");return;}
  const q=latest.current;if(!targetMatches(a.boundTarget,q.target)||a.boundPerson!==q.person){end("会话已切换，本句未发送。");return;}
  if(a.pending||(!a.speechId&&a.processing)||isBusy(q.view)||!q.feed?.can.send||!q.person||!q.view){
    log(id,"未发送",text);releaseTurn(a,"当前 Pi 正在处理或会话不可用，本句未发送。可在面板复制。");return;
  }
  if(a.speechId&&a.speechId!==id){return;}
  const baseline=Math.max(0,...(q.view.entries??[]).map((e:any)=>Number(e.id)||0));
  const p={baseline,person:q.person,text:text.trim(),requestId:uuidv7()};
  a.pending=p;a.processing=true;mic(a);setTurn("waiting-agent");setStatus("已转写，发送到当前 Pi Agent…");
  log(id,"你",p.text);
  a.turnTimer=window.setTimeout(()=>{if(a.pending===p&&!a.closed){a.pending=undefined;end("等待 Pi 回复超时。已发送的任务仍在原会话中。");}},180000);
  const result=await q.feedAction.overlap((ctx:any)=>q.feed.can.send.submit({parts:[p.text],whenBusy:"followUp",to:"agent",requestId:p.requestId},ctx));
  if(a.closed||a.pending!==p)return;
  if(result.kind!=="done"){a.pending=undefined;end("发送状态未确认；请查看原会话，不自动重发。");return;}
  setStatus("Pi Agent 正在处理，工具调用会出现在当前会话…");
 }
 useEffect(()=>{
  const a=active.current,p=a?.pending;if(!a||a.closed||!p||!view)return;if(!targetMatches(a.boundTarget,target)||a.boundPerson!==latest.current.person){end("会话已切换，停止语音。");return;}
  const result=resolveTurn(normalized(view),isBusy(view),p);
  if(result.kind==="waiting")return;
  clearTimeout(a.turnTimer);a.pending=undefined;
  if(result.kind==="conflict"){end("会话收到其他输入，停止语音朗读；请查看会话。");return;}
  log(String(result.id),"Pi",result.text);
  if(!a.readAloud){releaseTurn(a,"Pi 已回复（仅文本）。可以继续说话。");return;}
  if(a.dc?.readyState!=="open"){end("Pi 已回复；语音连接不可用，请查看会话。");return;}
  setTurn("speaking");setStatus(result.text.length>4000?"Pi 已回复，朗读前 4000 字；完整回复见会话。":"Pi 已回复，正在朗读…");a.responseId=undefined;
  a.dc.send(JSON.stringify(speechEvent(result.text,p.requestId)));
  a.turnTimer=window.setTimeout(()=>{if(!a.closed&&a.processing)end("朗读超时，文字回复已保存在会话。")},120000);
 },[view]);
 async function start(){
  if(!held||active.current)return;
  if(mode==="agent"&&(!target||!feed?.can.send||!view||isBusy(view))){setStatus("请在已打开且空闲的 Pi 会话使用此模式。");return;}
  if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection){setPanel(true);setStatus("当前浏览器不支持麦克风/WebRTC。");return;}
  setPanel(true);setPhase("connecting");setTurn("connecting");setLogs([]);setIncoming(false);setStatus("等待麦克风权限…");setMuted(false);
  const pc=new RTCPeerConnection(),a:Active={pc,closed:false,mode,boundTarget:target,boundPerson:latest.current.person,muted:false,processing:false,seen:new Set(),readAloud,endRemote:(id)=>action.overlap(ctx=>held.plain.stop({callId:id},ctx)).then(r=>{if(!active.current)setStatus(r.kind==="done"&&r.value.stopped?"通话已结束 · 服务端已确认挂断":"本地麦克风已释放；服务端挂断未确认。");})};
  active.current=a;a.timer=window.setTimeout(()=>{if(!a.closed)end("达到 10 分钟通话上限。");},600000);
  a.connectTimer=window.setTimeout(()=>{if(!a.closed)end("连接超时，已释放麦克风。");},45000);
  pc.onconnectionstatechange=()=>{if(a.closed)return;if(pc.connectionState==="connected"){clearTimeout(a.connectTimer);setPhase("connected");setTurn("listening");setStatus("已连接 · 可以说话");}else if(["failed","closed"].includes(pc.connectionState))end("语音连接断开");else if(pc.connectionState==="disconnected"){setStatus("语音网络暂时断开");window.setTimeout(()=>{if(!a.closed&&pc.connectionState==="disconnected")end("连接已断开");},8000);}};
  pc.ontrack=e=>{if(a.closed)return;if(audio.current){audio.current.srcObject=e.streams[0]??new MediaStream([e.track]);void audio.current.play().catch(()=>setStatus("点击播放声音以开启扬声器"));}setIncoming(true)};
  const dc=pc.createDataChannel("oai-events");a.dc=dc;
  dc.onmessage=event=>{
   if(a.closed)return;let e;try{e=JSON.parse(event.data)}catch{return}
   const id=String(e.item_id??e.response_id??"voice");
   if(a.mode==="agent"){
    if(e.type==="input_audio_buffer.speech_started"&&!a.processing&&!a.muted){setStatus("正在听你说话…");}
    if(e.type==="input_audio_buffer.speech_stopped"&&!a.processing&&!a.muted){a.speechId=id;a.processing=true;mic(a);setTurn("transcribing");setStatus("正在转写…");a.turnTimer=window.setTimeout(()=>{if(!a.closed&&!a.pending&&a.speechId)releaseTurn(a,"转写超时，请再说一次。")},20000);}
    if(e.type==="conversation.item.input_audio_transcription.completed"&&a.speechId===id){
     clearTimeout(a.turnTimer);const t=String(e.transcript??"").trim();if(t)void submitTranscript(a,id,t);else releaseTurn(a,"未识别到有效语音，请再说一次。");
    }
    if(e.type==="conversation.item.input_audio_transcription.failed"&&a.speechId===id)releaseTurn(a,"转写失败，请再说一次。");
    if(e.type==="response.created"&&e.response?.metadata?.pi_voice_turn)a.responseId=e.response.id;
    if(e.type==="response.done"&&a.responseId===e.response?.id&&e.response.status!=="completed"){end("朗读未完成，文本已保留。");}
    if((e.type==="output_audio_buffer.stopped"||e.type==="output_audio_buffer.cleared")&&e.response_id===a.responseId){
     window.setTimeout(()=>{if(!a.closed)releaseTurn(a,"Pi 朗读结束 · 可以继续说话");},400);
    }
    if(e.type==="error"){end("语音服务异常；已释放麦克风，Pi 会话保留。");}
    return;
   }
   if(e.type==="conversation.item.input_audio_transcription.completed")log(id,"你",String(e.transcript??""));
   if(e.type==="response.output_audio_transcript.delta")log(id,"AI",String(e.delta??""),true);
   if(e.type==="response.output_audio_transcript.done")log(id,"AI",String(e.transcript??""));
   if(e.type==="input_audio_buffer.speech_started")setStatus("正在听你说话…");
   if(e.type==="input_audio_buffer.speech_stopped")setStatus("等待 AI 回答…");
   if(e.type==="response.output_audio_transcript.delta")setStatus("AI 正在回答…");
   if(e.type==="response.done")setStatus("已连接 · 可以继续说话");
   if(e.type==="error")setStatus("语音服务异常："+String(e.error?.code??"error").replace(/[^a-zA-Z0-9_-]/g,"").slice(0,64));
  };
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
   if(a.closed){stream.getTracks().forEach(t=>t.stop());return;}a.stream=stream;for(const t of stream.getAudioTracks())pc.addTrack(t,stream);
   const offer=await pc.createOffer();await pc.setLocalDescription(offer);if(a.closed)return;
   setStatus("正在连接 OpenAI 实时语音…");
   const r=await action.run(ctx=>held.plain.start({sdp:pc.localDescription?.sdp??offer.sdp??"",mode:a.mode},ctx));
   if(r.kind!=="done")throw Error(r.kind==="failed"?r.error:"通话已在连接中");
   a.callId=r.value.callId;if(a.closed){void a.endRemote?.(a.callId);return;}
   await pc.setRemoteDescription({type:"answer",sdp:r.value.sdp});
  }catch(e){if(!a.closed){teardown(a);setPhase("idle");setTurn("idle");setStatus(e instanceof Error?e.message:"语音启动失败");}}
 }
 function toggleMute(){const a=active.current;if(!a?.stream)return;a.muted=!a.muted;mic(a);setMuted(a.muted);}
 if(!owner)return null;
 return <div className={styles.root}>
 <button type="button" className={styles.trigger} title="实时语音通话（AI）" aria-label="实时语音通话" data-testid="hermes-voice-button" onClick={()=>{if(!panel){setMode(target?"agent":"standalone");setPanel(true)}else if(active.current)end();else setPanel(false)}}>🎙</button>
 {panel&&<div className={styles.panel} role="dialog" aria-label="Hermes 实时语音" data-voice-phase={phase} data-voice-turn={turn} data-voice-incoming={incoming} data-voice-muted={muted} data-voice-mode={mode}>
  <div className={styles.head}><strong>实时语音</strong><button type="button" aria-label="关闭语音面板" onClick={()=>{end();setPanel(false)}}>×</button></div>
  <p className={styles.muted}>AI 合成语音 · 最长 10 分钟</p>
  <label>模式：<select data-testid="hermes-voice-mode" value={mode} disabled={phase!=="idle"} onChange={e=>setMode(e.target.value as Mode)}><option value="agent" disabled={!target}>当前 Pi 会话</option><option value="standalone">独立实时通话</option></select></label>
  {mode==="agent"&&<p><label><input type="checkbox" data-testid="hermes-voice-read-aloud" checked={readAloud} onChange={e=>changeReadAloud(e.target.checked)}/> 自动朗读回复（后续回复生效）</label></p>}
  <p className={styles.status} role="status">{status||(mode==="agent"?"开始后语音自动转成当前会话输入，Pi 可使用 MCP 和上下文。处理或朗读期间麦克风暂时暂停。":"开始后才启用麦克风；语音发送至 OpenAI。独立通话不执行 Pi 工具。")}</p>
  {logs.length>0&&<div className={styles.log} data-testid="hermes-voice-transcript">{logs.map(x=><p key={x.role+x.id}><b>{x.role}：</b>{x.text}</p>)}</div>}
  <audio ref={audio} autoPlay playsInline/>
  <div className={styles.controls}>
   {phase==="idle"?<button type="button" disabled={!held||(mode==="agent"&&(!feed?.can.send||!view||isBusy(view)))} data-testid="hermes-voice-start" onClick={()=>void start()}>开始通话</button>:<>
    <button type="button" data-testid="hermes-voice-mute" disabled={phase!=="connected"} onClick={toggleMute}>{muted?"恢复麦克风":"静音麦克风"}</button>
    <button type="button" className={styles.danger} data-testid="hermes-voice-stop" onClick={()=>end()}>结束通话</button></>}
   {incoming&&phase!=="idle"&&<button type="button" onClick={()=>void audio.current?.play().catch(()=>{})}>播放声音</button>}
   {phase==="idle"&&mode==="standalone"&&logs.length>0&&<button type="button" onClick={()=>{insert("以下为实时语音通话记录（转写可能有误）：\n"+logs.map(x=>x.role+"："+x.text).join("\n"));focus();setPanel(false)}}>将转写插入聊天</button>}
  </div>
 </div>}
 </div>;
}
