import {DatabaseSync} from "node:sqlite";
import {resolve} from "node:path";
const state=process.argv[2];
if(!state)throw Error("Usage: node resolve-provider-id.mjs <Pi state directory>");
const db=new DatabaseSync(resolve(state,"server/store.sqlite"),{readOnly:true});
try {
 const rows=db.prepare('SELECT thing FROM "pi.things.store:pi.things.things" WHERE name=? AND kind=? AND keptBy=? AND keptFile=? AND keptLayer=? AND COALESCE(archivedAt,0)=0').all("hermes-openai","pi.providers.compatible","pi.providers","models.json","pi");
 if(rows.length!==1||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rows[0]?.thing))throw Error("Expected exactly one active Hermes models.json provider.");
 console.log(rows[0].thing);
} finally {db.close()}
