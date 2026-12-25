import test from "node:test";
import assert from "node:assert/strict";
import {makeHandoff} from "./session-handoff.mjs";
test("voice handoff only starts the exact new session and owner once",()=>{
 const h=makeHandoff();h.offer("new-session","owner");
 assert.equal(h.take("other","owner"),false);
 assert.equal(h.take("new-session","other"),false);
 assert.equal(h.take("new-session","owner"),true);
 assert.equal(h.take("new-session","owner"),false);
});
test("expired and explicitly cancelled handoffs never open microphone",()=>{
 let ts=0;const h=makeHandoff(()=>ts);h.offer("s","p");ts=30000;
 assert.equal(h.take("s","p"),false);h.offer("s","p");h.clear();assert.equal(h.take("s","p"),false);
});
