---
title: Derived information
mode: explanation
---

# Derived information

A muro project records the design information shared by its drawings.
Koyu derives the general plan from the spaces and boundaries. It cuts
the building bodies to produce a general section. The author can also
draw a local plan or section and bind its dimensions to the building.

## Drawing definitions and application state

The aim of the open format is for another office to reproduce a drawing
from the project files and their resources with a compatible version of
koyu. An editor can store the project in a database. Access rights, review
comments and the current viewport belong to the application.

Consider a window with a [local detail](../reference/muro/detail.md).
The detail supplies the opening width, sill and head. A general plan can
show the window symbol while a larger plan shows the jambs. Both plans
use the same opening in the same wall. Changing the width affects both
plans. Changing which plan shows the jambs affects only that sheet.

The building file retains the type, placement and detail. The [CLI](../reference/cli/index.md#opening-details)
and [drawing API](../reference/api/index.md#opening-details-on-each-sheet)
take the view and detail selection on each call. A [drawing file](../reference/cli/sheet.md)
stores a sheet number, frame, scale and view alongside a reference to the
building. Its opening schedule counts placements in that same building.
An editor can exchange both files with the referenced artwork.

## Building inputs and derived results

The two columns are not paired rows; each is an independent list.

| Written (the source) | Derived |
|---|---|
| the region of a space (grid ranges or a grid-intersection cell) | wall centerline segments |
| the boundary relation (its two ends, kind, attributes) | default boundaries (horizontal walls, vertical floors) |
| openings (`door` / `window`) | areas (to wall centerlines) and indoor floor area |
| `grid` and `level` | vertical adjacency |
| stair direction or [named flights](../reference/muro/vertical-circulation.md#named-flights-and-landings) with paths, widths and riser counts | riser heights and tread positions |
| the site polygon (`polygon`) | semi-outdoor and covered-above |
| assets and zones | passability |
| local detail paths, dimensions and bindings | resolved opening intervals and projected detail paths |
| uncounted subdivisions (`area` / `seg`), `uid` | the plan, daylight inputs, frontage and coverage ratio, canonical JSON |

That table answers two beginner questions at once.

**"Where do I write the floor?"** — You do not. Spaces overlapping in plan on adjacent levels are vertically adjacent, and the default reading is that there is a floor. Only the exceptions (stair, shaft, void) are declared as boundaries.

**"I want to declare this space semi-outdoor."** — You cannot. Semi-outdoor is derived. A space with a region that meets the exterior across an `open` or `air:1` boundary is semi-outdoor ([Default boundaries](silence.md)).

## Building and drawing coordinates

A space uses grid references. A shared [survey origin](../reference/muro/origin.md)
locates the model. [Rotated frames](../reference/muro/grid.md#rotated-orthogonal-frames)
locate other buildings or wings within it. [Boundary paths](../reference/muro/paths.md)
use grid endpoints and local controls. A site polygon uses surveyed
coordinates. An opening detail uses its own plan and section coordinates.
The opening placement locates those views on the host boundary.

## Derivation and drawing

Derivation establishes the building geometry. The drawing uses the
selected cut and applicable local replacements, then applies the sheet
scale and graphic conventions. The same building supports several
drawings. See [Determinism of derivation](form-must-be-unique.md).

Take riser counts. Neither risers nor treads nor slope is written in the source. They are derived from **the region, the floor-to-floor height, and a declaration of which way is up**.

```sh
npx tsx src/cli.ts runs examples/complex/main.muro
```

```text
B2→B1	ramp	車路	rise 4200mm	return	slope 1/9.2	going 38800mm	/B2/ramp
B2→B1	stair	階段1	rise 4200mm	return	24 risers of 175mm, tread 300mm	going 6600mm	/B2/st1
L1→L2	escalator	エスカレーター	rise 6600mm	straight	slope 1/1.5	going 9800mm	/L1/es
L1→L2	stair	階段1	rise 6600mm	return	37 risers of 178mm, tread 300mm	going 10800mm	/L1/st1
```

The same-sized stair enclosure takes 37 risers or 24 depending on the storey height. **Change the storey height and the riser count changes.** Nothing has to be recounted in the source.

## The machine format holds no derivation either

Canonical JSON holds **the result of composition**, not the result of derivation. A derived default boundary is not part of the written composition, so it does not appear there.

This is why `check` saying "1 boundary" and `koyu json` reporting `"boundaries": []` look like a contradiction. **The first counts meaning after derivation; the second counts the written source.** Because the rules are set out explicitly and a reference implementation is offered as an API, consumers never have to reimplement the meaning ([Canonical JSON](../reference/json/index.md)).

## Next

- [Determinism of derivation](form-must-be-unique.md)
- [How plans are generated](plan-is-not-a-section.md)
- [Form — what derivation returns](../reference/form/index.md)
- [Level of detail](resolution.md)
