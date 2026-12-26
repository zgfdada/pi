import {type SessionId,epochNow,MyMarks} from "@earendil-works/pi-roam/v1";
import {PageConnection,useAction,useHeld,useMe,useRegistry} from "@earendil-works/pi-roam/v1/web";
import {useEffect,useMemo} from "react";
import {OpenedAt} from "./recent-sessions.ts";
/** Capture only an authorized session opened by the current person. No global session activity mutation. */
export function useSessionOpened(session:SessionId,ready:boolean){
  const me=useMe();
  const hold=useHeld(MyMarks,ready&&me?.kind==="person"?{}:undefined,[] as const);
  const marks=hold.kind==="ready"?hold.held:undefined;
  const {overlap}=useAction(marks);
  const connection=useRegistry(PageConnection);
  const connected=connection===undefined||connection==="connected";
  const openedAt=useMemo(()=>epochNow(),[session]);
  useEffect(()=>{
    if(!connected||!ready||!marks)return;
    void overlap(ctx=>marks.plain.set({workspace:session,row:session,mark:OpenedAt.name,value:openedAt},ctx));
  },[connected,ready,marks,session,openedAt,overlap]);
}
