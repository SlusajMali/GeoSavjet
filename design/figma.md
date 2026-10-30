# GeoSavjet in Figma

Status: design Task 3 (Figma foundations), built 2026-10-30. Not yet approved by Vasilije. No screens yet
(Task 4). Source of every value: `design/brief.md` (Gate 1, 2026-10-29).

- File: "GeoSavjet design", https://www.figma.com/design/nfq4TiVD86HJXM1uk1zkLE
- File key: `nfq4TiVD86HJXM1uk1zkLE`. Plan: Starter (team 1503574713498835684), seat "View".

## Starter-plan limits (affect how the file is built)

1. **One mode per variable collection.** Responsive values cannot be modes. Each breakpoint is its own
   collection with the same variable names (`Responsive / Desktop 1440`, `/ Tablet 768`, `/ Phone 390`),
   and text styles come in a `Desktop/` and a `Phone/` set, each bound to its own collection.
2. **Figma MCP call limit.** The limit was reached at the end of Task 3. Task 4 must budget its calls
   (batch work into few, large `use_figma` calls) or wait for the limit to reset.

## Pages

| Page | Node | Content |
|---|---|---|
| Page 1 | `0:1` | Empty, left untouched (it was in the file before Task 3) |
| Foundations | `4:2` | One frame `Foundations` (`7:2`, 1440 wide): header `7:3`, colour `7:15`, type scale `7:89`, contrast `7:141`, space and radius `7:249`, components with every state as instances `8:7` (option bar desktop `8:125`, phone `8:148`) |
| Components | `4:3` | The main components (below). Build screens from instances of these |

Direct links: Foundations https://www.figma.com/design/nfq4TiVD86HJXM1uk1zkLE?node-id=7-2 ;
Components https://www.figma.com/design/nfq4TiVD86HJXM1uk1zkLE?node-id=4-14

## Variable collections

| Collection | Id | Contents |
|---|---|---|
| Primitives | `VariableCollectionId:3:2` | `color/night` #05090F, `color/night-2` #0F1722, `color/ink` #E8EEF3, `color/sky` #7DAFE8, `color/leaf` #A3E35C, `color/unsuitable` #2A3342, `color/ramp/1..5` #3366A0 #2F8E9F #36AE8E #86D4AE #E2F6EC. Hidden from pickers (scopes empty); code syntax `var(--night)` etc. |
| Color | `VariableCollectionId:3:14` | Semantic aliases: `bg/page`, `bg/raised`, `bg/accent`, `text/primary`, `text/secondary`, `text/accent`, `text/on-accent`, `border/interactive`, `border/focus`, `indicator/selected`, `indicator/separator`, `map/ramp-1..5`, `map/unsuitable`, `map/hatch`, `map/outline` |
| Responsive / Desktop 1440 | `VariableCollectionId:3:34` | `type/{mono,body,h3,h2,h1,display}/size` and `/line-height` (px), `type/{h1,display}/line-height-marks` (1.15), `layout/margin` 32, `layout/section-gap` 160 |
| Responsive / Tablet 768 | `VariableCollectionId:3:51` | Same names: sizes 13.2 / 16.7 / 22.6 / 32.4 / 47.9 / 74.7, margin 24, section gap 128 (assumption) |
| Responsive / Phone 390 | `VariableCollectionId:3:68` | Same names: sizes 13 / 16 / 21 / 28 / 36.9 / 50, margin 16, section gap 96 |
| Space | `VariableCollectionId:3:85` | `space/0,2,4,6,8,10,12,14,16,20,24,32,44,48,64,96,160`; `radius/none` 0, `radius/control` 2; `size/tap-min` 44, `size/stroke-edge` 1, `size/stroke-focus` 2, `size/underline` 2 |
| Typeface | `VariableCollectionId:3:109` | `font/sans` Host Grotesk, `font/mono` JetBrains Mono, `weight/light/regular/medium`, `type/button/size` 16, `type/button/line-height` 20 |

Size variables carry the brief's `clamp()` as their web code syntax.

## Text styles (19)

`Desktop/` and `Phone/`: `display`, `display marks`, `h1`, `h1 marks`, `h2`, `h3`, `body`, `link`, `mono`;
plus `Shared/button`. Font family, weight, size and line height are bound to variables. Tracking:
display and h1 -2%, mono +6%. `marks` styles use leading 1.15 for line pairs with Š Č Ć Ž. Mono does not
force capitals: write capitals in the text, units stay lowercase ("ANALIZA · 20 m").

## Components (page Components, `4:3`)

| Component | Set id | Variants (ids) | Properties |
|---|---|---|---|
| Button/Primary | `4:14` | State=Default `4:4`, Hover `4:7`, Focus `4:10` | Label (text) |
| Chip | `4:15` | single component | Label (text) |
| Tag | `4:21` | Status=Uskoro `4:17`, Aktivno `4:19` | |
| Chip button | `5:16` | Input=Pointer/Touch x State=Default/Focus: `5:4`, `5:7`, `5:11`, `5:14` | Label (text) |
| Text link | `5:24` | State=Default `5:17`, Hover `5:19`, Focus `5:21` | Label (text) |
| Option bar/Item | `5:43` | State=Default/Selected/Uskoro x Breakpoint=Desktop/Phone: `5:25`, `5:27`, `5:30`, `5:34`, `5:36`, `5:39` | Label (text) |
| Option bar/Separator | `5:46` | Breakpoint=Desktop `5:44` (1 x 32.5), Phone `5:45` (1 x 26.25) | |
| Headline/Display | `6:10` | Breakpoint=Desktop `6:4`, Phone `6:7` | Line 1, Line 2 |
| Section header | `6:17` | Breakpoint=Desktop `6:11`, Phone `6:14` | Line 1, Line 2, Show line 2 |
| Map legend/Swatch | `6:36` | Kind=Ramp 1..5 `6:18`..`6:22`, Nije pogodno `6:23`, Nema podataka `6:34` | |
| Map legend | `6:37` | single component (instances of the swatches) | |
| Satellite | `6:67` | Size=24 `6:65`, Size=48 `6:66` (image fill: frame 1 of `design/spikes/earth-scroll/public/sprites/landsat8-24.png`, NASA 3D Resources, see ASSETS.md) | |

Each component's description in Figma carries its contrast numbers and motion notes for the build.
