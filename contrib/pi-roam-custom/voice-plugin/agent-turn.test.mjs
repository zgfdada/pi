import test from "node:test";
import assert from "node:assert/strict";
import { resolveTurn, speechEvent } from "./agent-turn.mjs";
const p={baseline:1,person:"owner",text:"test"};
const user=(id,text,person="owner")=>({id,role:"user",person,text});
const answer=(id,text,stopReason="stop")=>({id,role:"assistant",text,stopReason});
test("ignores earlier and partial/tool-calling answers while Pi is busy",()=>{
 assert.deepEqual(resolveTurn([answer(1,"old"),user(2,"test"),answer(3,"working","toolUse")],true,p),{kind:"waiting"});
 assert.deepEqual(resolveTurn([answer(1,"old"),user(2,"test"),answer(3,"working","toolUse")],false,p),{kind:"waiting"});
});
test("returns only completed answer after matching owner and exact speech",()=>{
 assert.deepEqual(resolveTurn([answer(1,"old"),user(2,"test"),answer(3,"working","toolUse"),answer(5,"actual result")],false,p),{kind:"answer",text:"actual result",id:5});
});
test("does not read another user's or another turn's reply",()=>{
 assert.deepEqual(resolveTurn([user(2,"test","another"),answer(3,"wrong")],false,p),{kind:"waiting"});
 assert.deepEqual(resolveTurn([user(2,"test"),user(3,"different"),answer(4,"wrong")],false,p),{kind:"conflict"});
});
test("voice output requests read-only out-of-band audio, no tools",()=>{
 const event=speechEvent("final text","req-123");assert.equal(event.type,"response.create");assert.equal(event.response.conversation,"none");assert.equal(event.response.input[0].content[0].text,"final text");assert.deepEqual(event.response.tools,[]);assert.deepEqual(event.response.output_modalities,["audio"]);
});
test("a voice call cannot cross a changed session or conversation",async()=>{
 const {targetMatches}=await import("./agent-turn.mjs");
 const t={session:"a",conversation:"x"};assert.equal(targetMatches(t,{session:"a",conversation:"x"}),true);assert.equal(targetMatches(t,{session:"b",conversation:"x"}),false);assert.equal(targetMatches(t,{session:"a",conversation:"y"}),false);assert.equal(targetMatches(t,undefined),false);
});
