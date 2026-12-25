import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {resolve,sep} from "node:path";
if(!process.argv[2]||!process.argv[3])throw Error("Usage: node verify-engine.mjs <pi-durable dist/harness directory> <patched context-budget.ts>");
const {changeBudget,longDefaultSettings,LONG_PROVIDER_ID}=await import(pathToFileURL(resolve(process.argv[3])));
const root=resolve(process.argv[2])+sep;
const {compactionPolicy}=await import(pathToFileURL(root+"compaction.js"));
const generation=readFileSync(root+"generation.js","utf8");
const implementation=generation.match(/function thresholdCompaction\([^]*?\n\}/)[0];
const threshold=new Function("estimateContext","selectCut",implementation+";return thresholdCompaction")((view)=>view.tokens,()=>1);
const key=LONG_PROVIDER_ID+"/gpt-6-luna", model={provider:LONG_PROVIDER_ID,modelId:"gpt-6-luna"}, defaults={compaction:{enabled:true,reserveTokens:16384,keepRecentTokens:20000,backgroundTokens:32768,...longDefaultSettings([key])}};
for(const [preset,target] of [[128000,128000],[272000,222848],[512000,512000],[1000000,889232],["max",922000]]){
 const selection=changeBudget(null,key,1050000,preset);
 const policy=compactionPolicy(defaults,model,selection??undefined);
 assert.equal(1050000-policy.reserveTokens-policy.backgroundTokens,target);
 assert.equal(threshold({tokens:target},null,1050000,policy),undefined);
 assert.equal(threshold({tokens:target+1},null,1050000,policy),preset==="max"?"blocking":"background");
 if(target>272000) assert.equal(threshold({tokens:272001},null,1050000,policy),undefined);
 console.log(`${preset}: measured boundary ${target}, next token ${threshold({tokens:target+1},null,1050000,policy)}, pass`);
}
