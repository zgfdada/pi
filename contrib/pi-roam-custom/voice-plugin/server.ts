import {defineFacet} from "@earendil-works/pi-roam/v1";
import {admitOwner} from "@earendil-works/pi-roam/v1/server";
import {Voice} from "./contract.ts";
import {createVoiceService} from "./voice-service.mjs";
const service=createVoiceService();
export default defineFacet(host=>{
 host.serve(Voice,()=>({
  start:({sdp,mode},ctx)=>service.start(sdp,ctx.abortSignal,mode),
  stop:async({callId})=>({stopped:await service.stop(callId)})
 }),{admit:admitOwner});
});
