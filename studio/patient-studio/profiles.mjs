const legacyIds = ["mira", "leo"];
const primaryCollections = ["entries", "threads", "drafts", "notes"];
const ownedCollections = [...primaryCollections, "trackers"];
const preferences = ["households", "homeCards", "dismissed", "timelineLayouts", "healthMetrics", "trackerPins", "libraryPreferences"];
const isMap = value => value && typeof value === "object" && !Array.isArray(value);

export function isProfileId(id) {
  return legacyIds.includes(id) || (typeof id === "string" && /^profile-[a-z0-9-]{8,64}$/.test(id));
}

export function hasProfile(state, id) {
  return isProfileId(id) && (state?.profiles ? Object.hasOwn(state.profiles, id) : legacyIds.includes(id));
}

export function profileNameFromInput(value) {
  const name = typeof value === "string" ? value.trim() : "";
  return name && name.length <= 80 && !/[\u0000-\u001f\u007f]/u.test(name) ? name : null;
}

export function validJournalState(state) {
  if (!isMap(state) || !primaryCollections.every(key => Array.isArray(state[key]))) return false;
  if (!Object.hasOwn(state, "profiles")) return legacyIds.includes(state.profile);
  if (!isMap(state.profiles) || !hasProfile(state, state.profile)) return false;
  return Object.entries(state.profiles).every(([id, name]) =>
    isProfileId(id) && ((id === "mira" && name === null) || (name !== null && profileNameFromInput(name) === name))) &&
    (state.trackers === undefined || Array.isArray(state.trackers)) &&
    ownedCollections.every(key => (state[key] || []).every(record => record?.p == null || hasProfile(state, record.p)));
}

export function initializeProfiles(state) {
  if (!state.profiles) {
    state.profiles = { mira: null };
    if (state.profile === "leo" ||
        ownedCollections.some(key => state[key]?.some(record => record?.p === "leo")) ||
        preferences.some(key => Object.hasOwn(state[key] || {}, "leo"))) {
      state.profiles.leo = "Leo";
    }
  }
  if (!hasProfile(state, state.profile)) state.profile = Object.keys(state.profiles)[0];
}

export function deleteProfile(state, id) {
  const remaining = Object.keys(state.profiles).filter(profile => profile !== id);
  if (!hasProfile(state, id) || !remaining.length) return false;
  delete state.profiles[id];
  for (const key of ownedCollections) {
    if (state[key]) state[key] = state[key].filter(record => record?.p !== id);
  }
  for (const key of preferences) {
    if (state[key]) delete state[key][id];
  }
  if (state.profile === id) state.profile = remaining.includes("mira") ? "mira" : remaining[0];
  return true;
}
