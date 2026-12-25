import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOME=path.dirname(fileURLToPath(import.meta.url));
export async function ffmpegExecutable(){
 const configured=process.env.PI_ROAM_FFMPEG;
 const binary=configured || path.join(HOME,'local-deps','imageio_ffmpeg','binaries',process.platform==='win32'?'ffmpeg-win-x86_64-v7.1.exe':'ffmpeg-linux-x86_64-v7.0.2');
 if(!path.isAbsolute(binary))throw Error('FFmpeg path must be absolute.');
 const st=await fs.stat(binary).catch(()=>null);
 if(!st?.isFile())throw Error('Local FFmpeg is unavailable; configure PI_ROAM_FFMPEG or install the bundled dependency.');
 return binary;
}
function ffmpeg(bin,args,signal){
 return new Promise((resolve,reject)=>{
  const child=spawn(bin,['-nostdin','-hide_banner','-loglevel','error','-n',...args],{windowsHide:true,shell:false,stdio:['ignore','ignore','pipe'],signal});
  let error='';child.stderr.on('data',d=>{if(error.length<10000)error+=d.toString()});
  const timer=setTimeout(()=>child.kill(),160000);
  child.once('error',e=>{clearTimeout(timer);reject(e)});
  child.once('close',code=>{clearTimeout(timer);if(code===0)resolve();else reject(Error('Local FFmpeg failed (exit '+code+').'))});
 });
}
const isMp4=b=>b.length>12&&b.toString('ascii',4,8)==='ftyp';
export async function renderVideos({visual,audio,signal,bin}){
 bin=bin??await ffmpegExecutable();
 const visualExt=path.extname(visual.name).toLowerCase(),audioExt=path.extname(audio.name).toLowerCase();
 if(!['.png','.jpg','.jpeg','.webp','.mp4'].includes(visualExt)||!['.wav','.mp3','.m4a','.flac','.ogg'].includes(audioExt))throw Error('Unsupported local media types.');
 const stage=await fs.mkdtemp(path.join(os.tmpdir(),'pi-roam-video-'));
 try{
  const v=path.join(stage,'visual'+visualExt),a=path.join(stage,'audio'+audioExt),combined=path.join(stage,'combined.mp4'),silent=path.join(stage,'silent.mp4');
  await fs.writeFile(v,visual.data,{flag:'wx'});await fs.writeFile(a,audio.data,{flag:'wx'});
  const still=visualExt!=='.mp4';
  const baseFilter='scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1';
  const filter=baseFilter+(still?",zoompan=z='min(zoom+0.0007,1.12)':d=1:s=1280x720:fps=24":',fps=24')+',format=yuv420p';
  await ffmpeg(bin,[...(still?['-loop','1','-framerate','24']:['-stream_loop','-1']),'-i',v,'-i',a,'-map','0:v:0','-map','1:a:0','-vf',filter,'-c:v','libx264','-preset','veryfast','-crf','23','-threads','2','-c:a','aac','-b:a','128k','-shortest','-movflags','+faststart',combined],signal);
  await ffmpeg(bin,['-i',combined,'-map','0:v:0','-c:v','copy','-an','-movflags','+faststart',silent],signal);
  const c=await fs.readFile(combined),s=await fs.readFile(silent);
  if(!isMp4(c)||!isMp4(s)||c.length>50*1024*1024||s.length>50*1024*1024)throw Error('Invalid or oversized local video output.');
  return {combined:c,silent:s,mode:still?'local-image-motion':'local-video-composition'};
 }finally{
  const real=await fs.realpath(stage),tmp=await fs.realpath(os.tmpdir());
  if(path.dirname(real)===tmp&&path.basename(real).startsWith('pi-roam-video-'))await fs.rm(real,{recursive:true,force:true});
 }
}
