---
title: TypeScript API
mode: reference
---

# TypeScript API

Use `@kensnzk/koyu` to compose and check a model. Choose a [module](#entrances) for geometry, drawings or assessments. See [function signatures and return values](functions.md).

```sh
npm install @kensnzk/koyu
```

The package specifies Node 22 or later (`engines.node`) and has no runtime package dependencies.

## Offline documentation

The installed package includes the English Markdown and section index
in `dist/documentation.json`. The layout is internal. The snapshot covers
the public pages at build time. The live site can change after release.

The [MCP documentation tools](../mcp/tools-documentation.md) select the bundled documentation by default.
A release uses the koyu package version.
A development build uses the commit ID or, for uncommitted sources, a
local content identifier. The tools report `version_unavailable` for
any other version. There is no public TypeScript API for this lookup.
The [building, drawing and canonical format versions](../stability.md)
describe the files the processor reads or writes.

A section ID combines the page path and its heading anchor. The page
title uses the path alone. Repeated automatic anchors on the same page
receive suffixes (`-1`, `-2`, …). Explicit heading IDs stay unchanged.
A section includes its subsections. Source
links point to the commit and line range when the build has a clean
checkout. An example's check names the automated test that covers it.
An example without a check may need other declarations or manual review.

## Entrances

```ts
import { parse, checkDiagnostics, toCanonical } from "@kensnzk/koyu";
import { componentSvgFiles, parseFile } from "@kensnzk/koyu/node";
import { areaM2, levelsSorted } from "@kensnzk/koyu/model";
import { derive } from "@kensnzk/koyu/form";
import { assess } from "@kensnzk/koyu/validate";
import { createSchematicRegistry, SCHEMATIC_PROFILE_ID } from "@kensnzk/koyu/validate/builtin";
import { svgPlan } from "@kensnzk/koyu/draw";
```

| Import from | Purpose |
|---|---|
| `@kensnzk/koyu` | [Parse, check and serialize](functions.md#root) |
| `@kensnzk/koyu/model` | [Read spaces, areas, heights and versions](functions.md#model) |
| `@kensnzk/koyu/diagnostics` | [Look up diagnostic codes](functions.md#diagnostics) |
| `@kensnzk/koyu/graph` | [Find neighbours, routes and boundary segments](functions.md#graph) |
| `@kensnzk/koyu/form` | [Derive geometry, quantities and sections](functions.md#form) |
| `@kensnzk/koyu/analysis` | [Compute facts for a profile and context](functions.md#analysis) |
| `@kensnzk/koyu/diff` | [Compare models](functions.md#diff) |
| `@kensnzk/koyu/vocabulary` | [Look up attributes](functions.md#vocabulary) |
| `@kensnzk/koyu/validate` | [Define and run rules](functions.md#validate) |
| `@kensnzk/koyu/validate/builtin` | [Use the supplied profile and rules](functions.md#builtin) |
| `@kensnzk/koyu/draw` | [Produce marks, scenes and SVG](functions.md#draw) |
| `@kensnzk/koyu/node` | [Read files, render sheets and print PDF](functions.md#node) |

Only `/node` loads the filesystem. In a browser, worker or edge runtime, use `parseFiles` or supply a `LayerLoader` to `parseWith`. Data paths include `@kensnzk/koyu/examples/*` (buildings), `@kensnzk/koyu/assets/*` (components and SVG), `@kensnzk/koyu/schema.json` (notation, drawing and canonical keys), `@kensnzk/koyu/syntax` (TextMate grammar) and `@kensnzk/koyu/package.json` (metadata).

For example, import `zoneAreaM2(model: Model, zonePath: string): number` from `@kensnzk/koyu/model`. It sums indoor areas for paths starting with `zonePath + "/"` and rounds to two decimal places in m². No matching spaces gives `0`. A zone declaration is optional. With `model` from `examples/two-rooms.muro`:

```ts
import { zoneAreaM2 } from "@kensnzk/koyu/model";

console.log(zoneAreaM2(model, "/L1"), zoneAreaM2(model, "/none"));
```

```text
32.4 0
```

## Selecting a validation profile {#nothing-judges-unless-you-name-it}

Importing a pack registers nothing. Pass the registry, profile and context to `assess`. Independent registries can use different packs in the same process. External packs use the same [`Rule` interface](../validate/index.md).

```ts
import { assess } from "@kensnzk/koyu/validate";
import { createSchematicRegistry, SCHEMATIC_PROFILE_ID } from "@kensnzk/koyu/validate/builtin";

const report = assess(model, {
  registry: createSchematicRegistry(),
  profile: SCHEMATIC_PROFILE_ID,
  context: { schema: "koyu-context/1", asOf: "2026-08-03", values: {} },
});
```

## Root exports {#the-surface-is-written-down}

The package root exports only these names. Import domain functions such as `derive` from their [modules](#entrances).

<!-- api-surface -->

| Surface | Values | Types |
|---|---|---|
| Parsing and composition | `parse` `parseFiles` `parseWith` `tokenize` | `LayerLoader` |
| Structural consistency | `check` `checkDiagnostics` | `CheckResult` `Diagnostic` `DiagnosticCode` |
| Canonical form and versions | `DEFAULT_LANGUAGE_VERSION` `NEWEST_LANGUAGE_VERSION` `requireMuro` `SourceError` `SUPPORTED_LANGUAGE_VERSIONS` `toCanonical` | `Model` |

## The first program

Read a file, check it and print areas.

```ts
import { checkDiagnostics } from "@kensnzk/koyu";
import { areaM2 } from "@kensnzk/koyu/model";
import { parseFile } from "@kensnzk/koyu/node";

const model = parseFile("examples/two-rooms.muro");

const diags = checkDiagnostics(model);
console.log(`${model.name} — spaces ${model.spaces.size} / diagnostics ${diags.length}`);
for (const d of diags) console.log(`${d.severity} ${d.code} ${d.message}`);

for (const s of model.spaces.values()) {
  console.log(`${s.path}\t${s.type}\t${areaM2(s) ?? "-"}`);
}
```

```text
二室 — spaces 3 / diagnostics 0
/L1/a	room	16.2
/L1/b	room	16.2
/out	undefined	-
```

`model.spaces` is a `Map<string, Space>` keyed by path. `model.boundaries` is a separate `Boundary[]`. `Space.type` is optional. For `/out` it prints as `undefined` because the file sets only its name and outside status. Diagnostics cover data consistency. Use `assess` for architectural findings.

`Model.mode` is absent for buildings. In [spatial mode](../muro/mode.md), `derive` retains `"spatial"` and unresolved faces, `doorsBetween` throws and `assess` and `runAnalysis` return unevaluated results.

[Model differences](../cli/diff.md) include `ModelDiff.mode` (`from` and `to` use `"building"` or `"spatial"`), `ModelDiff.origin` field changes and `ModelDiff.azimuth` angle changes.

## Resolving a grid intersection

Use the two-room model above. Its second X and Y grid lines meet at these coordinates in millimetres.

```ts
import { gridPoint } from "@kensnzk/koyu/model";

const point = gridPoint(model, "X2,Y2");
console.log(point.x, point.y);
```

```text
3600 4500
```

The result is a world-coordinate `{ x, y }` in millimetres. Use this call for primary XY grids, rotated orthogonal frames (`A1+500,B2-200`), inclined Y families and named axes. For an inclined family, `model.grid.Y.coords` contains northings at X1. Reading them directly as world Y at every X would draw the family horizontally. A pair with no unique intersection or an unknown name throws.

## Checking language support {#depending-on-a-language-version-rather-than-a-package-range}

Pass the version number to `requireMuro`. For a file headed `koyu 1.1`:

```ts
import { requireMuro } from "@kensnzk/koyu";

requireMuro("1.1"); // the version this application reads and writes
```

An unsupported version throws. For example, `requireMuro("99.0")` produces an error ending with this advice.

```text
It is newer than anything this build knows (it reads up to 2.1.0) — upgrade koyu.
```

The message lists known versions for a gap and points to an older build for a retired version. Use `speaksMuro` from [`/model`](functions.md#model) for a non-throwing query or read the `muro` field in `package.json`.

## Reading a boundary that has no second space

A derived exterior wall names the outside rather than a space ([boundary segments](../form/boundaries.md)). Its counterpart is the reserved spelling `EXTERIOR`, exported from `@kensnzk/koyu/model`, and it is **not** a key of `model.spaces` — a consumer that looks one up will not find it, and should not invent one.

```ts
import { EXTERIOR } from "@kensnzk/koyu/model";
import { neighbors } from "@kensnzk/koyu/graph";

for (const n of neighbors(model, "/L1/a")) {
  if (n.path === EXTERIOR) continue;   // the outside, which nobody named
  console.log(n.space!.path);
}
```

Compare the spelling rather than testing for a missing space: a boundary to an `outside:1` space that *was* written has a `space` too, and the two are different facts.

## Where to read a signature

Find a function by [module](functions.md). In `node_modules/@kensnzk/koyu/package.json` follow the module’s `types` path to its `dist/` declarations. The package also ships the corresponding `src/` files.

## Local detail views

Use `detailSheet(derive(model), { name, opening, view })` from
`@kensnzk/koyu/draw` for an authored [detail](../muro/detail.md).
`name` identifies the detail declaration. Supply `opening` as a unique opening
label or full Form reference when the detail depends on its placement.
Omit `view` for all drawn views or choose `plan`, `section` or `elevation`.
The result has `svg`, `width` and `height`. The views have local coordinates
and do not share a building-to-sheet transform.

## SVG sheet coordinates

From `@kensnzk/koyu/draw`, call `planSheet`, `sectionSheet` or `elevationSheet`
with the same arguments as `svgPlan`, `svgSection` or `svgElevation`, respectively.
Each returns a `DrawingSheet` with the same `svg` string, `width` and `height` in
SVG user units (viewBox `0 0 width height`), and `modelToSheet`.

The tuple `[a,b,c,d,e,f]` follows SVG matrix order. It maps millimetres
`(p,q)` to `(a*p + c*q + e, b*p + d*q + f)` before SVG coordinate rounding.
Use world `(x,y)` for plans and the [projected](../form/section.md) `(u,z)`
from `sectionForm` or `elevationForm` for vertical drawings. The projection
already accounts for the viewing direction.

Plan, section and elevation SVGs trace shared edges before scaling and
rounding. A single path can contain several contours, including holes for
openings. Point contacts keep separate contours. Cut and background
faces, stair steps and roof planes retain their boundaries. On
[profiled projections](../form/section.md#projected-outlines-on-a-sheet),
samples of a single surface can merge across depth after occlusion.
The Form retains the individual pieces.

## Drawing sets

Use [`@kensnzk/koyu/node`](functions.md#node) with a drawing entry path or a loaded `DrawingSet`. For preflight and printing, see [sheet checks](../cli/sheet.md#inspect-without-writing) and [PDF prerequisites](../cli/sheet.md#print-pdf). When comparing revisions, keep separate copies of external artwork if the path stays the same.

## Multiple sheets from one model

`prepareDrawings` derives the Form once. Its first section or elevation also
prepares the bodies for subsequent vertical views. Each call returns a fresh
`DrawingSheet`. The drawing set does not retain the SVGs.

```ts
import { prepareDrawings } from "@kensnzk/koyu/draw";

const drawings = prepareDrawings(model, { cut: 1200 });
const plan = drawings.planSheet({ level: "L1" });
const section = drawings.sectionSheet({ axis: "X", at: 1500 });
const elevation = drawings.elevationSheet({ face: "S" });
```

Keep the model unchanged while using the set. Prepare a new set for a new
model, plan cut height or `roofSketches` setting. A directed section still
takes its own `cut` line.

### Opening codes on plans

Set `openingTags` on a plan to `"typed"` or `"all"` to include
[opening schedule codes](../drawing.md#opening-schedule) with leaders.
Omission or `"none"` hides the codes.

### Opening details on each sheet

Plans, building sections and elevations accept `openingDetails`. Omit it or pass
`true` to use all applicable [insertions](../muro/detail.md). Pass
`false` for ordinary cuts and symbols. A predicate receives the resolved
opening and selects the insertions to use. `asset` identifies a type and
`ref` identifies an occurrence. A name may repeat across boundaries.

Use the [museum](../../../examples/underground-museum/main.muro) for this example.
Compare the B3 plans with and without the W1 window details. The section
cuts window N31 at X5 + 2100 mm, or 14100 mm in model coordinates.

```ts
import { parseFile } from "@kensnzk/koyu/node";
import { prepareDrawings } from "@kensnzk/koyu/draw";

const model = parseFile("examples/underground-museum/main.muro");
const drawings = prepareDrawings(model);
const general = drawings.planSheet({ level: "B3", openingDetails: false });
const windows = drawings.planSheet({
  level: "B3", openingDetails: opening => opening.asset === "W1"
});
const section = drawings.sectionSheet({
  axis: "X", at: 14100, openingDetails: opening => opening.asset === "W1"
});
```

On building sections, `sectionSheet` and `svgSection` accept the same
[`onWarning(message, clip)` option](../form/section.md#detail-replacement)
as `sectionForm`.

Selection precedes clipping on that sheet. Unselected openings retain
their bound dimensions and ordinary wall and finish geometry. An opening
cut still needs an insertion direction, a replacement for the requested view
and an applicable cut. The same option works on individual sheet and SVG
calls, including directed sections. A selected opening front follows the
wall station and vertical drift. Its paths are clipped to the visible
opening in an elevation or beyond the cut, without detail annotations.
Selection has no effect on solids,
the public `derive` result or the standalone detail sheet.

## Drawing language

Set `language: "ja"` for Japanese or `language: "en"` for English on
a plan, section, elevation, axonometric or local detail. The default is
English. See [sheet language](../drawing.md#sheet-language-and-annotations)
for font requirements and the distinction between captions and literal text.

## SVG palettes

Pass `drawingStyle` in the options of `svgPlan`, `svgSection`, `svgElevation` or `svgAxo`. Each renderer defaults to `ink`. The `@kensnzk/koyu/draw` entry point exports `DRAWING_STYLES` and the `DrawingStyle` type.

```ts
import { svgPlan } from "@kensnzk/koyu/draw";

const svg = svgPlan(model, { level: "L1", drawingStyle: "blueprint" });
```

## Comparing results across releases {#three-domains}

[Stability](../stability.md) distinguishes core data and geometry from the analysis protocol, individual analysis revisions, validation rules and drawing appearance. Core diagnostics carry `code` and `severity`. Assessment findings identify `rule` and `level`.

Compare `toCanonical` for model data and `derive` for geometry. SVG colours, symbols, line styles and typefaces can change. To supply your own rendering, use [plan marks](../form/marks.md) or a [scene](../form/index.md#scene).
