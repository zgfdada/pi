import {method,obj,str,Server,WorkspaceId,TypedPath} from '@earendil-works/pi-roam/v1';
import { filesPlugin } from './plugin.ts';
// Owner-only server action (not an Agent tool): opens the native Windows location of a checked file.
export const NativeArtifactReveal=filesPlugin.remote('native-artifact-reveal',{
 version:1,params:{},hostAddress:()=>Server(),admission:obj({}),state:{},
 methods:{reveal:method(obj({workspace:WorkspaceId,machine:str({min:1,max:200}),path:TypedPath}),obj({opened: str()}))}
});
