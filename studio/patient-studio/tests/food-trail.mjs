import test from "node:test";
import assert from "node:assert/strict";
import {stepsMarkup} from "../chat-output.mjs";
const esc = s => String(s).replaceAll("&","&amp;").replaceAll("<","&lt;");
const step={tool:"explore_food",status:"Done",label:"Checking recipes",trail:[{label:"Matched",detail:"<img src=x onerror='alert()'>"}]};
test("show only returned, escaped evidence for finished calls",()=>{
  const html=stepsMarkup([step],esc);
  assert.match(html,/How I checked the food/);
  assert.match(html,/&lt;img/);
  assert.doesNotMatch(html,/<img/);
  assert.doesNotMatch(stepsMarkup([{...step,status:"Failed"}],esc),/food-trail/);
  assert.doesNotMatch(stepsMarkup([{tool:"ask_food_database",status:"Done"}],esc),/food-trail/);
});

import {toolStep, finishStep} from "../chat-output.mjs";
import {journalTools} from "../gemini-tools.mjs";
import {mealSpecialist} from "../meal-specialist.mjs";

test("graph requests keep the active profile and never save a meal", async t => {
  const db={profile:"local",entries:[]},thread={p:"local"},journal={context:()=>db.profile};
  const signal=new AbortController().signal;
  const tools=journalTools({db,thread,journal,signal});
  const args={intent:"replace",food:"sour cream",dish:"taco",profile:"other"};
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    assert.equal(url,"/api/live/food-graph");
    assert.deepEqual(JSON.parse(options.body),{...args,profile:"local"});
    return Response.json({status:"found",recipes:55463,trail:step.trail});
  });
  const specialist=mealSpecialist({db,thread,journal,signal,otherTool:tools.execute,
    request:async()=>({action:"explore_food",graph:args,save:true})});
  const {facts}=await specialist.run("What can I use instead of sour cream?");
  const status=toolStep({name:"explore_food",args});
  finishStep(status,facts);
  assert.deepEqual(status.trail,step.trail);
  assert.equal(status.result,undefined);
  assert.deepEqual(db.entries,[]);
  assert.deepEqual(tools.takeIds(),[]);
});

test("unmatched food names show the catalog fallback trail",()=>{
  const status=toolStep({name:"ask_food_database"});
  finishStep(status,{status:"no_match",graph_hint:{trail:step.trail}});
  assert.deepEqual(status.trail,step.trail);
});
