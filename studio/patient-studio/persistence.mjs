const hosted = typeof CHOW_CHOW_HOSTED !== "undefined" && CHOW_CHOW_HOSTED;

export { hosted };

export function journalStorage({ key, encode, decode, onStatus }) {
  let revision = 0, journalKey = "local";
  let displayName = "";
  let saved;
  let latest;
  let active;
  let conflict = false;
  let lastStatus = "";

  async function read() {
    if (!hosted) return decode(localStorage.getItem(key));
    const response = await fetch("/api/journal");
    if (response.status === 401) {
      location.replace("/join");
      throw Error("Your sign-in expired.");
    }
    if (!response.ok) throw Error("Your journal could not load.");
    const result = await response.json();
    journalKey = response.headers.get("x-avocado-journal");
    revision = result.revision;
    displayName = result.displayName || "";
    return result.state ? decode(JSON.stringify(result.state)) : null;
  }

  function report(status) {
    if (lastStatus === status) return;
    lastStatus = status;
    onStatus(status);
  }

  function flush() {
    if (active || latest === saved || conflict) return active;
    report("saving");
    active = (async () => {
      while (latest !== saved) {
        const state = latest;
        const response = await fetch("/api/journal", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: `{"revision":${revision},"state":${state}}`,
        });
        if (response.status === 409) {
          conflict = true;
          return report("conflict");
        }
        if (response.status === 401) return report("signin");
        if (response.status === 413) return report("full");
        if (!response.ok) return report("error");
        revision = (await response.json()).revision;
        saved = state;
      }
      report("saved");
    })().catch(() => report("error")).finally(() => { active = null; });
    return active;
  }

  function write(state) {
    latest = encode(state);
    if (hosted) return flush();
    localStorage.setItem(key, latest);
  }

  if (hosted) {
    addEventListener("online", flush);
    addEventListener("beforeunload", (event) => {
      if (latest === saved) return;
      event.preventDefault();
      event.returnValue = "";
    });
  }
  async function saveName(name) {
    const response = await fetch("/api/account/name", {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }),
    });
    if (!response.ok) throw Error(response.status === 401 ? "Sign in again to save your name." : "Could not save your name. Check it and try again.");
    displayName = (await response.json()).name;
  }
  return { read, write, flush, saveName, get journalKey() { return journalKey; }, get conflicted() { return conflict; }, get synced() { return !conflict && (!latest || latest === saved); }, get revision() { return revision; }, get displayName() { return displayName; } };
}
