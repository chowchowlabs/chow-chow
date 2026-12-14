// Both the phone and the visible Journal use the same in-memory state and revisioned writer.
export function mealShortcutJournal(getState, storage, render) {
  function context() {
    const db = getState();
    return storage.journalKey && db?.profiles && Object.hasOwn(db.profiles, db.profile)
      ? JSON.stringify([storage.journalKey, db.profile]) : null;
  }

  async function save(id, journal, stamp, photo, details = {}) {
    if (!journal || journal !== context()) throw Error("Switch back to the journal you opened for this capture.");
    const descriptionOnly = photo === null && Array.isArray(details.reportedFoods) && details.reportedFoods.length > 0;
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id) ||
        !Number.isFinite(stamp) || !descriptionOnly && !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/u.test(photo))
      throw Error("The meal photo could not be opened.");
    const db = getState();
    const recorded = new Date(stamp);
    const entry = db.entries.find(e => e.id === id && e.p === db.profile);
    if (entry && (entry.before?.src ?? null) !== photo) throw Error("This capture already has a different photo.");
    if (entry && details.revisePortions && Array.isArray(details.reportedFoods)) {
      entry.reportedFoods = details.reportedFoods;
      if (details.mealPeriod) entry.mealPeriod = details.mealPeriod;
      if (db.homeCards) delete db.homeCards[db.profile];
      render();
    }
    if (!entry) {
      const date = new Date(stamp - recorded.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      db.entries.push({id, p: db.profile, date, time: recorded.toTimeString().slice(0, 5), recordedAt: stamp,
        title: details.title || "Meal photo", type: "Meal", notes: details.notes || "",
        ...(details.mealPeriod && {mealPeriod:details.mealPeriod}),
        ...(details.reportedFoods && {reportedFoods:details.reportedFoods}), ...(photo && {before: {name: details.reportedFoods ? "Meal photo" : "Glasses photo", src: photo}})});
      if (db.homeCards) delete db.homeCards[db.profile];
      render();
    }
    await storage.write(db);
    if (!storage.synced || context() !== journal || !db.entries.some(e => e.id === id && (e.before?.src ?? null) === photo))
      throw Error("Check the journal’s save status and connection, then retry.");
  }

  return {context, save};
}
