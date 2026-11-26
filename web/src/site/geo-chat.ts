// GEO Savjetnik panel, shared by every page (mounted lazily by shell.ts through geo-hook.ts).
// A compact launcher (right end of the band on desktop, bottom right on narrow screens, see geo-chat.css) opens a fully opaque side panel from the left edge: starter questions before the
// first message, answers that stream in, sources under each answer, date and time under every message, and up to 33
// conversations kept in this browser (agent/history.ts). Off-topic questions get one fixed line, without any request.
import "./geo-chat.css";
import { createGeoClient, type GeoClient, type GeoContext, type GeoReply, type GeoSection } from "../agent/geo";
import { OFF_TOPIC, maskPersonal, route } from "../agent/guard";
import { ChatStore, MAX_CHATS, browserStorage, stamp, type Chat, type ChatMessage } from "../agent/history";
import { LOCAL_NOTE, LOCAL_QUESTIONS } from "../explain/geo-local";
import { geoSvg } from "./geo";
import { KIND_LABEL, PLACEHOLDER, SECTION_COPY, STATUS_TEXT, canType, initialState, reduce, type Action, type PanelState } from "./geo-chat-model";

export interface GeoChatOptions {
  section: GeoSection;
  /** false: no corner launcher (the page offers its own way in); "phone": launcher only on narrow screens (ekoloska.ts) */
  launcher?: boolean | "phone";
  getContext?: () => GeoContext | undefined;
  lenis?: { stop(): void; start(): void } | null;
  client?: GeoClient;
}

export interface GeoChat {
  open(question?: string): void;
  close(): void;
  isOpen(): boolean;
  setContext(fn: () => GeoContext | undefined): void;
}

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

type Attrs = Record<string, string>;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", attrs: Attrs = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
}

const sat = (sec: string) => geoSvg(sec).replace(' role="button" tabindex="0"', ' aria-hidden="true" focusable="false"').replace(/<title>GEO<\/title>/, "");

/** Model text -> paragraphs of text nodes (never innerHTML). [n] markers become small source tags. */
function renderText(target: HTMLElement, text: string): void {
  const clean = text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/^\s*[*-]\s+/gm, "· ");
  const frag = document.createDocumentFragment();
  for (const para of clean.split(/\n{2,}/)) {
    if (!para.trim()) continue;
    const p = el("p");
    para.split("\n").forEach((line, i) => {
      if (i) p.append(el("br"));
      for (const part of line.split(/(\[\d{1,2}\])/)) {
        // aria-label is ignored on a plain span, so the spoken word "izvor" is visually hidden text instead
        if (/^\[\d{1,2}\]$/.test(part)) p.append(el("span", "gx-cite", {}, el("span", "gx-sr", {}, "izvor "), part));
        else if (part) p.append(part);
      }
    });
    frag.append(p);
  }
  target.replaceChildren(frag);
}

export function mountGeoChat(opts: GeoChatOptions): GeoChat {
  const copy = SECTION_COPY[opts.section] ?? SECTION_COPY.opste;
  const client = opts.client ?? createGeoClient();
  const store = new ChatStore(browserStorage());
  store.clear(); // every page visit starts fresh (owner, 2026-11-26): closed panel, no old conversation
  let getContext = opts.getContext ?? (() => undefined);
  let state: PanelState = initialState();
  let chat: Chat = store.list()[0] ?? store.create(opts.section);
  let lastHealth = 0;
  let confirmId: string | null = null;
  let returnFocus: HTMLElement | null = null;
  let abort: AbortController | null = null;

  // ---- markup ----
  const launcher = el("button", "gx-launch", { type: "button", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-controls": "gx-panel" });
  launcher.innerHTML = `<span class="gx-launch-sat">${sat(copy.sec)}</span><span class="gx-launch-t">Pitaj GEO</span>`;
  launcher.setAttribute("aria-label", "Otvori GEO Savjetnik");
  const scrim = el("div", "gx-scrim", { "aria-hidden": "true" });

  const title = el("h2", "", { id: "gx-title" }, "GEO Savjetnik");
  const sub = el("p", "gx-sub", {}, "Odgovara iz izvora, a kad ih nema, iz opšteg znanja i to kaže");
  const btnChats = el("button", "gx-hb", { type: "button", "aria-pressed": "false" }, "Razgovori");
  const btnNew = el("button", "gx-hb", { type: "button", "aria-label": "Novi razgovor" }, "Novi");
  const btnClose = el("button", "gx-hb gx-close", { type: "button", "aria-label": "Zatvori GEO Savjetnik" }, "Zatvori");
  const head = el("header", "gx-head", {}, el("span", "gx-head-sat"), el("div", "gx-head-t", {}, title, sub), el("div", "gx-head-b", {}, btnChats, btnNew, btnClose));
  (head.firstChild as HTMLElement).innerHTML = sat(copy.sec);

  const status = el("p", "gx-status", { role: "status", hidden: "" });
  const retry = el("button", "gx-retry", { type: "button", hidden: "" }, "Pokušaj ponovo");
  const statusRow = el("div", "gx-status-row", {}, status, retry);
  const log = el("div", "gx-log", { role: "log", "aria-live": "off", "aria-label": "Razgovor s GEO-om", tabindex: "0" });
  const list = el("div", "gx-list", { hidden: "" });
  const live = el("p", "gx-sr", { "aria-live": "polite" });
  const input = el("textarea", "", { id: "gx-q", rows: "1", maxlength: "500", autocomplete: "off", placeholder: PLACEHOLDER.checking, "aria-label": "Vaše pitanje za GEO" });
  const send = el("button", "gx-send", { type: "submit" }, "Pošalji");
  const form = el("form", "gx-form", {}, input, send);
  const fine = el("p", "gx-fine", {}, "Nije stručni savjet. Ne unosite lične podatke. ", el("a", "", { href: "/privatnost.html" }, "Privatnost"));
  const panel = el("section", "gx", { id: "gx-panel", role: "dialog", "aria-modal": "true", "aria-labelledby": "gx-title", "data-lenis-prevent": "" },
    head, statusRow, el("div", "gx-body", {}, log, list), live, form, fine);
  panel.dataset.sec = copy.sec;
  if (opts.launcher === false) launcher.hidden = true;
  if (opts.launcher === "phone") launcher.classList.add("is-phone-only");
  document.body.append(launcher, scrim, panel);

  // phones: the round launcher sits in the bottom-right corner, where every map keeps its zoom buttons and credit. While a map
  // or its legend lies under it, the launcher steps aside (fades out) and comes back as soon as the map scrolls past (2026-11-11 phone pass).
  // the maps plus the legends that sit right under a map on phones (Solarni, Voda)
  const MAP_PARTS = ".maplibregl-map,.sol .mc-low,.voda-page .legend,.voda-page .attr";
  const phone = typeof matchMedia === "function" ? matchMedia("(max-width:640px)") : null;
  let tuckRaf = 0;
  const tuck = () => {
    tuckRaf = 0;
    if (!phone?.matches) { launcher.classList.remove("is-tucked"); return; }
    const r = launcher.getBoundingClientRect();
    const over = [...document.querySelectorAll<HTMLElement>(MAP_PARTS)].some((m) => {
      const b = m.getBoundingClientRect();
      return b.width > 0 && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top;
    });
    launcher.classList.toggle("is-tucked", over);
  };
  const askTuck = () => { if (!tuckRaf) tuckRaf = requestAnimationFrame(tuck); };
  if (phone) {
    addEventListener("scroll", askTuck, { passive: true });
    addEventListener("resize", askTuck);
    phone.addEventListener?.("change", askTuck);
    setTimeout(askTuck, 600);
  }

  // ---- state -> DOM ----
  function dispatch(a: Action) {
    state = reduce(state, a);
    paint();
  }

  function paint() {
    panel.toggleAttribute("data-open", state.open);
    scrim.toggleAttribute("data-open", state.open);
    launcher.toggleAttribute("data-open", state.open);
    launcher.setAttribute("aria-expanded", String(state.open));
    const typing = canType(state);
    input.disabled = !typing && !state.busy;
    send.disabled = !typing;
    input.placeholder = PLACEHOLDER[state.status];
    const msg = state.status === "ready" || state.status === "checking" ? "" : STATUS_TEXT[state.status];
    status.textContent = msg;
    status.hidden = !msg;
    statusRow.hidden = !msg;
    retry.hidden = state.status !== "down";
    const listView = state.view === "list";
    list.hidden = !listView;
    log.hidden = listView;
    btnChats.setAttribute("aria-pressed", String(listView));
    if (listView) renderList();
    rescueFocus();
  }

  /** A control that held focus can vanish or turn disabled (the field when GEO turns out to be down, a starter replaced
   *  by the conversation, the hidden retry button). Focus would fall to the page behind; keep it in the panel instead. */
  function rescueFocus() {
    if (!state.open) return;
    const a = document.activeElement;
    if (a && a !== document.body && panel.contains(a) && !(a as HTMLButtonElement).disabled) return;
    const target = !input.disabled ? input : !retry.hidden ? retry : btnClose;
    target.focus({ preventScroll: true });
  }

  /** While the panel is open the page behind it is inert: no Tab, click or screen-reader cursor can reach it.
   *  Only nodes this panel made inert are released again, so a page's own inert regions stay as they were. */
  let inerted: Element[] = [];
  function setBackgroundInert(on: boolean) {
    if (on) {
      inerted = [...document.body.children].filter((n) => n !== panel && n !== scrim && !n.hasAttribute("inert") && n.tagName !== "SCRIPT");
      inerted.forEach((n) => n.setAttribute("inert", ""));
    } else {
      inerted.forEach((n) => n.removeAttribute("inert"));
      inerted = [];
    }
  }

  // ---- messages ----
  function messageEl(m: ChatMessage, animate: boolean): HTMLElement {
    const body = el("div", "gx-text");
    if (m.text) renderText(body, m.text);
    const art = el("article", `gx-m ${m.role === "user" ? "is-user" : "is-geo"}${animate ? " is-new" : ""}`, { "data-id": m.id });
    if (m.kind && m.kind !== "answer") art.dataset.kind = m.kind;
    const label = m.kind ? KIND_LABEL[m.kind] : undefined;
    if (m.role === "geo" && label) art.append(el("span", "gx-tag", {}, label));
    art.append(body);
    fillMeta(art, m);
    return art;
  }

  function fillMeta(art: HTMLElement, m: ChatMessage) {
    art.querySelectorAll(".gx-src,.gx-note,.gx-arch,.gx-time").forEach((n) => n.remove());
    if (m.sources?.length) {
      const ol = el("ol", "gx-src", { "aria-label": "Izvori" });
      m.sources.forEach((s, i) => {
        const n = s.n ?? i + 1;
        const li = el("li", "", {}, el("span", "gx-src-n", {}, `[${n}]`), " ");
        if (s.web) li.append(el("span", "gx-src-web", {}, "izvor s weba: "));
        li.append(s.url ? el("a", "", { href: s.url, target: "_blank", rel: "noopener noreferrer" }, s.title) : el("span", "", {}, s.title));
        ol.append(li);
      });
      art.append(ol);
    }
    if (m.note) art.append(el("p", "gx-note", {}, m.note));
    if (m.fromCache) art.append(el("span", "gx-arch", {}, "odgovor iz arhive"));
    const t = new Date(m.at);
    art.append(el("time", "gx-time", { datetime: t.toISOString() }, stamp(m.at)));
  }

  function renderEmpty() {
    const starters: { q: string; local?: string }[] =
      state.status !== "ready" && state.status !== "checking" && opts.section === "poljoprivreda"
        ? LOCAL_QUESTIONS.map((l) => ({ q: l.question, local: l.answer }))
        : copy.starters.map((q) => ({ q }));
    const box = el("div", "gx-empty");
    const art = el("div", "gx-empty-sat");
    art.innerHTML = sat(copy.sec);
    const ul = el("ul", "gx-starters", { "aria-label": "Početna pitanja" });
    starters.forEach((s, i) => {
      const b = el("button", "", { type: "button", style: `--i:${i}` }, s.q);
      b.disabled = !s.local && !canType(state);
      b.addEventListener("click", () => void ask(s.q, s.local));
      ul.append(el("li", "", {}, b));
    });
    box.append(art, el("h3", "", {}, "Pitajte GEO"), el("p", "gx-lede", {}, copy.lede), ul);
    log.replaceChildren(box);
  }

  function renderChat() {
    if (!chat.messages.length) { renderEmpty(); return; }
    log.replaceChildren(...chat.messages.map((m) => messageEl(m, false)));
    scrollEnd(true);
  }

  const scrollEnd = (instant = false) => log.scrollTo({ top: log.scrollHeight, behavior: instant || reducedMotion() ? "auto" : "smooth" });
  const nearEnd = () => log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  // After a question the log follows the answer to its end, even while the smooth scroll to the question is still
  // running (a fast reply would otherwise find the log "not at the end" and stay put). Scrolling up stops following.
  let follow = false;
  const following = () => follow || nearEnd();
  log.addEventListener("wheel", (e) => { if (e.deltaY < 0) follow = false; }, { passive: true });
  log.addEventListener("touchmove", () => { follow = false; }, { passive: true });
  log.addEventListener("keydown", (e) => { if (["ArrowUp", "PageUp", "Home"].includes(e.key)) follow = false; });

  // ---- conversation list ----
  function renderList() {
    const chats = store.list();
    const head = el("div", "gx-list-head", {},
      el("p", "", {}, `${chats.length} od ${MAX_CHATS} razgovora, sačuvani samo u ovom pregledaču. Briše se najduže nekorišteni kad stigne 34. razgovor.`));
    const newBtn = el("button", "gx-hb", { type: "button" }, "Novi razgovor");
    newBtn.addEventListener("click", startNew);
    head.append(newBtn);
    const ul = el("ul", "gx-chats");
    if (!chats.length) ul.append(el("li", "gx-chats-empty", {}, "Još nema sačuvanih razgovora."));
    for (const c of chats) {
      const open = el("button", "gx-chat-open", { type: "button", ...(c.id === chat.id ? { "aria-current": "true" } : {}) },
        el("span", "gx-chat-t", {}, c.title || "Razgovor"),
        el("span", "gx-chat-m", {}, `${stamp(c.updated)} · ${c.messages.length} ${c.messages.length === 1 ? "poruka" : c.messages.length < 5 ? "poruke" : "poruka"}`));
      open.addEventListener("click", () => { abort?.abort(); chat = c; dispatch({ type: "view", view: "chat" }); renderChat(); input.focus(); });
      const actions = el("div", "gx-chat-a");
      if (confirmId === c.id) {
        const yes = el("button", "gx-del is-yes", { type: "button" }, "Obriši");
        const no = el("button", "gx-del", { type: "button" }, "Ne");
        yes.addEventListener("click", () => {
          store.remove(c.id);
          confirmId = null;
          if (chat.id === c.id) chat = store.list()[0] ?? store.create(opts.section);
          renderList();
          (list.querySelector<HTMLElement>(".gx-chat-open") ?? newBtn).focus();
        });
        no.addEventListener("click", () => { confirmId = null; renderList(); list.querySelector<HTMLElement>(`[data-del="${c.id}"]`)?.focus(); });
        actions.append(el("span", "gx-confirm", {}, "Sigurno?"), yes, no);
        queueMicrotask(() => no.focus());
      } else {
        const del = el("button", "gx-del", { type: "button", "data-del": c.id, "aria-label": `Obriši razgovor: ${c.title || "Razgovor"}` }, "Obriši");
        del.addEventListener("click", () => { confirmId = c.id; renderList(); });
        actions.append(del);
      }
      ul.append(el("li", "", {}, open, actions));
    }
    list.replaceChildren(head, ul);
  }

  function startNew() {
    abort?.abort();
    chat = store.create(opts.section);
    confirmId = null;
    dispatch({ type: "view", view: "chat" });
    renderChat();
    input.focus();
  }

  // ---- asking ----
  async function ask(raw: string, local?: string) {
    const question = raw.trim();
    if (!question || state.busy) return;
    dispatch({ type: "send" });
    const owner = chat; // the chat this question belongs to, even if the panel switches chats meanwhile
    if (!chat.messages.length) { log.replaceChildren(); rescueFocus(); }
    const um = store.add(chat, { role: "user", text: maskPersonal(question).slice(0, 500) });
    log.append(messageEl(um, true));
    follow = true;
    input.value = "";
    autosize();
    scrollEnd();

    const finish = (reply: { kind: ChatMessage["kind"]; answer: string; sources?: GeoReply["sources"]; note?: string; fromCache?: boolean }, art?: HTMLElement) => {
      const gm = store.add(owner, { role: "geo", text: reply.answer, kind: reply.kind, sources: reply.sources, note: reply.note, ...(reply.fromCache ? { fromCache: true } : {}) });
      const node = messageEl(gm, !art);
      // measured before the swap: the finished answer (with sources) is taller than the streaming bubble it replaces
      const stick = !art || following();
      follow = false;
      if (art) art.replaceWith(node);
      else log.append(node);
      // the whole answer is spoken once, when it is complete (the log itself stays silent while text streams in);
      // [n] markers are dropped here because the source list under the answer is read with it
      live.textContent = `GEO: ${reply.answer.replace(/\s*\[\d{1,2}\]/g, "")}${reply.sources?.length ? ` Izvora: ${reply.sources.length}.` : ""}`;
      dispatch({ type: "reply", kind: reply.kind ?? "answer" });
      if (stick) scrollEnd();
      if (!state.busy && canType(state) && state.open) input.focus({ preventScroll: true });
    };

    if (local !== undefined) { finish({ kind: "local", answer: local, note: LOCAL_NOTE }); return; }
    if (route(question) === "offtopic") { finish({ kind: "offtopic", answer: OFF_TOPIC }); return; }

    // placeholder message that turns into the answer as text arrives
    const dots = el("span", "gx-dots", { "aria-hidden": "true" }, el("i"), el("i"), el("i"));
    const wait = el("article", "gx-m is-geo is-new is-waiting", { "aria-busy": "true" },
      el("div", "gx-text", {}, el("p", "gx-wait", {}, dots, el("span", "gx-wait-t", {}, "GEO traži u izvorima"))));
    log.append(wait);
    live.textContent = "GEO traži odgovor u izvorima.";
    scrollEnd();
    const body = wait.querySelector<HTMLElement>(".gx-text")!;
    let frame = 0, pending = "";
    const paintDelta = () => {
      frame = 0;
      const stick = following();
      wait.classList.remove("is-waiting");
      wait.classList.add("is-streaming");
      renderText(body, pending);
      if (stick) log.scrollTop = log.scrollHeight;
    };
    const ctl = new AbortController();
    abort = ctl;
    const history = chat.messages.slice(0, -1).slice(-4).map((m) => ({ role: m.role, text: m.text }));
    const reply = await client.ask({ question: um.text, section: opts.section, context: getContext(), history }, (t) => {
      pending = t;
      if (!frame) frame = requestAnimationFrame(paintDelta);
    }, ctl.signal, (kind) => {
      // the answer leans on general knowledge: show the badge while the text is still arriving
      if (kind === "general" && !wait.querySelector(".gx-tag")) { wait.dataset.kind = "general"; wait.prepend(el("span", "gx-tag", {}, KIND_LABEL.general ?? "")); }
    });
    cancelAnimationFrame(frame);
    if (abort === ctl) abort = null;
    if (ctl.signal.aborted || chat !== owner) {
      // the visitor left this conversation: keep a real answer in its own chat, never show "down" for an abort
      if (reply.kind === "answer" || reply.kind === "general") store.add(owner, { role: "geo", text: reply.answer, kind: reply.kind, sources: reply.sources, note: reply.note, ...(reply.fromCache ? { fromCache: true } : {}) });
      if (chat === owner) wait.remove();
      dispatch({ type: "reply", kind: "local" });
      return;
    }
    // a JSON answer (the local FastAPI backend) arrives whole: reveal it word by word, like a streamed one
    if (!pending && (reply.kind === "answer" || reply.kind === "general") && !reducedMotion()) await typeOut(wait, body, reply.answer);
    finish({ kind: reply.kind, answer: reply.answer, sources: reply.sources, note: reply.note, fromCache: reply.fromCache }, wait);
  }

  function typeOut(art: HTMLElement, body: HTMLElement, text: string): Promise<void> {
    const words = text.split(/(\s+)/);
    const total = Math.min(1400, words.length * 18);
    const t0 = performance.now();
    art.classList.remove("is-waiting");
    art.classList.add("is-streaming");
    return new Promise((done) => {
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / total);
        renderText(body, words.slice(0, Math.ceil(words.length * k)).join(""));
        if (following()) log.scrollTop = log.scrollHeight;
        if (k < 1) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });
  }

  // ---- open / close, focus ----
  async function checkHealth() {
    if (Date.now() - lastHealth < 60_000 && state.status !== "down") return;
    lastHealth = Date.now();
    const status = await client.health();
    // the status row can appear above the log and push the newest message out of view: stay at the end if we were there
    const stick = state.view === "chat" && nearEnd();
    dispatch({ type: "health", status });
    if (!chat.messages.length && state.view === "chat") { renderEmpty(); rescueFocus(); }
    else if (stick) scrollEnd(true);
  }

  function open(question?: string) {
    if (!state.open) {
      returnFocus = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : launcher;
      dispatch({ type: "open" });
      opts.lenis?.stop();
      document.documentElement.classList.add("gx-locked");
      setBackgroundInert(true);
      renderChat();
      void checkHealth();
    }
    if (question) { input.value = question; autosize(); }
    requestAnimationFrame(() => (input.disabled ? (retry.hidden ? btnClose : retry) : input).focus({ preventScroll: true }));
  }

  function close() {
    if (!state.open) return;
    confirmId = null;
    dispatch({ type: "close" });
    opts.lenis?.start();
    document.documentElement.classList.remove("gx-locked");
    setBackgroundInert(false);
    const launcherVisible = !launcher.hidden && launcher.offsetParent !== null;
    const back = returnFocus && document.contains(returnFocus) ? returnFocus : launcherVisible ? launcher : null;
    back?.focus({ preventScroll: true });
  }

  function autosize() {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 132)}px`;
  }

  launcher.addEventListener("click", () => (state.open ? close() : open()));
  scrim.addEventListener("click", close);
  btnClose.addEventListener("click", close);
  btnNew.addEventListener("click", startNew);
  btnChats.addEventListener("click", () => { confirmId = null; dispatch({ type: "view", view: state.view === "list" ? "chat" : "list" }); if (state.view === "chat") renderChat(); });
  retry.addEventListener("click", () => { lastHealth = 0; dispatch({ type: "health", status: "checking" }); void checkHealth(); });
  form.addEventListener("submit", (e) => { e.preventDefault(); void ask(input.value); });
  input.addEventListener("input", autosize);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); void ask(input.value); }
  });
  // Escape closes from anywhere while the panel is open (focus can sit on <body> after a click on plain text), and it
  // is caught first so the page's own Escape handlers (map popups, menus) do not fire underneath the panel
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !state.open || e.isComposing) return;
    e.stopPropagation();
    e.preventDefault();
    if (confirmId) { const id = confirmId; confirmId = null; renderList(); list.querySelector<HTMLElement>(`[data-del="${id}"]`)?.focus(); return; }
    close();
  }, true);
  panel.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const items = [...panel.querySelectorAll<HTMLElement>("button, a[href], textarea, [tabindex='0']")].filter((n) => !n.hasAttribute("disabled") && n.offsetParent !== null);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  paint();

  return { open, close, isOpen: () => state.open, setContext: (fn) => { getContext = fn; } };
}
