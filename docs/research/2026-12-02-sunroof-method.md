# Sunroof-type tools: method, and what we can build (2026-12-02)

Observed = read on the cited page. Inferred = our reading. Unknown = not verified. No Google app code or imagery was downloaded.

## Coverage and price
- Project Sunroof consumer site is US only (secondary source: https://en.wikipedia.org/wiki/Project_Sunroof).
- Solar API in Montenegro: **Unknown**. The release notes name Albania, Croatia and Serbia, not Montenegro (https://developers.google.com/maps/documentation/solar/release-notes). One `buildingInsights:findClosest` call on a Podgorica roof would settle it.
- Needs a billing-enabled key. Building Insights 10,000 free calls a month, Data Layers 1,000 (https://developers.google.com/maps/billing-and-pricing/pricing).

## Method (Observed)
- Inputs: surface model, imagery, roof mask, annual and monthly flux, hourly shade (https://developers.google.com/maps/documentation/solar/data-layers).
- Output per roof segment: pitch, azimuth, area, sunshine quantiles, panel layouts by panel count (https://developers.google.com/maps/documentation/solar/building-insights).
- Assumptions: 400 W panel, 1.045 x 1.879 m, 85 % derate, 20 years; other definitions "may affect results by 25% or more" (https://developers.google.com/maps/documentation/solar/methodology).
- How roof planes are cut from the surface model: Unknown, not published on the pages read.

## Our replacement (Inferred)
| They have | We use | We do not see |
|---|---|---|
| surface model, roof planes | OSM footprint area | roof shape, chimneys, real free area |
| pitch and azimuth | user picks side and tilt | real slope |
| shade model | none | trees and neighbouring buildings |
| flux map | PVGIS per click, 100 m yield grid | differences inside one roof |
| US savings data | kWh times the user's own tariff | surplus price |

## Household size
- Typical Montenegrin household plant about 6 kW (https://balkangreenenergynews.com/epcgs-project-solari-kicks-off-sustainable-energy-transition-in-montenegro/).
- EPCG Solari 3,000+ capped households at 10 kW (https://balkangreenenergynews.com/?p=48476). That is a programme rule, not a law. Cap of Solari 5000+: Unknown.
- About 4.9 m2 of panel per kW (Inferred from the panel above), so about 29 m2 for 6 kW before spacing.
