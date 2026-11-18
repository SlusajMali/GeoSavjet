// GEO conversations, kept only in this browser (localStorage). No login and no database: nothing about a visitor's
// questions is stored on our side, the list survives a reload, and it disappears when the visitor clears site data.
// At most MAX_CHATS conversations: the one used longest ago is dropped first.

export const MAX_CHATS = 33;
export const MAX_MESSAGES = 80;
export const STORAGE_KEY = "geosavjet.geo.chats.v1";

export type MessageKind = "answer" | "general" | "offtopic" | "nodata" | "nokey" | "limit" | "daily" | "busy" | "down" | "region" | "bad" | "local";

export interface ChatSource {
  n?: number;
  title: string;
  url?: string;
  /** from the open web (Wikipedia): shown as "izvor s weba: <naslov>" */
  web?: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "geo";
  text: string;
  /** epoch ms */
  at: number;
  kind?: MessageKind;
  sources?: ChatSource[];
  note?: string;
  /** shown with the label "odgovor iz arhive" */
  fromCache?: boolean;
}

export interface Chat {
  id: string;
  title: string;
  /** page section the conversation started on */
  section: string;
  created: number;
  updated: number;
  messages: ChatMessage[];
}

/** the subset of Storage we use, so tests can pass a plain object */
export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

let seq = 0;
export const newId = (now = Date.now()) => `${now.toString(36)}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const clipTitle = (s: string) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > 64 ? t.slice(0, 63).trimEnd() + "…" : t;
};

function valid(c: unknown): c is Chat {
  const x = c as Chat;
  return !!x && typeof x.id === "string" && typeof x.title === "string" && typeof x.updated === "number" && Array.isArray(x.messages);
}

export class ChatStore {
  private chats: Chat[] = [];

  constructor(private storage: KeyValue | null, private key = STORAGE_KEY, private now: () => number = Date.now) {
    this.load();
  }

  /** newest first */
  list(): Chat[] {
    return [...this.chats].sort((a, b) => b.updated - a.updated);
  }

  get(id: string): Chat | undefined {
    return this.chats.find((c) => c.id === id);
  }

  get size(): number {
    return this.chats.length;
  }

  /** A new empty conversation. It is saved only once it holds a message, so opening the panel leaves no empty chats. */
  create(section: string): Chat {
    const t = this.now();
    return { id: newId(t), title: "", section, created: t, updated: t, messages: [] };
  }

  /** Add a message to a chat (the chat is stored with its first message). Returns the stored message. */
  add(chat: Chat, msg: Omit<ChatMessage, "id" | "at"> & Partial<Pick<ChatMessage, "id" | "at">>): ChatMessage {
    const m: ChatMessage = { ...msg, id: msg.id ?? newId(this.now()), at: msg.at ?? this.now() };
    chat.messages.push(m);
    if (chat.messages.length > MAX_MESSAGES) chat.messages.splice(0, chat.messages.length - MAX_MESSAGES);
    if (!chat.title && m.role === "user") chat.title = clipTitle(m.text);
    chat.updated = m.at;
    if (!this.chats.includes(chat)) this.chats.push(chat);
    this.save();
    return m;
  }

  /** change a stored message (the streamed answer is written once it is complete) */
  update(chat: Chat, id: string, patch: Partial<ChatMessage>): void {
    const m = chat.messages.find((x) => x.id === id);
    if (!m) return;
    Object.assign(m, patch);
    this.save();
  }

  remove(id: string): void {
    this.chats = this.chats.filter((c) => c.id !== id);
    this.save();
  }

  clear(): void {
    this.chats = [];
    try { this.storage?.removeItem(this.key); } catch { /* storage blocked */ }
  }

  private load(): void {
    try {
      const raw = this.storage?.getItem(this.key);
      const data = raw ? (JSON.parse(raw) as { chats?: unknown[] }) : null;
      this.chats = (data?.chats ?? []).filter(valid).map((c) => ({ ...c, title: c.title || "Razgovor", section: c.section || "opste" }));
      this.trim();
    } catch {
      this.chats = [];
    }
  }

  private trim(): void {
    if (this.chats.length > MAX_CHATS) this.chats = this.list().slice(0, MAX_CHATS);
  }

  private save(): void {
    this.trim();
    if (!this.storage) return;
    // a full storage (quota) drops the oldest conversation and tries again; the newest one is never dropped
    for (;;) {
      try {
        this.storage.setItem(this.key, JSON.stringify({ v: 1, chats: this.chats }));
        return;
      } catch {
        if (this.chats.length <= 1) return;
        const oldest = this.list().at(-1)!;
        this.chats = this.chats.filter((c) => c !== oldest);
      }
    }
  }
}

/** localStorage when the browser allows it (private windows and blocked site data throw) */
export function browserStorage(): KeyValue | null {
  try {
    const s = globalThis.localStorage;
    const probe = "__geo_probe__";
    s.setItem(probe, "1");
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

/** "08.11.2026. u 14:32" */
export function stamp(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}. u ${p(d.getHours())}:${p(d.getMinutes())}`;
}
