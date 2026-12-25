import {method,obj,str,Server} from "@earendil-works/pi-roam/v1";
import {sessionsPlugin} from "./plugin.ts";
export const NativeFolderDialog=sessionsPlugin.remote("windows-folder-dialog",{
  version:1,params:{},hostAddress:()=>Server(),admission:obj({}),state:{},
  methods:{choose:method(obj({initial:str({max:32767})}),obj({folder:str({max:32767})}))}
});
