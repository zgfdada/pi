import { createCodingTools } from "@earendil-works/pi-roam/v1/worker";

/** Powershell is another spelling of the existing command capability, not a way around its switch. */
export function commandSwitch(name: string): string {
 return name === "powershell" ? "bash" : name;
}

/** Reuse the host's built-in bash tool schema/output bounds, but invoke PowerShell directly through the same env. */
export function backgroundPowerShell(options: { maxLines: number; maxBytes: number }) {
 const base = createCodingTools(options).tools?.find(tool => tool.name === "bash");
 if (!base) throw new Error("Host coding tools lack the command tool");
 return {
  ...base,
  name:"powershell",
  description:"Execute a PowerShell command in the current working directory through background pipes. Use for ordinary Windows file checks, scripts, media processing and non-interactive commands. Returns combined stdout/stderr with the normal coding-tool output limits and optional timeout; no terminal pane opens.",
  async execute(args: {command:string; timeout?:number}, api: any, context:any) {
   const timeout=args.timeout;
   if(timeout!==undefined&&(!Number.isFinite(timeout)||timeout<=0||timeout>2147483.647)) throw Error("Invalid timeout (seconds)");
   if(!api.env)throw Error("No execution environment");
   const env=api.env;
   const script="try { [Console]::OutputEncoding=[System.Text.Encoding]::UTF8 } catch {}\n"+args.command;
   let result:any;
   for(const exe of ["pwsh","powershell"]){
    result=await env.exec([exe,"-NoProfile","-NonInteractive","-Command",script],{
     cwd:env.cwd,env:{POWERSHELL_TELEMETRY_OPTOUT:"1"},inheritEnv:true,
     ...(timeout===undefined?{}:{timeout}),onOutput:(text:string,_context:any,info:any)=>api.output(text,info.skipped),
     spill:{afterBytes:options.maxBytes,afterLines:options.maxLines},...(api.outputWindow===undefined?{}:{window:api.outputWindow}),
    },context);
    if(result.ok||result.error.code!=="spawn_error")break;
   }
   if(!result)throw Error("No PowerShell executable");
   const spillPath=result.ok?result.value.spillPath:result.error.spillPath;
   if(spillPath!==undefined)api.diagnostic({severity:"info",code:"full_output",message:`Full output: ${spillPath}`});
   if(!result.ok){if(result.error.code==="timeout")throw Error(`Command timed out after ${timeout} seconds`);throw result.error;}
   const exitCode=result.value.exitCode,retained=api.retainedOutput();
   const structuredOutput={output:retained.text,truncated:retained.truncated,...(spillPath===undefined?{}:{fullOutputPath:spillPath}),exitCode};
   return exitCode===0?{structuredOutput}:{structuredOutput,isError:true,diagnostics:[{severity:"error",code:"exit_code",message:`Command exited with code ${exitCode}`}]};
  }
 };
}
