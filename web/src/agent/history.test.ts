import { describe, expect, it } from "vitest";
import { ChatStore, MAX_CHATS, STORAGE_KEY, stamp, type KeyValue } from "./history";

class Mem implements KeyValue {
  data = new Map<string, string>();
  limit = Infinity;
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { if (v.length > this.limit) throw new Error("QuotaExceededError"); this.data.set(k, v); }
  removeItem(k: string) { this.data.delete(k); }
}

const clock = () => { let t = 1_700_000_000_000; return () => (t += 1000); };

describe("GEO chat history", () => {
  it("keeps at most 33 conversations and drops the one used longest ago", () => {
    const mem = new Mem();
    const store = new ChatStore(mem, STORAGE_KEY, clock());
    const first = store.create("poljoprivreda");
    store.add(first, { role: "user", text: "prvi" });
    for (let i = 0; i < 40; i++) store.add(store.create("voda"), { role: "user", text: `pitanje ${i}` });
    expect(store.size).toBe(MAX_CHATS);
    expect(store.get(first.id)).toBeUndefined();
    expect(store.list()[0].title).toBe("pitanje 39");
    // the same cap holds after a reload
    expect(new ChatStore(mem).size).toBe(MAX_CHATS);
  });

  it("a conversation used again moves up and survives the cap", () => {
    const store = new ChatStore(new Mem(), STORAGE_KEY, clock());
    const old = store.create("solarni");
    store.add(old, { role: "user", text: "staro" });
    for (let i = 0; i < 32; i++) store.add(store.create("voda"), { role: "user", text: `q${i}` });
    store.add(old, { role: "geo", text: "odgovor", kind: "answer" });
    store.add(store.create("voda"), { role: "user", text: "34. razgovor" });
    expect(store.get(old.id)).toBeDefined();
    expect(store.size).toBe(MAX_CHATS);
  });

  it("does not store an empty conversation, titles from the first question, timestamps every message", () => {
    const mem = new Mem();
    const store = new ChatStore(mem, STORAGE_KEY, clock());
    const c = store.create("poslovna");
    expect(store.size).toBe(0);
    expect(mem.getItem(STORAGE_KEY)).toBeNull();
    const m = store.add(c, { role: "user", text: "  Kako se računa   ocjena lokacije za kafić u Podgorici, s obzirom na konkurenciju i stanovništvo?  " });
    expect(c.title.length).toBeLessThanOrEqual(64);
    expect(c.title.startsWith("Kako se računa ocjena")).toBe(true);
    expect(m.at).toBeGreaterThan(0);
    expect(stamp(Date.UTC(2026, 10, 8, 13, 5))).toMatch(/^\d{2}\.\d{2}\.2026\. u \d{2}:\d{2}$/);
  });

  it("lists, switches and deletes conversations", () => {
    const store = new ChatStore(new Mem(), STORAGE_KEY, clock());
    const a = store.create("voda"), b = store.create("voda");
    store.add(a, { role: "user", text: "a" });
    store.add(b, { role: "user", text: "b" });
    expect(store.list().map((c) => c.title)).toEqual(["b", "a"]);
    store.remove(b.id);
    expect(store.list().map((c) => c.title)).toEqual(["a"]);
    store.clear();
    expect(store.size).toBe(0);
  });

  it("survives broken JSON, blocked storage and a full quota", () => {
    const mem = new Mem();
    mem.setItem(STORAGE_KEY, "{not json");
    expect(new ChatStore(mem).size).toBe(0);
    const none = new ChatStore(null);
    none.add(none.create("opste"), { role: "user", text: "radi i bez storage-a" });
    expect(none.size).toBe(1);
    const tight = new Mem();
    const store = new ChatStore(tight, STORAGE_KEY, clock());
    for (let i = 0; i < 5; i++) store.add(store.create("voda"), { role: "user", text: "x".repeat(300) + i });
    tight.limit = 1200; // room for about two conversations
    store.add(store.create("voda"), { role: "user", text: "najnoviji" });
    const saved = JSON.parse(tight.getItem(STORAGE_KEY)!) as { chats: { title: string }[] };
    expect(saved.chats.some((c) => c.title === "najnoviji")).toBe(true);
    expect(saved.chats.length).toBeLessThan(6);
  });
});
