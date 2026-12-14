import assert from "node:assert/strict";
import {test} from "node:test";
import {readFoodLog} from "../studio/chow-chow-host/food-log.mjs";

const photo = {src:"data:image/jpeg;base64,/9j/"};
const serving = {estimate:40, low:25, high:65};
const item = {name:"Creamy white food", amount:"", amountEvidence:"", query:"", known:false, referenceReady:false};

function read(q, foods, previous=null, media=null) {
  const state={entries:[],drafts:[]};
  const turn={q,turnId:"test-turn",localTime:"2026-12-08T12:00",media};
  return readFoodLog(state,turn,previous,null,undefined,async()=>({foods,type:"Meal",title:"Snack",date:"",question:""}));
}

test("the first photo estimate survives identity clarification and a later scale reading", async()=>{
  const first=await read("Log this meal.",[{...item,photoWeight:serving}],null,photo);
  assert.deepEqual(first.mealDraft.foods[0].photoWeight,serving);
  assert.equal(first.mealDraft.foods[0].scaleGrams,undefined);
  const next=await read("Yogurt. Scale showed 46 g.",[{...item,name:"Yogurt",previousFoodNumber:1,
    scaleGrams:46,scaleEvidence:"Scale showed 46 g",amount:"46 g",amountEvidence:"46 g"}],first);
  assert.deepEqual(next.mealDraft.foods[0].photoWeight,serving);
  assert.equal(next.mealDraft.foods[0].scaleGrams,46);
  assert.equal(next.mealDraft.foods[0].amount,"");
});

test("text-only entries and invalid ranges cannot produce photo weights", async()=>{
  const plain=await read("Log yogurt.",[{...item,photoWeight:serving,scaleGrams:40,scaleEvidence:"40 g"}]);
  assert.equal(plain.mealDraft.foods[0].photoWeight,undefined);
  assert.equal(plain.mealDraft.foods[0].scaleGrams,undefined);
  const invalid=await read("Log this meal.",[{...item,photoWeight:{estimate:40,low:45,high:65}}],null,photo);
  assert.equal(invalid.mealDraft.foods[0].photoWeight,undefined);
});

test("leftovers compare the two images and edit the saved Journal entry after confirmation", async()=>{
  const food={...item,photoWeight:serving};
  const prior={logId:"opening",servingPhotoId:"opening",version:2,title:"Snack",type:"Meal",date:"2026-12-08",foods:[food]};
  const state={profile:"p",drafts:[],threads:[{p:"p",messages:[{turnId:"opening",media:photo}]}],
    entries:[{id:"saved",p:"p",type:"Meal",foodLog:prior}]};
  const update={turnId:"after",q:"Here are my leftovers.",media:photo,localTime:"2026-12-08T12:15"};
  const compared=await readFoodLog(state,update,{savedEntryId:"saved"},null,null,async(_role,_prompt,parts)=>{
    assert.equal(parts.filter(p=>p.type==="image_url").length,2);
    return {samePlate:true,portions:[{number:1,remainingPercent:25}]};
  });
  const f=compared.mealDraft.foods[0];
  assert.equal(compared.mealDraft.editingEntryId,"saved");
  assert.equal(f.leftGrams,10);
  assert.equal(f.eatenGrams,undefined);
  const yes="I ate everything missing.";
  const final=await readFoodLog(state,{...update,media:null,q:yes},compared,null,null,async()=>({
    date:"",type:"Meal",title:"Snack",question:"",foods:[{...item,previousFoodNumber:1,ateMissing:true,eatenPercent:-1,consumptionEvidence:yes}]
  }));
  assert.equal(final.mealDraft.editingEntryId,"saved");
  assert.deepEqual(final.mealDraft.foods[0].photoWeight,serving);
  assert.equal(final.mealDraft.foods[0].eatenGrams,30);
  assert.equal(final.mealDraft.foods[0].leftGrams,10);
});

test("a leftover photo cannot use another profile's starting image",async()=>{
  const prior={logId:"opening",foods:[{...item,photoWeight:serving}]};
  const state={profile:"p",drafts:[],entries:[],threads:[{p:"sibling",messages:[{turnId:"opening",media:photo}]}]};
  const response=await readFoodLog(state,{media:photo,q:"Here are my leftovers."},{mealDraft:prior},null,null,()=>assert.fail("should not infer"));
  assert.match(response.text,/starting photo/);
});

test("a whole-plate confirmation saves unchanged foods as zero eaten",async()=>{
  const foods=[{...item,photoWeight:serving,leftGrams:40,remainingPercent:100},
    {...item,name:"Second food",photoWeight:serving,leftGrams:10,remainingPercent:25}];
  const previous={text:"Did you eat everything missing?",mealDraft:{foods,awaitingLeftoverConfirmation:true,editingEntryId:"saved"}};
  const q="I ate all the missing food.";
  const result=await readFoodLog({entries:[],drafts:[]},{q,localTime:"2026-12-08T12:00"},previous,null,null,
    async()=>({allMissingEvidence:q,foods:[]}));
  assert.deepEqual(result.mealDraft.foods.map(f=>f.eatenGrams),[0,30]);
  assert.equal(result.mealDraft.editingEntryId,"saved");
});

test("confirming an approximate serving preserves its range without logging consumption",async()=>{
  const first=await read("Log my plate.",[{...item,photoWeight:serving}],null,photo);
  assert.match(first.text,/about 40 g/);
  assert.equal(first.mealDraft.quantityCheck.kind,"served");
  const confirmed=await read("Yes, those look about right.",[],first);
  assert.equal(confirmed.mealDraft.quantityCheck,null);
  assert.deepEqual(confirmed.mealDraft.foods,first.mealDraft.foods);
  assert.equal(confirmed.mealDraft.foods[0].eatenGrams,undefined);
});

test("a diner's rough change is kept separately from photo and scale weights",async()=>{
  const first=await read("Log my yogurt.",[{...item,photoWeight:serving}],null,photo);
  const q="The yogurt was closer to 60 g.";
  const changed=await read(q,[{...item,previousFoodNumber:1,revisedGrams:60,revisionQuote:"closer to 60 g"}],first);
  const food=changed.mealDraft.foods[0];
  assert.match(changed.text,/about 60 g/);
  assert.deepEqual(food.photoWeight,serving);
  assert.equal(food.servingEstimateGrams,60);
  assert.equal(food.scaleGrams,undefined);
  assert.equal(food.eatenGrams,undefined);
  const finished=await read("I finished it.",[{...item,previousFoodNumber:1,eatenPercent:100,consumptionEvidence:"finished it"}],changed);
  assert.equal(finished.mealDraft.foods[0].eatenGrams,60);
  assert.equal(finished.mealDraft.quantityCheck.kind,"eaten");
});

test("an occasion comes from the diner and survives subsequent portion edits", async () => {
  const state = {entries:[],drafts:[]};
  const read = (q, occasion, previous) => readFoodLog(state, {q,localTime:"2026-12-08T12:00"}, previous, null, null,
    async () => ({foods:[item], type:"Meal", title:"Rice", date:"", question:"", mealPeriod:occasion}));
  assert.equal((await read("I ate rice at noon.", "Lunch")).mealDraft.mealPeriod, "");
  const named = await read("Rice for my afternoon snack.", "Afternoon snack");
  assert.equal(named.mealDraft.mealPeriod, "Afternoon snack");
  assert.equal((await read("I ate half.", "Lunch", named)).mealDraft.mealPeriod, "Afternoon snack");
});

test("a meal captured from an earlier journal day uses the selected date", async()=>{
  const turn={q:"Log yogurt",turnId:"past-meal",journalDate:"2026-12-05",localTime:"2026-12-08T12:00"};
  const inferred={foods:[item],type:"Meal",title:"Yogurt",date:"",question:""};
  const result=await readFoodLog({entries:[],drafts:[]},turn,null,null,undefined,async()=>inferred);
  assert.equal(result.mealDraft.date,"2026-12-05");
});
