// Page logic for the distill reader. All text from issues is untrusted (it is
// written from third-party articles), so it is only ever set as textContent.
// The one exception, the HTML of figures, goes to a sandboxed frame (figure.js).

const views = ["today", "toread", "done"];
const articles = (n) => `${n} ${n === 1 ? "article" : "articles"}`;
const leads = {
  today: (n) => `${articles(n)} waiting for you. They stay here until you mark them.`,
  toread: (n) => `${articles(n)} to read. Check each one off when you finish it.`,
  done: (n) => `${articles(n)} read recently.`,
};
const empties = {
  today: "No new articles.",
  toread: "Nothing to read yet. Heart articles on the New tab.",
  done: "No articles read yet.",
};

// `detail` is the issue number shown on the article page (#/issue/<n>), or null for the list.
const state = { view: "today", data: {}, theme: null, detail: null };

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

// The local date the article was delivered on, as YYYY-MM-DD.
function deliveryDay(card) {
  const d = new Date(card.createdAt);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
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

// `null` is outside every tab: dismissed articles are not listed anywhere.
const moves = {
  want: { from: "today", to: "toread", undo: "unwant", message: "Added to To read" },
  unwant: { from: "toread", to: "today", undo: "want", message: "Moved back to New" },
  done: { from: "toread", to: "done", undo: "reopen", message: "Moved to Read" },
  reopen: { from: "done", to: "toread", undo: "done", message: "Moved back to To read" },
  dismiss: { from: "today", to: null, undo: "restore", message: "Marked as not interested" },
  restore: { from: null, to: "today", undo: "dismiss", message: "Moved back to New" },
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
  // Checking off or dismissing the article on its own page means I am done with
  // it: go back to the list it came from for the next one.
  if ((action === "done" || action === "dismiss") && !isUndo && state.detail === card.number) leaveDetail();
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
  doc: [
    ["path", { d: "M6 3.5h8l4 4v13H6z" }],
    ["path", { d: "M14 3.5v4h4" }],
    ["path", { d: "M9 12h6M9 15.5h6" }],
  ],
  chat: [["path", { d: "M4.5 5.5h15v10h-8l-4.5 4v-4H4.5z" }]],
  close: [["path", { d: "M6 6l12 12M18 6L6 18" }]],
  heart: [["path", { d: "M12 20.5s-7.5-4.6-9.6-9.2C1 8.2 2.9 4.5 6.6 4.5c2.1 0 3.6 1.2 5.4 3.2 1.8-2 3.3-3.2 5.4-3.2 3.7 0 5.6 3.7 4.2 6.8-2.1 4.6-9.6 9.2-9.6 9.2z" }]],
  check: [
    ["circle", { cx: "12", cy: "12", r: "9.25", class: "ring" }],
    ["path", { d: "M8 12.4l2.7 2.7L16.2 9.4", class: "tick" }],
  ],
  // From Tabler Icons (MIT).
  trash: [
    ["path", { d: "M4 7h16M10 11v6M14 11v6" }],
    ["path", { d: "M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12" }],
    ["path", { d: "M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3" }],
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
// the heart tab, filled on the check tab). Trash can = not interested (New only).
function buttonsFor(card, el) {
  const heart = (on) =>
    markButton(card, el, { kind: "heart", on, onAction: "want", offAction: "unwant", onLabel: "Remove from To read", offLabel: "To read" });
  const check = (on) =>
    markButton(card, el, { kind: "check", on, onAction: "done", offAction: "reopen", onLabel: "Move back to To read", offLabel: "Mark as read" });
  const trash = () => markButton(card, el, { kind: "trash", on: false, onAction: "dismiss", offLabel: "Not interested" });
  if (state.view === "today") return [trash(), heart(false)];
  if (state.view === "toread") return [heart(true), check(false)];
  return [check(true)];
}

// The deep dive is written by a routine started when the article is marked
// want. It is untrusted text with only "### " headings, "- " bullets,
// paragraphs and ```html figures. All but the figures is built into elements as
// text, never parsed as HTML.
// Lists take their form from their section: the three lines numbered (and the
// key points of deep dives written before 2026-12-20), questions as Q cards,
// dots elsewhere. Chosen on 2026-12-06 (docs/deep-dive-design.md).
function deepDiveList(section) {
  if (section === "In three lines" || section === "Key points") return h("ol", { class: "dd-list dd-num", role: "list" });
  if (section === "Questions to think about") return h("ul", { class: "dd-list dd-q", role: "list" });
  return h("ul", { class: "dd-list dd-dot", role: "list" });
}

function deepDiveBody(text) {
  const out = [];
  let section = null;
  let list = null;
  let para = [];
  let figure = null; // the lines of the figure being read
  const flushPara = () => {
    if (para.length) out.push(h("p", {}, para.join(" ")));
    para = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (figure) {
      if (line === "```") {
        out.push(figureFrame(figure.join("\n")));
        figure = null;
      } else figure.push(raw);
      continue;
    }
    if (line === "```html") {
      flushPara();
      list = null;
      figure = [];
      continue;
    }
    if (line.startsWith("- ")) {
      flushPara();
      if (!list) out.push((list = deepDiveList(section)));
      list.append(h("li", {}, line.slice(2)));
      continue;
    }
    list = null;
    if (!line) flushPara();
    else if (line.startsWith("### ")) {
      flushPara();
      section = line.slice(4);
      out.push(h("h3", {}, section));
    } else para.push(line);
  }
  flushPara();
  // A figure that was never closed.
  if (figure) out.push(figureFrame(figure.join("\n")));
  return out;
}

// ---- Figures (routine/figure.md) ----

// Each figure is a frame of /figure, which has a separate origin and a strict
// CSP. The frame asks for its HTML when it loads, which is again each time it is
// moved in the page, and reports the height of its content.
const MAX_FIGURE_HEIGHT = 3000;
const figureHtml = new WeakMap();
// The last height of each figure, so that rendering it again does not make the page jump.
const figureHeights = new Map();

function figureFrame(html) {
  const frame = h("iframe", { class: "figure", src: "/figure", sandbox: "allow-scripts", title: "Figure" });
  figureHtml.set(frame, html);
  if (figureHeights.has(html)) frame.style.height = `${figureHeights.get(html)}px`;
  return frame;
}

const systemDark = matchMedia("(prefers-color-scheme: dark)");
const currentTheme = () => document.documentElement.dataset.theme ?? (systemDark.matches ? "dark" : "light");

// The frame's origin is opaque, so "*" is the only target that reaches it.
function sendFigureTheme() {
  for (const frame of document.querySelectorAll("iframe.figure")) frame.contentWindow.postMessage({ theme: currentTheme() }, "*");
}
systemDark.addEventListener("change", sendFigureTheme);
new MutationObserver(sendFigureTheme).observe(document.documentElement, { attributeFilter: ["data-theme"] });

window.addEventListener("message", (e) => {
  const frame = [...document.querySelectorAll("iframe.figure")].find((f) => f.contentWindow === e.source);
  if (!frame) return;
  const html = figureHtml.get(frame);
  if (e.data?.ready) frame.contentWindow.postMessage({ html, theme: currentTheme() }, "*");
  const height = Number(e.data?.height);
  if (!(height > 0)) return;
  // The chat follows its newest turn, so keep it at the bottom when a figure there grows.
  const box = frame.closest(".chat-turns");
  const follow = box && atBottom(box);
  const px = Math.min(Math.ceil(height), MAX_FIGURE_HEIGHT) + 2; // 2 for the border
  figureHeights.set(html, px);
  frame.style.height = `${px}px`;
  if (follow) box.scrollTop = box.scrollHeight;
});

// A document icon in the card's top-right corner: filled when the deep dive is
// there, dashed while it is being written (only articles marked want get one).
// Chosen from the placements compared on 2026-12-05 (docs/deep-dive-design.md).
function deepDiveMark(card) {
  let kind;
  if (card.deepDive) kind = "ready";
  else if (state.view === "toread") kind = "pending";
  else return null;
  const label = kind === "ready" ? "Deep dive ready" : "Writing deep dive…";
  const mark = h("span", { class: `dd-mark ${kind}`, role: "img", "aria-label": label, title: label });
  mark.append(icon("doc"));
  return mark;
}

// A speech bubble with the number of questions asked about the article in the chat.
function chatMark(card) {
  if (!card.chatCount) return null;
  const label = `${card.chatCount} ${card.chatCount === 1 ? "question" : "questions"} to Claude`;
  const mark = h("span", { class: "chat-mark", role: "img", "aria-label": label, title: label });
  mark.append(icon("chat"), h("span", { "aria-hidden": "true" }, card.chatCount));
  return mark;
}

function cardFoot(card, el) {
  return h(
    "div",
    { class: "foot" },
    h("a", { class: "issue-link", href: card.issueUrl, target: "_blank", rel: "noopener noreferrer" }, `#${card.number}`),
    h("div", { class: "actions" }, buttonsFor(card, el)),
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
      h("span", { class: "meta-end" }, chatMark(card), deepDiveMark(card)),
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
// The tab to go back to from the article page. state.view cannot tell: there it
// follows the card, which changes tabs when it is marked. Null on the list.
let listView = null;

function openDetail(number) {
  listScroll = window.scrollY;
  openedFromList = true;
  location.hash = `#/issue/${number}`;
}

function closeDetail() {
  if (openedFromList) history.back();
  else location.hash = "";
}

// Show the list in place of the article page. Opened from a list, the
// page's history entry is left with Back, and the hashchange handler restores
// the list's scroll position.
let returningToList = false;

function leaveDetail() {
  state.view = listView ?? state.view;
  listView = null;
  state.detail = null;
  if (openedFromList) {
    returningToList = true;
    history.back();
  } else {
    history.replaceState(null, "", location.pathname + location.search);
    window.scrollTo({ top: 0 });
  }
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
  // Opened by its URL, the page goes back to the tab the card was in at first.
  listView ??= found.view;
  // The buttons depend on the tab, so the page follows the card's tab.
  state.view = found.view;
  const card = found.card;
  const date = formatDate(card.published) ?? formatDate(card.createdAt);
  let deep = null;
  if (card.deepDive) deep = h("section", { class: "deep-dive" }, h("h2", {}, "Deep dive"), deepDiveBody(card.deepDive));
  else if (found.view === "toread") deep = h("p", { class: "deep-dive-pending" }, "Writing the deep dive… It appears here in a minute or so.");

  const article = h(
    "article",
    { class: "card detail" },
    h("div", { class: "meta" }, card.source && h("span", { class: "source" }, card.source), date && h("span", {}, date)),
    h("h1", { class: "title" }, card.url ? h("a", { href: card.url, target: "_blank", rel: "noopener noreferrer" }, card.title) : card.title),
    card.summary && h("p", { class: "summary" }, card.summary),
    h("div", { class: "chips" }, card.themes.map((t) => h("span", { class: "chip" }, t.name))),
    deep,
    cardFoot(card, () => null),
  );
  // The article column is narrower than the list, so lines stay about 40 characters long.
  // The chat stays closed until its button is pressed. Open, it has its own pane beside the
  // article on wide screens, and goes below it on narrow ones.
  if (card.kind !== "article" || chatOpen !== card.number) {
    return list.replaceChildren(h("div", { class: "detail-page" }, back, article, card.kind === "article" && chatOpener(card)));
  }
  document.documentElement.style.setProperty("--top-h", `${document.querySelector(".top").offsetHeight}px`);
  list.replaceChildren(h("div", { class: "detail-page with-chat" }, back, h("div", { class: "detail-layout" }, article, chatSection(card.number))));
}

// ---- Chat (docs/chat-design.md) ----

// A question becomes an issue comment, and a routine appends the answer to it
// in about 30 seconds. The section is kept per issue and moved into each new
// rendering of the page, so a question being typed survives re-renders.
const chat = { number: null, el: null, turns: undefined, error: null, timer: null, polls: 0, paused: false };

// The issue whose chat pane is open, if any: every other article starts with it closed.
let chatOpen = null;

function chatOpener(card) {
  const button = h("button", { class: "btn primary chat-open", type: "button", onclick: () => openChat(card.number) });
  button.append(icon("chat"), "Ask Claude");
  if (card.chatCount) button.append(h("span", { class: "chat-open-count" }, String(card.chatCount)));
  return button;
}

function openChat(number) {
  chatOpen = number;
  render();
  const box = chat.el.querySelector(".chat-turns");
  box.scrollTop = box.scrollHeight;
  // On narrow screens the pane is below the article, and the focus scrolls to it.
  chat.el.querySelector(".chat-input").focus();
}

function closeChat() {
  chatOpen = null;
  render();
  document.querySelector(".chat-open")?.focus();
}

function chatSection(number) {
  if (chat.number === number && chat.el) {
    // Polling stopped while the page was left: pick it up again.
    if (chat.paused) {
      chat.paused = false;
      loadChat();
    }
    return chat.el;
  }
  clearTimeout(chat.timer);
  Object.assign(chat, { number, turns: undefined, error: null, timer: null, polls: 0, paused: false });

  const turns = h("div", { class: "chat-turns", "aria-live": "polite" });
  const input = h("textarea", { class: "chat-input", rows: "3", maxlength: "2000", placeholder: "Ask Claude about this article", "aria-label": "Question" });
  const send = h("button", { class: "btn primary", type: "submit" }, "Ask");
  const status = h("span", { class: "chat-status", role: "status" });
  const form = h("form", { class: "chat-form" }, input, h("div", { class: "chat-row" }, status, send));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    ask(input, send, status);
  });
  // Enter sends and Shift+Enter starts a new line. The Enter that confirms an IME
  // conversion (isComposing, or keyCode 229 in Safari) does not send.
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.shiftKey || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    form.requestSubmit();
  });
  const close = h("button", { class: "chat-close", type: "button", "aria-label": "Close chat", title: "Close chat", onclick: closeChat });
  close.append(icon("close"));
  chat.el = h("aside", { class: "chat card", "aria-label": "Ask Claude" }, h("div", { class: "chat-head" }, h("h2", {}, "Ask Claude"), close), turns, form);
  loadChat();
  return chat.el;
}

async function loadChat() {
  const number = chat.number;
  const first = chat.turns === undefined;
  try {
    const { turns } = await call(`/api/issues/${number}/chat`);
    if (chat.number !== number) return;
    chat.turns = turns;
    chat.error = null;
  } catch (e) {
    if (e instanceof SignInNeeded) return showSignIn();
    if (chat.number !== number) return;
    chat.error = e.message;
  }
  renderChat({ scroll: first });
  scheduleChatPoll();
}

async function ask(input, send, status) {
  const question = input.value.trim();
  // Enter can submit the form while a question is still being sent.
  if (!question || send.disabled) return;
  send.disabled = true;
  status.textContent = "Sending…";
  try {
    const { turn } = await call(`/api/issues/${chat.number}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });
    input.value = "";
    status.textContent = "";
    chat.turns = [...(chat.turns ?? []), turn];
    const found = findCard(chat.number);
    if (found) found.card.chatCount = chat.turns.length;
    chat.polls = 0;
    renderChat({ scroll: true });
    scheduleChatPoll();
  } catch (e) {
    if (e instanceof SignInNeeded) return showSignIn();
    status.textContent = `Failed: ${e.message}`;
  } finally {
    send.disabled = false;
  }
}

const atBottom = (box) => box.scrollHeight - box.scrollTop - box.clientHeight < 40;

function renderChat({ scroll = false } = {}) {
  const box = chat.el?.querySelector(".chat-turns");
  if (!box) return;
  if (chat.error) {
    delete box.dataset.turns;
    return box.replaceChildren(h("p", { class: "error" }, `Could not load: ${chat.error}`));
  }
  // With no turns yet the pane shows only the form: its placeholder says what to do.
  if (!chat.turns?.length) return box.replaceChildren();
  // Polling mostly brings the same turns. Rendering them again would reload their figures.
  const key = JSON.stringify(chat.turns);
  const changed = box.dataset.turns !== key;
  const follow = scroll || (changed && atBottom(box));
  if (changed) {
    box.dataset.turns = key;
    renderTurns(box);
  }
  // Follow new turns and answers in the pane, unless I scrolled up to read an earlier one.
  if (follow) box.scrollTop = box.scrollHeight;
}

function renderTurns(box) {
  box.replaceChildren(
    ...chat.turns.map((t) =>
      h(
        "div",
        { class: "turn" },
        h("p", { class: "turn-q" }, t.question),
        t.answer
          ? h("div", { class: "turn-a" }, deepDiveBody(t.answer))
          : h("p", { class: "turn-wait" }, "Writing an answer… It appears here in a minute or so."),
      ),
    ),
  );
}

// While a question has no answer, reload the turns every 5 seconds, for up to 2 minutes.
function scheduleChatPoll() {
  const waiting = chat.turns?.some((t) => !t.answer);
  if (!waiting || chat.timer || chat.polls >= 24) return;
  chat.timer = setTimeout(() => {
    chat.timer = null;
    chat.polls++;
    if (state.detail !== chat.number) {
      chat.paused = true;
      return;
    }
    loadChat();
  }, 5000);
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
  const counts = new Map();
  for (const c of cards) for (const t of c.themes) {
    themes.set(t.slug, t.name);
    counts.set(t.slug, (counts.get(t.slug) ?? 0) + 1);
  }
  if (themes.size < 2) {
    box.hidden = true;
    state.theme = null;
    return;
  }
  if (state.theme && !themes.has(state.theme)) state.theme = null;
  const chip = (slug, name, n) =>
    h("button", { type: "button", "aria-pressed": String(state.theme === slug), onclick: () => { state.theme = slug; render(); } }, name, h("span", { class: "count" }, String(n)));
  box.replaceChildren(chip(null, "All", cards.length), ...[...themes].map(([slug, name]) => chip(slug, name, counts.get(slug))));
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

  // Articles first, newest first; digests after them. New keeps every article
  // until it is marked, so there the days of delivery come first, latest on top.
  const byDay = state.view === "today";
  const sorted = [...data].sort((a, b) => {
    if (byDay && deliveryDay(a) !== deliveryDay(b)) return deliveryDay(b).localeCompare(deliveryDay(a));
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
  const out = [];
  let day = null;
  for (const c of shown) {
    if (byDay && deliveryDay(c) !== day) {
      day = deliveryDay(c);
      out.push(h("h2", { class: "day" }, formatDate(day)));
    }
    out.push(c.kind === "digest" ? digestCard(c) : articleCard(c));
  }
  list.replaceChildren(...out);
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
      listView = null;
    }
    render();
    window.scrollTo({ top: 0 });
  });
}

window.addEventListener("hashchange", () => {
  const wasDetail = state.detail != null || returningToList;
  returningToList = false;
  routeFromHash();
  if (state.detail == null) {
    state.view = listView ?? state.view;
    listView = null;
  } else if (!wasDetail) listView = state.view;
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
