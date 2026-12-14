import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {chartLayout, chartPicker, timelineModel, timelineView} from "../studio/patient-studio/timeline.mjs";

const banana = JSON.parse(readFileSync(new URL("./fixtures/bananas-raw-173944.json",import.meta.url)));
const view = {date:"2026-12-14",period:"week"};
const entry = {type:"Meal",date:view.date,time:"",title:banana.description};
const ui = {esc:String, icon:() => "", btn:(label) => `<button>${label}</button>`};
const layout = chartLayout({order:["1187"],pinned:["1187"],nutrient:"1187"});
const trends = (...entries) => timelineModel(entries,view,layout);
const normalizeUnit = value => value.toLowerCase().replace("µg","ug");

test("all USDA nutrients in one logged serving reach the chart with their source units", () => {
  const grams = banana.portions.find(([label]) => label === "NLEA serving")[1];
  const nutrients = {}, units = {}, labels = {}, coverage = {};
  for (const [id,name,unit,value] of banana.per100g) {
    nutrients[id] = value * grams / 100;
    units[id] = {name,unit};
    labels[id] = [name,unit];
    coverage[id] = 1;
  }
  const food = {amount:"1 serving",reference:{kind:"usda",id:banana.fdcId},
    eatenGrams:grams,itemNutrition:{nutrients,units}};
  const intake = {...entry,foodLog:{foods:[food]}};
  const snapshot = {count:1,nutrients,labels,coverage};
  // Exercise both historical item-only records and the current projection with both sets of facts.
  for (const row of [intake,{...intake,nutritionSnapshot:snapshot},{...entry,nutritionSnapshot:snapshot}]) {
    const model = trends(row);
    assert.equal(model.nutrients.length,banana.per100g.length);
    for (const [id,,unit,per100] of banana.per100g) {
      const [point,...rest] = model.records(String(id));
      assert.deepEqual(rest,[]);
      assert.equal(point.entry,row);
      assert.ok(Math.abs(point.value - per100 * 1.26) < 1e-10);
      assert.equal(normalizeUnit(model.metrics[id].unit),normalizeUnit(unit));
    }
    assert.equal(model.records("1090")[0].value,34.02);
    assert.equal(model.records("1092")[0].value,451.08);
    assert.equal(model.records("nutrients")[0].value,25.2);
    assert.match(chartPicker(model,ui.esc),/Vitamin C/);
    assert.match(timelineView({...view,metric:"1187"},model,ui),/health-dot/);
    assert.doesNotMatch(timelineView({...view,metric:"1187"},model,ui),/12:00 am/i);
  }
});

test("known amounts are summed once and missing values carry their food coverage", () => {
  const foods = [
    {itemNutrition:{nutrients:{1090:12,1003:0}}},
    {itemNutrition:{nutrients:{1090:4.5}}},
    {amount:"1 bowl"},
  ];
  const model = trends({...entry,foodLog:{foods},nutritionSnapshot:{portion:1,count:3,
    nutrients:{1090:12},coverage:{1090:1}}});
  const [mg] = model.records("1090");
  assert.deepEqual([mg.value,mg.covered,mg.count],[16.5,2,3]);
  assert.equal(model.records("1003")[0].value,0);
  assert.deepEqual(model.records("1089"),[]);
  assert.match(timelineView({...view,metric:"1090"},model,ui),/2 of 3 foods/);
});

test("date bounds, portion edits, and earlier recipe and journal formats", () => {
  const known = {portion:1,count:1,nutrients:{1090:999},coverage:{1090:1}};
  const food = {reportedAmount:"1 serving",foodDbNutrition:{portion:"1 serving",nutrients:[{id:1090,amount:34.02,name:"Magnesium",unit:"mg"}]}};
  assert.equal(trends({...entry,reportedFoods:[food]}).records("1090")[0].value,34.02);
  assert.equal(trends({...entry,reportedFoods:[{...food,amount:"2 servings"}]}).records("1090").length,0);
  assert.equal(trends({...entry,date:"2026-12-07",nutritionSnapshot:known}).records("1090").length,0);
  assert.equal(trends({...entry,portion:2,nutritionSnapshot:known}).records("1090").length,0);
  const recipe = {yield:4,ingredients:[{name:"Banana",code:63107010,amount:400,unit:"g"}]};
  const one = trends({...entry,recipeSnapshot:recipe,portion:1}).records("1090")[0].value;
  const two = trends({...entry,recipeSnapshot:recipe,portion:2,nutritionSnapshot:known}).records("1090")[0].value;
  assert.ok(one>0);
  assert.equal(two,one*2);
  assert.equal(trends({...entry,rows:[[63107010,100]]}).records("1090")[0].value,one);
});

test("a matched historical USDA food resolves its named serving on read and reuses the result", async () => {
  const {loadTrendFoods} = await import("../studio/patient-studio/trend-nutrients.mjs");
  const {usdaPortionGrams} = await import("../studio/patient-studio/journal-food.mjs");
  const row = {portion_grams:null,portions:banana.portions.map(([modifier,gram_weight])=>({modifier,gram_weight,amount:1}))};
  assert.equal(usdaPortionGrams(row,"one serving"),126);
  assert.equal(usdaPortionGrams(row,"1/2 serving"),63);
  assert.equal(usdaPortionGrams({portions:[...row.portions,{modifier:"serving",gram_weight:90,amount:1}]},"1 serving"),null);
  assert.equal(usdaPortionGrams(row,"1 bowl"),null);
  const meal = {...entry,intakeProfileId:"test",foodLog:{foods:[{amount:"1 serving",reference:{kind:"usda",id:173944}}]}};
  const lookup = async food => {
    const grams = usdaPortionGrams(row,food.amount);
    return {values:{1090:27*grams/100},units:{1090:{name:"Magnesium",unit:"mg"}}};
  };
  assert.equal(await loadTrendFoods([meal],lookup),true);
  assert.equal(await loadTrendFoods([meal],() => assert.fail("repeated lookup")),false);
  assert.equal(trends(meal).records("1090")[0].value,34.02);
});

test("one label serving retains reported zeros and positive nutrient amounts", () => {
  const food = {amount:"one serving",reference:{kind:"usda",id:"346428"}};
  const model = trends({...entry,type:"Drink",foodLog:{foods:[food]}});
  assert.equal(model.records("1003")[0].value,0);
  assert.equal(model.records("1093")[0].value,40);
  assert.equal(model.records("1090").length,0);
});

test("I had a bowl of rice plots the USDA nutrients for the assumed cooked cup", () => {
  const rice = JSON.parse(readFileSync(new URL("./fixtures/cooked-rice-168878.json",import.meta.url)));
  const portion = rice.cupGrams;
  assert.equal(portion,158);
  const nutrients = {}, units = {};
  for (const [id,name,unit,value] of rice.per100g) {
    nutrients[id] = value * portion / 100;
    units[id] = {name,unit};
  }
  const item = {name:"rice",amount:"1 cup",eatenGrams:portion,
    eatenSource:"Estimated one bowl as 1 US cup of plain cooked long-grain white rice (about 158 g).",
    reference:{kind:"usda",id:String(rice.fdcId)},itemNutrition:{nutrients,units}};
  const logged = {...entry,title:"Rice",notes:"I had a bowl of rice",foodLog:{foods:[item]},
    nutritionSnapshot:{count:1,nutrients,coverage:Object.fromEntries(rice.per100g.map(([id]) => [id,1]))}};
  const model = trends(logged);
  assert.equal(model.nutrients.length,rice.per100g.length);
  for (const [id,,unit,per100] of rice.per100g) {
    const [point,...rest] = model.records(String(id));
    assert.deepEqual(rest,[]);
    assert.ok(Math.abs(point.value-per100*1.58)<1e-8, "USDA nutrient "+id);
    assert.equal(normalizeUnit(model.metrics[id].unit),normalizeUnit(unit));
    assert.match(timelineView({...view,metric:String(id)},model,ui),/class="health-dot"/);
  }
  assert.equal(model.records("1008")[0].value,205.4);
  assert.equal(model.records("1090")[0].value,18.96);
});
