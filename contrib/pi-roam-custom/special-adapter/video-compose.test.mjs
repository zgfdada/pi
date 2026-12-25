import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {renderVideos,ffmpegExecutable} from './video-compose.mjs';
import {pcmToWav} from './adapter.mjs';
test('real local FFmpeg renders a playable silent MP4 plus matching audio/video without API',async t=>{
 let bin;try{bin=await ffmpegExecutable()}catch{return t.skip('Install/configure local FFmpeg to run integration test')}
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pi-roam-video-test-'));
 try{
  const png=path.join(dir,'source.png');
  const mk=spawnSync(bin,['-nostdin','-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=red:s=320x240','-frames:v','1','-threads','1',png],{windowsHide:true,encoding:'utf8'});assert.equal(mk.status,0,mk.stderr);
  const audio=pcmToWav(Buffer.alloc(24000*2));
  const result=await renderVideos({visual:{name:'source.png',data:await fs.readFile(png)},audio:{name:'speech.wav',data:audio},bin});
  assert.equal(result.mode,'local-image-motion');
  for(const [key,expected]of [['silent',false],['combined',true]]){
   const f=path.join(dir,key+'.mp4');await fs.writeFile(f,result[key]);const r=spawnSync(bin,['-nostdin','-hide_banner','-i',f,'-f','null','-'],{windowsHide:true,encoding:'utf8'});assert.equal(r.status,0,r.stderr);assert.match(r.stderr,/Video: h264/);assert.equal(/Audio: aac/.test(r.stderr),expected);assert.match(r.stderr,/Duration: 00:00:01/);
  }
 }finally{const real=await fs.realpath(dir),tmp=await fs.realpath(os.tmpdir());if(path.dirname(real)===tmp&&path.basename(real).startsWith('pi-roam-video-test-'))await fs.rm(real,{recursive:true,force:true})}
});
