import test from "node:test";
import assert from "node:assert/strict";
import { createVoiceService } from "./voice-service.mjs";
const offer="v=0\r\ns=-\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n";
const answer=offer;
function harness(){
 const requests=[];
 const service=createVoiceService({keyProvider:()=>"test-key",fetcher:async(url,options)=>{
   requests.push({url,options});
   if(url.endsWith("/hangup"))return new Response(null,{status:200});
   return new Response(answer,{status:201,headers:{location:"/v1/realtime/calls/rtc_test123"}});
 }});
 return {service,requests};
}
test("only valid microphone SDP creates a call",async()=>{
 const {service,requests}=harness();
 await assert.rejects(service.start("bad"),/SDP/);
 assert.equal(requests.length,0);
});
test("uses fixed endpoint and model and only returns SDP/id",async()=>{
 const {service,requests}=harness();
 const r=await service.start(offer);
 assert.deepEqual(r,{sdp:answer,callId:"rtc_test123"});
 assert.equal(requests[0].url,"https://api.openai.com/v1/realtime/calls");
 assert.equal(requests[0].options.body.get("sdp"),offer);
 const session=JSON.parse(requests[0].options.body.get("session"));
 assert.equal(session.model,"gpt-realtime-2.1-mini");
 assert.equal(session.audio.input.turn_detection.interrupt_response,false);
 assert.equal(session.audio.input.turn_detection.create_response,false);
 assert.equal(requests[0].options.redirect,"error");
 await service.stop(r.callId);
});
test("only one paid call at a time and hangup only known id",async()=>{
 const {service,requests}=harness();
 const r=await service.start(offer);
 await assert.rejects(service.start(offer),/already/);
 assert.equal(await service.stop("rtc_unknown"),false);
 assert.equal(requests.length,1);
 assert.equal(await service.stop(r.callId),true);
 assert.equal(requests[1].url,"https://api.openai.com/v1/realtime/calls/rtc_test123/hangup");
});
test("API failure produces no automatic retry or credential in error",async()=>{
 let n=0; const s=createVoiceService({keyProvider:()=>"secret-test",fetcher:async()=>{n++; return new Response("secret-test",{status:401});}});
 await assert.rejects(s.start(offer),/^Error: Realtime HTTP 401$/);
 assert.equal(n,1);
});
test("Mandarin dictation uses separate ASR language and domain context without inventing spoken words",async()=>{
 const {service,requests}=harness();const r=await service.start(offer);
 const audio=JSON.parse(requests[0].options.body.get("session")).audio.input;
 assert.equal(audio.transcription.model,"gpt-transcribe");
 assert.deepEqual(audio.transcription.languages,["zh","en"]);
 assert.equal("language" in audio.transcription,false);
 assert.match(audio.transcription.prompt,/普通话/);
 assert.match(audio.transcription.prompt,/简体中文/);
 assert.match(audio.transcription.prompt,/不补写/);
 for(const term of ["Pi Roam","Hermes","MCP","口播稿","纯音频","纯视频","音视频合成"])assert.ok(audio.transcription.keywords.includes(term));
 assert.ok(audio.turn_detection.silence_duration_ms>=1000);
 assert.ok(audio.turn_detection.prefix_padding_ms>=400);
 assert.equal(audio.turn_detection.create_response,false);
 assert.equal(audio.turn_detection.interrupt_response,false);
 await service.stop(r.callId);
});
