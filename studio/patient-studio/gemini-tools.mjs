import {api} from "./gemini-session.mjs";

export function journalTools({db, thread, journal, writer, storage, confirmRemoval, signal}) {
  const context = journal.context();
  const ids = new Set();
  const assertScope = () => {
    signal.throwIfAborted();
    if (!context || journal.context() !== context || db.profile !== thread.p) throw Error("Your journal changed. Restart this conversation.");
  };
  async function execute(call, valid = () => true, callSignal = signal) {
    try {
      assertScope();
      callSignal.throwIfAborted();
      if (!valid()) throw Error("Request cancelled.");
      const args = call.args || {};
      const entries = db.entries.filter(e => e.p === thread.p);
      const query = String(args.query || "").trim().toLowerCase();
      switch (call.name) {
        case "search_journal":
          return {entries:entries.filter(e=>[e.id,e.title,e.notes,e.date,e.time,e.mealPeriod,...(e.reportedFoods||[]).map(f=>f.name)].join(" ").toLowerCase().includes(query))
            .sort((a,b)=>String(b.date+" "+b.time).localeCompare(String(a.date+" "+a.time))).slice(0,12)
            .map(({id,title,type,date,time,notes,reportedFoods})=>({id,title,type,date,time,notes,reportedFoods}))};
        case "update_meal": {
          const entry = entries.find(e=>e.id===args.id && e.type==="Meal");
          if (!entry) throw Error("Find the meal in this journal first.");
          if (args.title?.trim()) entry.title = args.title.trim().slice(0,160);
          if (args.note?.trim()) entry.notes = args.note.trim().slice(0,2000);
          if (db.homeCards) delete db.homeCards[thread.p];
          await storage.write(db);
          assertScope();
          if (!storage.synced) throw Error("The Journal has not confirmed this update.");
          ids.add(entry.id);
          writer();
          return {saved:true,id:entry.id,title:entry.title,notes:entry.notes};
        }
        case "delete_meal": {
          const entry = db.entries.find(e=>e.id === args.id && e.p === thread.p && e.type === "Meal");
          if (!entry) throw Error("That meal isn't in this journal. Check the journal before trying again.");
          const snapshot = JSON.stringify(entry);
          if (!confirmRemoval || !await confirmRemoval(entry,callSignal)) return {cancelled:true,title:entry.title};
          assertScope();
          callSignal.throwIfAborted();
          if (!valid()) return {cancelled:true,title:entry.title};
          const index = db.entries.indexOf(entry);
          if (index < 0 || JSON.stringify(entry) !== snapshot) throw Error("This meal changed. Find it again before removing it.");
          const draft = thread.mealLoggingDraft?.id === entry.id ? thread.mealLoggingDraft : null;
          if (draft) delete thread.mealLoggingDraft;
          db.entries.splice(index,1);
          if (db.homeCards) delete db.homeCards[thread.p];
          try {
            await storage.write(db);
            if (!storage.synced) throw Error("Removal wasn't confirmed. Check the journal's save status.");
          } catch (error) {
            // Restore this entry only. Other in-flight journal changes still belong to the writer.
            if (!db.entries.some(e=>e.id === entry.id && e.p === entry.p)) db.entries.splice(index,0,entry);
            if (draft && !thread.mealLoggingDraft) thread.mealLoggingDraft = draft;
            await storage.write(db);
            throw error;
          }
          ids.delete(entry.id);
          assertScope();
          writer();
          return {removed:true,id:entry.id,title:entry.title};
        }
        case "explore_food": {
          const evidence = await api("/api/live/food-graph", {...args, profile:thread.p}, callSignal);
          assertScope();
          return evidence;
        }
        case "ask_food_database":
          return await api("/api/live/food-database", {profile:thread.p, food:args.food, keyword:args.keyword, amount:args.amount, stream:true},callSignal);
        case "search_foods": {
          const {foods} = await api("/api/library/foods?q="+encodeURIComponent(query),undefined,callSignal);
          return {foods:foods.slice(0,12).map(f=>({name:f.name || f.description,kind:f.catalog_id ? "catalog" : f.fdc_id ? "fdc" : "ref",id:f.catalog_id || f.fdc_id || f.code}))};
        }
        case "search_recipes":
          return {recipes:await api("/api/library/similar?q="+encodeURIComponent(query),undefined,signal)};
        case "calculate_nutrition":
          return await api("/api/library/confirmed-log",{foods:[{reference:{kind:args.kind,id:args.id},amount:args.amount}]},callSignal);
        default: throw Error("Unknown Chow Chow tool.");
      }
    } catch(e) { return {error:e.message || "The tool could not finish."}; }
  }
  return {execute, takeIds() {const result = [...ids]; ids.clear(); return result;}};
}
