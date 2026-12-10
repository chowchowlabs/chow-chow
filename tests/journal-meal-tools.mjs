import assert from "node:assert/strict";
import test from "node:test";
import {journalTools} from "../studio/patient-studio/gemini-tools.mjs";

function fixture(confirmRemoval = async () => true) {
  const controller = new AbortController();
  const db = {profile:"current",entries:[
    {p:"current",id:"lunch",type:"Meal",title:"Lunch"},
    {p:"other",id:"lunch",type:"Meal",title:"Other lunch"},
    {p:"current",id:"note",type:"Note",title:"Check-in"},
    {p:"other",id:"dinner",type:"Meal",title:"Other dinner"},
  ]};
  const storage = {synced:true,async write() {}};
  const {execute} = journalTools({db,thread:{p:"current"},storage,journal:{context:()=>db.profile},
    confirmRemoval,signal:controller.signal,writer() {}});
  return {controller,db, storage, remove:id=>execute({name:"delete_meal",args:{id,confirmed:true}})};
}

test("remove only the exact meal from the active profile",async()=>{
  const {db,remove} = fixture();
  assert.ok((await remove("note")).error);
  assert.ok((await remove("dinner")).error);
  assert.ok((await remove("Lunch")).error);
  assert.equal((await remove("lunch")).removed,true);
  assert.equal(db.entries.length,3);
  assert.ok((await remove("lunch")).error);
  assert.ok(db.entries.some(e=>e.id==="lunch" && e.p==="other"));
});

test("an unconfirmed removal restores the meal and preserves concurrent edits",async()=>{
  const {db,storage,remove} = fixture();
  storage.synced = false;
  storage.write = async()=>{db.entries.find(e=>e.id==="note").title="Updated check-in";};
  assert.ok((await remove("lunch")).error);
  assert.equal(db.entries.length,4);
  assert.equal(db.entries[0].id,"lunch");
  assert.equal(db.entries.find(e=>e.id==="note").title,"Updated check-in");
});

test("declining or stopping confirmation keeps the meal, even with model-supplied approval",async()=>{
  for (const choice of ["keep","stop","no confirmation UI"]) {
    let writes = 0;
    const {db,storage,remove,controller} = fixture(choice === "no confirmation UI" ? null : async entry=>{
      assert.equal(entry.title,"Lunch");
      if (choice === "stop") controller.abort();
      return choice === "stop";
    });
    storage.write = async()=>{writes++;};
    const result = await remove("lunch");
    assert.ok(result.cancelled || result.error);
    assert.equal(db.entries.length,4);
    assert.equal(writes,0);
  }
});
