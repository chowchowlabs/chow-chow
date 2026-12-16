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
  assert.doesNotMatch(stepsMarkup([{tool:"resolve_ingredients",status:"Done"}],esc),/food-trail/);
});
