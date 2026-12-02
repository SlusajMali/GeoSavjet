import { describe, expect, it } from "vitest";
import type { SavedParcel } from "../data/parcels";
import { intervalDays, NO_SERVER, oftenText, subscribe, subscribeBody, validate, type FormState } from "./mp-mail";

const parcel: SavedParcel = { id: "p1", name: "Vinograd", cropId: "vinova_loza", slug: "podgorica", lon: 19.25, lat: 42.43, createdAt: "2026-12-01T10:00:00Z" };
const base: FormState = { mail: " ime@primjer.me ", parcelId: "p1", iv: "3", n: "5", unit: "d", danger: true, ok: true };

describe("mail form", () => {
  it("turns the interval choice into days, weeks counted as seven", () => {
    expect(intervalDays(base)).toBe(3);
    expect(intervalDays({ ...base, iv: "own", n: "2", unit: "w" })).toBe(14);
    expect(intervalDays({ ...base, iv: "own", n: "2.5" })).toBeNaN();
  });

  it("says how often in correct Montenegrin plural", () => {
    expect(oftenText({ ...base, iv: "own", n: "1" })).toBe("svaki dan");
    expect(oftenText(base)).toBe("svaka 3 dana");
    expect(oftenText({ ...base, iv: "7" })).toBe("svakih 7 dana");
    expect(oftenText({ ...base, iv: "own", n: "21" })).toBe("svaki 21 dan");
    expect(oftenText({ ...base, iv: "own", n: "11" })).toBe("svakih 11 dana");
    expect(oftenText({ ...base, iv: "30" })).toBe("jednom mjesečno");
  });

  it("asks for a whole address, a 1 to 90 day interval, a saved parcel and consent", () => {
    expect(validate(base, [parcel])).toEqual({ e: "", n: "", p: "", c: "" });
    const bad = validate({ ...base, mail: "ime@", iv: "own", n: "13", unit: "w", parcelId: "x", ok: false }, [parcel]);
    expect(bad.e).not.toBe("");
    expect(bad.n).not.toBe("");
    expect(bad.p).not.toBe("");
    expect(bad.c).toContain("pristanka");
  });

  it("sends the backend's body, always with danger, the name only when there is one", () => {
    expect(subscribeBody(base, parcel)).toEqual({ email: "ime@primjer.me", consent: true, cropId: "vinova_loza", slug: "podgorica", lon: 19.25, lat: 42.43, name: "Vinograd", intervalDays: 3, danger: true });
    const noName = subscribeBody({ ...base, danger: false }, { ...parcel, name: undefined });
    expect(noName).not.toHaveProperty("name");
    expect(noName.danger).toBe(false);
  });

  it("passes the server's message on as it is, and says plainly when there is no server", async () => {
    const body = subscribeBody(base, parcel);
    const answer = (status: number, json: unknown) => (async () => new Response(JSON.stringify(json), { status })) as unknown as typeof fetch;
    expect(await subscribe(body, answer(202, { kind: "sent", message: "Poslali smo mail." }))).toEqual({ kind: "sent", message: "Poslali smo mail.", ok: true });
    expect(await subscribe(body, answer(429, { kind: "limit", message: "Previše prijava." }))).toEqual({ kind: "limit", message: "Previše prijava.", ok: false });
    const html = (async () => new Response("<!doctype html>", { status: 404 })) as unknown as typeof fetch;
    expect((await subscribe(body, html)).message).toBe(NO_SERVER);
    const offline = (async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch;
    expect(await subscribe(body, offline)).toEqual({ kind: "down", message: NO_SERVER, ok: false });
  });

  it("posts JSON to /mail/subscribe", async () => {
    let seen: { url: string; init?: RequestInit } | null = null;
    const spy = (async (url: string, init?: RequestInit) => { seen = { url, init }; return new Response('{"kind":"sent","message":"ok"}'); }) as unknown as typeof fetch;
    await subscribe(subscribeBody(base, parcel), spy);
    expect(seen!.url).toBe("/mail/subscribe");
    expect(seen!.init?.method).toBe("POST");
    expect(JSON.parse(String(seen!.init?.body)).danger).toBe(true);
  });
});
