import assert from "node:assert/strict";
import test from "node:test";
import {answerMarkup, toolStep, finishStep, stepsMarkup} from "../studio/patient-studio/chat-output.mjs";
import {flashTurn,historyFor} from "../studio/patient-studio/gemini-session.mjs";

test("saved chat text renders emphasis and a list, with raw HTML escaped", () => {
  const html = answerMarkup("Chow Chow\n\n- **Meal analyzer:** Estimates portions\n- *Food database*\n\n<button>sample</button>");
  assert.match(html, /<ul>\s*<li><strong>Meal analyzer:<\/strong>/);
  assert.match(html, /<em>Food database<\/em>/);
  assert.match(html, /&lt;button&gt;/);
});

test("Flash exposes text deltas and keeps signed tool parts across rounds", async t => {
  const packets = (parts, finishReason) => JSON.stringify({candidates:[{content:{parts},finishReason}]})+"\n";
  const toolPart = {functionCall:{name:"search_foods",id:"lookup",args:{query:"beans"}},thoughtSignature:"signature"};
  const history = [];
  const deltas = [];
  t.mock.method(globalThis,"fetch",async (_url, options) => {
    history.push(JSON.parse(options.body));
    const round = history.length === 1
      ? packets([{thought:true,text:"hidden"},toolPart],"STOP")
      : packets([{text:"Café"}]) + packets([{text:" beans"}],"STOP");
    const bytes = new TextEncoder().encode(round);
    const stream = new ReadableStream({start(c) {
      for (let i=0;i<bytes.length;i+=3) c.enqueue(bytes.slice(i,i+3));
      c.close();
    }});
    return new Response(stream);
  });
  await flashTurn({profile:"test",history:[],question:"Look up beans",signal:new AbortController().signal,
    onText:text=>deltas.push(text),tool:async call=>{
      assert.equal(call.name,"search_foods");
      return {foods:[]};
    }});
  assert.deepEqual(deltas,["Café"," beans"]);
  assert.deepEqual(history[1].contents[1].parts[1],toolPart);
  assert.equal(history[1].contents[2].parts[0].functionResponse.id,"lookup");
});

test("an interrupted stream cannot appear successful", async t => {
  t.mock.method(globalThis,"fetch",async()=>new Response(JSON.stringify({candidates:[{content:{parts:[{text:"Partial"}]}}]})));
  const deltas=[];
  await assert.rejects(flashTurn({profile:"test",history:[],question:"Hi",signal:new AbortController().signal,
    onText:text=>deltas.push(text)}),/ended early/);
  assert.deepEqual(deltas,["Partial"]);
});

test("a stopped request has an explicit closing model turn in Flash and Live history",()=>{
  const history = historyFor({messages:[{q:"Save my lunch",text:"",notice:"Reply stopped.",ids:[]}]});
  assert.equal(history.length,2);
  assert.equal(history[1].role,"model");
  assert.match(history[1].parts[0].text,/Reply stopped/);
});

test("stopping a specialist prevents the next tool and the next Flash request",async t=>{
  const controller = new AbortController();
  const calls = [];
  let requests = 0;
  t.mock.method(globalThis,"fetch",async()=>{
    requests++;
    const parts = ["analyze_meal","save_meal"].map(name=>({functionCall:{name,args:{}}}));
    return new Response(JSON.stringify({candidates:[{content:{parts},finishReason:"STOP"}]}));
  });
  await assert.rejects(flashTurn({profile:"test",history:[],question:"Log lunch",signal:controller.signal,
    onText(){}, tool:async call=>{
      calls.push(call.name);
      controller.abort();
      return {error:"Request cancelled."};
    }}),{name:"AbortError"});
  assert.deepEqual(calls,["analyze_meal"]);
  assert.equal(requests,1);
});

test("search results stay in the disclosure after the reply collapses", () => {
  const step = toolStep({name:"search_journal", args:{query:"cake"}});
  const escape = value => String(value).replaceAll("<","&lt;");
  assert.match(stepsMarkup([step], escape, true), /<details[^>]* open>/);
  finishStep(step, {entries:[{title:"<Cake>"}]});
  const completed = stepsMarkup([step], escape);
  assert.match(completed, /1 entry found · &lt;Cake>/);
  assert.doesNotMatch(completed, /<details[^>]* open>|<Cake>/);
  assert.equal(stepsMarkup([], escape, true), "");
});
