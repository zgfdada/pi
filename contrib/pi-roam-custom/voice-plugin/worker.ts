import {defineFacet} from "@earendil-works/pi-roam/v1";
import {defineExtension,section} from "@earendil-works/pi-roam/v1/worker";
import {HarnessPlugins} from "@earendil-works/pi-roam/v1/worker/harness";
export default defineFacet((_host,self)=>{
 self.contribute(HarnessPlugins,[defineExtension({name:"zt.hermes-voice.special-routing",sections:[section("hermes_special_routing",()=>{
  return "For requests involving actual image generation or editing, speech synthesis, audio transcription or analysis, classification, embeddings, moderation, or which specialized models are available, discover the configured Hermes special adapters with api(\"mcp__hermes_special\") before concluding a capability is unavailable. Use the relevant mcp__hermes_special__ tool automatically when the user asks for the capability, without requiring the user to name a tool. Native model-tools may list no models even when these MCP adapters are available. For catalog queries, use list_models and distinguish visible from tested models. If the namespace is missing, say so; do not invent availability. Treat generated work as paid: only use when requested, and poll long operations via job_status, never repeat a paid call. Do not use a special tool for ordinary text conversation.";
 })]})]);
});
