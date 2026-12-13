import assert from "node:assert/strict";
import test from "node:test";
import {liveHistory,syncLiveTranscripts} from "../studio/patient-studio/live-history.mjs";

function fixture() {
  const items = new Map();
  const storage = {
    get length() { return items.size; },
    key: i=>[...items.keys()][i],
    getItem: key=>items.get(key),
    setItem: (key,value)=>items.set(key,value),
    removeItem: key=>items.delete(key),
  };
  const thread = {id:"voice-chat",p:"profile-current",title:"Talk to Chow Chow",topic:"chat"};
  const state = {profiles:{"profile-current":"QA"},threads:[]};
  const turn = {turnId:"turn1",stamp:1,q:"What is in my lunch?",text:"I see",steps:[{status:"Running"}]};
  return {storage,thread,state,turn,transcripts:liveHistory(storage,"account-1")};
}

test("recover a partial Live reply after reload and keep it pending until the journal saves it",()=>{
  const {storage,thread,state,turn,transcripts} = fixture();
  transcripts.checkpoint(thread,turn);
  turn.text = "I see rice and beans.";
  transcripts.checkpoint(thread,turn);

  const reloaded = liveHistory(storage,"account-1");
  const recovered = reloaded.restore(state);
  assert.equal(recovered.length,1);
  assert.equal(storage.length,1);
  assert.equal(state.threads[0].title,turn.q);
  assert.equal(state.threads[0].messages.length,1);
  const [message] = state.threads[0].messages;
  assert.equal(message.text,turn.text);
  assert.match(message.notice,/before this reply finished/);
  assert.equal(message.steps[0].status,"Interrupted");
  reloaded.acknowledge(recovered);
  assert.equal(storage.length,0);
});

test("an acknowledged older checkpoint cannot erase newer text from the same Live turn",()=>{
  const {storage,thread,state,turn,transcripts} = fixture();
  const old = transcripts.checkpoint(thread,turn);
  turn.text = "I see rice and beans.";
  transcripts.checkpoint(thread,turn,true);
  transcripts.acknowledge([old]);
  assert.equal(storage.length,1);
  transcripts.restore(state);
  assert.equal(state.threads[0].messages[0].text,turn.text);
  assert.equal(state.threads[0].messages[0].notice,undefined);
});

test("only restore the signed-in account and visible profiles, and deduplicate saved turns",()=>{
  const {storage,thread,state,turn,transcripts} = fixture();
  transcripts.checkpoint(thread,turn,true);
  transcripts.checkpoint({...thread,p:"profile-deleted"},{...turn,turnId:"removed"},true);
  assert.deepEqual(liveHistory(storage,"another-account").restore(state),[]);
  assert.equal(storage.length,2);
  state.threads.push({...thread,messages:[{...turn,text:"Already saved."}]});
  assert.deepEqual(transcripts.restore(state),[]);
  assert.deepEqual(state.threads[0].messages.map(m=>m.text),["Already saved."]);
  assert.equal(storage.length,0);
});

test("a conflicting Live save retries against the latest journal and is idempotent",async()=>{
  const {state,thread,turn,transcripts} = fixture();
  let remote = {...state,entries:[]}, revision = 1, writes = 0;
  const request = async (url,options)=>{
    assert.equal(url,"/api/journal");
    if (options.method !== "PUT") {
      return Response.json({state:remote,revision},{headers:{"X-Avocado-Journal":"account-1"}});
    }
    const payload = JSON.parse(options.body);
    assert.equal(payload.revision,revision);
    revision++;
    if (++writes === 1) {
      remote.entries.push({id:"remote-meal",title:"Lunch"});
      remote.threads.push({...thread,id:"remote-chat",messages:[]});
      return new Response(null,{status:409});
    }
    remote = payload.state;
    return Response.json({revision});
  };
  const batch = [transcripts.checkpoint(thread,turn,true)];
  assert.equal(await syncLiveTranscripts(batch,"account-1",request),true);
  assert.equal(await syncLiveTranscripts(batch,"account-1",request),true);
  assert.equal(writes,2);
  assert.deepEqual(remote.entries,[{id:"remote-meal",title:"Lunch"}]);
  assert.deepEqual(remote.threads.map(t=>t.id),[thread.id,"remote-chat"]);
  assert.deepEqual(remote.threads[0].messages,[turn]);
});

test("a completed turn replaces a partial transcript recovered by another tab",()=>{
  const {state,thread,turn,transcripts} = fixture();
  transcripts.checkpoint(thread,turn);
  transcripts.restore(state);
  turn.text = "I see rice and beans.";
  transcripts.checkpoint(thread,turn,true);
  transcripts.restore(state);
  assert.deepEqual(state.threads[0].messages,[turn]);
});

test("a conflict retry keeps the checkpoint when the account or profile has changed",async()=>{
  const {state,thread,turn,transcripts,storage} = fixture();
  const batch = [transcripts.checkpoint(thread,turn,true)];
  for (const [key,profiles] of [["someone-else",state.profiles],["account-1",{}]]) {
    const readOnly = async (_,options)=>{
      assert.equal(options.method,undefined);
      return Response.json({state:{...state,profiles},revision:5},{headers:{"X-Avocado-Journal":key}});
    };
    assert.equal(await syncLiveTranscripts(batch,"account-1",readOnly),false);
    assert.equal(storage.length,1);
  }
});
