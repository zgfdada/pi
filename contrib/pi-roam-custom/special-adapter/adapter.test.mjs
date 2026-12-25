import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {EventEmitter} from 'node:events';
import {createJobs,workerMain} from './jobs.mjs';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createAdapter,apiTransport,pcmToWav,realtimeTts,MCP_TOOLS} from './adapter.mjs';
const base=await fs.mkdtemp(path.join(os.tmpdir(),'pi-roam-adapter-mock-'));
const input=path.join(base,'inputs');await fs.mkdir(input);
const png=Buffer.from('89504e470d0a1a0a00000000','hex');
const wav=pcmToWav(Buffer.alloc(48,4));
await fs.writeFile(path.join(input,'source.png'),png);
await fs.writeFile(path.join(input,'speech.wav'),wav);
let calls=[];
const fixtures={
 '/responses':{status:'completed',output:[{content:[{type:'output_text',text:'test voice'}]}]},
 '/models':{data:[{id:'gpt-image-2.6-flare'},{id:'gpt-6-luna'},{id:'text-embedding-3-small'}]},
 '/images/generations':{data:[{b64_json:png.toString('base64')}],usage:{total_tokens:2}},
 '/images/edits':{data:[{b64_json:png.toString('base64')}]},
 '/audio/speech':wav,
 '/audio/transcriptions':{text:'test voice'},
 '/decisions':{answers:[{name:'result',type:'predicate',probability:0.99}]},
 '/embeddings':{data:[{embedding:[0.1,0.2,0.3]}]},
 '/moderations':{results:[{flagged:false}]},
 '/chat/completions':{choices:[{message:{audio:{data:wav.toString('base64'),transcript:'test'}}}]}
};
const http=async(endpoint,body,opts)=>{calls.push({endpoint,body,opts});return {data:fixtures[endpoint],request_id:'mock'}};
const tts=async(input,model,voice)=>{calls.push({endpoint:'ws',input,model,voice});return {data:wav,request_id:'mock'}};
const run=createAdapter({base,http,tts});
const good=async(name,args)=>{const r=await run(name,args);assert.equal(r.isError,false,JSON.stringify(r));return r.structuredContent};
test('catalog intersects actual returned IDs',async()=>{const r=await good('list_models',{});assert.deepEqual(r.adapter_models.image,['gpt-image-2.6-flare']);assert.equal(r.visible_model_count,3)});
test('image generation single low-quality PNG and unique safe output',async()=>{const r=await good('generate_image',{prompt:'red square'});assert.equal(calls.at(-1).endpoint,'/images/generations');assert.equal(calls.at(-1).body.n,1);assert.equal(calls.at(-1).body.quality,'low');assert.deepEqual(await fs.readFile(r.file),png)});
test('image edit uses multipart file, preserves original',async()=>{const r=await good('edit_image',{prompt:'blue square',image_path:'source.png'});const msg=calls.at(-1);assert.equal(msg.endpoint,'/images/edits');assert.equal(msg.body.get('image').type,'image/png');assert.equal(msg.body.get('model'),'gpt-image-2.6-flare');assert.deepEqual(await fs.readFile(path.join(input,'source.png')),png);assert.notEqual(r.file,path.join(input,'source.png'))});
test('outside file, traversal, malicious URL, invalid type fail before API',async()=>{const n=calls.length;for(const value of ['../outside.png','https://example.com/file.png',path.join(os.homedir(),'secret.png'),'speech.wav']){const r=await run('edit_image',{prompt:'x',image_path:value});assert.equal(r.isError,true)}assert.equal(calls.length,n)});
test('TTS current default uses realtime, legacy explicit endpoint WAV',async()=>{const r=await good('text_to_speech',{input:'test speech'});assert.equal(calls.at(-1).endpoint,'ws');assert.equal(r.model,'gpt-realtime-2.1-mini');assert.match(r.disclosure,/AI-generated/);await good('text_to_speech',{model:'gpt-4o-mini-tts',input:'test'});assert.equal(calls.at(-1).endpoint,'/audio/speech')});
test('transcription sends multipart audio',async()=>{const r=await good('transcribe_audio',{audio_path:'speech.wav',language:'en'});assert.equal(r.text,'test voice');assert.equal(calls.at(-1).body.get('file').type,'audio/wav')});
test('three classification types use Decisions endpoint shape and blocks duplicate choices',async()=>{await good('classify',{input:'2',question:'equals 2?'});assert.equal(calls.at(-1).body.questions[0].type,'predicate');await good('classify',{input:'red',question:'color?',type:'choice',choices:['red','blue']});assert.deepEqual(calls.at(-1).body.questions[0].choices,[{value:'red'},{value:'blue'}]);await good('classify',{input:'good',question:'quality?',type:'score',levels:['bad','good']});assert.deepEqual(calls.at(-1).body.questions[0].levels,[{label:'bad'},{label:'good'}]);assert.equal((await run('classify',{input:'x',question:'x',type:'choice',choices:['x','x']})).isError,true)});
test('embedding stores all values, validates and optionally returns small vector',async()=>{const r=await good('embed',{input:'hello',dimensions:3,inline:true});assert.equal(r.dimensions,3);assert.deepEqual(r.embedding,[0.1,0.2,0.3]);assert.equal(calls.at(-1).body.dimensions,3);assert.deepEqual(JSON.parse(await fs.readFile(r.file,'utf8')).embedding,r.embedding)});
test('moderation request uses dedicated endpoint',async()=>{const r=await good('moderate',{input:'ordinary test'});assert.equal(calls.at(-1).endpoint,'/moderations');assert.equal(r.results[0].flagged,false)});
test('audio understanding sends typed inline file and no stored response',async()=>{const r=await good('analyze_audio',{audio_path:'speech.wav',prompt:'What words?'});assert.equal(r.text,'test voice');assert.equal(calls.at(-1).endpoint,'/responses');assert.match(calls.at(-1).body.input[0].content[0].audio_url,/^data:audio\/wav;base64,/);assert.equal(calls.at(-1).body.store,false)});
test('audio chat returns WAV and transcript',async()=>{const r=await good('audio_chat',{prompt:'Reply test',audio_path:'speech.wav'});assert.equal(calls.at(-1).endpoint,'/chat/completions');assert.equal(r.transcript,'test');assert.equal(calls.at(-1).body.messages[0].content[2].input_audio.format,'wav');assert.equal(r.input_transcript,'test voice');assert.equal(calls.at(-1).body.store,false);assert.deepEqual(await fs.readFile(r.file),wav)});
test('unknown endpoint, model and argument refused; errors do not leak secret',async()=>{const n=calls.length;assert.equal((await run('generate_image',{prompt:'x',model:'wrong'})).isError,true);assert.equal((await run('generate_image',{prompt:'x',n:20})).isError,true);assert.equal(calls.length,n);let reqCount=0;const tx=apiTransport(async(url,opts)=>{reqCount++;assert.equal(url,'https://api.openai.com/v1/decisions');assert.equal(opts.redirect,'error');return new Response(JSON.stringify({error:{code:'invalid_api_key',message:'sensitive-key-data'}}),{status:401,headers:{'x-request-id':'test'}})},()=> 'sk-mock');await assert.rejects(()=>tx('/decisions',{}),e=>e.message.includes('401')&&!e.message.includes('sensitive-key-data'));await assert.rejects(()=>tx('https://evil.invalid',{}));assert.equal(reqCount,1)});
test('realtime websocket protocol produces WAV on completed response, no retry',async()=>{class Mock extends EventEmitter{constructor(url,opts){super();assert.match(url,/^wss:\/\/api\.openai\.com\/v1\/realtime\?/);assert.equal(opts.followRedirects,false);setImmediate(()=>this.emit('open'))}send(raw){const m=JSON.parse(raw);if(m.type==='session.update')setImmediate(()=>this.emit('message',Buffer.from(JSON.stringify({type:'session.updated'}))));if(m.type==='response.create')setImmediate(()=>{this.emit('message',Buffer.from(JSON.stringify({type:'response.output_audio.delta',delta:Buffer.alloc(48,4).toString('base64')})));this.emit('message',Buffer.from(JSON.stringify({type:'response.done',response:{status:'completed',id:'mock',usage:{}}})))})}close(){}}const r=await realtimeTts('test','gpt-realtime-2.1-mini','alloy',{keyProvider:()=> 'sk-mock',WebSocket:Mock});assert.deepEqual(r.data,wav)});
test('MCP STDIO actual child handshake and tools list without network/key access',async()=>{const file=fileURLToPath(new URL('./adapter.mjs',import.meta.url));const proc=spawn(process.execPath,[file],{stdio:['pipe','pipe','pipe'],windowsHide:true});let lines=[];let buf='';try{const p=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('MCP handshake timeout')),5000);proc.stdout.on('data',data=>{buf+=data;let at;while((at=buf.indexOf('\n'))>=0){const s=buf.slice(0,at);buf=buf.slice(at+1);lines.push(JSON.parse(s));if(lines.length===2){clearTimeout(timer);resolve()}}});proc.once('error',reject)});proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'test',version:'1'}}})+'\n');proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id:2,method:'tools/list',params:{}})+'\n');await p;assert.equal(lines.find(l=>l.id===1).result.serverInfo.name,'hermes-openai-special');assert.equal(lines.find(l=>l.id===2).result.tools.length,MCP_TOOLS.length)}finally{proc.stdin.end();proc.kill()}});
test.after(async()=>{const resolved=await fs.realpath(base),tmp=await fs.realpath(os.tmpdir());assert.equal(path.dirname(resolved),tmp);assert.match(path.basename(resolved),/^pi-roam-adapter-mock-/);await fs.rm(resolved,{recursive:true,force:true})});

test('durable jobs submit once, persist status, and return completed output without a second paid call',async()=>{
 const root=path.join(base,'jobs-test');let calls=0;
 const fakeSpawn=(_exe,args)=>{const child=new EventEmitter();child.unref=()=>{};setTimeout(()=>workerMain(args[1],args[2],async(tool,a)=>{calls++;await new Promise(resolve=>setTimeout(resolve,6500));return {isError:false,content:[{type:'text',text:'done'}],structuredContent:{model:'mock',request_id:'unique'}}}),20);return child};
 const opts={root,worker:'mock',base,spawnChild:fakeSpawn,validate:()=>{},allowed:new Set(['generate_image'])},jobs=createJobs(opts),r=await jobs.enqueue('generate_image',{prompt:'mock'});
 assert.equal(r.isError,false);assert.equal(r.structuredContent.status,'running');const id=r.structuredContent.job_id;
 const resumed=createJobs(opts);const complete=await resumed.status(id,3);
 assert.equal(complete.structuredContent.status,'completed');assert.equal(complete.structuredContent.request_id,'unique');
 assert.equal((await resumed.status(id)).structuredContent.request_id,'unique');assert.equal(calls,1);
 const saved=JSON.parse(await fs.readFile(path.join(root,id+'.json'),'utf8'));assert.equal(saved.args,undefined);assert.equal((await resumed.status('../escape')).isError,true);
});
test('job cancellation before worker begins never calls paid API',async()=>{
 const root=path.join(base,'jobs-cancel');let started=0;
 const id='11111111-1111-4111-8111-111111111111';
 await fs.mkdir(root);await fs.writeFile(path.join(root,id+'.json'),JSON.stringify({id,tool:'generate_image',args:{prompt:'mock'},created_ms:Date.now(),status:'queued'}));
 const jobs=createJobs({root,worker:'mock',base,validate:()=>{},allowed:new Set(['generate_image'])});
 assert.equal((await jobs.cancel(id)).structuredContent.status,'cancel_requested');
 await workerMain(root,id,async()=>{started++;return {isError:false,content:[],structuredContent:{}}});
 assert.equal((await jobs.status(id)).structuredContent.status,'cancelled');assert.equal(started,0)
});

test('trusted workspace scope saves generated media and JSON directly under download',async()=>{
 const work=path.join(base,'session work');await fs.mkdir(work);
 const other=path.join(base,'other session');await fs.mkdir(other);
 const g=await run('generate_image',{prompt:'mock'},undefined,work);assert.equal(g.isError,false,JSON.stringify(g));assert.equal(path.dirname(g.structuredContent.file),path.join(work,'download'));
 const speech=await run('text_to_speech',{input:'test'},undefined,work);assert.equal(speech.isError,false,JSON.stringify(speech));assert.equal(path.dirname(speech.structuredContent.file),path.join(work,'download'));
 const embedding=await run('embed',{input:'test'},undefined,other);assert.equal(embedding.isError,false,JSON.stringify(embedding));assert.equal(path.dirname(embedding.structuredContent.file),path.join(other,'download'));
 const edited=await run('edit_image',{prompt:'edit',image_path:g.structuredContent.file},undefined,work);assert.equal(edited.isError,false,JSON.stringify(edited));assert.equal(path.dirname(edited.structuredContent.file),path.join(work,'download'));
 const refused=await run('edit_image',{prompt:'edit',image_path:g.structuredContent.file},undefined,other);assert.equal(refused.isError,true);
 const spoof=await run('generate_image',{prompt:'mock',__pi_artifact_directory:other},undefined,work);assert.equal(spoof.isError,true);
});
test('invalid directory alias is rejected before any paid operation',async()=>{
 const work=path.join(base,'alias destination');const other=path.join(base,'outside');await fs.mkdir(work);await fs.mkdir(other);await fs.symlink(other,path.join(work,'download'),'junction');const before=calls.length;
 const result=await run('generate_image',{prompt:'mock'},undefined,work);assert.equal(result.isError,true);assert.equal(calls.length,before);
});
test('narrated-video workflow creates three scoped artifacts with a single speech call',async()=>{
 const work=path.join(base,'narrated test'); await fs.mkdir(work);
 let speechCalls=0,videoCalls=0;
 const mockVideo=async({visual,audio,bin})=>{videoCalls++;assert.equal(bin,'mock-ffmpeg');assert.equal(visual.name,'source.png');assert.deepEqual(audio.data,wav);return {silent:Buffer.from('silent MP4'),combined:Buffer.from('narrated MP4'),mode:'local-image-motion'}};
 const local=createAdapter({base,http,tts:async()=>{speechCalls++;return {data:wav,request_id:'mock'}},video:mockVideo,videoBinary:async()=>'mock-ffmpeg'});
 const result=await local('create_narrated_video',{visual_path:'source.png',input:'test narration'},undefined,work);
 assert.equal(result.isError,false,JSON.stringify(result));assert.equal(speechCalls,1);assert.equal(videoCalls,1);
 for(const key of ['audio','silent_video','narrated_video']){const f=result.structuredContent[key];assert.equal(path.dirname(f.file),path.join(work,'download'));assert.equal((await fs.stat(f.file)).size,f.bytes);assert.match(f.markdown_link,/file:/)}
 assert.match(result.structuredContent.disclosure,/Not an AI-generated/);
 const follow=await local('compose_video',{visual_path:'source.png',audio_path:result.structuredContent.audio.file},undefined,work);
 assert.equal(follow.isError,false);assert.equal(speechCalls,1);assert.equal(videoCalls,2);
});
test('failed local video preserves the WAV and never repeats speech; missing encoder bills nothing',async()=>{
 const work=path.join(base,'partial test');await fs.mkdir(work);
 let speechCalls=0;
 const tts=async()=>{speechCalls++;return {data:wav}};
 const missing=createAdapter({base,http,tts,videoBinary:async()=>{throw Error('missing')}});
 assert.equal((await missing('create_narrated_video',{visual_path:'source.png',input:'test'},undefined,work)).isError,true);assert.equal(speechCalls,0);
 const partial=createAdapter({base,http,tts,videoBinary:async()=>'mock',video:async()=>{throw Error('failure')}});
 const r=await partial('create_narrated_video',{visual_path:'source.png',input:'test'},undefined,work);
 assert.equal(r.isError,true);assert.equal(speechCalls,1);assert.deepEqual(await fs.readFile(r.structuredContent.audio.file),wav);
});
