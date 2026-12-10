// Light/dark toggle. Loaded in <head> without defer, so a saved choice is applied
// before the first paint. With nothing saved, the page follows the system setting.

(() => {
  const KEY = "theme";
  const root = document.documentElement;
  const dark = matchMedia("(prefers-color-scheme: dark)");

  const saved = () => {
    try {
      const v = localStorage.getItem(KEY);
      return v === "light" || v === "dark" ? v : null;
    } catch {
      return null;
    }
  };
  const current = () => saved() || (dark.matches ? "dark" : "light");

  const apply = () => {
    const s = saved();
    if (s) root.dataset.theme = s;
    else delete root.dataset.theme;
    const btn = document.getElementById("theme-toggle");
    if (!btn) return;
    const next = current() === "dark" ? "light" : "dark";
    btn.setAttribute("aria-label", `Switch to ${next} mode`);
    btn.title = `Switch to ${next} mode`;
  };

  apply();
  dark.addEventListener("change", apply);

  document.addEventListener("DOMContentLoaded", () => {
    const btn = document.getElementById("theme-toggle");
    if (!btn) return;
    btn.addEventListener("click", () => {
      const next = current() === "dark" ? "light" : "dark";
      try {
        // Picking what the system already shows means "follow the system" again.
        if (next === (dark.matches ? "dark" : "light")) localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, next);
      } catch {
        root.dataset.theme = next;
        return;
      }
      apply();
    });
    apply();
  });
})();
