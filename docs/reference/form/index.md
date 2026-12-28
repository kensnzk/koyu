---
title: Form — derive(model)
mode: reference
---

# Form — derive(model)

For `mode spatial`, see [spatial models](../muro/mode.md): unwritten boundaries stay unresolved, heights and slabs may be omitted, and architectural assessment is not evaluated.

Muro records the spaces, relations and dimensions of a building. A roof can also carry a traced outline or surveyed panels. `derive` resolves those declarations into model coordinates for drawings, solids and quantities.

```ts
import { derive } from "@kensnzk/koyu/form";

const form = derive(model);           // cut height defaults to 1200mm
const low  = derive(model, { cut: 900 });
```

`derive(model, {cut?, roofSketches?}) → Form` is **the one entry point to shape**. Measuring an area, locating a wall, getting the elements of a plan, assembling a solid — every one of them comes out of this single return value.

Each call shares boundary and space lookups across levels. These lookups are local to the call and do not appear in the returned Form.

When a source declares [local details](../muro/detail.md), `Form.details` lists definitions that can be drawn without a host in name order. `Form.detailInstances` lists the details at placed openings in opening order, including their opening and boundary references, room, scope, wall thickness, optional insertion direction and resolved geometry. Both lists carry local points, paths, arc parameters, annotations and shared dimensions. A bound `FormOpening` or `FormSpace` carries its `detail` name. Only the selected dimensions affect the body list. An [opening elevation](../muro/detail.md#opening-elevations) adds local shapes with `view: "elevation"` and stores the left opening station in `elevationOrigin`.

For [shaped storeys](../muro/paths.md#supported-combinations), `Form.storeys` carries the resolved rooms, directed wall traces and bodies. A trace records stations, normals, opening intervals and the plan translation per unit height. For independent wall sections, `rows` supplies a line and face normals at each elevation. Interpolate corresponding stations between rows. Use `drift` for a translated run without rows. Read these bodies for the actual wall and slab geometry. A chord or an allocation box alone does not carry the finished shape.

## Reading solid geometry

Use `formBodies(form)` from `@kensnzk/koyu/form` for ordinary rooms,
profiled floors and fitted storeys. Each `FormBody` has a subject `of`,
a source reference `ref` and corresponding vertices in millimetres.
Several pieces can have the same reference. Read the arrays as immutable.

```ts
import { formBodies } from "@kensnzk/koyu/form";

const pieces = formBodies(form).map(({ of, ref, poly, cap, bottom, top }) => ({
  of, ref,
  lower: poly.map((p, i) => ({ ...p, z: bottom[i] })),
  upper: (cap ?? poly).map((p, i) => ({ ...p, z: top[i] })),
}));
```

A prism with no `cap` can still slope. Keep every vertex height.
The [scene](scene.md) calls the lower ring `ring`. A [section](section.md)
reads the same solids. Use `Form.plans` for plan classification and
`areaSchedule` for areas. Summing bodies would count the same room
and its enclosing materials together.

`Form.joints` resolves local attachments with their host references,
station, tangent, inward direction, scope, resolved values and sources.
Only bindings affect the host geometry. A replaced stroke or part
belongs to the applicable plan or cut. It adds no independent solid.
For an opening see `Form.detailInstances` and its placement reference.

## Four promises

### 1. Shape is a function of the canonical form

```text
toCanonical(a) === toCanonical(b)  ⟹  derive(a, options) ≡ derive(b, options)
```

[Canonical JSON](../json/index.md) is the definition of "what makes two buildings the same". Therefore **information the canonical form discards must not change the shape** — not the order the endpoints of a line were written in, not the declaration order of boundaries, not the declaration order of spaces, not the order the parts of a `+` region union were written in, not the order of the lines in the file.

**The implication runs one way — the converse does not hold.** Two different canonical forms can still give the same shape. Carrier-tier attributes (`carry` in the [ledger](../muro/attributes.md)) ride in the canonical form, but core does not interpret them, so they never reach the shape.

```text
space /L1/a room X1..X2 Y1..Y2 acme.sensor:21
space /L1/a room X1..X2 Y1..Y2 acme.sensor:99
```

These two lines give different bytes and the same shape. **A difference in the canonical form is therefore no evidence that the shape changed.** To ask whether the shape changed, there is nothing for it but to compare the shapes.

This implication is not a promise made in prose; it is a predicate a machine can enforce. Variants are built with the endpoints of a line swapped, with the boundaries reordered, with the spaces reordered, with a region union swapped, and with `a`/`b` written the other way round. The test **first establishes that the canonical forms are equal**, then asserts that the shapes match. If the premise fails, the pair is reported as proving nothing.

**So that discarded information is never read, the shape fixes three orderings canonically.** Spaces (`spaces`, `slabs`) go in path collation order, boundaries (and the indices of `openings` and `segs`) in [canonical content order](../json/index.md), and the convex pieces of a space in the canonical order of their written spelling. Each is the same rule canonical JSON uses — **never declaration order.**

Two rules follow. **A drawn line has no direction** ([Regions](regions.md)). **Cutting happens in canonical boundary order** (same page).

### 2. There is one way in to the shape

The written allocation determines the initial convex pieces. Chords select the neighbours and the portions of the boundary that carry a curve. The [resolved region](regions.md) supplies the perimeter and area at the storey datum.

`FormSpace.outline` is always the derived pieces. The written allocation never appears in `Form`.

### 3. Declared dimensions and derivation defaults

With a [roof declaration](../muro/roof.md), `input.roofSketches` records whether working assumptions were enabled; each declared roof lists the assumptions actually used. Building mode enables them by default. Spatial mode uses the supplied geometry unless the caller enables roof sketches. An outline alone contributes a plan projection.

A space with no effective height has no ceiling, and a level with no `slab:` supplies no floor slabs. An [inferred roof slab](../muro/slab.md#thickness-of-an-inferred-roof-slab) follows its own level-based rule. [SUF](../diagnostics/suf.md) distinguishes missing indoor ceiling heights from missing floor thicknesses.

The [derivation constants](constants.md) fix such dimensions as the default 100 mm wall thickness, 2,000 mm opening head and 180 mm maximum riser.

### 4. Pieces run counter-clockwise

Every outline `Form` returns is counter-clockwise (positive signed area), and reading the [edge orientations](boundaries.md) N/E/S/W assumes it.

## Form carries no appearance

| What `Form` holds | What `Form` does not hold |
|---|---|
| **Coordinates** — pieces of a region, boundary segments, opening centres, component footprints, column sections, tread rectangles | **Colour, typeface, text size, line weight, line style** |
| **Thickness** — walls, rails, slabs | **Words of annotation** — neither `UP` nor `12 risers @175 / 300 going` |
| **z ranges** — walls, openings, columns, slabs, solids | **Drafting symbols** — the diagonal of a void, the two slashes of a break line, the circle of a grid bubble, the head of an arrow |
| **Direction** — edge orientation, direction of rise, hinge and swing side, whether an arrow goes up | **Scale, page margin, viewBox** |
| **Identity of the subject** — which space, area, asset, boundary or opening this shape belongs to | **SVG artwork, draw order, stacking, shading** |
| **[Plan classification](plan.md)** — cut / below / above / swing / anchor / footprint | **The judgement of what to draw and what to leave out** |

`svgPlan`, `svgAxo` and outside viewers take every coordinate and physical dimension from this
`Form`. A drawing may join presentation resources such as component SVG bytes, but those supply no
shape. **What may legitimately differ is the appearance, not the shape.** Two shapes out of one
composition is a defect.

That `Form` carries no appearance is machine-enforced: the `Form` of every bundled example is serialised to JSON and checked to contain no colour spelling, no `UP`/`DN`, and no drafting word (`stroke`, `fill`, `font`, `text`, `label`, `dasharray`). **Words beyond ASCII pass only where they ride on identity written in the source** — `name`, paths, types, level names. A space named in Japanese appears in Japanese in the `Form`, because that is the identity of the subject and not its appearance. Non-ASCII on any other key fails the test.

## The frame is not in the Form either

[`origin`](../muro/origin.md) and [`azimuth`](../muro/azimuth.md) say where the model sits on the earth and which way it faces. **Neither appears here, and no coordinate in a `Form` is a geographic coordinate.** Coordinates and lengths use millimetres in the model's own frame. Areas such as `projectedAreaM2` and `surfaceAreaM2` use square metres.

That is the shape of the promise, not an omission. `Form` is the shape; the frame is what the shape's numbers mean, and placing the one inside the other would invite a reader to treat `Form` coordinates as coordinates on a map. Anything doing that placement reads the frame from the [canonical JSON](../json/schema.md) and applies it itself — and it needs the meridian convergence to do it, which is written out on the [`origin`](../muro/origin.md) page.

**A bundled example given a frame keeps its `Form` byte for byte.** `test/fingerprints.test.ts` holds that: `examples/tower` gained an `origin` and an `azimuth`, its canonical hash moved, and its `Form` hash did not.

## What is inside Form

```text
interface Form {
  input: FormInput;           // cut height and, with declared roofs, the roof sketch setting
  levels: FormLevel[];        // levels and storey pitch
  spaces: FormSpace[];        // derived pieces, area, volume, indoor / semi-outdoor / covered
  boundaries: FormBoundary[]; // centre segment, and if there is matter, its panels
  openings: FormOpening[];    // centre, width, z range, leaf thickness, operation and panel count
  components?: FormComponent[]; // fixed footprints placed by named areas; absent when empty
  segs: FormSeg[];            // where the uncounted segments sit
  roofs?: FormRoof[];         // authored roof extents, modelled planes and assumptions
  slabs: Slab[];              // floors, ceilings, inferred horizontal roofs
  beams?: FormMember[];        // positioned horizontal beams
  foundations?: FormFoundation[]; // pads, strips and mats
  columns: FormColumn[];      // columns standing on grid intersections
  runs: FormRun[];            // vertical circulation: step division and solids
  site: FormSite[];           // the given site polygon and its area
  plans: FormPlan[];          // per level: a classified set of 2D entities
}
```

Each entry of `levels` carries `pitch` when the storey height can be determined. Walls and columns use the difference to the next level. On the top storey, building mode uses the highest known ceiling height plus the inferred roof thickness; spatial mode uses that height alone. A declared roof has its own elevations.

```text
levels: [ { name: "L1", z: 0, h: 2400, slab: 150, pitch: 2600 } ]
```

(`examples/two-rooms.muro`. There is no level above, so `2400 + 200`.)

## Identity of the subject

Every element of `Form` carries its subject's identity. Boundaries, openings, `seg`s and columns carry a `ref`: a boundary is `<a>|<b>@<i>`, an opening is `<boundary ref>/<index>`, a `seg` is `<boundary ref>~<index>`, a column is `<level>/<X grid>/<Y grid>`. **A run carries no `ref`** — it carries the path of the space that declared it, in `path`. (A [plan](plan.md) entity with `of:"run"` does put that path in its `ref`.)

In muro 2.0.0 `FormOpening.asset` is the referenced door or window type,
when present. Group placements by this field. Use `ref` to join a placement
to its detail instance and drawing replacements. An opening written
without a type has no `asset` field.

```text
"/L1/a|/L1/b@0"        a boundary
"/L1/b|/out@2/0"       opening 0 of that boundary
"L1/X2/Y3"             a column
```

**The index `@i` is an index into canonical boundary order, not declaration order.** Declaration order is information the canonical form discards, so indexing by it would produce different spellings from the same canonical form. `canonicalBoundaryOrder(model)` is public precisely so consumers never index `model.boundaries[i]`.

## Constructors of matter

`Form` holds centre lines, thicknesses and z. Raising matter from those is itself part of the derivation, so there is exactly one implementation. If each consumer rewrote it, the parts would be shared but **the rules of assembly would not**, and the door to "two shapes from one `Form`" would open again.

| Constructor | What it raises |
|---|---|
| `thicken(x1, y1, x2, y2, t)` | a centre line into a thick quadrilateral — one formula, diagonal segments included |
| `bandLine(seg, cx, cy, w)` | the interval a band (opening or `seg`) occupies along a segment |
| `band(seg, cx, cy, w, t)` | that interval as a thick quadrilateral — `bandLine` run through `thicken` |
| `columnRect(c)` | the section of a column |
| `runPrism(s)` | a vertical-circulation solid as a prism (base outline plus per-vertex top/bottom z) |

**These constructors are exported from `@kensnzk/koyu/form`**, alongside `derive` and the `Form` types. So are `sectionForm` and `elevationForm`, which [cut a vertical plane through what `derive` returned](section.md) — they read a `Form`, call these same constructors, and assemble no matter of their own, so the one entry point to shape stays one. That is the whole point of them: a consumer that cannot import a constructor has to write it again, and then the rule of assembly is no longer shared even though the parts are.

**The vertices of the quadrilateral run start+n → end+n → end−n → start−n**, so joining the midpoints of the two opposing sides gives the centre line back.

The body of a wall is not one of these constructors' results, because [a junction has already been settled in it](bodies.md): where two walls meet, one runs through and the other stops at its face, so the body runs past the end of its centre line or stops short of it. `FormPanel.footprint` and the plan entity of an interval carry **both that body and the centre line** — the axis cannot be read off the body, and whether to draw something as thick or as a single line (a rail or a fence that does not enclose) is a judgement about appearance.

## Area and member quantities

`areaSchedule(form)` from `@kensnzk/koyu/form` reads an already derived Form. The CLI exposes it as `koyu stats building.muro --geometry`. Each level reports the sum of Core's per-space areas in square metres, separated into indoor, semi-outdoor and outdoor allocations. Voids contribute no floor area. In a spatial model these are allocations from the source and its stated boundaries.

Explicit roofs report their horizontal area, the area covered by modeled faces in projection, and surface area when available, alongside the assumptions used for the faces. Remaining implicit flat roof slabs are listed by space and level. For shaped storeys the projected top faces of their slab strips are summed per room. Structural members report their own footprint and gross geometric volume in cubic metres. For a column fitted to a roof, the volume integrates the height between the base and the roof underside over each piece of its footprint. All pieces with the same column reference contribute to one row. Intersections between members can occupy the same physical volume. These quantities do not change the allocated floor areas. Use a jurisdiction's counting rules separately for regulatory areas.

## Neighbouring pages

- [Regions](regions.md) — from allocation to region, and re-cutting by a drawn line
- [Boundary segments](boundaries.md) — where a wall stands
- [Matter](bodies.md) — walls, openings, columns, floors, ceilings, roofs
- [Area-hosted components](components.md) — physical footprints without SVG artwork
- [Vertical runs](vertical-runs.md) — the arithmetic of step division and slope
- [Constants and tolerances](constants.md) — the values used by Form derivation
- [The plan](plan.md) — a classified set of 2D entities
- [The section](section.md) — the same, for a vertical plane
- [The marks of a plan](marks.md) — what a drawing is made of, once
- [The scene](scene.md) — the same in three dimensions, as data
- [Scope](../scope.md) — what a green `check` means
- [Stability](../stability.md) — `Form` freezes; the SVG does not

## Projected area checks

Translation of the grid preserves the projected area of a surface and its
section heights at the corresponding cut. Room height regions and the cells
of an unfolded roof surface must have a finite total area within 1 mm² of
their parent projection. Folded surfaces can overlap in projection.
