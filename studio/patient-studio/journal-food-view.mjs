import {journalFoods, journalFoodFacts, formatAmount as fmt, nutrientName, searchJournalFoods} from "./journal-food.mjs";
import {mountNutrientGraph} from "./library/nutrient-graph.mjs";
import {factors} from "../web/inflammation/catalog.mjs";

const finite=Number.isFinite;
const amount=f=>f.amount || f.reportedAmount || (finite(f.eatenGrams) ? fmt(f.eatenGrams)+" g" : "Amount unknown");
const macros=[[1008,"Calories","kcal"],[1003,"Protein","g"],[1005,"Carbs","g"],[1004,"Fat","g"]];
const value=(n,u)=>finite(n)?fmt(n)+" "+u:"—";
function metrics(facts) {
  return '<span class="jf-metrics">'+macros.map(([id,name,unit])=>'<span><b>'+value(facts?.values[id],unit)+'</b><small>'+name+'</small></span>').join("")+'</span>';
}
const score=facts=>finite(facts?.index)?(facts.estimate?"Est. ":"")+fmt(facts.index,1)+" / 100":"Pending";
export function journalCards(entry,{esc,btn,icon}) {
  return '<div class="jf-cards">'+journalFoods(entry).map((f,i)=>{
    const data={id:entry.id,i};
    return '<article class="jf-card" data-jf-card="'+i+'">'+
      btn('<span class="jf-name"><strong>'+esc(f.name)+'</strong><small>'+esc(amount(f))+'</small></span>'+icon("chevron"),"food-detail",data,"jf-head")+
      btn('<span class="jf-line">Nutrition '+icon("chevron")+'</span><span data-jf-macros>'+metrics()+'</span>',"food-nutrition",data,"jf-row")+
      btn('<span>Inflammation index</span><span><b data-jf-score>—</b> '+icon("chevron")+'</span>',"food-index",data,"jf-index")+'</article>';
  }).join("")+'</div>';
}
export function bindJournalCards(root,entry,load) {
  const items=journalFoods(entry);
  for (const card of root.querySelectorAll("[data-jf-card]")) {
    load(items[Number(card.dataset.jfCard)],entry).then(facts=>{
      if (!card.isConnected) return;
      card.querySelector("[data-jf-macros]").innerHTML=metrics(facts);
      card.querySelector("[data-jf-score]").textContent=score(facts);
    }).catch(()=>{card.querySelector("[data-jf-score]").textContent="Unavailable";});
  }
}
function explorer(f,facts,button,esc,view) {
  const dialog=document.createElement("dialog");
  dialog.className="nutrient-map";
  dialog.setAttribute("aria-labelledby","nutrient-map-heading");
  button.closest("dialog").append(dialog);
  // Open the reference chart on its stated basis, independent of the logged can.
  const model=view==="methods" ? facts.estimate : null;
  const referenceBasis=!finite(facts.grams) && Object.values(facts.per100).some(finite);
  if (!model && referenceBasis) facts={...facts,grams:100,values:facts.per100};
  if (model) facts={...facts,grams:100,record:model,values:model.nutrients,units:{},raw:model.raw};
  const ids=new Set([...factors.map(([id])=>id),1092,...Object.keys(facts.values).map(Number)]);
  const components=[...ids].map(id=>({id,...nutrientName(id),...facts.units[id]}));
  const title=model ? model.name+" · reference estimate per 100 g" : f.name+" · "+(referenceBasis?"per 100 g":amount(f));
  const ingredient={name:model?.name || f.reference?.name || f.name};
  const grams=facts.grams;
  const raw=finite(facts.raw) && finite(grams) ? facts.raw*grams/100 : null;
  const part={food:{...facts.record,name:ingredient.name},low:grams,high:grams,range:[raw,raw]};
  const current={index:finite(raw)&&finite(facts.index)?{rank:facts.index,portionRaw:raw}:null,
    ready:finite(raw)&&finite(facts.index),partsByRow:new Map(finite(raw)?[[ingredient,part]]:[]),open:finite(raw)?0:1};
  const getNutrient=id=>{
    const total=facts.values[id] ?? null;
    const component=components.find(c=>c.id===id);
    const term=facts.record.terms?.[component.index];
    const points=finite(term)&&finite(grams)&&!facts.record.published?term*grams/100:null;
    return {component,total,missing:total==null?1:0,measured:new Map(finite(total)?[[0,total]]:[]),
      sources:total>0?[{index:0,name:ingredient.name,amount:total,points,published:!!facts.record.published}]:[]};
  };
  const chart=mountNutrientGraph(dialog,{components,featured:[1092,1090,1079,1258],getNutrient,
    getRecipe:()=>({ingredients:[ingredient],current}),getData:keys=>({title,
      ingredients:finite(grams)&&grams>0?[{name:ingredient.name,grams,index:0}]:[],nutrients:keys.map(getNutrient),
      missing:keys.some(id=>!finite(facts.values[id]))?1:0}),
    escape:esc,format:fmt,signed:n=>(n>0?"+":"")+fmt(n,4),amountText:(n,u)=>value(n,u),
    jumpToIngredient:()=>button.focus()});
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});
  chart.open(button,1079,view);
}
export function foodSheet(kind,data,entry,{esc,btn,icon,threads}) {
  const f=journalFoods(entry)[Number(data.i)];
  if (!f) return {title:"Food unavailable",body:""};
  const dest={id:entry.id,i:data.i};
  const title=({"food-detail":f.name,"food-index":"Inflammation index","food-nutrition":"Nutrition","food-match":"Find a USDA match"})[kind];
  const header='<p class="detail-meta">'+esc((kind==="food-detail"?"":f.name+" · ")+amount(f))+'</p>';
  const match=btn(f.reference?"Search or replace USDA match":"Search USDA foods","food-match",dest,"link-btn");
  if (kind==="food-match") return {title,body:header+'<p>Current match · '+esc(f.reference?.name || "Unmatched")+'</p><label class="field">Search by food name or code<input type="search" data-jf-query maxlength="160" autocomplete="off"></label><div data-jf-results aria-live="polite"></div>'};
  if (kind==="food-detail") return {title,body:header+'<div class="jf-card">'+
    btn('Nutrition '+icon("chevron"),"food-nutrition",dest,"jf-line jf-row")+
    btn('Inflammation index '+icon("chevron"),"food-index",dest,"jf-line jf-row")+
    '</div><section class="jf-card"><h3>Matched food</h3><p>'+esc(f.reference?.name || "Unmatched")+'</p>'+match+'</section>'};
  const subject=f.name+" · "+title;
  const prior=threads().filter(t=>t.entryId===entry.id && t.subject===subject);
  return {title,body:header+'<div data-jf-facts role="status">Loading food details…</div>'+
    '<section class="jf-card"><h3>Chat</h3>'+prior.map(t=>btn(esc(t.messages[0]?.q?.split("\n")[0] || t.title),"thread",{id:t.id},"link-btn")).join("")+
    '<button class="link-btn" data-jf-chat disabled>Ask about '+(kind==="food-index"?"this index":"these nutrients")+'</button></section>'+match};
}
export async function bindFoodFacts(root,kind,f,entry,{load,esc,chat}) {
  const target=root.querySelector("[data-jf-facts]");
  try {
    const facts=await load(f,entry);
    if (!target.isConnected) return;
    const chart='<button class="link-btn" data-jf-chart>'+ (kind==="food-index"?"Explore charts and methods":"Explore nutrient chart")+'</button>';
    const source='<p class="sub">'+esc(f.reference ? f.reference.name+" · "+f.reference.id : "No confirmed match")+'</p>';
    const label=facts.servingLabel;
    const servingSource=label ? '<p class="sub">Serving label · <a href="'+esc(label.url)+'" target="_blank" rel="noopener">'+esc(label.label)+'</a></p>' : "";
    const indexSource=facts.estimate ? '<p class="sub">Estimated from '+esc(facts.estimate.name)+' · FNDDS '+esc(facts.estimate.code)+'</p>' : "";
    if (kind==="food-index") {
      target.innerHTML='<section class="jf-card"><strong class="stat">'+score(facts)+'</strong><p>Composition percentile per 100 g</p>'+
        (finite(facts.index)?'<meter min="0" max="100" value="'+facts.index+'" aria-label="Composition percentile"></meter>':'<p class="sub">A scored composition reference is needed.</p>')+
        indexSource+chart+'</section><details class="jf-card"><summary>Calculation and source</summary>'+source+
        (finite(facts.raw ?? facts.estimate?.raw)?'<p>'+fmt(facts.raw ?? facts.estimate.raw,4)+' raw points per 100 g</p>':'')+'</details>';
    } else {
      target.innerHTML='<section class="jf-card">'+metrics(facts)+servingSource+source+chart+'</section><details class="jf-card"><summary>All available nutrients</summary><label class="field">Show amounts<select data-jf-basis><option value="values">For the amount eaten</option><option value="per100">Per 100 g</option></select></label><dl class="jf-nutrients"></dl></details>';
      const select=target.querySelector("select");
      function draw() {
        const rows=Object.entries(facts[select.value]).filter(([,n])=>finite(n)).map(([id,n])=>{
          const {name,unit}=facts.units[id] || nutrientName(id);
          return [name,value(n,unit)];
        }).sort(([a],[b])=>a.localeCompare(b));
        target.querySelector("dl").innerHTML=rows.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join("") || "<div><dt>No measurements available for this basis.</dt></div>";
      }
      select.onchange=draw;draw();
    }
    target.querySelector("[data-jf-chart]").onclick=e=>explorer(f,facts,e.currentTarget,esc,kind==="food-index"?"methods":"graph");
    const ask=root.querySelector("[data-jf-chat]");
    ask.disabled=false;ask.onclick=()=>chat(facts);
  } catch {
    if (!target.isConnected) return;
    target.innerHTML='<p>Food details could not load.</p><button class="link-btn">Retry</button>';
    target.querySelector("button").onclick=()=>bindFoodFacts(root,kind,f,entry,{load,esc,chat});
  }
}
export function bindFoodSearch(root,f,entry,{esc,save}) {
  const input=root.querySelector("[data-jf-query]"),results=root.querySelector("[data-jf-results]");
  let sequence=0,timer,locked=false;
  async function search() {
    const ticket=++sequence, query=input.value.trim();
    clearTimeout(timer);
    results.textContent=query.length<2?"Enter at least two characters.":"Searching…";
    if(query.length<2)return;
    timer=setTimeout(async()=>{
      try {
        const options=await searchJournalFoods(query,entry);
        if(ticket!==sequence||!results.isConnected)return;
        results.innerHTML=options.map((r,i)=>'<button type="button" class="jf-option" data-choice="'+i+'"><strong>'+esc(r.name)+'</strong><small>'+esc(r.kind==="ref"?"FNDDS":"FDC")+' '+esc(r.id)+'</small></button>').join("") || "<p>No foods found.</p>";
        results.onclick=async event=>{
          const b=event.target.closest("[data-choice]");if(!b || locked)return;
          const choice=options[Number(b.dataset.choice)];
          results.onclick=null;
          results.innerHTML='<section class="jf-card"><h3>'+esc(choice.name)+'</h3><p>USDA · '+esc(choice.id)+'</p><p>Logged portion · '+esc(amount(f))+'</p><div data-preview>Loading preview…</div><button type="button" class="solid" data-apply disabled>Use this match</button> <button type="button" class="link-btn" data-cancel>Back to results</button><p role="alert"></p></section>';
          const preview=results.querySelector("[data-preview]"),apply=results.querySelector("[data-apply]");
          results.querySelector("[data-cancel]").onclick=search;
          try {
            const facts=await journalFoodFacts({...f,reference:choice,itemNutrition:undefined,foodDbNutrition:undefined},entry,{preview:true});
            if (!preview.isConnected)return;
            preview.innerHTML=(!finite(facts.grams)&&!facts.servingLabel?'<p class="sub">Portion weight unavailable for this match.</p>':'')+metrics(facts)+'<p>Inflammation index · '+score(facts)+'</p>';
            apply.disabled=false;
          } catch {preview.textContent="Preview unavailable. Search again to retry.";return;}
          apply.onclick=async()=>{
            if(locked)return;
            locked=true;input.disabled=true;apply.disabled=true;results.querySelector("[data-cancel]").disabled=true;
            try {await save(choice);}
            catch(error){if(results.isConnected)results.querySelector("[role=alert]").textContent=error.message || "Could not save this match.";}
            finally {locked=false;input.disabled=false;apply.disabled=false;if(results.isConnected)results.querySelector("[data-cancel]").disabled=false;}
          };
        };
      } catch {if(ticket===sequence)results.textContent="USDA search could not load. Edit the search to retry.";}
    },180);
  }
  input.oninput=search;input.value=f.name?.slice(0,160) || "";search();
}
