import {plugin,method,obj,str,bool,Server} from "@earendil-works/pi-roam/v1";
export const voicePlugin=plugin("zt.hermes-voice");
export const Voice=voicePlugin.remote("agent-call",{
 version:1,params:{},hostAddress:()=>Server(),admission:obj({}),state:{},
 methods:{
  start:method(obj({sdp:str({max:64000})}),obj({sdp:str({max:64000}),callId:str({max:205})})),
  stop:method(obj({callId:str({max:205})}),obj({stopped:bool()}))
 }
});
