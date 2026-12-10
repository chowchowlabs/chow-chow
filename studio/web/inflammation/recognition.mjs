import {foodsByCode as catalog, estimate, displayRange, version} from './model.mjs';
import {portions} from './portions.mjs';
import {embed} from './embeddings.mjs';

const norm = s => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
const stem = w => w.replace(/ies$/, 'y').replace(/(ch|sh|ss|x)es$/, '$1').replace(/([^s])s$/, '$1');
const stop = new Set('a an the of and with in on for to from or ns nfs as i ate had some my it was at food restaurant home homemade'.split(' '));
const tokens = s => norm(s).split(' ').map(stem).filter(w => w && !stop.has(w));
const aliases = new Map();
function alias(names, codes) {
  for (const name of names.split('|')) aliases.set(tokens(name).join(' '), codes);
}
alias('banana', [63107010]); alias('apple', [63101000]); alias('orange', [61119010]);
alias('oats|oatmeal|porridge|rolled oats', [56203056,56203066]); alias('plain oats|plain oatmeal|oatmeal made with water',[56203056]);
alias('blueberries',[63203010]); alias('strawberries',[63223020]); alias('berries|mixed berries',[63203010,63223020,63219000]);
alias('rice|cooked rice',[56205190,56205018]); alias('white rice|sticky rice',[56205190]); alias('brown rice',[56205018]);
alias('chicken|chicken breast|grilled chicken|roast chicken|roasted chicken',[24122131]);
alias('chicken curry with rice|chicken biryani|chicken biriyani',[27146155]);
alias('dal|daal|dhal|dal curry|lentil curry',[41311030]); alias('lentils',[41304970]);
alias('roti|chapati|chapatti',[51300175]); alias('naan',[51108100]); alias('chickpeas|garbanzo beans',[41302080]);
alias('pizza|cheese pizza|margherita pizza',[58106225,58106220,58106230]);
alias('thin crust pizza|thin crust cheese pizza',[58106220]); alias('thick crust cheese pizza',[58106230]);
alias('pepperoni pizza',[58106555,58106550,58106560]);
alias('pasta|spaghetti',[56130000]); alias('noodles',[56112000]);
alias('salmon|grilled salmon|baked salmon',[26137123]); alias('broccoli|cooked broccoli',[72201190]); alias('raw broccoli',[72201100]);
alias('toast|bread|wheat toast',[51301020]); alias('peanut butter',[42202010]);
alias('peanut butter toast',[51301020]); // Resolved as two foods in splitMeal.
alias('butter',[81100500]); alias('greek yogurt',[11411410,11411400]); alias('yogurt|yoghurt',[11400000]);
alias('coffee|black coffee',[92101000]); alias('tea|black tea',[92302000]); alias('fries|french fries',[71400990]);
alias('mac and cheese|macaroni and cheese|mac n cheese',[58145111,58145117]); alias('tomato',[74101000]);
alias('burrito',[58100325,58100125]); alias('bean burrito|veggie burrito',[58100325]); alias('meat burrito',[58100125]);
alias('burger|hamburger',[27510635]); alias('cheeseburger',[27510245]); alias('bagel',[51301700]);
alias('tomato soup',[74601000]); alias('baked potato',[71100100]); alias('avocado',[63105010]);
alias('avocado toast',[51301020]); // Also decomposed before matching.
alias('rice|cooked rice|white rice',[56205008]); alias('sticky rice',[56205190]);
alias('salad|garden salad|green salad|mixed greens',[75114000]); alias('spinach',[72125100]);
alias('egg|eggs',[31103010,32130010,31105040]); alias('scrambled eggs|omelet|omelette',[32130010,32130020,32130070]);
alias('boiled eggs|hard boiled eggs|poached egg',[31103010]);alias('fried eggs',[31105030,31105040]);
alias('chicken curry|butter chicken',[27146150]);alias('grilled chicken|grilled chicken breast',[24123301]);
alias('milk',[11112110,11111000]);alias('whole milk',[11111000]);alias('almond milk',[11350020]);
alias('peanut butter',[42202000]);alias('toast|wheat toast',[51301020]);alias('bread|white bread',[51101000]);
alias('almonds|almond nuts',[42101130]);alias('olive oil',[82104000]);alias('lettuce',[75113000]);
alias('cheddar|cheddar cheese|cheese',[14104100]);alias('grilled cheese|grilled cheese sandwich',[14640100]);
alias('latte|cafe latte',[92101900]);alias('lentil soup',[41603010]);alias('cucumber',[75111000]);
alias('carrots|raw carrots',[73101010]);alias('hummus',[41205070]);alias('pancakes',[55101000]);
alias('grapes',[63123000]);alias('apple juice',[64104010]);alias('tomato sauce|marinara|pasta sauce',[74404010]);
alias('caesar dressing',[83102000]);alias('caesar salad greens',[72116150]);alias('chicken caesar greens',[27446360]);
const composites = {'grilled chicken salad':'grilled chicken with mixed greens','chicken caesar salad':'chicken caesar greens with caesar dressing','caesar salad':'caesar salad greens with caesar dressing','peanut butter toast':'toast with peanut butter','avocado toast':'toast with avocado'};
const numbers = {one:'1',two:'2',three:'3',four:'4',five:'5',six:'6',seven:'7',eight:'8',half:'0.5',quarter:'0.25'};
function normalizeAmounts(s) {
  return s.toLowerCase().replace(/(\d)\s*½/g,'$1.5').replace(/½/g,'0.5').replace(/¼/g,'0.25').replace(/¾/g,'0.75')
    .replace(/\b(\d+)\s+(\d+)\/(\d+)\b/g,(_,w,n,d)=>String(+w+(+n/+d)))
    .replace(/\b(\d+)\/(\d+)\b/g,(_,n,d)=>String(+n/+d))
    .replace(/\b(one|two|three|four|five|six|seven|eight|half|quarter)\b/g,w=>numbers[w]);
}
const units = 'glasses|glass|mugs?|tablespoons?|tbsp|teaspoons?|tsp|cups?|bowls?|plates?|slices?|pieces?|handfuls?|containers?|ounces?|oz|grams?|g|kilograms?|kg|servings?';
export function parseItem(input) {
  let text = normalizeAmounts(input).replace(/\b(?:for (?:breakfast|lunch|dinner|dessert)|this (?:morning|afternoon|evening)|last night|today|yesterday)\b/g,'')
    .replace(/^(?:(?:then |also )?(?:i (?:just )?(?:ate|had|ordered|drank)|i['’]ve eaten|we (?:ate|had)|my (?:lunch|dinner|breakfast) was|plus)\s+)+/,'').trim();
  const size = text.match(/\b(small|medium|large)\b/)?.[1] || '';
  text=text.replace(/^a (0\.5|0\.25)\b/,'$1').replace(/^(0\.5|0\.25) a\b/,'$1').replace(/^(?:a |an )?side of\s+/,'').replace(/^(?:a )?splash of\s+/,'1 tablespoon of ');
  const unitMatch = text.match(new RegExp('^(?:(?:about|around)\\s+)?(?:(\\d+(?:\\.\\d+)?)\\s*|(?:a|an)\\s+)?(?:(?:small|medium|large)\\s+)?('+units+')\\b','i'));
  const count = unitMatch?.[1] ?? text.match(/^(?:about\s+|around\s+)?(\d+(?:\.\d+)?)\b/)?.[1];
  const qty = count === undefined ? 1 : Number(count);
  let unit = (unitMatch?.[2] || '').toLowerCase().replace(/^glasses?$/, 'glass').replace(/(?<!s)s$/, '');
  unit = ({tbsp:'tablespoon',tsp:'teaspoon',ounces:'oz',ounce:'oz',gram:'g',kilogram:'kg'})[unit] || unit;
  if (unitMatch) text=text.replace(unitMatch[0],' ');
  text=text.replace(/^(?:about |around )?\d+(?:\.\d+)?\s*/,'').replace(/\b(?:small|medium|large|a|an|some|about|of|around)\b/g,' ').replace(/\s+/g,' ').trim();
  return {name:text,qty,unit,size,counted:count!==undefined,explicit:count!==undefined||!!unitMatch||!!size};
}
let entries;
function ranked(name) {
  const query = tokens(name), qset=new Set(query), queryVector=embed(name);
  if (!query.length) return [];
  entries ??= [...catalog.values()].filter(f=>!(/baby food|infant formula|human milk|as ingredient/i.test(f.name)) && portions.has(f.code))
    .map(food=>({food,words:new Set(tokens(food.name)),vector:embed(food.name.split(/, NS as to/i)[0])}));
  return entries.map(({food,words,vector})=>{
    const covered=query.filter(t=>words.has(t)).length/qset.size;
    let cosine=0;
    for(let j=0;j<vector.length;j++) cosine+=queryVector[j]*vector[j];
    const quality=0.55*Math.min(covered,1)+0.45*cosine-0.012*Math.min(12,Math.max(0,words.size-qset.size));
    return {code:food.code,coverage:covered,cosine,quality};
  }).sort((a,b)=>b.quality-a.quality);
}
function candidates(name) {
  if(/^(?:(?:plain|bottled|tap|drinking) )?water$/i.test(name)) return {codes:[],suggestions:[]};
  if(/^(?:sandwich|burrito bowl|bowl|soup|stew|wrap|curry|smoothie|dinner|dessert|drink)$/i.test(name)) return {codes:[],suggestions:[]};
  if(/\b(?:no|without|except|minus)\b/.test(name))return {codes:[],suggestions:[]};
  const known=aliases.get(tokens(name).join(' '));
  if(known) return {codes:known.filter(c=>catalog.has(c))};
  const query=tokens(name);
  const top=ranked(name).filter(o=>{
    const food=catalog.get(o.code);
    if(!/alcohol|beer|wine|cocktail|vodka|gin|whisky|whiskey|margarita|rum|liquor|brandy|liqueur/i.test(name) && /alcohol|beer|wine|cocktail|liquor/i.test(food.group))return false;
    if(/scrambled|fried|boiled|baked|cooked/i.test(name) && /, raw\b/.test(food.name))return false;
    return true;
  }), first=top[0];
  if(!first) return {codes:[]};
  if(query.length===1 && !aliases.has(query[0]) && tokens(catalog.get(first.code).name)[0]!==query[0])return {codes:[],suggestions:top.filter(o=>o.cosine>0.60 && o.coverage>=1).slice(0,3).map(o=>o.code)};
  const close = top.filter(o=>o.coverage>=1 && first.quality-o.quality<0.06 && o.cosine>=0.48).slice(0,3);
  if(first.coverage>=1 && first.cosine>=0.53 && close.length && (query.length>1 || tokens(catalog.get(first.code).name)[0]===query[0])) return {codes:close.map(o=>o.code)};
  return {codes:[],suggestions:top.filter(o=>o.cosine>=0.48 && (o.coverage>=0.5 || o.cosine>=0.78)).slice(0,3).map(o=>o.code)};
}
function splitMeal(description) {
  const text=description.trim().replace(/\bmac(?:aroni)? (?:and|&) cheese\b/gi,'mac n cheese')
    .replace(/\boats?(?:meal)? (?:with no|without) milk\b/gi,'plain oatmeal')
    .replace(/\b(?:chicken )?caesar salad (?:with no|without) dressing\b/gi, s=>s.toLowerCase().startsWith('chicken')?'chicken caesar greens':'caesar salad greens')
    .replace(/\b(?:grilled chicken salad|chicken caesar salad|caesar salad|peanut butter toast|avocado toast)\b/gi,s=>composites[s.toLowerCase()]);
  // Keep a known prepared dish intact. Respect separate sides and quantities.
  const whole=parseItem(text);
  if(/\b(?:without|with no|minus|except)\b/i.test(text)) return [text];
  if(aliases.has(tokens(whole.name).join(' '))) return [text];
  return text.split(/\s*(?:[+,;&\n]|\band\b|\bwith\b|\bplus\b|\balongside\b|\btopped with\b)\s*/i).map(s=>s.trim()).filter(Boolean);
}
const plural=(unit,n)=>n===1?unit:({berry:'berries'}[unit]||unit+'s');
function household(code, spec) {
  if(!(spec.qty>0 && spec.qty<=10000)) return null;
  if(['g','kg','oz'].includes(spec.unit)){
    const grams=({g:1,kg:1000,oz:28.349523125})[spec.unit]*spec.qty;
    return {code,low:grams,high:grams,label:spec.qty+' '+spec.unit+' supplied',aspect:'exact',assumed:false};
  }
  if(!portions.has(code)) return null;
  const choices=portions.get(code);
  // A stated count of eggs, for example, refers to eggs even when the USDA
  // default measure for the prepared scrambled dish is a cup.
  let preferred;
  if(!spec.unit && /\begg[s]?\b/.test(spec.name)) preferred=choices.find(([l])=>l==='1 egg');
  if(!spec.unit && /\bpizza\b/.test(spec.name) && (spec.counted||/whole/.test(spec.name)))
    preferred=choices.find(([l])=>l.startsWith('1 medium pizza'))||choices.find(([l])=>l.startsWith('1 small pizza'));
  if(!spec.unit && spec.counted && /almond/.test(spec.name)) preferred=choices.find(([l])=>l==='1 nut');
  let [label, weight]=preferred||choices[0], spread=spec.explicit?0.15:0.35;
  let count=spec.qty, info='', assumed=!spec.explicit;
  if(spec.unit) {
    const match=choices.find(([key])=>new RegExp('\\b'+spec.unit+'\\b','i').test(key) && !/dry, yields/i.test(key));
    if (match) { [label,weight]=match; }
    else if(['bowl','plate','handful','tablespoon','teaspoon','cup','glass','mug'].includes(spec.unit)) {
      const cup=choices.find(([key])=>/^1 cup\b/i.test(key) && !/dry, yields/i.test(key));
      if(cup) {
        weight=cup[1]*({bowl:1.5,plate:1.5,handful:0.25,glass:1,mug:1,tablespoon:1/16,teaspoon:1/48,cup:1}[spec.unit]);
        label='1 '+spec.unit;info=({glass:'about 1 cup per glass',mug:'about 1 cup per mug',bowl:'about 1½ cups per bowl',plate:'about 1½ cups per plate',handful:'about ¼ cup per handful'})[spec.unit]||'';
        spread=info?0.4:0.15;
      } else return null;
    } else if(!['piece','serving'].includes(spec.unit)) return null;
  }
  if(spec.size){
    const sized=choices.find(([key])=>key.includes(spec.size) && (!spec.unit||key.includes(spec.unit)));
    if(sized) [label,weight]=sized;
    else {weight*=({small:0.7,medium:1,large:1.4})[spec.size];info=[info,spec.size+' size estimate'].filter(Boolean).join(', ');}
    spread=0.15;
  }
  const total=weight*count;
  const noun=label.replace(/^1 /,'');
  const shown=count===1?label:(count===0.25 && label==='1 cup'?'¼ cup':count===0.5 && label==='1 cup'?'½ cup':null) || (/^1 [a-z]+$/i.test(label)?count+' '+plural(noun,count):count+' × '+label);
  return {code,low:total*(1-spread),high:total*(1+spread),label:shown+(info?' ('+info+')':''),aspect:spec.size?'sized':'portion',assumed};
}
export function interpret(text, overrides={}) {
  const drafts=[],unresolved=[];
  const chunks=splitMeal(text);
  for(const [i,chunk] of chunks.entries()) {
    const spec=parseItem(chunk);
    if(!spec.explicit && i>0){
      if(/\bcoffee\b/i.test(chunks[0]) && /milk/.test(spec.name) && /\bwith\b/i.test(text))Object.assign(spec,{unit:'tablespoon',qty:2});
      if(/oat|porridge/i.test(chunks[0]) && /berr/.test(spec.name))Object.assign(spec,{unit:'cup',qty:0.25});
      if(/toast/i.test(chunks[0]) && spec.name==='peanut butter')Object.assign(spec,{unit:'tablespoon',qty:1});
    }
    const choice=overrides[i]||{}, found=candidates(spec.name);
    const codes=choice.code?[choice.code]:found.codes;
    if(!codes.length) { unresolved.push({index:i,name:chunk,suggestions:found.suggestions||[]}); continue; }
    let scenarios=codes.map(code=>household(code,choice.useDefault?{...spec,qty:1,size:'',unit:'',explicit:false}:spec));
    if(scenarios.some(s=>!s)){unresolved.push({index:i,name:chunk,portion:true,suggestions:[]});continue;}
    if(choice.size!==undefined) scenarios=scenarios.map(s=>{
      const third=(s.high-s.low)/3;
      return {...s,low:s.low+third*choice.size,high:s.low+third*(choice.size+1),label:s.label+' · '+['smaller end','middle','larger end'][choice.size]};
    });
    const first=scenarios[0];
    drafts.push({...first,query:spec.name,reported:chunk,index:i,scenarios});
  }
  const draft={version,mode:drafts.length===1?'food':'recipe',title:text.trim(),rows:drafts,yield:1,servings:1,complete:true,
    guidanceVersion:1,description:text,overrides:structuredClone(overrides)};
  if(unresolved.length||!drafts.length)draft.unresolved=unresolved.length?unresolved:[{index:0,name:text,suggestions:[]}];
  return draft;
}
export function nextQuestion(draft) {
  const base=estimate(draft);
  if(!base.range) return null;
  const display=displayRange(base);
  const width=display[1]-display[0];
  const choices=[];
  function consider(row,key,options,question) {
    if(options.length<2) return;
    const results=options.map(option=>{
      const scenarios=option.select(row.scenarios);
      const modified={...draft,rows:draft.rows.map(r=>r===row?{...row,...scenarios[0],scenarios}:r)};
      return displayRange(estimate(modified));
    });
    const gain=width-Math.max(...results.map(([l,h])=>h-l));
    if(gain>=5 && gain>=width*0.25 && new Set(results.map(x=>x.map(v=>v.toFixed(2)).join(','))).size>1)
      choices.push({index:row.index,key,question,options:options.map(({label,value})=>({label,value})),gain});
  }
  for(const row of draft.rows) {
    if(row.scenarios.length>1)consider(row,'code',row.scenarios.map(s=>({label:catalog.get(s.code).name,value:s.code,select:()=>[s]})),`Which version of ${row.query} was closest?`);
    if(row.aspect==='portion' && draft.overrides[row.index]?.size===undefined)
      consider(row,'size',['Smaller','About average','Larger'].map((label,i)=>({label,value:i,select:scenarios=>scenarios.map(s=>{
        const third=(s.high-s.low)/3;return {...s,low:s.low+third*i,high:s.low+third*(i+1)};
      })})),`Was your portion of ${row.query} on the smaller or larger side?`);
  }
  return choices.sort((a,b)=>b.gain-a.gain)[0]||null;
}
export function menuLines(text) {
  const seen=new Set();
  for(const raw of text.split(/\n+/)){
    const line=raw.replace(/[|•·]+/g,' ').replace(/\s*(?:[$£€]\s*\d+(?:[.,]\d{2})?|\s+\d+[.,]\d{2})\s*$/,'').trim().replace(/^[-*\s]+/,'');
    if(line.length<3 || line.length>160 || !/[a-z]{2}/i.test(line) || /^(?:menu|breakfast|lunch|dinner|specials?|sides|drinks|appeti[sz]ers?|entrees|desserts?|mains?|starters|today.s specials?)$/i.test(line))continue;
    seen.add(line);
  }
  return [...seen].slice(0,32);
}
export function replaceItem(text,index,replacement) {
  const chunks=splitMeal(text);
  chunks[index]=replacement;
  return chunks.join(' and ');
}
