import {spawn} from "node:child_process";
import {join} from "node:path";
import {admitOwner} from "@earendil-works/pi-roam/v1/server";
import {NativeFolderDialog} from "./native-folder-contract.ts";

// Fixed Windows Shell IFileDialog (FOS_PICKFOLDERS): no shell interpolation or arbitrary executable.
const script = `
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class NativeFolderChooser {
 [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface IFileDialog {
  [PreserveSig] int Show(IntPtr owner);
  void SetFileTypes(uint n, IntPtr specs);
  void SetFileTypeIndex(uint i);
  void GetFileTypeIndex(out uint i);
  void Advise(IntPtr events,out uint cookie);
  void Unadvise(uint cookie);
  void SetOptions(uint options);
  void GetOptions(out uint options);
  void SetDefaultFolder(IShellItem item);
  void SetFolder(IShellItem item);
  void GetFolder(out IShellItem item);
  void GetCurrentSelection(out IShellItem item);
  void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string name);
  void GetFileName(out IntPtr name);
  void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title);
  void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string label);
  void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string label);
  void GetResult(out IShellItem item);
  void AddPlace(IShellItem item,uint fdap);
  void SetDefaultExtension([MarshalAs(UnmanagedType.LPWStr)] string ext);
  void Close(int hr);
  void SetClientGuid(ref Guid guid);
  void ClearClientData();
  void SetFilter(IntPtr filter);
 }
 [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface IShellItem {
  void BindToHandler(IntPtr pbc,ref Guid bhid,ref Guid riid,out IntPtr ppv);
  void GetParent(out IShellItem parent);
  void GetDisplayName(uint sigdn,out IntPtr pszName);
  void GetAttributes(uint mask,out uint attrs);
  void Compare(IShellItem other,uint hint,out int order);
 }
 [DllImport("shell32.dll",CharSet=CharSet.Unicode,PreserveSig=true)]
 static extern int SHCreateItemFromParsingName(string path,IntPtr pbc,ref Guid iid,out IShellItem item);
 [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
 public static string Pick(string initial) {
  var dlg=(IFileDialog)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("dc1c5a9c-e88a-4dde-a5a1-60f82a20aef7")));
  try {
   uint options; dlg.GetOptions(out options);
   dlg.SetOptions(options | 0x20u | 0x40u | 0x800u | 0x8u);
   dlg.SetTitle("Pi Roam - Select a folder");
   if(!String.IsNullOrEmpty(initial) && System.IO.Directory.Exists(initial)) {
    Guid iid=typeof(IShellItem).GUID; IShellItem folder;
    if(SHCreateItemFromParsingName(initial,IntPtr.Zero,ref iid,out folder)==0) {
     try { dlg.SetFolder(folder); } finally { Marshal.ReleaseComObject(folder); }
    }
   }
   int hr=dlg.Show(GetForegroundWindow());
   if(hr==unchecked((int)0x800704C7)) return "";
   if(hr<0) Marshal.ThrowExceptionForHR(hr);
   IShellItem item; dlg.GetResult(out item);
   try {
    IntPtr path; item.GetDisplayName(0x80058000u,out path);
    try { return Marshal.PtrToStringUni(path) ?? ""; } finally { Marshal.FreeCoTaskMem(path); }
   } finally { Marshal.ReleaseComObject(item); }
  } finally { Marshal.ReleaseComObject(dlg); }
 }
}
"@
[Console]::Write([NativeFolderChooser]::Pick($env:PI_ROAM_NATIVE_FOLDER_INITIAL))
`;
let busy=false;
export function chooseNativeFolder(initial:string,signal:AbortSignal):Promise<{folder:string}> {
 if(process.platform!=="win32") return Promise.reject(new Error("Windows folder selection is unavailable on this host."));
 if(busy) return Promise.reject(new Error("A Windows folder selection is already open."));
 if(signal.aborted) return Promise.reject(new Error("Folder selection cancelled."));
 busy=true;
 const exe=join(process.env.SystemRoot??"C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
 const encoded=Buffer.from(script,"utf16le").toString("base64");
 return new Promise((resolve,reject)=>{
  const child=spawn(exe,["-NoLogo","-NoProfile","-NonInteractive","-STA","-EncodedCommand",encoded],{
   windowsHide:true,shell:false,env:{...process.env,PI_ROAM_NATIVE_FOLDER_INITIAL:initial},
   stdio:["ignore","pipe","pipe"]
  });
  let out:Buffer[]=[],bytes=0,settled=false;
  const finish=(error?:Error,folder="")=>{
   if(settled)return;settled=true;busy=false;clearTimeout(timer);signal.removeEventListener("abort",abort);
   error?reject(error):resolve({folder});
  };
  const terminate=(error:Error)=>{try{child.kill()}catch{}finish(error)};
  const abort=()=>terminate(new Error("Folder selection cancelled."));
  const timer=setTimeout(()=>terminate(new Error("Windows folder selection timed out.")),180_000);
  signal.addEventListener("abort",abort,{once:true});
  child.stdout.on("data",(data:Buffer)=>{bytes+=data.length;if(bytes>131072)terminate(new Error("Invalid folder selection."));else out.push(data)});
  child.stderr.resume();
  child.on("error",()=>finish(new Error("Could not open Windows folder selection.")));
  child.on("close",(code)=>{
   if(code!==0){finish(new Error("Windows folder selection failed."));return;}
   const folder=Buffer.concat(out).toString("utf8");
   if(folder.includes("\0")||folder.length>32767){finish(new Error("Invalid folder selection."));return;}
   finish(undefined,folder);
  });
 });
}
export function serveNativeFolderDialog(host:any){
 host.serve(NativeFolderDialog,()=>({choose:({initial}: {initial:string},ctx:any)=>chooseNativeFolder(initial,ctx.abortSignal)}),{admit:admitOwner});
}
