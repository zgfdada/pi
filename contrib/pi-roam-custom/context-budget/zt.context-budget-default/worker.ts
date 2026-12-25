import {defineFacet} from "@earendil-works/pi-roam/v1";
import {HarnessSettings} from "@earendil-works/pi-roam/v1/worker/harness";
import {LONG_MODEL_IDS, ECONOMY_POLICY, LONG_PROVIDER_ID} from "./policy.ts";
export default defineFacet((_host,self)=>{
  if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(LONG_PROVIDER_ID)) self.contribute(HarnessSettings,{compaction:{modelOverrides:Object.fromEntries(LONG_MODEL_IDS.map(id=>[LONG_PROVIDER_ID+"/"+id, ECONOMY_POLICY]))}});
});
