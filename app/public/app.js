// Page logic for the distill reader. All text from issues is untrusted (it is
// written from third-party articles), so it is only ever set as textContent.

const views = ["today", "toread", "done"];
const articles = (n) => `${n} ${n === 1 ? "article" : "articles"}`;
const leads = {
  today: (n) => `${articles(n)} waiting for you. Articles without a heart are closed at 8:00 tomorrow morning.`,
  toread: (n) => `${articles(n)} to read. Check each one off when you finish it.`,
  done: (n) => `${articles(n)} read recently.`,
};
const empties = {
  today: "No new articles.",
  toread: "Nothing to read yet. Heart articles on the New tab.",
  done: "No articles read yet.",
};

// `detail` is the issue number shown on the article page (#/issue/<n>), or null for the list.
const state = { view: "today", data: {}, theme: null, claudeProject: null, detail: null };

const $ = (id) => document.getElementById(id);

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

function formatDate(s) {
  if (!s) return null;
  const d = new Date(s.length === 10 ? `${s}T00:00:00` : s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// ---- Data ----

class SignInNeeded extends Error {}

async function call(path, options) {
  const res = await fetch(path, { credentials: "same-origin", cache: "no-store", ...options });
  if (res.status === 401) throw new SignInNeeded();
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || res.statusText);
  return body;
}

async function load(view) {
  state.data[view] = (await call(`/api/views/${view}`)).cards;
}

async function loadAll() {
  const results = await Promise.allSettled(views.map(load));
  if (results.some((r) => r.status === "rejected" && r.reason instanceof SignInNeeded)) return showSignIn();
  results.forEach((r, i) => {
    if (r.status === "rejected") state.data[views[i]] = { error: r.reason.message };
  });
  render();
}

function act(number, action) {
  return call(`/api/issues/${number}/${action}`, { method: "POST" });
}

function showSignIn() {
  $("signin").hidden = false;
  $("tabs").hidden = true;
  $("who").hidden = true;
  $("lead").textContent = "";
  $("filters").hidden = true;
  $("list").replaceChildren();
  hideToast();
}

// ---- Actions (optimistic, with undo) ----

const moves = {
  want: { from: "today", to: "toread", undo: "unwant", message: "Added to To read" },
  unwant: { from: "toread", to: "today", undo: "want", message: "Moved back to New" },
  done: { from: "toread", to: "done", undo: "reopen", message: "Moved to Read" },
  reopen: { from: "done", to: "toread", undo: "done", message: "Moved back to To read" },
};

function moveLocal(card, action) {
  const { from, to } = moves[action];
  const src = state.data[from];
  const dst = state.data[to];
  if (Array.isArray(src)) state.data[from] = src.filter((c) => c.number !== card.number);
  if (Array.isArray(dst)) state.data[to] = [card, ...dst.filter((c) => c.number !== card.number)];
}

async function run(card, action, el, { isUndo = false } = {}) {
  el?.classList.add("leaving");
  el?.querySelectorAll("button").forEach((b) => (b.disabled = true));
  await new Promise((r) => setTimeout(r, 180));
  moveLocal(card, action);
  render();
  try {
    await act(card.number, action);
    if (!isUndo) showToast(moves[action].message, () => run(card, moves[action].undo, null, { isUndo: true }));
    else hideToast();
  } catch (e) {
    if (e instanceof SignInNeeded) return showSignIn();
    moveLocal(card, moves[action].undo);
    render();
    showToast(`Failed: ${e.message}`);
  }
}

// ---- Toast ----

let toastTimer;

function showToast(text, undo) {
  $("toast-text").textContent = text;
  const btn = $("toast-undo");
  btn.hidden = !undo;
  btn.onclick = undo ? () => { hideToast(); undo(); } : null;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 6000);
}

function hideToast() {
  $("toast").hidden = true;
}

// ---- Rendering ----

const ICONS = {
  heart: [["path", { d: "M12 20.5s-7.5-4.6-9.6-9.2C1 8.2 2.9 4.5 6.6 4.5c2.1 0 3.6 1.2 5.4 3.2 1.8-2 3.3-3.2 5.4-3.2 3.7 0 5.6 3.7 4.2 6.8-2.1 4.6-9.6 9.2-9.6 9.2z" }]],
  check: [
    ["circle", { cx: "12", cy: "12", r: "9.25", class: "ring" }],
    ["path", { d: "M8 12.4l2.7 2.7L16.2 9.4", class: "tick" }],
  ],
};

function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  for (const [tag, attrs] of ICONS[name]) {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
  }
  return svg;
}

// An icon button that toggles one mark. `on` is whether the mark is set now;
// pressing it runs `offAction` when on and `onAction` when off.
function markButton(card, el, { kind, on, onAction, offAction, onLabel, offLabel }) {
  const label = on ? onLabel : offLabel;
  const button = h("button", { class: `mark ${kind}`, type: "button", "aria-pressed": String(on), "aria-label": label, title: label });
  button.append(icon(kind));
  button.addEventListener("click", () => {
    button.setAttribute("aria-pressed", String(!on));
    button.classList.add("pop");
    run(card, on ? offAction : onAction, el());
  });
  return button;
}

// Heart = want (outlined on New, filled on the heart tab). Check = read (open on
// the heart tab, filled on the check tab).
function buttonsFor(card, el) {
  const heart = (on) =>
    markButton(card, el, { kind: "heart", on, onAction: "want", offAction: "unwant", onLabel: "Remove from To read", offLabel: "To read" });
  const check = (on) =>
    markButton(card, el, { kind: "check", on, onAction: "done", offAction: "reopen", onLabel: "Move back to To read", offLabel: "Mark as read" });
  if (state.view === "today") return [heart(false)];
  if (state.view === "toread") return [heart(true), check(false)];
  return [check(true)];
}

// Opens Claude with the article ready to ask about, so I do not have to copy
// the link by hand. Only http(s) URLs reach the card.
// - With a project (its id comes from the Worker), the link opens the project.
//   claude.ai ignores ?q= on project pages, so a click copies the prompt to the
//   clipboard, to paste into the project's input.
// - Without one, it opens a new conversation with the prompt typed in by ?q=.
const CLAUDE_PROMPT = (card) =>
  `Please read this article and summarize its key points. Then I would like to deepen my understanding by asking questions.\n\nTitle: ${card.title}\nURL: ${card.url}`;

function claudeLink(card) {
  if (!card.url) return null;
  const prompt = CLAUDE_PROMPT(card);
  const project = state.claudeProject;
  const href = project
    ? `https://claude.ai/project/${encodeURIComponent(project)}`
    : `https://claude.ai/new?q=${encodeURIComponent(prompt)}`;
  // The copy has to start inside the click, while the page still has the user's
  // gesture; the link then opens the new tab as usual.
  const onclick = project
    ? () => {
        navigator.clipboard.writeText(prompt).then(
          () => showToast("Copied the prompt. Paste it into Claude."),
          () => showToast("Could not copy the prompt."),
        );
      }
    : null;
  return h("a", { class: "claude-link", href, target: "_blank", rel: "noopener noreferrer", onclick }, "Read with Claude");
}

// The deep dive is written by a routine started when the article is marked
// want. It is untrusted text with only "### " headings, "- " bullets and
// paragraphs, so it is built into elements as text, never parsed as HTML.
function deepDiveBody(text) {
  const out = [];
  let list = null;
  let para = [];
  const flushPara = () => {
    if (para.length) out.push(h("p", {}, para.join(" ")));
    para = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("- ")) {
      flushPara();
      if (!list) out.push((list = h("ul", {})));
      list.append(h("li", {}, line.slice(2)));
      continue;
    }
    list = null;
    if (!line) flushPara();
    else if (line.startsWith("### ")) {
      flushPara();
      out.push(h("h3", {}, line.slice(4)));
    } else para.push(line);
  }
  flushPara();
  return out;
}

// A small mark on the card in the list: the deep dive is there, or is being
// written (only articles marked want get one).
function deepDiveMark(card) {
  if (card.deepDive) return h("span", { class: "dd-mark ready" }, "Deep dive");
  if (state.view === "toread") return h("span", { class: "dd-mark pending" }, "Writing deep dive…");
  return null;
}

function cardFoot(card, el) {
  return h(
    "div",
    { class: "foot" },
    h("a", { class: "issue-link", href: card.issueUrl, target: "_blank", rel: "noopener noreferrer" }, `#${card.number}`),
    h("div", { class: "actions" }, claudeLink(card), buttonsFor(card, el)),
  );
}

// The card opens the article page, except where a link or button was pressed.
function articleCard(card) {
  let el;
  const date = formatDate(card.published) ?? formatDate(card.createdAt);
  const open = (e) => {
    if (e.target.closest("a, button")) return;
    if (e.type === "keydown" && e.key !== "Enter") return;
    openDetail(card.number);
  };
  el = h(
    "article",
    { class: "card clickable", tabindex: "0", onclick: open, onkeydown: open },
    h(
      "div",
      { class: "meta" },
      card.source && h("span", { class: "source" }, card.source),
      date && h("span", {}, date),
      deepDiveMark(card),
    ),
    h("h2", { class: "title" }, card.url ? h("a", { href: card.url, target: "_blank", rel: "noopener noreferrer" }, card.title) : card.title),
    card.summary && h("p", { class: "summary" }, card.summary),
    h("div", { class: "chips" }, card.themes.map((t) => h("span", { class: "chip" }, t.name))),
    cardFoot(card, () => el),
  );
  return el;
}

// ---- Article page ----

function findCard(number) {
  for (const v of views) {
    const d = state.data[v];
    const card = Array.isArray(d) && d.find((c) => c.number === number);
    if (card) return { view: v, card };
  }
  return null;
}

let listScroll = 0;
let openedFromList = false;

function openDetail(number) {
  listScroll = window.scrollY;
  openedFromList = true;
  location.hash = `#/issue/${number}`;
}

function closeDetail() {
  if (openedFromList) history.back();
  else location.hash = "";
}

function routeFromHash() {
  const m = location.hash.match(/^#\/issue\/(\d+)$/);
  state.detail = m ? Number(m[1]) : null;
}

function renderDetail() {
  const list = $("list");
  $("lead").textContent = "";
  $("filters").hidden = true;
  const back = h("button", { class: "back", type: "button", onclick: closeDetail }, "← Back");

  const found = findCard(state.detail);
  if (!found) {
    const loading = views.some((v) => state.data[v] === undefined);
    list.replaceChildren(back, loading ? h("div", { class: "skeleton" }) : h("p", { class: "empty" }, "This article is not in any tab."));
    return;
  }
  // The buttons depend on the tab, so the page follows the card's tab.
  state.view = found.view;
  const card = found.card;
  const date = formatDate(card.published) ?? formatDate(card.createdAt);
  let deep;
  if (card.deepDive) deep = h("section", { class: "deep-dive" }, h("h2", {}, "Deep dive"), deepDiveBody(card.deepDive));
  else if (found.view === "toread") deep = h("p", { class: "deep-dive-pending" }, "Writing the deep dive… It appears here in a minute or so.");
  else deep = h("p", { class: "deep-dive-pending" }, "A deep dive is written once you mark the article with a heart.");

  list.replaceChildren(
    back,
    h(
      "article",
      { class: "card detail" },
      h("div", { class: "meta" }, card.source && h("span", { class: "source" }, card.source), date && h("span", {}, date)),
      h("h1", { class: "title" }, card.url ? h("a", { href: card.url, target: "_blank", rel: "noopener noreferrer" }, card.title) : card.title),
      card.summary && h("p", { class: "summary" }, card.summary),
      h("div", { class: "chips" }, card.themes.map((t) => h("span", { class: "chip" }, t.name))),
      deep,
      cardFoot(card, () => null),
    ),
  );
}

// ---- Waiting for deep dives ----

// A deep dive arrives about 30 seconds after the heart, so while any card on
// the heart tab is still waiting, the tab is reloaded now and then.
let pollTimer = null;
let polls = 0;

function schedulePoll() {
  const waiting = Array.isArray(state.data.toread) && state.data.toread.some((c) => c.kind === "article" && !c.deepDive);
  if (!waiting || pollTimer || polls >= 20) return;
  pollTimer = setTimeout(async () => {
    pollTimer = null;
    polls++;
    if (document.hidden) return schedulePoll();
    const before = JSON.stringify(state.data.toread?.map?.((c) => [c.number, !!c.deepDive]));
    try {
      await load("toread");
    } catch {
      return;
    }
    const after = JSON.stringify(state.data.toread.map((c) => [c.number, !!c.deepDive]));
    if (before !== after) render();
    else schedulePoll();
  }, 15000);
}

function digestCard(card) {
  let el;
  const count = card.sections.reduce((n, s) => n + s.items.length, 0);
  el = h(
    "article",
    { class: "card digest" },
    h("div", { class: "meta" }, h("span", { class: "source" }, "AWS What's New"), h("span", {}, `${count} ${count === 1 ? "item" : "items"}`)),
    h("h2", { class: "title" }, card.title),
    card.intro && h("p", { class: "intro" }, card.intro),
    card.sections.map((s) =>
      h(
        "section",
        {},
        h("h3", {}, s.title),
        h(
          "ul",
          {},
          s.items.map((it) =>
            h(
              "li",
              {},
              it.url ? h("a", { href: it.url, target: "_blank", rel: "noopener noreferrer" }, it.title) : it.title,
              it.summary && h("span", { class: "what" }, it.summary),
            ),
          ),
        ),
      ),
    ),
    h(
      "div",
      { class: "foot" },
      h("a", { class: "issue-link", href: card.issueUrl, target: "_blank", rel: "noopener noreferrer" }, `#${card.number}`),
      h("div", { class: "actions" }, buttonsFor(card, () => el)),
    ),
  );
  return el;
}

function renderFilters(cards) {
  const box = $("filters");
  const themes = new Map();
  for (const c of cards) for (const t of c.themes) themes.set(t.slug, t.name);
  if (themes.size < 2) {
    box.hidden = true;
    state.theme = null;
    return;
  }
  if (state.theme && !themes.has(state.theme)) state.theme = null;
  const chip = (slug, name) =>
    h("button", { type: "button", "aria-pressed": String(state.theme === slug), onclick: () => { state.theme = slug; render(); } }, name);
  box.replaceChildren(chip(null, "All"), ...[...themes].map(([slug, name]) => chip(slug, name)));
  box.hidden = false;
}

function render() {
  if (state.detail != null) {
    renderDetail(); // sets state.view to the card's tab first
    renderTabs();
    schedulePoll();
    return;
  }
  renderTabs();
  renderList();
  schedulePoll();
}

function renderTabs() {
  for (const tab of document.querySelectorAll(".tabs button")) {
    const v = tab.dataset.view;
    tab.setAttribute("aria-selected", String(v === state.view));
    const d = state.data[v];
    tab.querySelector(".count").textContent = Array.isArray(d) ? d.length : "";
  }
}

function renderList() {
  const list = $("list");
  const data = state.data[state.view];

  if (data === undefined) {
    $("lead").textContent = "";
    $("filters").hidden = true;
    list.replaceChildren(h("div", { class: "skeleton" }), h("div", { class: "skeleton" }), h("div", { class: "skeleton" }));
    return;
  }
  if (data.error) {
    $("lead").textContent = "";
    $("filters").hidden = true;
    list.replaceChildren(h("p", { class: "error" }, `Could not load: ${data.error}`));
    return;
  }

  // Articles first, newest first; digests after them.
  const sorted = [...data].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "digest" ? 1 : -1;
    return (b.published ?? b.createdAt).localeCompare(a.published ?? a.createdAt);
  });

  $("lead").textContent = leads[state.view](data.length);
  renderFilters(sorted);
  const shown = state.theme ? sorted.filter((c) => c.themes.some((t) => t.slug === state.theme)) : sorted;

  if (shown.length === 0) {
    list.replaceChildren(h("p", { class: "empty" }, empties[state.view]));
    return;
  }
  list.replaceChildren(...shown.map((c) => (c.kind === "digest" ? digestCard(c) : articleCard(c))));
}

for (const tab of document.querySelectorAll(".tabs button")) {
  tab.addEventListener("click", () => {
    state.view = tab.dataset.view;
    state.theme = null;
    hideToast();
    if (state.detail != null) {
      // Leave the article page for the list, without a history entry to come back to.
      history.replaceState(null, "", location.pathname + location.search);
      state.detail = null;
      openedFromList = false;
    }
    render();
    window.scrollTo({ top: 0 });
  });
}

window.addEventListener("hashchange", () => {
  const wasDetail = state.detail != null;
  routeFromHash();
  render();
  if (state.detail != null) window.scrollTo({ top: 0 });
  else if (wasDetail) {
    window.scrollTo({ top: listScroll });
    openedFromList = false;
  }
});

$("logout").addEventListener("click", async () => {
  await fetch("/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
  location.reload();
});

// The session check comes first, so that an expired GitHub token is refreshed
// by one request before the views load in parallel.
async function start() {
  try {
    const me = await call("/api/me");
    $("who-login").textContent = me.login;
    state.claudeProject = me.claudeProject ?? null;
    $("who").hidden = false;
    $("tabs").hidden = false;
  } catch (e) {
    if (e instanceof SignInNeeded) return showSignIn();
    $("list").replaceChildren(h("p", { class: "error" }, `Could not load: ${e.message}`));
    return;
  }
  routeFromHash();
  render();
  loadAll();
}

start();
