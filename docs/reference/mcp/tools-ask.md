---
title: Asking — doors / light / site / the drawings
mode: reference
---

# Asking — doors / light / site / the drawings

Different questions put to the same description — three that answer in numbers, and three that answer in a drawing. **None of them declares a pass or a fail.** What comes back is a number or a form, not a verdict.

For a verdict, call [`validate`](tools-verify.md#validate) — whether one seventh is met, whether you can get out, whether the building escapes the site is what that tool says.

You call these after `check` has gone green, **to confirm the consequences**. Move one partition and circulation and daylight change; change an area and coverage changes. **`check` was looking at none of it.**

Every piece of output on this page was obtained by actually running it. Absolute paths are shortened to `<abs>`.

---

## doors

> Circulation query: how many doors lie between space A and space B (the path with the fewest doors)

| Argument | Required | Contents |
|---|---|---|
| `file` | yes | The entry `.muro` path |
| `from` | yes | Path of the space to start from |
| `to` | yes | Path of the space to reach |

```json
{"name": "doors", "arguments": {"file": "<abs>/examples/two-rooms.muro", "from": "/L1/a", "to": "/out"}}
```

```text
{
 "doors": 2,
 "path": [
  "/L1/a",
  "/L1/b",
  "/out"
 ]
}
```

`doors` is the number of doors; `path` is the sequence of spaces passed through. **The route chosen is the one with the fewest doors, not the shortest one.**

Routes across storeys come out of the same question. A stair boundary carries no door, so descending ten storeys adds nothing to the count.

```text
{
 "doors": 3,
 "path": [
  "/L9/A/ldk",
  "/L9/A/hall",
  "/L9/corridor",
  "/L9/stair",
  "/L8/stair",
  "/L7/stair",
  "/L6/stair",
  "/L5/stair",
  "/L4/stair",
  "/L3/stair",
  "/L2/stair",
  "/L1/stair",
  "/out"
 ]
}
```

(`examples/mansion.muro` with `{"from": "/L9/A/ldk", "to": "/out"}`.)

### When it cannot be reached

```text
{
 "unreachable": true
}
```

**A path that does not exist gives exactly the same answer.** It is not an error. `{"to": "/nope"}`, `{"to": "/L1/x"}` (a space you forgot to write) and a genuinely sealed room are indistinguishable in this result. **Confirm the spelling with [`spaces`](tools-read.md#spaces) before you ask.**

`doors` is not a verdict on whether escape is possible. For that, read `validate`'s `koyu.schematic.access.unreachable`.

---

## light

> Daylight inputs: floor area and effective window area for every space written with daylight:1 (a 0.7 factor applies through a covered semi-outdoor space). **It delivers no verdict** — the 1/7 judgement comes from the validate tool

`file` only, required.

```text
[
 {
  "path": "/L1/a",
  "name": "居室A",
  "windowM2": 2.86,
  "floorM2": 16.2,
  "missingH": false
 },
 {
  "path": "/L1/b",
  "name": "居室B",
  "windowM2": 2.86,
  "floorM2": 16.2,
  "missingH": false
 }
]
```

| Field | Contents |
|---|---|
| `path` | The space's path |
| `name` | The value of `name:`, or the last path segment |
| `windowM2` | **Effective** area of windows facing outside, in m² |
| `floorM2` | Floor area in m² |
| `missingH` | Whether any window lacks a resolved height |

### The population is what was declared

**Only spaces written `daylight:1` come back.** Nothing is inferred from the type. "Ask the daylight question about this room" is the writer's declaration, not the implementation's guess.

So a building that never writes `daylight:1` gets an empty array. **That means "nobody asked", not "there is enough daylight".**

```text
[]
```

### The factor is derived from the form

`windowM2` is not the plain sum of `w × h`. A factor applies according to what is on the other side of the window.

| What the window faces | Factor |
|---|---|
| `exterior` — straight outside | 1 |
| A semi-outdoor space that is open above (garden, top-floor balcony) | 1 |
| **A semi-outdoor space with something above it** (under an eave, under the balcony above) | **0.7** |
| Indoors | 0 — not counted |

If neither the placement, its type nor an opening detail supplies a height, `light` omits that window and sets `missingH` to `true`. The [drawing default](../muro/window.md#write-both-w-and-h) does not supply a daylight height.

### It passes no judgement

Comparing against `floorM2 / 7` is not this tool's job. **The one-seventh judgement is [`validate`](tools-verify.md#validate)'s `koyu.schematic.daylight.ratio`.** The counterpart of `missingH` is `koyu.schematic.daylight.unknown`.

---

## site

> Site query: site area (declared against derived), road frontage, footprint, and the coverage and floor-area ratios. **Numbers only** — whether the declared and derived areas agree closely enough is a verdict, and comes from the validate tool

`file` only, required.

```text
{
 "siteZone": "/site",
 "polygonVertices": 5,
 "declaredAreaM2": 1097.8,
 "derivedAreaM2": 1097.8,
 "footprintM2": 569.6,
 "totalFloorM2": 4785.92,
 "coverageRatio": 51.9,
 "floorAreaRatio": 436,
 "roads": [
  {
   "path": "/out/road-s",
   "name": "南側道路",
   "widthMm": 12000,
   "frontageMm": 40600
  },
  {
   "path": "/out/road-e",
   "name": "東側道路",
   "widthMm": 6000,
   "frontageMm": 20200
  }
 ]
}
```

(From `examples/tower/main.muro`.)

| Field | When it appears | Contents |
|---|---|---|
| `siteZone` | When there is a `site:1` zone | That zone's path |
| `polygonVertices` | When a site shape is written | How many vertices the polygon has |
| `declaredAreaM2` | When the zone carries `area:` | The surveyed value as written, in m² |
| `derivedAreaM2` | When it can be derived | The area derived from the shape, in m² |
| `footprintM2` | always | Building footprint in m² |
| `totalFloorM2` | always | Total floor area in m² |
| `coverageRatio` | When the site area is known | Coverage as a percentage, to one decimal |
| `floorAreaRatio` | When the site area is known | Floor-area ratio as a percentage, to one decimal |
| `roads` | always (empty array if none) | Adjoining roads: `path`, `name`, `widthMm`, `frontageMm` |

**The denominator of `coverageRatio` and `floorAreaRatio` is the declared area when there is one, and the derived area otherwise.**

**This tool draws no line.** Whether the declared and derived areas agree closely enough used to come back here as `areaMatch`; it does not any more. That comparison is a rule — [`koyu.schematic.site.area`](../validate/site.md#site-area) — and it belongs to `validate`, where the tolerance it applies is written down and can be replaced. An adapter that answered the same question with its own threshold would eventually disagree with the rule.

### It answers even for a building with no site

```text
{
 "derivedAreaM2": 32.4,
 "footprintM2": 32.4,
 "totalFloorM2": 32.4,
 "coverageRatio": 100,
 "floorAreaRatio": 100,
 "roads": []
}
```

(From `examples/two-rooms.muro`. With no site zone there is no `siteZone` and no `declaredAreaM2`, and `derivedAreaM2` comes from the building's own outline.)

**That `coverageRatio: 100` does not mean "100% coverage".** With no site written, the building itself is being counted as the site. **Do not let anyone read those two numbers off a building with no site.**

### It compares against no limit

The coverage and floor-area limits of a zoning district are facts outside the description, so neither this tool nor `validate` holds them. **What comes back is numbers.**

What `validate` says about the site is three things: whether the building escapes the site shape (`koyu.schematic.site.escape`), whether the declared and derived areas disagree (`koyu.schematic.site.area`), and whether road frontage falls under 2 m (`koyu.schematic.site.frontage`).

---

## drawings

Give a drawing `file` to list the source, composed drawing files,
language, frames and numbered sheets with their view settings,
references and revision fields. Add `check: true` for a `report`
covering all pages. For a malformed entry use [check](tools-verify.md#check)
to obtain an error report even if the list cannot be composed.

## sheet

Give a drawing `file` and drawing number `id`. Optional `page` selects
a page within that number, starting at 1. The default is the first
page. Unknown numbers and out-of-range pages fail. The result is the
SVG source for that page in `content[0].text`. The tool creates no file.
Save the returned text to keep the SVG. When a section retains
the ordinary opening because a detail cannot be inserted, the result
also carries `structuredContent.warnings`. Rendering collects warnings for
the selected drawing before `page` selects the SVG. A client cannot
attribute every warning to that page. Section views currently occupy
one page. A schedule can span several pages, but selecting its second
page does not collect section warnings from other drawing numbers.
A result without warnings omits
`structuredContent`. The SVG contains no warning text. Clients that read only text can use
`drawings` with `check: true` to inspect the full set before printing.
Print PDF with the [CLI](../cli/sheet.md).

```json
{"name":"sheet","arguments":{"file":"examples/joined-library/drawings.muro","id":"A-501","page":2}}
```

## Standalone SVG options

`plan_svg`, `section_svg` and `elevation_svg` take optional `language`
(`en` or `ja`), `scale` (positive SVG units per model millimetre)
and `openingDetails`. Use a boolean, `all` or `none`, or a nonempty
list of door and window asset names. The plan and section also take
`jointDetails` as a boolean. Omitting the selections keeps the
applicable details. These choices leave bound dimensions intact.

## plan_svg

See [standalone SVG options](#standalone-svg-options) for language, scale and opening details.

> Generates and returns the plan SVG for a level (form is generated, not written — the lowest level doubles as the site plan)

| Argument | Required | Contents |
|---|---|---|
| `file` | yes | The entry `.muro` path |
| `level` | yes | A level name (`L1`, say) |
| `drawingStyle` | no | Sheet palette: `ink` (default), `blueprint` or `classic` |

```json
{"name": "plan_svg", "arguments": {"file": "<abs>/examples/house/main.muro", "level": "L1", "drawingStyle": "blueprint"}}
```

The three drawing tools return a self-contained SVG string with an embedded Koyu mark. The caller can display the string or save it to a file.

**The lowest level doubles as the site plan.** If site, garden and road are written, they appear on that level's drawing.

### An undeclared level fails

```text
There is no space with a region on level L9
```

It comes back with `isError: true`. **No empty SVG is ever produced.** Confirm level names in [`model_summary`](tools-read.md#model_summary)'s `levels`.

A level with no space that has a region — a roof-only `R`, say — takes the same path.

```text
There is no space with a region on level R
```

### The form is generated, never described

The plan is written nowhere in the `.muro`. **It is derived from spaces and boundaries every time.** So the same description always yields the same drawing, and there is no way to edit the drawing directly — you edit the description.

The look (colours, line weights, typeface) is not frozen. A new version may change what the SVG contains. **Do not build on the assumption that the same drawing keeps coming back.**

## section_svg

See [standalone SVG options](#standalone-svg-options) for language, scale and opening details.

> Generates and returns the section SVG cut at a grid reference (form is generated, not written). Use a declared station name with an optional signed offset or an independent axis name.

| Argument | Required | Contents |
|---|---|---|
| `file` | yes | The entry `.muro` path |
| `at` | yes | The cutting plane, as a grid reference with an optional offset — `X3`, `01+450`, `Y3′-600`. Independent axes take no offset |
| `look` | no | The direction of view. It must cross the plane: `E`/`W` for an X reference, `N`/`S` for a Y one. Defaults to `W` and `N`. Use `left` or `right` for a named axis |
| `drawingStyle` | no | Sheet palette: `ink` (default), `blueprint` or `classic` |

**The plane is named in the notation's own words.** The source never writes a coordinate ([positions](../muro/positions.md)), so neither does a cut — and `at` resolves through the very function `at:X3+450` resolves through on an opening.

```json
{"name": "section_svg", "arguments": {"file": "<abs>/examples/house/main.muro", "at": "X2+900"}}
```

### A plane on a grid line usually runs along a wall

Spaces are allocated to grid bays, so boundaries land on grid lines. `--at X2` on a building whose partition stands on X2 pochés that wall along its whole length — a correct drawing of a poor cut. **Offset the plane into the bay** (`X2+900`) to cut through the rooms.

### An undeclared reference fails

```text
Undefined grid reference: X9 (declared: X1 X2 X3 Y1 Y2 Y3)
```

```text
look N runs along X2 rather than across it (an X reference is looked at from E or W, a Y reference from N or S)
```

Both come back with `isError: true`. Confirm the grid in [`model_summary`](tools-read.md#model_summary).

## elevation_svg

See [standalone SVG options](#standalone-svg-options) for language, scale and opening details.

> Generates and returns the elevation SVG of one face (form is generated, not written). An elevation is a section whose plane stands outside the mass, so it cuts nothing

| Argument | Required | Contents |
|---|---|---|
| `file` | yes | The entry `.muro` path |
| `face` | yes | The side the viewer stands on — `N`, `E`, `S` or `W` |
| `frame` | no | Name of a rotated grid frame. With `AB`, `S` views the building from its negative B side. Omit for world directions. |
| `drawingStyle` | no | Sheet palette: `ink` (default), `blueprint` or `classic` |

```json
{"name": "elevation_svg", "arguments": {"file": "<abs>/examples/house/main.muro", "face": "S"}}
```

**An opening is a hole, and nothing cuts one.** A wall arrives as the run of intervals its openings split it into, so its elevation has the gap in it before any drawing starts.

## See also

- [Verifying — check / validate](tools-verify.md) — the verdicts these tools withhold
- [Reading — model_summary / layers / spaces / canonical_json](tools-read.md) — confirming paths, level names and the grid
- [koyu doors](../cli/doors.md) / [koyu light](../cli/light.md) / [koyu site](../cli/site.md) — the same questions for a human
- [koyu plan](../cli/plan.md) / [koyu section](../cli/section.md) / [koyu elevation](../cli/elevation.md) — the same drawings written to a file
- [koyu axo](../cli/axo.md) — the axonometric. **Not available over MCP**
- [The section](../form/section.md) — the classified set the two drawings paint
- [Judgement — koyu validate](../validate/index.md) — the daylight, escape and site verdicts
