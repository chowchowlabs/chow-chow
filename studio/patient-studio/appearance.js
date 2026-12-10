// Apply the device preference before the first paint, including on the sign-in page.
(() => {
  const key = "avocado.appearance";
  const screen = window.matchMedia("(prefers-color-scheme: dark)");
  let preference = "system";
  try {
    const stored = localStorage.getItem(key);
    if (stored === "light" || stored === "dark") preference = stored;
  } catch { /* The device setting still works when storage is unavailable. */ }

  function apply() {
    document.documentElement.dataset.appearance = preference;
    const dark = preference === "dark" || (preference === "system" && screen.matches);
    document.querySelector('meta[name="theme-color"]').content = dark ? "#171a18" : "#faf9f6";
  }
  apply();
  screen.addEventListener("change", apply);
  document.addEventListener("change", event => {
    if (event.target.id !== "appearance") return;
    preference = event.target.value;
    apply();
    try { localStorage.setItem(key, preference); } catch { /* Keep this tab's choice. */ }
  });
})();
