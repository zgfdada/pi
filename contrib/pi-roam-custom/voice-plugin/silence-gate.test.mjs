import test from "node:test";
import assert from "node:assert/strict";
import {makeSilenceGate} from "./silence-gate.mjs";
test("no auto-send without transcribed speech; continuous 10 seconds of silence",()=>{
 let t=0;const g=makeSilenceGate(()=>t);
 assert.equal(g.delay(),null);g.start();t=100;g.stop("one");
 assert.equal(g.delay(),null);assert.deepEqual(g.complete("one","hello"),["hello"]);
 t=10099;assert.equal(g.delay(),1);t=10100;assert.equal(g.delay(),0);
});
test("new speech cancels and restarts the silence countdown",()=>{
 let t=0;const g=makeSilenceGate(()=>t);g.start();g.stop("one");g.complete("one","a");
 t=9000;g.start();assert.equal(g.delay(),null);t=12000;g.stop("two");g.complete("two","b");
 t=21999;assert.equal(g.delay(),1);t=22000;assert.equal(g.delay(),0);
});
test("out of order transcripts are appended in speech order, not lost or duplicated",()=>{
 let t=0;const g=makeSilenceGate(()=>t);g.start();g.stop("one");g.start();g.stop("two");
 assert.deepEqual(g.complete("two","second"),[]);t=20000;assert.equal(g.delay(),null);
 assert.deepEqual(g.complete("one","first"),["first","second"]);assert.deepEqual(g.complete("one","duplicate"),[]);assert.equal(g.delay(),0);
});
test("draft edits postpone submission and stop clears all pending speech",()=>{
 let t=0;const g=makeSilenceGate(()=>t);g.start();g.stop("one");g.complete("one","a");
 t=10000;g.edited();assert.equal(g.delay(),10000);g.reset();assert.equal(g.delay(),null);
});
