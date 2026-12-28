---
title: The section — classified 2D entities
mode: reference
---

# The section — classified 2D entities

**A section is not a slice either.** Slicing the solids gives you flat pieces at one x and an empty background — and a section drawing is mostly what stands *behind* the plane: the far wall with its windows, the stair beyond the cut. None of that falls out of cutting, and neither does the decision to throw the near half away, which is a choice of viewpoint and has to be an input.

So, as with [the plan](plan.md), what derivation returns is **a classified set of 2D entities**.

```ts
import { derive, sectionForm, elevationForm } from "@kensnzk/koyu/form";

const form = derive(model);
sectionForm(form, { axis: "X", at: 12800, atRef: "X3", look: "W" });
sectionForm(form, { cut: { x1: 0, y1: 0, x2: 12000, y2: 4500 }, atRef: "site cut" });
elevationForm(form, "S");
```

## It reads a Form, and assembles no matter

`sectionForm` takes a `Form` — not a `Model`. Every body it cuts was already raised by [`derive`](index.md), and the constructors it calls to raise the rest (`band`, `columnRect`, `runPrism`) are [the published ones](index.md#constructors-of-matter). So it cannot invent shape, and **"there is one entry point to shape" still holds**: this re-frames what came out of that entry, exactly as the plan does for a horizontal plane.

A section is therefore not a field of `Form`. Every entry of `Form` is total — one plan per level, every space, every boundary — while a cutting plane is chosen by the caller and unbounded. `derive(model)` stays a function of the model alone, byte for byte.

## Entities

```text
interface SectionEntity {
  class: "cut" | "beyond";
  of: "space" | "boundary" | "opening" | "column" | "slab" | "run" | "roof" | "beam" | "foundation";
  ref: string;                 // identity of the subject
  kind?: string;               // what the subject already says it is
  polygon: { u: number; z: number }[];
  depth: number;               // mm behind the plane; 0 for what it cut
}
```

| Class | Meaning |
|---|---|
| `cut` | what the plane crossed |
| `beyond` | what stands behind the plane, seen head-on |

A plan is looked at from above, so it carries what is below the cut, what is above it dropped back down, and the symbols of movement. A section is looked at from the side, and **what stands in front of the plane is not hidden by convention — it is behind the viewer.** So it is not produced at all, and fixing that here is what stops each consumer deciding it separately.

`depth` is how far behind the plane the nearest point of the body stands. **It is a distance, not a draw order**; `Form` holds no draw order, and whether to sort by it, fade by it or ignore it is the drawing's business.

## The plane, and which way it is faced

An axis-parallel plane is named by an axis and a coordinate — `axis:"X"` means the plane `x = at` — and `look` says which way it is faced. A `look` that runs along the plane rather than across it is refused rather than answered.

**The sheet's `u` axis is the viewer's right hand**, `u = d × ẑ`.

| `look` | `u` increases toward |
|---|---|
| `N` (+Y) | +X — facing north, east is on the right |
| `S` (−Y) | −X |
| `E` (+X) | −Y |
| `W` (−X) | +Y |

`u` and `z` are both millimetres in the model's own frame; `u` is not re-origined to the extent, because that would make a coordinate depend on how far away the furthest wing happens to be.

**The default `look` is `W` across an X plane and `N` across a Y one.** The rule behind it is statable rather than conventional: on the default, **`u` is the world coordinate along the cut line**, so a dimension taken off the plan carries into the section without being reversed. Looking the other way mirrors the sheet, which is why it has to be asked for.

An arbitrary vertical plane is named by a directed plan line instead:

```ts
sectionForm(form, {
  cut: { x1: 1000, y1: 2000, x2: 9000, y2: 5000 },
  atRef: "boundary-normal cut",
});
```

The line direction is left-to-right on the sheet. `u = 0` is `(x1,y1)`, positive `u` follows the line toward `(x2,y2)`, and the viewer looks toward the line's left side. The endpoints name an origin, direction and facing; they do not clip the infinite cutting plane. Reversing them therefore mirrors the sheet and selects the other half of the model as `beyond`.

## The geometry is exact

A body is a prism over a convex ring with lower and upper heights at each vertex. The same representation describes a sloping roof face, a horizontal beam and a foundation below its datum. An edge-on roof surface of zero thickness has two section points. When a roof projects beyond its cut profile, the part on the far side of the plane also contributes a background entity. This applies to ordinary and fitted roof panels in either viewing direction. A roof outline without surface heights supplies no section entity.

For a beam crossing the plane, `cut` gives the beam section. Where the portion on the far side projects past that section, `beyond` gives the exposed span with the same beam reference. Reversing the view selects the opposite length of beam.

- **A convex ring meets the plane in exactly one interval.** The cut is that interval by the body's height. For a directed line, the ring is first expressed in the line's orthonormal frame and then goes through the same intersection operation as an axis cut.
- **The height is read at the crossing**, off the edge the crossing sits on. A per-vertex height means the height is linear along each edge, so reading it there is exact rather than sampled. A ramp cut across its rise comes out level; cut along it, the section leans by the whole rise.
- **The projection of a convex solid is the hull of its projected vertices**, so what stands beyond the plane is exact too, not an outline fitted to it.

Neither a new [derivation constant](constants.md) nor a new tolerance: the plane is compared with a body using `EPS`, the same half-millimetre everything else is compared with.

## Reference geometry on a drawing

`svgSection` accepts `guides`, polylines already expressed in the section's `(u,z)` frame. They are presentation supplied by the caller, not entities in the `Form`. The section renderer owns their placement on the sheet, so a limit, datum or measurement line can be laid over an axis or directed-line section without a consumer reproducing the drawing transform.

```ts
svgSection(model, {
  cut: { x1: 1000, y1: 2000, x2: 9000, y2: 5000 },
  guides: [{ points: [{ u: 0, z: 20000 }, { u: 10000, z: 32500 }], label: "limit" }],
});
```

## Detail replacement

A [local detail](../muro/detail.md) with an explicit insertion applies only where the plane crosses the full thickness inside its opening. A partial jamb crossing, a longitudinal cut, a miss and an elevation keep the body result. On a straight vertical wall the opening cut width times the absolute normal component of the sheet axis must agree with wall thickness within the length tolerance.

For a full crossing of a straight vertical wall the section removes the leaf cut and subtracts the rectangle between the two seams from cut polygons of the hosting boundary. It retains the other entities, including the background. The optional `replacements` array supplies the opening `ref`, `boundaryRef`, detail name, local section paths and clip rectangle in sheet millimetres. Each point maps to `u = centre + across * x` and `z = floor + y`. The signed factor `across` is the reciprocal of the component of the sheet's right vector along the selected wall normal. Viewing from the opposite side reverses its sign. An oblique cut scales only the horizontal radius of an arc.

On a curved or inclined wall the section intersects both faces at the two
seam heights and at each intermediate wall station. Each crossing must
be unique and inside the opening. A missing or ambiguous crossing keeps
the ordinary cut. The section subtracts the strip between successive
heights from the host and opening cuts. Use `outline` for the complete
contour, which can be concave, and `projected` for the sampled paths in
sheet coordinates. Here `clip` is only the bounding box.

For a profile that supplies another view, the cutting plane selects
the distance along the wall centre line relative to the opening start.
On a moving wall this distance can vary between the section seams.
A single section must apply across the full range of distances. A
crossing that passes a profile end or a depth change in the plan
retains the ordinary cut. The standalone detail keeps its own cut.

For a full crossing, pass `onWarning(message, clip)` in either section
specification to learn when the profile changes or the detail cannot
be projected uniquely. The message identifies the section, opening,
detail and reason. A changing profile names the first affected part.
The clip gives `left`, `right`, `bottom` and `top` in section millimetres.
A miss, a partial jamb and an unselected insertion do not trigger this
warning. The section result and the SVG contain no warning text.

An insertion requires a matching opening and a projected part with area
inside the strip between the seams. When `fullPaths` is true, draw the
complete mapped paths. Otherwise clip the mapped paths to the given
outline or rectangle. Dimensions and notes stay on the local sheet.

An explicit connection adds a `joins` record with the room `ref`, slab
`kind`, horizontal interval `from` to `to` and finish elevation `z`. The
section removes the selected slab cut in the interval and its overlap
with the replaced wall there. The selected finish must cover the full
interval at the given height. A projected part must enter the selected
slab cut within that interval.
A missed or incomplete connection fails when taking that section. The
entire removed slab region belongs to this placement. Another placement
claiming it reports both references and their available source locations.
Neighbouring cuts still draw in front of a detail. The source profile
applies uniformly across the opening width. The section does not create
a corresponding solid or decide whether the materials between the two
edges fit together.

## A wall arrives with its openings already in it

An elevation of a wall face has the gaps in it before any drawing starts, because [a wall is the run of intervals its openings split it into](bodies.md) — a sill wall below, a head wall above, and no matter between. The leaf itself is then drawn into the gap as its own subject.

**There is no operation that cuts an opening out of a wall face**, which is the same sentence [the plan already owns](plan.md), reaching the face instead of the footprint.

## A space is cut open, and never seen from outside

A space contributes `cut` and never `beyond`: a space is air, and from outside you see the matter that bounds it. Two more spaces produce nothing at all.

- **One with no ceiling height determined** has no volume — [SUF01](../diagnostics/suf.md) already says so as an error.
- **One that is outside or semi-outdoor.** A storey's ceiling height reaches it, so it carries a z range, but no ceiling is derived over it ([Matter](bodies.md)) and there is nothing above it to bound the air. Cutting one would paint a garden as a room.

## An elevation is a section whose plane misses the mass

`elevationForm(form, face)` puts the plane at the extreme of the mass along the line of sight — `face:"S"` is the south elevation, seen from the south, so the viewer looks north. **Nothing can straddle a plane placed there, so `cut` comes back empty by construction** rather than by a branch in the code.

Where exactly the plane goes is free. The projection is orthographic, so moving it further back changes no `u` and no `z` — only the datum `depth` is counted from, and only relative depth is used.

Pass the wing's declared grid as the third argument, for example `elevationForm(form, "S", model.frames.get("AB"))` after resolving the frame. South in AB looks along positive B, with positive A to the right. The returned directed-line section measures horizontal position from the frame origin and projects the whole building. Calling the two-argument form uses world directions.

## The order is inherited, never re-established

Entities come back per subject — spaces, then boundaries, openings, columns, slabs, runs — and within each subject in the order the `Form` array already holds, which is [canonical](index.md) and never declaration order. The section adds no ordering rule of its own, which is the strongest available statement about it.

## What a section does not hold

- **A ground line.** koyu holds no ground level: [`origin elevation:`](../muro/origin.md) is the height of model z 0 in a vertical reference system, and is explicitly not GL. Deriving one would be an invented default, which [promise 3](index.md) forbids. `koyu section` draws a line at z 0 as **a convention of the sheet**, and says so.
- **A `seg`.** [`FormSeg`](index.md) carries no z range, so an uncounted segment cannot be sectioned.
- **The site.** [`FormSite`](index.md) carries no z at all.
- **Anything of appearance** — poché, tone, line weight, the words of an annotation. Those are [the drawing's](../cli/section.md).

## Neighbouring pages

- [Form](index.md) — what `derive` returns
- [The plan](plan.md) — the horizontal plane, and the four things it needs that a cut does not give
- [Matter](bodies.md) — the bodies a plane cuts, and where their openings went
- [koyu section](../cli/section.md) / [koyu elevation](../cli/elevation.md) — turning this set into SVG
- [How plans are generated](../../why/plan-is-not-a-section.md) — why the classification is derivation's

## Projected outlines on a sheet

A profiled body tangent to the elevation plane contributes a projection.
It has no cut material. When drawing profiled surfaces, the renderer
uses the [sheet's paint order](../cli/elevation.md) to trace the visible
area of each projected subject. It clips selected opening fronts to this
area. Occlusion follows the nearest depth of each panel. Intersecting
solids do not undergo a solid intersection test.

The sheet merges visible samples of a curved surface across depths.
It keeps edges between stair steps and between separate roof planes,
including planes with a sampled eave. A roof seen edge-on remains a
stroke in paint order. Cut and background faces are processed separately.
The Form retains the individual panels.

As on a plan, shared edges disappear, rings that touch at one point stay
separate and holes wind opposite the surrounding face. The renderer
traces these contours in model units before scaling. It keeps distinct
projected vertices when writing a reduced SVG.

Room labels use contiguous intervals of the same cut space. The sheet
tries alternative positions around projected openings before falling
back to an in-room position. Labels avoid gaps between the sampled intervals.
A ceiling height appears only where the plane cuts that room's ceiling and
the height is uniform. Voids and rooms with an omitted ceiling keep their
names without a ceiling height.

## Connections at a wall station

`Form.joints` gives each [attachment](../muro/detail.md#wall-connections)
a reference, adjacent room, local frame, storey datum, resolved face
values, parts and selection rectangles. Read `source` and `sources` on the
live instance for placement and decision locations. Serialization omits
those locations. A plan follows the wall trace at cut height.

A section selects the wall axis at the storey datum. No crossing within
the attachment span leaves the cut unchanged. Two crossings inside that
span, or a coincident segment there, make the selection ambiguous.
A crossing through a shared vertex counts once. For a fitted wall, the
section follows the selected crossing through intermediate heights and
then to each transverse offset. Its station can move outside the initial
span. If it disappears, the section reports the attachment. An unrelated
crossing elsewhere on the wall cannot take its place.

A selected rectangle must hit the named cut body. For each rectangle,
a projected part of that placement must overlap the removed material
above the polygon area tolerance. A line or a shared edge alone fails this test. Gaps
within the selection are allowed. Two selections cannot remove the same
region from that body. An explicit upper wall limit can continue above
a roof. The cut excludes material inside the roof thickness.

In each plan or section, koyu checks material parts within a joint and
compares the projected outlines of separate joints in that cut. On a
curved or changing wall trace, each projected part must still have a
simple outline. A part that folds over itself fails even in isolation.
Material overlap above the polygon tolerance reports both parts even
if a joint draws material without a replacement rectangle. Curves use
the sampled drawing paths. Touching edges, lines and annotations are
allowed. A reused part occupies the material of each placement.
Joint positions outside the cut
and opening projections that can represent different depths do not enter
this comparison.

Use `jointDetails` on a plan or section sheet to select placements by
predicate or boolean. Hiding the drawing keeps dimensional assignments.
