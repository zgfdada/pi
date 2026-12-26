import { checkValue, type JsonValue } from '@earendil-works/pi-roam/v1';
import type { MentionWhere } from '@earendil-works/pi-roam/v1/mentions';
import { useAction, useHeld } from '@earendil-works/pi-roam/v1/web';
import { type ReactNode, useEffect, useEffectEvent, useState } from 'react';
import { FileSubject, type FileSubject as Subject } from '../files/file-mention.ts';
import { FilePane, FilesPane } from '../files/contract.web.ts';
import { NativeArtifactReveal } from '../files/native-artifact-reveal.ts';
import { artifactName, artifactKind } from '../files/artifact-policy.ts';
import { useMachineFiles, NO_READ } from '../files/machine-files.ts';
import { useSessionSide } from './contract.web.ts';
import type { PathChecked } from './path-mentions.ts';
import styles from './artifact-card.module.css';

export function ArtifactCard(props:{subject:JsonValue;where:MentionWhere;check:()=>Promise<PathChecked>;fallback:ReactNode}){
 if(checkValue(FileSubject,props.subject)!==undefined||!props.where.session||!props.where.conversation)return props.fallback;
 const subject=props.subject as Subject;
 const name=artifactName(subject.path);if(!name)return props.fallback;
 return <Card {...props} subject={subject} name={name}/>;
}
function Card({subject,where,check,name,fallback}:{subject:Subject;where:MentionWhere;check:()=>Promise<PathChecked>;name:string;fallback:ReactNode}){
 const side=useSessionSide();
 const hold=useMachineFiles(where.workspace,subject.machine,NO_READ);
 const files=hold.kind==='ready'?hold.held.plain:undefined;const action=useAction(files);
 const ownerHold=useHeld(NativeArtifactReveal,{},[] as const);
 const native=ownerHold.kind==='ready'?ownerHold.held.plain:undefined;const revealing=useAction(native);
 const [url,setUrl]=useState<string>();const [previewFailed,setPreviewFailed]=useState(false);
 const [message,setMessage]=useState('');const [ambiguous,setAmbiguous]=useState(false);
 const kind=artifactKind(name);const run=useEffectEvent(action.overlap);
 useEffect(()=>{
  let stale=false;setUrl(undefined);setPreviewFailed(false);setMessage('');setAmbiguous(false);
  if(kind&&files){void run(ctx=>files.download({path:subject.path,lasts:'day'},ctx)).then(result=>{
   if(stale)return;if(result.kind==='done')setUrl(result.value.url);else setPreviewFailed(true);
  });}
  return()=>{stale=true};
 },[files,subject.path,kind]);
 async function open(reveal=false){setMessage('');try{
   const result=await check();
   if(result.kind==='several'){setAmbiguous(true);setMessage('存在多个同名文件，请点击文件选择。');return;}
   if(result.kind!=='found'||checkValue(FileSubject,result.found.subject)!==undefined){setMessage('未找到文件或无访问权限。');return;}
   const found=result.found.subject as Subject;
   if(reveal){
    if(!native){setMessage('此设备或账号无法调用 Windows 资源管理器。');return;}
    const result=await revealing.overlap(ctx=>native.reveal({workspace:where.workspace,machine:found.machine,path:found.path},ctx));
    if(result.kind==='failed')setMessage('无法定位文件：'+result.error);
    return;
   }
   if(!side){setAmbiguous(true);return;}
   const directory=result.found.label(name).endsWith('/');
   if(directory)side.open(FilesPane,{spot:found});else side.open(FilePane,found,{pending:true});
  }catch{setMessage(reveal?'无法调用 Windows 资源管理器，请重试。':'无法打开文件，请重试。')}
 }
 return <span data-artifact-card="" className={[styles.card,kind==="audio"?styles.audioCard:kind==="video"?styles.videoCard:undefined].filter(Boolean).join(" ")} title="左键打开或播放；右键在 Windows 资源管理器中定位" onContextMenuCapture={e=>{e.preventDefault();e.stopPropagation();void open(true)}}>
  {kind&&url&&!previewFailed?<span className={styles.preview} data-artifact-preview={kind}>
   {kind==='image'?<button className={styles.picture} type="button" aria-label="查看原图" onClick={()=>void open()}><img src={url} alt={name} loading="lazy" onError={()=>setPreviewFailed(true)}/></button>:kind==='audio'?<audio aria-label={name} controls preload="metadata" src={url} onError={()=>setPreviewFailed(true)}/>:<video aria-label={name} controls playsInline preload="metadata" src={url} onError={()=>setPreviewFailed(true)}/>}
  </span>:ambiguous?fallback:<button type="button" className={styles.document} aria-label={`打开 ${name}`} onClick={()=>void open()}><span aria-hidden="true">▤</span><span>{name}{kind&&!url&&!previewFailed?<small> · 加载预览…</small>:previewFailed?<small> · 预览不可用</small>:null}</span></button>}
  {message?<span role="status" className={styles.hint}>{message}</span>:null}
 </span>
}
