---
title: "Building data, geometry and drawings"
mode: explanation
---

# Building data, geometry and drawings

A building file records spaces, boundaries and local details. Koyu derives the general plan and cuts the building bodies for a section. An author can bind the dimensions of a local plan or section to that same building.

## Drawing definitions and application state

A window [detail](../reference/muro/detail.md) supplies its width, sill and head. A general plan can show a symbol and a larger plan can show the jambs. Editing the width affects both. Selecting the jambs affects just that view.

The [CLI](../reference/cli/index.md#opening-details) and [drawing API](../reference/api/index.md#opening-details-on-each-sheet) accept the selection per call. A [drawing file](../reference/cli/sheet.md) stores the view, sheet number, frame, scale and building reference. Its schedule counts placements in that building.

A compatible processor can reproduce the sheet from those files and the referenced artwork. The editor manages permissions, review comments and viewport state.

## Building inputs and derived results

The columns list examples independently.

| Written (the source) | Derived |
|---|---|
| the region of a space (grid ranges or a grid-intersection cell) | wall centerline segments |
| the boundary relation (its two ends, kind, attributes) | default walls in building mode |
| openings (`door` / `window`) | areas (to wall centerlines) and indoor floor area |
| `grid` and `level` | vertical adjacency |
| stair direction or [named flights](../reference/muro/vertical-circulation.md#named-flights-and-landings) with paths, widths and riser counts | riser heights and tread positions |
| the site polygon (`polygon`) | semi-outdoor and covered-above |
| assets and zones | passability |
| local detail paths, dimensions and bindings | resolved opening intervals and projected detail paths |
| uncounted subdivisions (`area` / `seg`), `uid` | the plan, daylight inputs, frontage and coverage ratio, canonical JSON |

In building mode, overlapping spaces on adjacent levels have no direct passage by default. Declare a `stair`, `shaft` or `void` connection explicitly. [Spatial mode](../reference/muro/mode.md) leaves undeclared contacts unresolved. Floor geometry requires `slab:`. [Semi-outdoor status](silence.md#silence-generates-derivation--semi-outdoor) follows from a region's `open` or `air:1` contact with the exterior.

## Building and drawing coordinates

A space uses grid references. A shared [survey origin](../reference/muro/origin.md)
locates the model. [Rotated frames](../reference/muro/grid.md#rotated-orthogonal-frames)
locate other buildings or wings within it. [Boundary paths](../reference/muro/paths.md)
use grid endpoints and local controls. A [site polygon](../reference/muro/origin.md#polygon) uses model coordinates in millimetres.
Convert survey points to that frame before writing the vertices. An opening detail uses its own plan and section coordinates.
The opening placement locates those views on the host boundary.

## Derivation and drawing

A drawing applies the chosen cut, local replacements, scale and graphic conventions to the derived geometry. In a directional stair, the region, ascent direction, finished rise and run settings determine the steps.

Run `koyu runs examples/complex/main.muro`. These [selected runs](../examples/complex.md#riser-counts-by-storey) show the dimensions in millimetres.

| Space | Travel | Device and form | Rise | Going | Steps or slope |
|---|---|---|---:|---:|---|
| `/B2/ramp` | B2→B1 | Return ramp | 4200 | 38800 | 1/9.2 |
| `/B2/st1` | B2→B1 | Return stair | 4200 | 6600 | 24 risers of 175, tread 300 |
| `/L1/es` | L1→L2 | Straight escalator | 6600 | 9800 | 1/1.5 |
| `/L1/st1` | L1→L2 | Return stair | 6600 | 10800 | 37 risers of 178, tread 300 |

The same enclosure takes 37 or 24 risers at different storey heights. [Named flights](../reference/muro/vertical-circulation.md#named-flights-and-landings) specify the count explicitly.

## Canonical JSON and derived boundaries {#canonical-boundaries}

[Canonical JSON](../reference/json/index.md) contains the composed declarations. For a single default wall, `check` can count `1 boundary` while `koyu json` returns `"boundaries": []`. Use the [form API](../reference/form/index.md) for the derived result.

## Deterministic geometry {#determinism}

With the same derivation options, two models with byte-identical
[canonical JSON](../reference/json/index.md) must yield the same geometry.
Tests compare the canonical data before comparing the forms.

```text
toCanonical(a) === toCanonical(b)  ⟹  derive(a) ≡ derive(b)
```

### Placement, order and missing dimensions {#placement}

- A [wall](silence.md#shared-walls) follows the common edge of its spaces.
- An explicit [column](../reference/muro/column.md) centre replaces an array
  candidate at its base crossing. The first of several coincident explicit
  centres wins.
- A directional stair derives its riser count from the finished rise and
  riser limit. A [named flight](../reference/muro/vertical-circulation.md#named-flights-and-landings)
  supplies the count. Flight length and count determine the going.

**Order.** Successive cuts can change the area of a region. The processor applies
them in canonical boundary order, so reordering boundary declarations
preserves the area. It sorts segment endpoints before cutting so that
reversing a segment also preserves the positions of its openings.

**Dimensions.** Written values take precedence over [derivation defaults](../reference/form/constants.md).
When a required dimension has neither, koyu omits the affected geometry.
For example, [SUF01](../reference/diagnostics/suf.md#suf01) identifies
a missing effective ceiling height in building mode.

### Geometry and drawing style {#form-carries-no-appearance}

`Form` records coordinates, dimensions, orientations, subject identities
and plan classifications. Renderers choose line weights, symbols and type.
Tests check that the wall bands in a plan match the cut wall intervals in
`Form` and that drawing code uses the shared geometry.

## Level of detail {#detail}

A [path](../reference/muro/paths.md) can specify a curved wall. A [detail](../reference/muro/detail.md) can describe the section of an opening or a joint. A material name alone supplies no section. Reference a shared detail at each placement. A change to a bound opening width updates the wall opening. Edits to local linework affect the selected views.

A car park may be one space or a set of bays. Subdivide it to identify or measure individual bays.

### Quantities and sections {#quantities}

The [tower site report](../reference/cli/site.md) gives frontage,
coverage and floor area ratios. Use `stats` to group areas by a space
attribute. This excerpt shows the last output line.

```text
$ npx tsx src/cli.ts stats examples/tower/main.muro --by lease.category
By lease.category: rentable 558.08 m2 (11.7%) / common 1611.52 m2 (33.7%) / exclusive 2616.32 m2 (54.7%)
```

A [roof or canopy](../reference/muro/roof.md) can carry its outline, slope or surveyed faces. The same section can show the underside of a [beam](../reference/muro/members.md), a column's changing width and the depth of its footing.

The [survey origin](../reference/muro/origin.md) and [true bearing](../reference/muro/origin.md#azimuth) in `koyu site examples/tower/main.muro` describe the model's placement. The processor returns these values without transforming the building into another coordinate system.

### Limits of the model {#what-cannot-be-said-at-this-resolution}

A beam section gives the shape of a member. An assessment of its load capacity needs a structural analysis with loads, restraints and material properties. Likewise, a plant room can be a space without specifying air flows or sizing its equipment.

[`check`](green-is-not-a-building.md) tests consistency. Assess suitability against the project requirements and applicable [rules](../reference/validate/index.md).
