// Retain transcript text on this device until the journal acknowledges the save.
export function liveHistory(storage, journalKey) {
  const prefix = "avocado-live-transcript:" + journalKey + ":";
  function checkpoint(thread, turn, complete = false) {
    if (!(turn.q.trim() || turn.text.trim() || turn.media || (complete && turn.steps.length))) return;
    const {id,p,topic,title,origin,date,start,end} = thread;
    const key = prefix + turn.turnId;
    const value = JSON.stringify({thread:{id,p,topic,title,origin,date,start,end},turn,complete});
    try {
      storage.setItem(key,value);
    } catch { /* The hosted journal can still save the transcript. */ }
    return [key,value];
  }
  function acknowledge(checkpoints) {
    try {
      for (const [key,value] of checkpoints) {
        if (storage.getItem(key) === value) storage.removeItem(key);
      }
    } catch { /* A later load can discard an acknowledged checkpoint. */ }
  }
  function restore(state) {
    const pending = [];
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (!key?.startsWith(prefix)) continue;
        const value = storage.getItem(key);
        try {
          const record = JSON.parse(value);
          if (record?.thread?.id && record?.turn?.turnId && Array.isArray(record.turn.steps)) {
            pending.push({...record,key,value});
          }
        } catch { /* Ignore unreadable checkpoints. */ }
      }
    } catch { return []; }
    const recovered = [];
    const obsolete = [];
    for (const {key,value,thread,turn,complete} of pending.sort((a,b)=>a.turn.stamp-b.turn.stamp)) {
      if (!appendTranscript(state,{thread,turn,complete})) {
        obsolete.push([key,value]);
        continue;
      }
      recovered.push([key,value]);
    }
    acknowledge(obsolete);
    return recovered;
  }
  return {checkpoint,restore,acknowledge};
}

function appendTranscript(state,{thread,turn,complete}) {
  if (!Object.hasOwn(state.profiles,thread.p)) return false;
  let existing = state.threads.find(t=>t.id === thread.id && t.p === thread.p);
  if (!existing) {
    existing = {...thread,messages:[]};
    state.threads.unshift(existing);
  }
  const index = existing.messages.findIndex(message=>message.turnId === turn.turnId);
  if (index !== -1) {
    if (!complete || !existing.messages[index].partialLiveTranscript) return false;
    existing.messages[index] = turn;
    return true;
  }
  if (!complete) {
    turn.partialLiveTranscript = true;
    turn.notice = "Live connection ended before this reply finished.";
    for (const step of turn.steps) if (step.status === "Running") step.status = "Interrupted";
  }
  if (!existing.messages.length && turn.q) existing.title = turn.q.slice(0,70);
  const next = existing.messages.findIndex(message=>message.stamp > turn.stamp);
  existing.messages.splice(next < 0 ? existing.messages.length : next,0,turn);
  return true;
}

// A stale tab must never resubmit its whole journal over newer changes.
// Re-read for every retry and add only turns whose stable IDs are missing.
export async function syncLiveTranscripts(checkpoints,journalKey,request = fetch) {
  if (!checkpoints.length) return true;
  for (let attempt = 0; attempt < 3; attempt++) {
    const read = await request("/api/journal",{cache:"no-store"});
    if (!read.ok || read.headers.get("X-Avocado-Journal") !== journalKey) return false;
    const {state,revision} = await read.json();
    let changed = false;
    for (const [,value] of checkpoints) {
      const record = JSON.parse(value);
      if (!Object.hasOwn(state.profiles,record.thread.p)) return false;
      if (appendTranscript(state,record)) changed = true;
    }
    if (!changed) return true;
    const write = await request("/api/journal",{method:"PUT",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({revision,state})});
    if (write.status !== 409) return write.ok;
  }
  return false;
}
