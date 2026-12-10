// A pause makes the next arrival eligible. Activity itself never starts inference.
export function homeReturns({lastActivity = 0, now = Date.now, idleMs = 300000} = {}) {
  let last = lastActivity, due = !lastActivity, pending;
  function interrupt() {
    pending?.abort();
    pending = undefined;
  }
  function activity() {
    if (now() - last >= idleMs) due = true;
    last = now();
    interrupt();
  }
  function arrive(eligible) {
    const ready = due || now() - last >= idleMs;
    if (!eligible) { activity(); due = false; return; }
    if (!ready) return;
    interrupt();
    due = false;
    last = now();
    pending = new AbortController();
    return pending.signal;
  }
  return {activity, arrive, interrupt, get lastActivity() { return last; }};
}

export function homeSelection(context, saved, day) {
  if (saved?.day !== day) return context.suggestion;
  if (saved.id === null) return null;
  const card = context.candidates.find(c => c.id === saved.id);
  return card ? {...card, why:saved.reason || card.why} : context.suggestion;
}
