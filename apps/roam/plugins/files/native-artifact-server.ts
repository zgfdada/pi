import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { admitOwner, OneThing } from '@earendil-works/pi-roam/v1/server';
import { ThisDevice } from '@earendil-works/pi-roam/v1/environments';
import { NativeArtifactReveal } from './native-artifact-reveal.ts';
import { Files } from './contract.ts';

// Fixed Windows Shell API. The path is data passed through an environment variable, never shell syntax.
const SCRIPT=`
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class PiArtifactReveal {
 [DllImport("shell32.dll", CharSet=CharSet.Unicode, PreserveSig=true)]
 static extern int SHParseDisplayName(string name, IntPtr bind, out IntPtr pidl, uint flags, out uint attributes);
 [DllImport("shell32.dll", PreserveSig=true)]
 static extern int SHOpenFolderAndSelectItems(IntPtr pidl, uint count, IntPtr items, uint flags);
 public static void Reveal(string file) {
  IntPtr pidl; uint attributes;
  int hr=SHParseDisplayName(file, IntPtr.Zero, out pidl, 0, out attributes);
  if(hr<0)Marshal.ThrowExceptionForHR(hr);
  try { hr=SHOpenFolderAndSelectItems(pidl,0,IntPtr.Zero,0);if(hr<0)Marshal.ThrowExceptionForHR(hr); }
  finally { Marshal.FreeCoTaskMem(pidl); }
 }
}
"@
[PiArtifactReveal]::Reveal($env:PI_ROAM_NATIVE_REVEAL_FILE)
`;
export function revealNative(file:string,signal:AbortSignal|undefined):Promise<void>{
 if(process.platform!=='win32'||!(/^[a-zA-Z]:[\\/]/.test(file))||/[\x00-\x1f]/.test(file))return Promise.reject(Error('Native Windows Explorer is unavailable for this path.'));
 if(signal?.aborted)return Promise.reject(Error('Cancelled.'));
 const exe=join(process.env.SystemRoot??'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
 const encoded=Buffer.from(SCRIPT,'utf16le').toString('base64');
 return new Promise((resolve,reject)=>{
  const child=spawn(exe,['-NoLogo','-NoProfile','-NonInteractive','-STA','-EncodedCommand',encoded],{shell:false,windowsHide:true,env:{...process.env,PI_ROAM_NATIVE_REVEAL_FILE:file},stdio:'ignore'});
  let done=false;const finish=(error?:Error)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);error?reject(error):resolve()};
  const cancel=()=>{try{child.kill()}catch{}finish(Error('Cancelled.'))};const timer=setTimeout(()=>{try{child.kill()}catch{}finish(Error('Opening Windows Explorer timed out.'))},15000);
  signal?.addEventListener('abort',cancel,{once:true});child.on('error',()=>finish(Error('Could not launch Windows Explorer.')));child.on('exit',code=>finish(code===0?undefined:Error('Windows Explorer could not select the file.')));
 });
}
export function serveNativeArtifactReveal(host:any){
 host.serve(NativeArtifactReveal,(_params:any,_principal:any,_admitted:any,self:any)=>{
 const device=self.get(OneThing,{kind:ThisDevice.name}).thing;
 return {reveal:async({workspace,machine,path}:any,ctx:any)=>{
  // Refuse remote machines and non-owner callers; the native operation is never available to agents.
  if(String(device.value)!==String(machine)||process.platform!=='win32')throw Error('Native reveal is available only on this Windows device.');
  const files=await ctx.get(Files,{workspace,machine});
  try{const entry=await files.info({path},ctx);if(entry.kind!=='file')throw Error('The path is not a regular file.');
   await revealNative(entry.path,ctx.abortSignal);return {opened:entry.name};
  }finally{files.release()}
 }};},{admit:admitOwner});
}
