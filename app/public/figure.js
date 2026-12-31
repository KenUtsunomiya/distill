// Shows one figure of a deep dive or an answer (docs/reader-design.md, "Figures").
// The HTML is untrusted. What keeps it harmless is this page's sandbox and CSP,
// set in src/worker.js, so do not open /figure without them.

(() => {
  const content = document.getElementById("content");

  window.addEventListener("message", (e) => {
    if (e.source !== window.parent) return;
    if (e.data.theme) document.documentElement.dataset.theme = e.data.theme;
    if (typeof e.data.html === "string") content.innerHTML = e.data.html;
  });

  // A link would replace the figure with another page.
  document.addEventListener("click", (e) => {
    if (e.target.closest("a")) e.preventDefault();
  });

  new ResizeObserver(() => {
    if (content.hasChildNodes()) window.parent.postMessage({ height: content.getBoundingClientRect().height }, "*");
  }).observe(content);

  window.parent.postMessage({ ready: true }, "*");
})();
