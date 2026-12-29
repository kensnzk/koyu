---
title: Scope — what a green check means
mode: reference
---

# Scope — what a green check means

[Spatial models](muro/mode.md) can omit heights and slabs. Undeclared contacts remain unresolved and architectural assessment is unavailable.

```sh
npx tsx src/cli.ts check examples/two-rooms.muro
```

```text
✔ Consistent — 3 spaces / 3 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

## The definition of green

A successful plain `check` means the model has no structural errors. Warnings remain possible. [Strict mode](cli/check.md) also fails on warnings. The result covers declared invariants and interpreted values within the selected mode.

## Three domains

Core diagnostics (`code`, `severity`) describe consistency. Validation findings (`rule`, `level` and a failed outcome) depend on a profile. Drawing checks inspect sheets. See [dependencies](../why/three-domains.md) and [stability](stability.md) for version guarantees.

## What is guaranteed

The [code index](diagnostics/index.md) gives the complete list, including warnings. Representative checks include the following.

| Check | Diagnostics |
|---|---|
| Uniqueness of paths and identity | [UID01–04](diagnostics/uid.md) / [ZON02](diagnostics/zon.md) / duplicate-path errors during composition |
| Existence of referents | [REF01](diagnostics/ref.md) / undefined asset / the zone a `polygon` belongs to ([SIT04](diagnostics/sit.md)) |
| Levels are defined | [LVL01](diagnostics/lvl.md) / [VRT02](diagnostics/vrt.md) |
| Overlapping regions (in plan) | [GEO01 / GEO02](diagnostics/geo.md) |
| Overlapping regions (in section) | [HGT01 / HGT02](diagnostics/hgt.md) |
| Composition resolves | composition errors |
| **Sufficiency of what shape needs** | [SUF01–04](diagnostics/suf.md) |
| Soundness of relations | [BND01–06](diagnostics/bnd.md) / [VRT01–06](diagnostics/vrt.md) |
| Uniqueness of derivation (openings, `seg`s, lines, columns, run shapes) | [OPN01–08](diagnostics/opn.md) / [SEG01–08](diagnostics/seg.md) / [LIN01–03](diagnostics/lin.md) / [COL01–02](diagnostics/col.md) / [RUN01–03 / RUN05](diagnostics/run.md) |
| Value domains of interpreted attributes | [ATT01–03](diagnostics/att.md) / [DAY01](diagnostics/day.md) |
| Soundness of the givens | [SIT01 / SIT02](diagnostics/sit.md) |

Overlapping volumes and overlapping plan regions are both geometric contradictions. A successful check establishes no regulatory height or setback limit.

### Host and detail consistency

The top-level [detail name](muro/detail.md) can use Japanese characters. References resolve by the same NFC spelling across layers. A detail supplies only its declared opening and ceiling dimensions to the building. The host checks are [OPN11](diagnostics/opn.md#opn11), [OPN12](diagnostics/opn.md#opn12), [OPN13](diagnostics/opn.md#opn13) and [HGT06](diagnostics/hgt.md#hgt06). A detail can also read wall and ceiling dimensions, and replace a selected [plan strip](form/plan.md#detail-replacement) or [section cut](form/section.md#detail-replacement). Two projections of one part share a material and a checked transverse interval. A selected floor or ceiling span must meet the room finish in the requested section. In muro 2.1.0 [opening profiles](muro/detail.md#opening-projections) derive local cuts across a specified or default span. Core checks differing written dimensions with [OPN14](diagnostics/opn.md#opn14). A [standalone part](muro/detail.md#standalone-parts) can be drawn independently and its section placed at a named point in a detail or joint, with optional rotation and reflection. A [detail placement](muro/detail.md#host-coordinates) samples its host at each station. A contact requires a unique centre, crossing or shared edge and overlapping or touching heights at the station. This check does not establish support along the entire span. No detailed solids or material continuity are inferred.

An [opening elevation](muro/detail.md#opening-elevations) shares its horizontal extent with the plan and its vertical extent with the section for each jointly declared part.

A type and a detail on the same opening must agree on the stated dimensions.
The [matching rules](muro/asset.md#local-details-on-a-type-or-placement) also
apply when a stronger layer changes the type.

Muro 2.0.0 resolves door and window defaults from the [composed asset](muro/asset.md).
A placement can override individual values, so the type name alone does
not guarantee identical dimensions across placements.

### Drawing checks

The [drawing selection](api/index.md#opening-details-on-each-sheet)
controls which local drawings replace the ordinary cuts and which fronts appear in visible openings.
All sheets share the opening dimensions and building bodies.
A [drawing set](cli/sheet.md) adds sheet frames, plan tags and opening schedules. Codes match within a set. The tag layout does not test every possible collision with drawn geometry.
The sheet command checks the referenced building, view boxes and [title block labels](drawing.md#drawing-entries-and-reusable-frames).
[Sheet language and notes](drawing.md#sheet-language-and-annotations) affect the printed page. Language selection leaves the building and its canonical form unchanged.
The [drawing checks](drawing.md#drawing-checks) also compare placements, cuts, schedules and the scene.
The building check alone does not assess paper layout or title text.
Imported [DXF and PDF frames](drawing.md#existing-drawing-frames)
supply paper artwork for SVG and PDF output. The processor reads no building information
from these resources.

## What is not guaranteed

A consistent model can still have insufficient daylight, poor access or a door obstruction. `check` cannot certify area ratios, frontage, egress, envelope performance, stair usability, constructability or the meaning of carried values. [`validate`](cli/validate.md) covers only the selected rules.

```sh
npx tsx src/cli.ts validate examples/two-rooms.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03
```

```text
✔ Nothing caught by validation (this is a judgement, not a guarantee about the composition)
```

## Consistency and access {#do-not-claim-it-works-because-it-is-green}

In building mode, default walls can seal a building with no doors. [BND08](diagnostics/bnd.md#bnd08) identifies unnamed exterior contacts. Use [`doors`](cli/doors.md) to test a route. See the [sealed two-storey example](../why/green-is-not-a-building.md).

## Questions do not say pass or fail

[The schematic profile](validate/index.md) uses some of the following observations. Only the listed rules supply the corresponding findings.

| Question | What core returns | What validation says |
|---|---|---|
| Daylight | floor area and effective window area | whether it meets 1/7 (`koyu.schematic.daylight.ratio`) |
| Site | site area, frontage length, building area, total floor area and their ratios | 2m of frontage (`koyu.schematic.site.frontage`), escape beyond the line (`koyu.schematic.site.escape`) |
| Vertical runs | riser count, riser, going, slope, [named stair geometry and written clearance](form/vertical-runs.md#stair-construction) | whether it is cramped (`koyu.schematic.stair.proportion`), whether the slope is acceptable (`koyu.schematic.ramp.declared-slope` / `koyu.schematic.escalator.usual-slope`) |
| Envelope | outline runs no declared boundary reaches, and the default wall on them | [BND08](diagnostics/bnd.md#bnd08) is a consistency warning. No schematic rule decides whether a wall should be open. |
| Circulation | the minimum-door route and passability | whether you can reach the outside (`access.*`) |
| Columns and openings | [column](muro/column.md) dimensions and centres from grid intersections or explicit offsets, openings on a segment | whether they collide (`koyu.schematic.column.blocksdoor`) |

The 1/7 ratio, 2 m frontage and 240 mm tread are profile criteria.

## The three attribute tiers

| Tier | Examples | Core behaviour |
|---|---|---|
| Structural | Path, region, level, boundary endpoints, kind | Resolve the model and check structural constraints |
| Interpreted | `h`, `ceiling`, `daylight`, `road`, `site`, `style` | Check the [declared value domain](muro/attributes.md) and use the value |
| Carried | `acme.sensor`, `bems.temp`, `survey.measured` | Preserve the value without assessing its meaning |

Unknown keys require a [namespace](api/functions.md#vocabulary). A typo such as `heigh:2400` therefore triggers [ATT03](diagnostics/att.md). [`koyu stats --by lease.category`](cli/stats.md) can group by an effective carried value using string equality. Its meaning belongs to the caller.

<a id="neighbouring-pages"></a>

[Stability](stability.md) · [Identity](identity.md) · [Limits](not-held.md) · [Checks](cli/check.md) · [Diagnostics](diagnostics/index.md)
