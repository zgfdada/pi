import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
const root=process.argv[2];if(!root)throw Error("Usage: node resolve-artifact-ids.mjs <Pi state directory>");
const db=new DatabaseSync(resolve(root,"server/store.sqlite"),{readOnly:true});
try {
 const ids=[];
 for(const [kind,name] of [["pi.environments.this-device","This device"],["pi.mcp.server","hermes_special"]]){
  const rows=db.prepare('SELECT thing FROM "pi.things.store:pi.things.things" WHERE kind=? AND name=? AND COALESCE(archivedAt,0)=0').all(kind,name);
  if(rows.length!==1||! /^[a-f0-9-]{36}$/i.test(rows[0].thing))throw Error("Expected a unique local device and configured adapter.");ids.push(rows[0].thing);
 }
 console.log(JSON.stringify({local_device:ids[0],special_server:ids[1]}));
} finally {db.close()}
