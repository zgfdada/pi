import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {pathToFileURL} from "node:url";
import test from "node:test";
import { stripTypeScriptTypes } from "node:module";

const root = process.env.PI_ROAM_PLUGIN_ROOT;
if (!root) throw new Error("Set PI_ROAM_PLUGIN_ROOT to Pi's plugins folder.");
const src = (file) => readFile(path.join(root,file),"utf8");

test("Agent terminal open no longer asks the browser to show the pane", async()=>{
   const code = await src("terminals/tools.ts");
   assert.doesNotMatch(code,/\.showPart\s*\(/);
});
test("Agent terminal cards do not auto-display outside expanded steps",async()=>{
   const code=await src("terminals/tool-cards.tsx");
   assert.doesNotMatch(code,/standalone:\s*true/);
});
test("backend PowerShell shares the bash switch, and executes real commands",async()=>{
   const code=await src("tools/worker.ts");
   assert.match(code,/commandSwitch\(tool\.name\)/);
   assert.equal((code.match(/commandSwitch\(tool\.name\)/g)||[]).length,2,"both catalog and execution enforce switch");
   const durableTools=pathToFileURL(path.resolve(root,"..","dist","src","api","v1","worker.js")).href;
   const body=stripTypeScriptTypes((await src("tools/background-shell.ts")).replace("@earendil-works/pi-roam/v1/worker",durableTools));
   const helper=await import("data:text/javascript;base64,"+Buffer.from(body).toString("base64"));
   assert.equal(helper.commandSwitch("powershell"),"bash");
   assert.equal(helper.commandSwitch("bash"),"bash");
   assert.equal(helper.commandSwitch("read"),"read");
   const tool=helper.backgroundPowerShell({maxLines:100,maxBytes:4096});
   assert.equal(tool.name,"powershell");
   const nodeEnvPath=path.resolve(root,"..","..","pi-durable","dist","env","node.js");
   const {NodeExecutionEnv}=await import(pathToFileURL(nodeEnvPath));
   const env=new NodeExecutionEnv({cwd:process.cwd()});
   let output="";
   const api={env,output:(text)=>{output+=text;},diagnostic:()=>{},retainedOutput:()=>({text:output,truncated:false})};
   const outcome=await tool.execute({command:"Write-Output 'background-shell-ok'; exit 0",timeout:15},api,{});
   assert.equal(outcome.structuredOutput.exitCode,0);
   assert.match(outcome.structuredOutput.output,/background-shell-ok/);
   output="";
   const nonzero=await tool.execute({command:"Write-Output 'background-error'; exit 7",timeout:15},api,{});
   assert.equal(nonzero.isError,true);
   assert.equal(nonzero.structuredOutput.exitCode,7);
   assert.match(nonzero.structuredOutput.output,/background-error/);
});
