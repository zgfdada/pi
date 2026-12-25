import {plugin,method,obj,str,bool,opt,oneOf,Server} from "@earendil-works/pi-roam/v1";
export const voicePlugin=plugin("zt.hermes-voice");
export const Voice=voicePlugin.remote("call",{
 version:1,params:{},hostAddress:()=>Server(),admission:obj({}),state:{},
 methods:{
  start:method(obj({sdp:str({max:64000}),mode:opt(oneOf("agent","standalone"))}),obj({sdp:str({max:64000}),callId:str({max:205})})),
  stop:method(obj({callId:str({max:205})}),obj({stopped:bool()}))
 }
});
