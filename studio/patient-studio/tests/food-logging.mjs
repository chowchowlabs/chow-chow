// Live model, real Food DB and journal readback. Use a dedicated synthetic account.
import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || "playwright-core");
const fixtures=new URL("../../../tests/food-logging/",import.meta.url);
const cases=JSON.parse(await readFile(new URL("cases.json",fixtures),"utf8"));
const base=new URL(process.env.FOOD_LOG_URL || "http://localhost:8490");
const publicDemo=base.origin==="https://companion-demos.avocadolabs.org";
assert(publicDemo || ["localhost","127.0.0.1"].includes(base.hostname),"Use the hosted Companion or an isolated loopback instance.");
assert(process.env.FOOD_LOG_CODE_FILE,"Supply a dedicated test account code file.");
const requested=process.env.FOOD_LOG_CASES?.split(",");
if(requested)assert(requested.every(id=>cases.some(c=>c.id===id)),"Unknown food logging case");
const selected=cases.filter(c=>!requested || requested.includes(c.id));
const audio=selected.find(c=>c.audio)?.audio;
const browser=await chromium.launch({channel:"chrome",args:audio ? [
  "--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream",
  "--use-file-for-fake-audio-capture="+fileURLToPath(new URL("audio/"+audio,fixtures))] : []});
const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const page=await ctx.newPage(), outcomes=[];
page.setDefaultTimeout(30000);
const journal=async()=>(await (await ctx.request.get(new URL("/api/journal",base).href)).json()).state;
async function say(message,image){
  const prior=await page.locator(".thread .turn").count();
  if(image){
    await page.locator("#attach-photo").setInputFiles(fileURLToPath(new URL("images/"+image+".jpg",fixtures)));
    await page.locator(".compose-attachment img").waitFor();
  }
  await page.locator("#question").fill(message);
  await page.locator("#compose .send").click();
  await page.waitForFunction(n=>document.querySelectorAll(".thread .turn").length>n,prior);
  await page.waitForFunction(()=>{
    const r=[...document.querySelectorAll(".thread .turn .reply")].at(-1);
    return r && !r.innerText.includes("Thinking…") && (r.querySelector(".intake-card") || r.querySelector("[data-a=retry-chat-turn]"));
  },null,{timeout:110000});
  const last=page.locator(".thread .turn .reply").last();
  assert.equal(await last.locator(".intake-card").count(),1,await last.innerText());
  assert.equal(await page.locator("[data-a=save-food-log]").count(),1,"Only the current draft can save");
  return last.locator("p").first().innerText();
}
try{
  const login=publicDemo ? new URL("https://demos.avocadolabs.org/open/companion?path=%2Fpatient%2Fstudio%2F") : new URL("/join",base);
  await page.goto(login.href);
  assert.equal(new URL(page.url()).origin,login.origin);
  await page.locator("[name=code]").fill((await readFile(process.env.FOOD_LOG_CODE_FILE,"utf8")).trim());
  await page.locator("form:has([name=code]) button").click();await page.locator("#compose").waitFor();
  assert.equal(new URL(page.url()).origin,base.origin);
  if(await page.locator("#account-name").isVisible()){await page.locator("#account-name input").fill("Synthetic food log tester");await page.getByRole("button",{name:"Save name"}).click();}
  for(const c of selected){
    const result={id:c.id,replies:[]};
    try{
      await page.getByRole("button", {name:"Open menu"}).click();
      await page.getByRole("button", {name:"Home", exact:true}).click();
      if(c.homeButton){
        const shortcuts = page.locator(".today-shortcuts:not([open]) summary");
        if (await shortcuts.isVisible()) await shortcuts.click();
        if (!await page.getByRole("button",{name:"Log a meal",exact:true}).count()) await page.getByRole("button",{name:"+ Log an entry",exact:true}).click();
        await page.getByRole("button",{name:"Log a meal",exact:true}).click();
      }
      const before=new Set((await journal()).entries.map(e=>e.id));
      result.replies.push(await say(c.start,c.image));
      const visibleDraft=()=>page.locator(".intake-card").innerText();
      result.drafts=[await visibleDraft()];
      if(c.firstQuestion && ["02","03"].includes(c.image)){
        assert.doesNotMatch(result.drafts[0],/Food DB ·/,"Unlabeled drink given a database identity before an answer");
        assert.match(result.drafts[0],/Amount unknown/);
      }
      if(c.audio){
        await page.getByRole("button",{name:"Dictate a voice note"}).click();
        await page.waitForFunction(()=>document.querySelector(".chow-chow-meter > svg")?.style.display==="");
        await page.waitForTimeout(4500);
        await page.getByRole("button",{name:"Stop dictation"}).click();
        await page.waitForFunction(()=>document.querySelector("#question")?.value.trim(),null,{timeout:150000});
        result.transcript=await page.locator("#question").inputValue();
        assert.match(result.transcript,/water/i);
        result.replies.push(await say(result.transcript));
        result.drafts.push(await visibleDraft());
      }
      for(const [i,answer] of c.turns.entries()){
        result.replies.push(await say(answer));
        const draft=await visibleDraft();
        result.drafts.push(draft);
        if(i===0 && c.secondQuestion && c.identity)assert.match(draft,new RegExp(c.identity,"i"),"Identity missing from the visible draft");
      }
      if(c.editAmount || c.backdateDays || c.decline){
        await page.locator("[data-a=edit-food-log]").click();
        if(c.decline){await page.getByText("Food and reference",{exact:true}).first().click();await page.locator("[name=ref-0]").selectOption("");}
        if(c.editAmount)await page.locator("[name=amount-0]").fill(c.editAmount);
        if(c.backdateDays){await page.getByText("Name, date and log type",{exact:true}).click();const date=new Date();date.setDate(date.getDate()-c.backdateDays);await page.locator('#food-log-editor [name=date]').fill(date.toISOString().slice(0,10));}
        await page.getByRole("button",{name:"Update draft"}).click();
      }
      result.card=await page.locator(".intake-card").innerText();
      if(c.keepRecipe)await page.locator("[data-keep-log-recipe]").check();
      await page.locator("[data-a=save-food-log]").click();
      await page.getByRole("button",{name:c.type==="Drink" ? "View saved drink" : "View saved meal"}).last().waitFor();
      await page.waitForFunction(()=>document.querySelector("#save-status")?.hidden);
      if(c.editSaved){
        const original=(await journal()).entries.find(e=>!before.has(e.id));
        await page.getByRole("button",{name:c.type==="Drink" ? "View saved drink" : "View saved meal"}).last().click();
        await page.getByRole("button",{name:"Edit entry"}).click();
        await page.locator("[data-a=edit-food-log]").click();
        await page.locator("[name=amount-0]").fill(c.editSaved);
        await page.getByRole("button",{name:"Update draft"}).click();
        await page.getByRole("button",{name:"Confirm changes"}).click();
        await page.getByRole("button",{name:c.type==="Drink" ? "View saved drink" : "View saved meal"}).last().waitFor();
        await page.waitForFunction(()=>document.querySelector("#save-status")?.hidden);
        assert((await journal()).entries.some(e=>e.id===original.id && e.ml===c.ml));
      }
      await page.reload();await page.locator("#compose").waitFor();
      const state=await journal(),entries=state.entries.filter(e=>!before.has(e.id));
      assert.equal(entries.length,1);
      const e=entries[0],n=e.nutritionSnapshot;
      result.saved={title:e.title,type:e.type,foods:e.reportedFoods,ml:e.ml,sugar:e.sugar,energy:n.coverage[1008]===n.count?n.nutrients[1008]:null,energyComponents:n.coverage[1008] || 0,components:n.count,index:n.index,repeat:e.foodLog.repeatName};
      assert.equal(e.type,c.type);
      const foods=e.reportedFoods;
      if(c.firstQuestion){assert.match(result.replies[0],/\?/);assert.match(result.replies[0],new RegExp(c.firstQuestion,"i"));}
      if(c.secondQuestion){assert.match(result.replies[1],/\?/);assert.match(result.replies[1],new RegExp(c.secondQuestion,"i"));}
      if(c.noQuestion)assert.doesNotMatch(result.replies[0],/\?/);
      if(c.identity)assert(foods.some(f=>new RegExp(c.identity,"i").test(f.name)),"Wrong identity");
      if(c.amount)assert(foods.some(f=>new RegExp(c.amount,"i").test(f.amount)),"Wrong amount");
      if(c.secondFood)assert(foods.some(f=>new RegExp(c.secondFood,"i").test(f.name)),"Missing second food");
      if(c.match)assert(foods.some(f=>f.reference?.id && new RegExp(c.match,"i").test(f.reference.name)),"Missing reference");
      if(c.forbidMatch)assert(foods.every(f=>!new RegExp(c.forbidMatch,"i").test(f.reference?.name || "")));
      if(c.ml)assert.equal(e.ml,c.ml);
      if(c.maxSugar!=null)assert(Number.isFinite(e.sugar) && e.sugar<=c.maxSugar,"Incorrect sugar");
      if(c.minSugar!=null)assert(Number.isFinite(e.sugar) && e.sugar>=c.minSugar,"Missing sugar");
      if(c.maxEnergy!=null)assert(n.nutrients[1008]<=c.maxEnergy && n.coverage[1008]===n.count,"Incorrect energy");
      if(c.minEnergy)assert(n.nutrients[1008]>=c.minEnergy && n.coverage[1008]===n.count,"Missing energy");
      if(c.unmatched)assert(foods.every(f=>!f.reference));
      if(c.noAmount)assert(foods.every(f=>!f.amount));
      if(c.keepRecipe)assert(state.drafts.some(d=>d.id===e.draftId && d.ingredients.length>=2));
      if(c.id==="mixed-meal")assert.doesNotMatch(e.foodLog.dishReference?.name || "",/^lunch$/i);
      if(c.expectRepeat)assert(e.foodLog.repeatId && result.replies.some(r=>/chang|same|usual|last|before|again/i.test(r)),"Missing repeat check");
      assert(e.foodLog.asked<=3);
      result.pass=true;
    }catch(err){result.pass=false;result.error=err.message;}
    outcomes.push(result);console.log(c.id,result.pass?"PASS":"FAIL",result.error || "",JSON.stringify(result.saved || result.replies));
    if(process.env.FOOD_LOG_REPORT)await writeFile(process.env.FOOD_LOG_REPORT,JSON.stringify(outcomes,null,2));
  }
}finally{await browser.close();}
if(outcomes.some(r=>!r.pass))process.exitCode=1;
