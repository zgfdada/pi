import {defineFacet,uuidv7,plugin,type Context,type SessionId} from "@earendil-works/pi-roam/v1";
import {useHeld,useAction,useMe,namedContext} from "@earendil-works/pi-roam/v1/web";
import {AgentConversation} from "@earendil-works/pi-roam/v1/sessions";
import {inputAuthor,saidParts} from "@earendil-works/pi-roam/v1/harness";
import {composerPart,type ComposerButtonProps} from "@earendil-works/pi-roam/v1/web/transcript";
import {useContext,useEffect,useRef,useState} from "react";
import {Voice} from "./contract.ts";
import {resolveTurn,speechEvent,targetMatches} from "./agent-turn.mjs";
import styles from "./voice.module.css";
import {makeHandoff} from "./session-handoff.mjs";
import {makeSilenceGate} from "./silence-gate.mjs";
import {audioInputs,micConstraints,readMicStats} from "./mic-input.mjs";
const VoiceStartContext=namedContext<((ctx:Context,created:(session:SessionId)=>void)=>Promise<void>)|undefined>(plugin("zt.hermes-voice").id("start-context"),undefined);
const handoff=makeHandoff();
export default defineFacet((_host,self)=>composerPart(self,{slot:"controls",part:"zt.hermes-voice.mic",component:VoiceButton}));
type Pending={baseline:number;person:string;text:string;requestId:string};
type Active={pc:RTCPeerConnection;stream?:MediaStream;dc?:RTCDataChannel;callId?:string;closed:boolean;timer?:number;connectTimer?:number;turnTimer?:number;endRemote?:(id:string)=>Promise<void>;boundTarget?:{session:string;conversation:string};boundPerson?:string;muted:boolean;processing:boolean;seen:Set<string>;pending?:Pending;speechId?:string;responseId?:string;readAloud:boolean;gate:ReturnType<typeof makeSilenceGate>;silenceTimer?:number;transcriptTimer?:number;lastDraft:string;meterTimer?:number;meterBusy?:boolean;meterBytes?:number;meterLastEnergy?:number;meterLastDuration?:number};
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
function VoiceButton({where,voiceDraft}:ComposerButtonProps){
 const openVoiceSession=useContext(VoiceStartContext);
 const me=useMe(), owner=me?.kind==="person"&&me.owner;
 const target=where.session&&where.conversation?{session:where.session,conversation:where.conversation}:undefined;
 const [requested,setRequested]=useState(false);
 const [readAloud,setReadAloud]=useState(()=>{try{return localStorage.getItem("zt.hermes-voice.read-aloud")!=="false"}catch{return true}});
 function changeReadAloud(value:boolean){setReadAloud(value);if(active.current)active.current.readAloud=value;if(audio.current)audio.current.muted=!value;try{localStorage.setItem("zt.hermes-voice.read-aloud",String(value))}catch{}}
 const hold=useHeld(Voice,owner?{}:undefined,[]);
 const held=hold.kind==="ready"?hold.held:undefined;
 const action=useAction(held);
 const feedHold=useHeld(AgentConversation,owner&&target?target:undefined,["view"]);
 const feed=feedHold.kind==="ready"?feedHold.held:undefined;
 const feedAction=useAction(feed);
 const view=feed?.data.view;
 const latest=useRef<any>(undefined);
 latest.current={view,feed,feedAction,person:me?.kind==="person"?me.person:undefined,target,voiceDraft};
 const active=useRef<Active|undefined>(undefined), audio=useRef<HTMLAudioElement|null>(null);
 const [phase,setPhase]=useState("idle"),[muted,setMuted]=useState(false),[status,setStatus]=useState(""),[incoming,setIncoming]=useState(false),[turn,setTurn]=useState("idle");
 const [inputId,setInputId]=useState(()=>{try{return localStorage.getItem("zt.hermes-voice.input-device")??"default"}catch{return "default"}});
 const [inputs,setInputs]=useState<{id:string;label:string}[]>([{id:"default",label:"系统默认麦克风"}]);
 const [inputMenu,setInputMenu]=useState(false),[inputLabel,setInputLabel]=useState(""),[level,setLevel]=useState<number|undefined>(),[sending,setSending]=useState(false);
 const [raw,setRaw]=useState(()=>{try{return localStorage.getItem("zt.hermes-voice.raw-input")==="true"}catch{return false}});
 async function refreshInputs(){try{const devices=await navigator.mediaDevices.enumerateDevices();const next=audioInputs(devices);setInputs(next);return next}catch{return inputs}}
 useEffect(()=>{if(!owner||!navigator.mediaDevices)return;void refreshInputs();const changed=()=>void refreshInputs();navigator.mediaDevices.addEventListener("devicechange",changed);return()=>navigator.mediaDevices.removeEventListener("devicechange",changed)},[owner]);
 function selectInput(value:string){setInputId(value);try{localStorage.setItem("zt.hermes-voice.input-device",value)}catch{}}
 function selectRaw(value:boolean){setRaw(value);try{localStorage.setItem("zt.hermes-voice.raw-input",String(value))}catch{}}
 async function pollInput(a:Active){
  if(a.closed||a.meterBusy)return;a.meterBusy=true;
  try{const stats=readMicStats(await a.pc.getStats(),{bytes:a.meterBytes,energy:a.meterLastEnergy,duration:a.meterLastDuration});
   if(a.closed||active.current!==a)return;
   a.meterBytes=stats.bytes;a.meterLastEnergy=stats.energy;a.meterLastDuration=stats.duration;
   setLevel(a.muted||a.processing?0:stats.level);setSending(stats.sending);
  }catch{}finally{a.meterBusy=false}
 }

 function mic(a:Active){for(const t of a.stream?.getAudioTracks()??[])t.enabled=!a.muted&&!a.processing&&!a.closed;}
 function releaseTurn(a:Active,message:string){
  clearTimeout(a.turnTimer);clearTimeout(a.silenceTimer);clearTimeout(a.transcriptTimer);a.gate.reset();a.lastDraft=latest.current.voiceDraft?.read().text??"";a.pending=undefined;a.responseId=undefined;a.speechId=undefined;a.processing=false;mic(a);setTurn("listening");setStatus(message);
 }
 function teardown(a:Active){
  if(a.closed)return;a.closed=true;
  clearTimeout(a.timer);clearTimeout(a.connectTimer);clearTimeout(a.turnTimer);clearTimeout(a.silenceTimer);clearTimeout(a.transcriptTimer);a.gate.reset();
  clearInterval(a.meterTimer);setLevel(undefined);setSending(false);setInputLabel("");
  a.pending=undefined;a.processing=false;a.stream?.getTracks().forEach(t=>t.stop());
  if(a.callId&&a.endRemote){const close=()=>a.pc.close();void a.endRemote(a.callId).finally(close);window.setTimeout(close,6000);}else a.pc.close();
  if(audio.current)audio.current.srcObject=null;
  if(active.current===a)active.current=undefined;
 }
 useEffect(()=>{setPhase("idle");setTurn("idle");setRequested(false);setMuted(false);setIncoming(false);return ()=>{if(active.current)teardown(active.current)}},[where.session,where.conversation,where.workspace]);
 useEffect(()=>{if(!owner&&active.current){teardown(active.current);setPhase("idle");setTurn("idle");handoff.clear();}},[owner]);
 function end(message="语音已结束"){if(active.current)teardown(active.current);setRequested(false);setPhase("idle");setTurn("idle");setMuted(false);setIncoming(false);setStatus(message)}
 function scheduleSilence(a:Active){
  clearTimeout(a.silenceTimer);
  if(a.closed||a.processing||a.muted)return;
  const delay=a.gate.delay();
  if(delay===null)return;
  if(delay>0){setTurn("dictating");setStatus("静音 "+Math.ceil(delay/1000)+" 秒后发送");a.silenceTimer=window.setTimeout(()=>scheduleSilence(a),Math.min(1000,delay));return;}
  sendDraft(a);
 }
 function sendDraft(a:Active){
  if(a.closed||a.processing||a.gate.delay()!==0)return;
  const q=latest.current;
  if(!targetMatches(a.boundTarget,q.target)||a.boundPerson!==q.person){end("会话已切换，未自动发送。");return;}
  const draft=q.voiceDraft?.read();
  if(!draft||!draft.text.trim()){a.gate.reset();setTurn("listening");setStatus("没有待发送文字 · 可以继续说话");return;}
  if(draft.hasChips){end("输入框含附件或引用，已保留草稿，请手动发送。");return;}
  // A manual edit detected while waiting gives the user another complete silence interval.
  if(draft.text!==a.lastDraft){a.lastDraft=draft.text;a.gate.edited();scheduleSilence(a);return;}
  if(a.pending||isBusy(q.view)||!q.feed?.can.send||!q.person||!q.view){end("当前会话正在处理，已保留草稿，未自动发送。");return;}
  const baseline=Math.max(0,...(q.view.entries??[]).map((e:any)=>Number(e.id)||0));
  const pending={baseline,person:q.person,text:draft.text.trim(),requestId:uuidv7()};
  a.pending=pending;a.processing=true;a.gate.reset();mic(a);setTurn("waiting-agent");setStatus("已自动发送，Pi 正在处理…");
  a.turnTimer=window.setTimeout(()=>{if(a.pending===pending&&!a.closed){a.pending=undefined;end("等待 Pi 回复超时，请查看会话。不会自动重发。");}},180000);
  // Invoke Pi's actual composer submit, not a second API send or a separate conversation.
  if(!q.voiceDraft.submitAgent()){a.pending=undefined;end("无法发送草稿，请查看输入框。");}
 }
 function acceptPhrase(a:Active,id:string,text:string){
  if(a.closed||a.processing)return;
  const q=latest.current;
  if(!targetMatches(a.boundTarget,q.target)||a.boundPerson!==q.person||!q.voiceDraft){end("会话已切换，停止听写。");return;}
  const phrases=a.gate.complete(id,text);
  for(const phrase of phrases){
   if(!q.voiceDraft.append(phrase)){end("无法写入当前输入框，未自动发送。");return;}
  }
  if(phrases.length)a.lastDraft=q.voiceDraft.read().text;
  if(a.gate.pending()===0)clearTimeout(a.transcriptTimer);
  if(a.gate.speaking()){setStatus("正在听你说话…");return;}
  scheduleSilence(a);
 }
 useEffect(()=>{
  const a=active.current,p=a?.pending;if(!a||a.closed||!p||!view)return;if(!targetMatches(a.boundTarget,target)||a.boundPerson!==latest.current.person){end("会话已切换，停止语音。");return;}
  const result=resolveTurn(normalized(view),isBusy(view),p);
  if(result.kind==="waiting")return;
  clearTimeout(a.turnTimer);a.pending=undefined;
  if(result.kind==="conflict"){end("会话收到其他输入，停止语音朗读；请查看会话。");return;}
  if(!a.readAloud){releaseTurn(a,"Pi 已回复（仅文本）。可以继续说话。");return;}
  if(a.dc?.readyState!=="open"){end("Pi 已回复；语音连接不可用，请查看会话。");return;}
  setTurn("speaking");setStatus(result.text.length>4000?"Pi 已回复，朗读前 4000 字；完整回复见会话。":"Pi 已回复，正在朗读…");a.responseId=undefined;
  a.dc.send(JSON.stringify(speechEvent(result.text,p.requestId)));
  a.turnTimer=window.setTimeout(()=>{if(!a.closed&&a.processing)end("朗读超时，文字回复已保存在会话。")},120000);
 },[view]);
 async function start(){
  if(!held||active.current)return;
  if(!target||!feed?.can.send||!view||!voiceDraft||isBusy(view)){setStatus("等待当前会话就绪…");return;}
  setRequested(false);
  if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection){setPhase("idle");setStatus("当前浏览器不支持麦克风/WebRTC。");return;}
  setPhase("connecting");setTurn("connecting");setIncoming(false);setStatus("等待麦克风权限…");setMuted(false);
  const pc=new RTCPeerConnection(),a:Active={pc,closed:false,boundTarget:target,boundPerson:latest.current.person,muted:false,processing:false,seen:new Set(),readAloud,gate:makeSilenceGate(),lastDraft:voiceDraft?.read().text??"",endRemote:(id)=>action.overlap(ctx=>held.plain.stop({callId:id},ctx)).then(r=>{if(!active.current)setStatus(r.kind==="done"&&r.value.stopped?"通话已结束 · 服务端已确认挂断":"本地麦克风已释放；服务端挂断未确认。");})};
  active.current=a;a.timer=window.setTimeout(()=>{if(!a.closed)end("达到 10 分钟通话上限。");},600000);
  a.connectTimer=window.setTimeout(()=>{if(!a.closed)end("连接超时，已释放麦克风。");},45000);
  pc.onconnectionstatechange=()=>{if(a.closed)return;if(pc.connectionState==="connected"){clearTimeout(a.connectTimer);setPhase("connected");setTurn("listening");setStatus("已连接 · 可以说话");}else if(["failed","closed"].includes(pc.connectionState))end("语音连接断开");else if(pc.connectionState==="disconnected"){setStatus("语音网络暂时断开");window.setTimeout(()=>{if(!a.closed&&pc.connectionState==="disconnected")end("连接已断开");},8000);}};
  pc.ontrack=e=>{if(a.closed)return;if(audio.current){audio.current.srcObject=e.streams[0]??new MediaStream([e.track]);audio.current.muted=!a.readAloud;void audio.current.play().catch(()=>setStatus("点击播放声音以开启扬声器"));}setIncoming(true)};
  const dc=pc.createDataChannel("oai-events");a.dc=dc;
  dc.onmessage=event=>{
   if(a.closed)return;let e;try{e=JSON.parse(event.data)}catch{return}
   const id=String(e.item_id??e.response_id??"voice");
    if(e.type==="input_audio_buffer.speech_started"&&!a.processing&&!a.muted){
     a.gate.start();clearTimeout(a.silenceTimer);setTurn("listening");setStatus("正在听你说话…");
    }
    if(e.type==="input_audio_buffer.speech_stopped"&&!a.processing&&!a.muted){
     a.gate.stop(id);clearTimeout(a.silenceTimer);setTurn("transcribing");setStatus("正在识别语音…");
     clearTimeout(a.transcriptTimer);a.transcriptTimer=window.setTimeout(()=>{if(!a.closed&&a.gate.pending())end("语音识别超时，已保留草稿。");},30000);
    }
    if(e.type==="conversation.item.input_audio_transcription.completed"&&!a.processing)acceptPhrase(a,id,String(e.transcript??""));
    if(e.type==="conversation.item.input_audio_transcription.failed"&&!a.processing)end("语音识别失败，已保留输入框内容，请检查后重新开启。");
    if(e.type==="response.created"&&e.response?.metadata?.pi_voice_turn)a.responseId=e.response.id;
    if(e.type==="response.done"&&a.responseId===e.response?.id&&e.response.status!=="completed"){end("朗读未完成，文本已保留。");}
    if((e.type==="output_audio_buffer.stopped"||e.type==="output_audio_buffer.cleared")&&e.response_id===a.responseId){
     window.setTimeout(()=>{if(!a.closed)releaseTurn(a,"Pi 朗读结束 · 可以继续说话");},400);
    }
    if(e.type==="error"){end("语音服务异常；已释放麦克风，Pi 会话保留。");}
  };
  try{
   const available=await refreshInputs();
   const selected=available.find(i=>i.id===inputId);
   if(inputId!=="default"&&!selected)throw Error("所选麦克风已不可用，请在麦克风旁的菜单中重新选择。");
   const stream=await navigator.mediaDevices.getUserMedia({audio:micConstraints(inputId,raw,selected?.label),video:false});
   if(a.closed){stream.getTracks().forEach(t=>t.stop());return;}a.stream=stream;
   const track=stream.getAudioTracks()[0];if(!track)throw Error("浏览器未获得音频输入");
   setInputLabel(track.label||selected?.label||"系统默认麦克风");void refreshInputs();
   for(const t of stream.getAudioTracks())pc.addTrack(t,stream);
   a.meterTimer=window.setInterval(()=>void pollInput(a),250);

   const offer=await pc.createOffer();await pc.setLocalDescription(offer);if(a.closed)return;
   setStatus("正在连接 OpenAI 实时语音…");
   const r=await action.run(ctx=>held.plain.start({sdp:pc.localDescription?.sdp??offer.sdp??""},ctx));
   if(r.kind!=="done")throw Error(r.kind==="failed"?r.error:"通话已在连接中");
   a.callId=r.value.callId;if(a.closed){void a.endRemote?.(a.callId);return;}
   await pc.setRemoteDescription({type:"answer",sdp:r.value.sdp});
  }catch(e){if(!a.closed){teardown(a);setPhase("idle");setTurn("idle");setStatus(e instanceof Error?e.message:"语音启动失败");}}
 }
 function toggleMute(){const a=active.current;if(!a?.stream)return;a.muted=!a.muted;mic(a);setMuted(a.muted);}
 // The start screen makes a new real session with the selected model, workspace and folder. A one-use
 // handoff authorizes mic activation only in the subsequently mounted exact session for the same owner.
 useEffect(()=>{
  if(!owner||!held||!target||!feed?.can.send||!view||!voiceDraft||isBusy(view)||active.current)return;
  if(handoff.take(target.session,latest.current.person)||requested)void start();
 },[owner,held,target?.session,target?.conversation,feed,view,requested]);
 async function toggleVoice(){
  if(active.current||requested){end();handoff.clear();return;}
  if(!held||phase==="creating")return;
  if(target){
   if(isBusy(view)){setStatus("当前会话正在处理消息，请等待完成再开启语音。");return;}
   if(!feed?.can.send||!view||!voiceDraft){setRequested(true);setPhase("waiting");setStatus("等待会话就绪…");return;}
   await start();return;
  }
  if(!openVoiceSession){setStatus("无法启动当前会话，请先新建会话。");return;}
  // Explicit mic click creates a new ordinary Pi session; never submit existing compose-draft text.
  const person=latest.current.person;
  if(!person)return;
  setPhase("creating");setStatus("正在创建当前会话…");
  const result=await action.overlap(ctx=>openVoiceSession(ctx,session=>handoff.offer(session,person)));
  if(result.kind!=="done"){handoff.clear();setPhase("idle");setStatus(result.kind==="failed"?result.error:"会话创建未确认，请查看会话后重试。");}
 }
 if(!owner)return null;
 const running=phase!=="idle";
 const tooltip="实时语音通话 · 自动朗读："+(readAloud?"开启":"关闭")+" · 左键"+(running?"停止":"开始")+"听写，静音10秒自动发送，右键切换朗读";
 return <div className={styles.root} data-voice-phase={phase} data-voice-turn={turn} data-voice-incoming={incoming} data-voice-mode="agent" data-read-aloud={readAloud}>
   <button type="button" className={styles.trigger} title={tooltip} aria-label={tooltip} aria-pressed={running} disabled={!held||phase==="creating"} data-testid="hermes-voice-button" onClick={()=>void toggleVoice()} onContextMenu={e=>{e.preventDefault();e.stopPropagation();changeReadAloud(!readAloud)}}>
     <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M9 22h6"/></svg>
     {running&&<span className={styles.indicator} aria-hidden="true"/>}
   </button>
   <button type="button" className={styles.deviceTrigger} aria-label="录音设备设置" title="录音设备设置" aria-expanded={inputMenu} onClick={()=>{setInputMenu(!inputMenu);void refreshInputs()}}>⌄</button>
   {inputMenu&&<div className={styles.deviceMenu} role="group" aria-label="录音设备设置">
    <label>录音设备<select aria-label="录音设备" value={inputId} disabled={running} onChange={e=>selectInput(e.target.value)}>
     {!inputs.some(i=>i.id===inputId)&&<option value={inputId}>上次设备（当前未连接）</option>}
     {inputs.map(i=><option key={i.id} value={i.id}>{i.label}</option>)}
    </select></label>
    <label className={styles.rawLabel}><input type="checkbox" checked={raw} disabled={running} onChange={e=>selectRaw(e.target.checked)}/>原始音频（不做浏览器降噪/增益）</label>
    <small>{running?"先停止语音再切换录音设备。":"CrossDesk 请选择 CABLE Output；虚拟设备自动使用原始音频。"}</small>
    <button className={styles.menuClose} type="button" onClick={()=>setInputMenu(false)}>关闭</button>
   </div>}
   {running&&inputLabel&&<span className={styles.inputMeter} data-testid="hermes-input-meter" data-level={level??""} data-sending={sending} title={"录音设备："+inputLabel+" · 输入音量："+(level===undefined?"等待":Math.round(level*100)+"%")+" · "+(sending?"有音频数据发送":"等待音频发送")}>
    <span className={styles.deviceName}>{inputLabel}</span><meter aria-label="麦克风输入音量" min={0} max={1} value={level??0}/><span>{level===undefined?"…":Math.round(level*100)+"%"}</span>
   </span>}
   <span className={styles.status} data-testid="hermes-voice-status" role="status" title={status}>{status}</span>
   <audio className={styles.audio} ref={audio} autoPlay playsInline/>
 </div>;
}
