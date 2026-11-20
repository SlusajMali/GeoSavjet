# Moja parcela: rano upozorenje + navodnjavanje (design, 2026-11-20)

Status: design only, waits for owner approval. Published rules only, applied as written, labelled "procjena" and "privremeno, čeka potvrdu agronoma". Output is risk, never treatment: no product names, no doses.

## Weather input
Open-Meteo forecast (keyless, `web/src/map/api.ts`): add `past_days=7`, hourly `temperature_2m, relative_humidity_2m, precipitation` (plus `leaf_wetness_probability` if returned), daily `et0_fao_evapotranspiration`. Irrigation spin-up: Open-Meteo archive API (ERA5 daily ET0 + rain) from 1 March. Cached like current calls.

Wetness proxy: hour is wet if precipitation > 0 or RH >= 90 % (Sentelhas et al. 2008).

## A) Disease rules (v1)

| Rule | Crop, months | Threshold | Levels | Source |
|---|---|---|---|---|
| Plamenjača, primarna zaraza (3-10) | vinova loza, Apr-Jun | Tmean >= 10 °C AND rain >= 10 mm in 24-48 h (shoot >= 10 cm assumed from month) | uslovi ispunjeni / nema | Baldacci 1947; known over-warning: Rossi et al. 2008 |
| Pepelnica, UC Davis indeks | vinova loza, Apr-Sep | Start after 3 days in a row with >= 6 consecutive h at 21-30 °C. Daily: +20 if such a day, else -10; -10 if any hour >= 35 °C; clamp 0-100 | 0-30 nizak, 40-50 umjeren, 60-100 visok | Gubler et al. 1999; UC IPM Grape |
| Krastavost jabuke (revised Mills) | jabuka, Mar-Jun | wet hours of one event >= table value at event mean T, interpolated | slaba / umjerena / jaka | Mills 1944; MacHardy & Gadoury 1989 |

Wet event: consecutive wet hours; a dry break under 8 h joins events. The executor copies the ascospore table from MacHardy & Gadoury 1989 into `agro-params.ts` with page reference; no values from memory.

Not in v1: peach leaf curl (no validated hourly rule), brown rot (needs bloom-stage data), olive peacock spot (Obanor et al. 2008 gives response curves, not a rule; v2 after agronomist picks thresholds), olive fly (needs trap counts). Other crops show "za ovu kulturu još nemamo pravilo".

## B) Irrigation (FAO-56 daily soil water balance)

- ETc = Kc × ET0 (eq. 56); Kc per crop and stage, stage by month.
- Pe = 0 if P < 0.2 × ET0 (FAO-56 ch. 8), else P; excess drains.
- Dr,i = max(0, Dr,i-1 - Pe,i + ETc,i) (eq. 85, no runoff, irrigation or capillary rise).
- TAW = 1000 × (θFC - θWP) × Zr (eq. 82); default loam 0.14 m³/m³ (Table 19), Zr = 1.0 m (Table 22 low end). RAW = p × TAW (eq. 83).
- Dr = 0 on 1 March (winter recharge), run archive, then 7 forecast days. Season Apr-Sep.

| Crop | Kc ini / mid / end (Table 12) | p (Table 22) |
|---|---|---|
| jabuka, kruška, dunja | 0.45 / 0.95 / 0.70 | 0.50 |
| šljiva, breskva | 0.45 / 0.90 / 0.65 | 0.50 |
| vinova loza (wine) | 0.30 / 0.70 / 0.45 | 0.45 |
| maslina | 0.65 / 0.70 / 0.70 | 0.65 |

Executor re-checks each number against FAO-56. Newer 7 crops: "uskoro" until Kc exists.

Decision: first day d (0-7) with Dr > RAW. d = 0 "zalijte sada"; 1-7 "zalijte u narednih d dana"; none "nije potrebno u narednih 7 dana". Amount = Dr that day, in mm = litres per m².

## Sample text (Bosnian)
- "Procjena: uslovi za prvu zarazu plamenjačom bili su ispunjeni 14. i 15. maja, palo je više od 10 mm kiše pri temperaturi iznad 10 °C. To je rizik po pravilu 3-10, ne nalaz bolesti."
- "Procjena: indeks rizika od pepelnice je 60 od 100, visok. Pri ovakvom vremenu gljiva se može razmnožiti otprilike svakih pet dana."
- "Procjena: lišće je bilo vlažno oko 14 sati pri prosječnih 12 °C, što po Millsovoj tablici odgovara slaboj zarazi krastavosti."
- After any risk: "O zaštiti odlučite sa savjetodavcem ili agronomom, mi ne preporučujemo sredstva ni doze."
- "Procjena: zalijte u naredna 3 dana, oko 25 mm, to jest 25 litara po kvadratnom metru."
- "Procjena: navodnjavanje nije potrebno u narednih 7 dana."
- Limits: "Račun pretpostavlja ilovasto tlo, korijen do jednog metra i punu zemlju početkom marta. Ne zna vaše tlo, nagib, travu među redovima ni koliko ste već zalili, a prognoza važi za ćeliju od 1 do 11 km. Mnogi vinogradi i maslinjaci se namjerno ne zalijevaju, pa za njih ovo čitajte kao podatak o suši."

## Merge with frost and heat
`frost.ts` stays. New `warnings.ts` maps `WeatherAlert` and disease results into one `ParcelWarning { kind: "frost"|"heat"|"plamenjaca"|"pepelnica"|"krastavost"; level: "nisko"|"umjereno"|"visoko"; dates; source }`. Frost in a sensitive month and heat = "visoko", other frost = "umjereno". One list sorted by level then date, under `ALERT_SOURCE`, then the irrigation line and notes. One forecast fetch feeds all.

## Files
- `web/src/analysis/agro-params.ts`: Kc, p, Zr, soil, Mills table, months, each with source.
- `web/src/analysis/disease.ts`: pure `downyPrimary310`, `powderyIndex`, `appleScab`, `wetHours`.
- `web/src/analysis/waterbalance.ts`: pure `runBalance`, `irrigationAdvice`.
- `web/src/analysis/warnings.ts`: merge.
- `web/src/explain/warnings.ts`: Bosnian lines.
- `web/src/map/api.ts`: fields, archive call, parsers.
- `web/src/ui/parcel.ts`: render the list.

## Tests (vitest, hand-computed)
- 3-10: 9.9 vs 10 mm, 9.9 vs 10 °C, rain over 2 days, off-season.
- UC Davis: no index before 3 days; +20/-10; 35 °C penalty; clamp; 5 vs 6 hours.
- Mills: table point, interpolation, 8 h break joins, 9 h splits, RH proxy.
- Balance: small rain ignored, Dr >= 0, crossing on day 3, no crossing, off-season.
- Merge order; existing frost tests unchanged.
- Output never contains "fungicid", "doza", "ml", "kg/ha" or an em dash.

## Effort
About 2.5 days. Any layout change needs owner look approval first.

## Sources
- Allen R.G. et al. 1998. FAO Irrigation and Drainage Paper 56.
- Baldacci E. 1947. Atti Ist. Bot. Lab. Crittogam. Univ. Pavia 8: 45-85.
- Rossi V. et al. 2008. Ecological Modelling 212: 480-491.
- Gubler W.D. et al. 1999. UC Davis powdery mildew risk index. APSnet Features.
- Mills W.D. 1944. Cornell Ext. Bull. 630. MacHardy W.E., Gadoury D.M. 1989. Phytopathology 79: 304-310.
- Sentelhas P.C. et al. 2008. Agric. For. Meteorol. 148: 392-400.
- Obanor F.O. et al. 2008. Plant Pathology 57.
