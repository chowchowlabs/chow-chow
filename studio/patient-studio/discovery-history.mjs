import { localDay } from "./home-context.mjs";
import { hasProfile } from "./profiles.mjs";

export function discoverThread(state, profile, id) {
  return state.threads.find(thread => thread.id === id && thread.p === profile && thread.topic === "discover");
}

export function recordDiscoverTurn(state, profile, id, turn, search, now = new Date()) {
  if (!hasProfile(state, profile)) return false;
  let thread = discoverThread(state, profile, id);
  if (!thread) {
    // An earlier reply may arrive after its profile or conversation was removed.
    if (!turn.q || turn.text || state.threads.some(candidate => candidate.id === id)) return false;
    const day = localDay(now);
    thread = {id, p: profile, topic: "discover", title: turn.q.slice(0, 100), date: day, start: day, end: day, messages: []};
    state.threads.unshift(thread);
  }
  const index = thread.messages.findIndex(message => message.turnId === turn.turnId);
  const saved = {...turn};
  if (index === -1) thread.messages.push(saved);
  else thread.messages[index] = saved;
  if (thread.messages.at(-1)?.turnId === turn.turnId) thread.discover = search;
  return saved;
}
