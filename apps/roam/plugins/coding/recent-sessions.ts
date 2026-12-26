import {type EpochMs,int,NO_TIME} from "@earendil-works/pi-roam/v1";
import {SessionWorkspace} from "@earendil-works/pi-roam/v1/sessions";
import {codingPlugin} from "./plugin.ts";
/** A person's own session-opening time, separate from the answer's read mark and shared activity. */
export const OpenedAt=codingPlugin.mark("opened-at",int<EpochMs>({min:0}),NO_TIME,{rises:true});
export const RecentlyActiveSessions=codingPlugin.selection("recent-active-sessions",{
  kinds:[SessionWorkspace],depth:"below",sort:[{by:"touchedAt",dir:"desc"}]
});
export const RecentlyOpenedSessions=codingPlugin.selection("recent-opened-sessions",{
  kinds:[SessionWorkspace],depth:"below",sort:[{by:"mark",mark:OpenedAt.name,dir:"desc"},{by:"touchedAt",dir:"desc"}]
});
