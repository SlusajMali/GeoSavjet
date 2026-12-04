# GEO Savjetnik (RAG assistant): design and build spec

Status: design spec, written 2026-10-31 from Vasilije's Gate 2 round 3 answers. Nothing is built yet. The name is **GEO**
(not "GIO"); the panel is called "GEO Savjetnik".

## What it is (honest wording)

- A question-and-answer panel that answers only from our own documents and from the result the visitor is looking at.
- It is **not** an agronomist and it is **not** free-form AI. Every answer shows the source document under it. Label in the
  panel: "Odgovara samo iz priloženih dokumenata. Nije savjet agronoma."
- The example conversation in the Figma frame is labelled "PRIMJER RAZGOVORA · DEMO" until a real model is connected.

## Where it sits

- A small round glass icon with the letters "GEO", fixed in the bottom-left corner of the window on the result screen and
  on the popup screen (Popup v4, canyon popup v4, phone too). Cantaloupe 1.5 px ring, glass fill, no glow.
- Click opens the panel: desktop, a glass panel anchored bottom-left (420 x 560 px); phone, a full-screen panel with
  "Zatvori" (same rule as the popup).
- The same panel is reused later for the other nav sections (Pametna poljoprivreda, Solarni potencijal, Monitoring
  kvaliteta vode, Poslovna lokacija, Ekološka svijest), each with its own document set.

## How it works (the chain Vasilije described)

1. **Host, not a personal account.** The model is called from our own server (FastAPI) with an API key that lives in `.env`
   on the host. Never in the frontend, never Vasilije's personal chat subscription. The visitor never sees a key.
   *Decision (Vasilije, 2026-10-31):* Ollama with a Qwen model, run on our own machine (no external key, no per-token
   fee). The laptop has an AMD Ryzen 7 5700U, 23 GB RAM and no dedicated GPU, so the model runs on the CPU: a 3B model
   is fast enough, a 7B model is slower but better at Bosnian; pick by a test on our own questions. Embeddings come from
   a small local embedding model through Ollama. Limit to know: it only answers while that machine is on; a public
   launch needs a host with enough RAM, or a free hosted tier (for example Google AI Studio) as a fallback behind the
   same interface. Nothing is installed yet.
2. **System prompt** (hidden, rides along with every message): who GEO works for (GeoSavjet), the voice (Bosnian, Latin
   script, ijekavica, plain words), the scope (Montenegrin agriculture and the current search), and the refusal rule.
3. **RAG, so it never invents numbers.** Our documents are split into chunks, turned into embeddings, stored in a vector
   store (Supabase pgvector, free tier), and the best chunks are pulled before every answer. It quotes them and shows
   the source. It must never invent products or doses; if the documents do not say, it says "u mojim dokumentima nema
   tog podatka".
4. **Tools (later).** Read-only at first (open this municipality, switch layer). Nothing that writes or sends.
5. **Role-based access.** v1 has no logins and no private data, so there is nothing private to leak. When logins and
   saved parcels arrive, the user's identity is passed into every tool call and GEO sees only that user's own data.
6. **Guardrails.** Input filter, prompt-injection detection (text inside documents or pasted by the visitor is data,
   never instructions), masking of personal data in both directions, and the off-topic rule below.
7. **Cache and router.** Repeated questions are served from a cache (key = normalised question + search id). Easy
   questions ("Šta znači pouzdanost?") are answered from template text in the corpus without calling a model; only hard
   ones reach the model.
8. **Observability and evals.** Every question gets a trace: prompt, chunks pulled, answer, source, time. A fixed set of
   test questions (including off-topic, rude and injection attempts) runs before any prompt or document change ships.
   No Friday prompt edits without the evals.

## Scope rule and the refusal line

GEO answers only about: the current search (crop, municipality, factors, confidence, what the satellite cannot see), and
the documents loaded for the open section. Everything else, including rude or unrelated questions, gets the same calm
line and no argument:

> To nema veze s ovom pretragom, pa ne mogu odgovoriti. Pitajte me o ovoj pretrazi: ocjena, faktori, pouzdanost ili šta satelit ne vidi.

## Corpus (what GEO knows)

- **Simulated outcomes, already stored.** The 161 crop-by-municipality results (43 MB of suitability output, with factor
  values, confidence and "what the satellite cannot see" text) are turned into short documents, one per crop and
  municipality, plus one per factor explaining where its numbers come from. The text comes from the same template
  source as the popup, so GEO and the popup can never disagree.
- **Public agronomy and section documents.** Downloaded and stored for the other nav sections. Rule from Vasilije: every
  text needs a source. Each document is saved with title, publisher, URL, licence and download date in
  `design/ASSETS.md` style before it enters the store; a document without a readable licence stays out.
  Vasilije: licences do not block use; we still store each document's URL so GEO can show its source.
  First downloads (in `C:\geosavjet-data\raw\docs`, outside git): a 2024 open-access study of Montenegrin viticulture under
  climate change (ISPRS Int. J. Geo-Inf. 13(8):270), a 2024 review of Montenegrin olive growing (Markoč et al.,
  Agriculture and Forestry), and the International Olive Council's 2012 Montenegro olive policy profile. Still to find: fruit
  (jabuka, šljiva, kruška, dunja, breskva) growing requirements; no Montenegrin fruit manual turned up, so FAO EcoCrop and
  open papers from the Biotechnical Faculty and the journal Agriculture and Forestry are the candidates.
- Crop weights stay "privremene težine, čeka potvrdu agronoma" and GEO says so when asked about them.

## Server optimisation ideas we apply (from Vasilije's note on the $12 server)

The measured lesson: a single small server went from about 2,500 to over 5,000 concurrent users with two cheap caches,
and "move the cache as close to the user as you reasonably can". For us:

1. **The site is static.** The prepared suitability files and map tiles are served by the web server or a CDN with long
   cache headers and compression. Most traffic never touches our code.
2. **Cache the GEO API in the server first, then in front of it.** Same question + same search id returns the stored
   answer. Start with a short in-process cache (no Redis, one server); move it into Nginx or the CDN edge if load grows.
3. **Router before model.** Template answers first, retrieval-only second, model last. This also keeps the free tier
   within its limits.
4. **Rate limit per visitor** and cap answer length, so one visitor cannot drain the free quota.
5. **Test before launch, do not guess.** A k6 run with virtual users that load the map, wait a few seconds, open a
   popup, ask GEO one question; ramp 10, 50, 100, 200, 1,000 and up; fail criteria on P95 and P99 latency; watch CPU
   first (it was the limit in the note, not RAM or the database).
6. **No distributed system** until the numbers say so.

## Design frames (Figma, new account)

Popup v4 and canyon popup v4 carry the GEO icon (component `GEO/Ikona (Savjetnik)`). "GEO Savjetnik, otvoren" desktop and
phone show the panel with one on-topic and one off-topic example question. Node ids are in `design/figma.md`.
