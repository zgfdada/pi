import {type EpochMs,type WorkspaceId} from "@earendil-works/pi-roam/v1";
import {CodingApp} from "@earendil-works/pi-roam/v1/coding";
import {OpenedAt,RecentlyActiveSessions,RecentlyOpenedSessions} from "../coding/recent-sessions.ts";
import {useLinks,useMessages,useSelection} from "@earendil-works/pi-roam/v1/web";
import {TimeAgo} from "@earendil-works/pi-roam/v1/web/sessions";
import {messages} from "./messages.ts";
import {rankRecent,recentAt} from "./recent-rank.ts";
import styles from "./recent-sessions.module.css";

const LIMIT=10;
/** Home's returning view: two permission-filtered selections, merged by max(activity, personal open-time). */
export function RecentSessions({pi}:{readonly pi:WorkspaceId}){
  const active=useSelection(RecentlyActiveSessions,{workspace:pi});
  const opened=useSelection(RecentlyOpenedSessions,{workspace:pi});
  const links=useLinks();
  const {t,locale}=useMessages(messages);
  const loading=active.kind==="loading"||opened.kind==="loading";
  const failed=active.kind==="failed"||active.kind==="unavailable"||opened.kind==="failed"||opened.kind==="unavailable";
  // A page is normally 50 per selection; top ten of max(a,b) must be in either respective top ten.
  const rows=rankRecent(active.kind==="ready"?active.rows:[],opened.kind==="ready"?opened.rows:[],OpenedAt.name,LIMIT);
  return (
    <section className={styles.section} aria-labelledby="home-recent-title" data-home-recent-sessions="">
      <header className={styles.header}>
        <h2 id="home-recent-title">{t("recentSessionsTitle")}</h2>
        <a className={styles.all} href={links.href({kind:"workspace",workspace:pi},{kind:"app",app:CodingApp})}>{t("allSessions")}</a>
      </header>
      {rows.length ? (
        <ul className={styles.list}>
          {rows.map(row=>{
            const at=recentAt(row,OpenedAt.name) as EpochMs;
            return <li key={row.row}>
              <a className={styles.row} data-home-session={row.row} href={links.href({kind:"workspace",workspace:row.row},{kind:"app",app:CodingApp})}>
                <span className={styles.name} title={row.name||t("unnamedSession")}>{row.name||t("unnamedSession")}</span>
                <span className={styles.end}>
                  <TimeAgo at={at} className={styles.time} title={at?new Date(at).toLocaleString(locale):undefined}/>
                  <span aria-hidden="true" className={styles.arrow}>›</span>
                </span>
              </a>
            </li>;
          })}
        </ul>
      ) : <p className={styles.empty} role="status">{loading?t("recentLoading"):failed?t("recentUnavailable"):t("recentEmpty")}</p>}
      {failed&&rows.length?<p className={styles.note} role="status">{t("recentPartial")}</p>:null}
    </section>
  );
}
