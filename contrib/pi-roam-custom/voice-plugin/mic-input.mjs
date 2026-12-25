// Microphone selection and read-only WebRTC statistics; no extra recording or upload.
export function audioInputs(devices){
 const inputs=[{id:'default',label:'系统默认麦克风'}];
 for(const d of devices??[]){
  if(d.kind!=='audioinput'||!d.deviceId||d.deviceId==='communications')continue;
  if(d.deviceId==='default'){if(d.label)inputs[0].label=d.label;continue;}
  if(!inputs.some(i=>i.id===d.deviceId))inputs.push({id:d.deviceId,label:d.label||'麦克风 '+inputs.length});
 }
 return inputs;
}
export function micConstraints(deviceId,raw,label=''){
 const clean=raw||/vb[- ]?audio|cable output|crossdesk|virtual (audio|microphone)/i.test(label||'');
 return {...(deviceId&&deviceId!=='default'?{deviceId:{exact:deviceId}}:{}),echoCancellation:!clean,noiseSuppression:!clean,autoGainControl:!clean};
}
export function readMicStats(report,prior={}){
 let level,bytes,energy,duration;
 for(const v of report.values()){
  if(v.type==='media-source'&&(v.kind==='audio'||v.mediaType==='audio')){
   if(Number.isFinite(v.audioLevel))level=Math.max(0,Math.min(1,v.audioLevel));
   if(Number.isFinite(v.totalAudioEnergy))energy=v.totalAudioEnergy;
   if(Number.isFinite(v.totalSamplesDuration))duration=v.totalSamplesDuration;
  }
  if(v.type==='outbound-rtp'&&(v.kind==='audio'||v.mediaType==='audio')&&Number.isFinite(v.bytesSent))bytes=(bytes??0)+v.bytesSent;
 }
 if(level===undefined&&Number.isFinite(energy)&&Number.isFinite(duration)&&Number.isFinite(prior.energy)&&Number.isFinite(prior.duration)&&duration>prior.duration)level=Math.min(1,Math.sqrt(Math.max(0,energy-prior.energy)/(duration-prior.duration)));
 return {level,bytes,energy,duration,sending:Number.isFinite(bytes)&&Number.isFinite(prior.bytes)&&bytes>prior.bytes};
}
