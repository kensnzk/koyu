---
title: Form — derive(model)
mode: reference
---

# Form — derive(model)

In a [spatial model](../muro/mode.md), heights and slabs are optional and undeclared contacts remain unresolved.

Muro records the spaces, relations and dimensions of a building. A roof can also carry a traced outline or surveyed panels. `derive` resolves those declarations into model coordinates for drawings, solids and quantities.

```ts
import { derive } from "@kensnzk/koyu/form";

const form = derive(model);           // cut height defaults to 1200mm
const low  = derive(model, { cut: 900 });
```

See [`derive` and related functions](../api/functions.md#form) for arguments, [Form fields](#what-is-inside-form) for records and [quantities](#area-and-member-quantities) for units.

Each call shares boundary and space lookups across levels. These lookups are local to the call and do not appear in the returned Form.

## Local details in Form

When a source declares [local details](../muro/detail.md), `Form.details` lists definitions that can be drawn without a host in name order. `Form.detailInstances` lists the details at placed openings in opening order, including their opening and boundary references, room, scope, wall thickness, optional insertion direction and resolved geometry. Both lists carry local points, paths, arc parameters, annotations and shared dimensions. A bound `FormOpening` or `FormSpace` carries its `detail` name. Only the selected dimensions affect the body list. An [opening elevation](../muro/detail.md#opening-elevations) adds local shapes with `view: "elevation"` and stores the left opening station in `elevationOrigin`.

## Shaped storeys in Form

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
The [scene](#scene) calls the lower ring `ring`. A [section](section.md)
reads the same solids. Use `Form.plans` for plan classification and
`areaSchedule` for areas. Summing bodies would count the same room
and its enclosing materials together.

`Form.joints` resolves local attachments with their host references,
station, tangent, inward direction, scope, resolved values and sources.
Only bindings affect the host geometry. A replaced stroke or part
belongs to the applicable plan or cut. It adds no independent solid.
For an opening see `Form.detailInstances` and its placement reference.

## Geometry guarantees {#geometry-guarantees}

### Canonical ordering {#canonical-order}

```text
toCanonical(a) === toCanonical(b)  ⟹  derive(a, options) ≡ derive(b, options)
```

With identical options, equal [canonical JSON](../json/index.md) requires equal geometry. Reversing line endpoints or reordering boundaries, spaces or `+` terms must preserve shape whenever canonical bytes agree. Tests establish this equality before comparing shapes, including variants with reversed boundary endpoints.

```text
space /L1/a room X1..X2 Y1..Y2 acme.sensor:21
space /L1/a room X1..X2 Y1..Y2 acme.sensor:99
```

These two lines differ in a [carried attribute](../muro/attributes.md) (`carry`). Different canonical bytes can therefore give the same geometry.

`spaces` follow path order. Base slabs follow level elevation, then space path within each level. Boundaries and the indices of `openings` and `segs` follow canonical content order. Convex pieces follow the canonical order of their written regions. [Cuts](regions.md) use canonical boundary order and ignore drawn line direction.

### Derived outlines {#outlines}

The written allocation determines the initial convex pieces. Chords select the neighbours and the portions of the boundary that carry a curve. The [resolved region](regions.md) supplies the perimeter and area at the storey datum.

`FormSpace.outline` contains the derived pieces. On a fitted storey, a room’s `box` bounds the original allocation. Use the [resolved bodies](#reading-solid-geometry) for the finished shape.

### Declared and missing dimensions {#dimensions}

With a [roof declaration](../muro/roof.md), `input.roofSketches` records whether working assumptions were enabled; each declared roof lists the assumptions actually used. Building mode enables them by default. Spatial mode uses the supplied geometry unless the caller enables roof sketches. An outline alone contributes a plan projection.

A space with no effective height has no ceiling, and a level with no `slab:` supplies no floor slabs. An [inferred roof slab](../muro/level.md#thickness-of-an-inferred-roof-slab) follows its own level-based rule. [SUF](../diagnostics/suf.md) distinguishes missing indoor ceiling heights from missing floor thicknesses.

The [derivation constants](constants.md) fix such dimensions as the default 100 mm wall thickness, 2,000 mm opening head and 180 mm maximum riser.

### Outline orientation {#winding}

Every outline `Form` returns is counter-clockwise (positive signed area), and reading the [edge orientations](boundaries.md) N/E/S/W assumes it.

## Presentation and coordinates {#presentation}

`Form` preserves source identifiers, including non-ASCII names, paths, types and level names. It contains no colour, line style, label layout or drawing symbols. Renderers can join resources such as component SVG artwork without altering model geometry. See [plan marks](marks.md) and [scenes](#scene).

`Form` uses model millimetres and square metres (`projectedAreaM2` and `surfaceAreaM2`). It excludes [`origin` and `azimuth`](../muro/origin.md). For mapping, read the frame from [canonical JSON](../json/schema.md) and [account for meridian convergence](../muro/origin.md#convergence). Adding the survey frame to `examples/tower` changes canonical bytes while preserving `Form`.

## What is inside Form

```text
interface Form {
  mode?: "spatial";
  unresolved?: UnresolvedBoundary[];  // undeclared contacts in spatial mode
  storeys?: Storeys;                 // fitted rooms, walls and solids
  profile?: ProfileGeometry;
  joints?: JointInstance[];
  details?: FormDetail[];
  detailInstances?: DetailInstance[];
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
  columns: FormColumn[];      // grid arrays and explicit centres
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

Every element of `Form` carries its subject's identity. Boundaries, openings, `seg`s and columns carry a `ref`: a boundary is `<a>|<b>@<i>`, an opening is `<boundary ref>/<index>`, a `seg` is `<boundary ref>~<index>`, a column uses `<level>/<grid>`, for example `L1/X2/Y3` at an unshifted grid crossing. **A run carries no `ref`** — it carries the path of the space that declared it, in `path`. (A [plan](plan.md) entity with `of:"run"` does put that path in its `ref`.)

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

## Geometry constructors {#constructors}

`@kensnzk/koyu/form` exports these constructors alongside `derive`, the `Form` types and the [vertical cuts](section.md) `sectionForm` and `elevationForm`. The cuts consume the same geometry.

| Constructor | What it raises |
|---|---|
| `thicken(x1, y1, x2, y2, t)` | a centre line into a thick quadrilateral — one formula, diagonal segments included |
| `bandLine(seg, cx, cy, w)` | the interval a band (opening or `seg`) occupies along a segment |
| `band(seg, cx, cy, w, t)` | that interval as a thick quadrilateral — `bandLine` run through `thicken` |
| `columnRect(c)` | the section of a column |
| `runPrism(s)` | a vertical-circulation solid as a prism (base outline plus per-vertex top/bottom z) |

Quadrilateral vertices follow start+n → end+n → end−n → start−n. Join the midpoints of the end edges to recover the centre line.

At a [junction](bodies.md) one wall runs through and the other stops at its face. The footprint can extend beyond the centre line or end short of it. `FormPanel.footprint` and the plan interval entity preserve the body separately from its axis. A renderer can draw a rail or fence as a single line.

## Area and member quantities

`areaSchedule(form)` from `@kensnzk/koyu/form` reads an already derived Form. The CLI exposes it as `koyu stats building.muro --geometry`. Each level reports the sum of Core's per-space areas in square metres, separated into indoor, semi-outdoor and outdoor allocations. Voids contribute no floor area. In a spatial model these are allocations from the source and its stated boundaries.

Explicit roofs report their horizontal area, the area covered by modeled faces in projection, and surface area when available, alongside the assumptions used for the faces. Remaining implicit flat roof slabs are listed by space and level. For shaped storeys the projected top faces of their slab strips are summed per room. Structural members report their own footprint and gross geometric volume in cubic metres. For a column fitted to a roof, the volume integrates the height between the base and the roof underside over each piece of its footprint. All pieces with the same column reference contribute to one row. Intersections between members can occupy the same physical volume. These quantities do not change the allocated floor areas. Use a jurisdiction's counting rules separately for regulatory areas.

## Projected area checks

Translation of the grid preserves the projected area of a surface and its
section heights at the corresponding cut. Room height regions and the cells
of an unfolded roof surface must have a finite total area within 1 mm² of
their parent projection. Folded surfaces can overlap in projection.

**Related** · [Area-hosted components](plan.md#components) · [Vertical runs](vertical-runs.md) · [Scope](../scope.md) · [Stability](../stability.md)

## sceneOf — 3D scene data {#scene}

`sceneOf(form)` returns data for a viewer. It takes no options and requires no rendering library.

```ts
import { sceneOf } from "@kensnzk/koyu/draw";

const scene = sceneOf(derive(model));
for (const node of scene.nodes) {
  // node.role decides the treatment; node.solid / .line / .mark is the geometry
}
```

The viewer chooses meshes, materials, lighting and selection. Filter `scene.nodes` or transform a group to select levels, hide openings, size a ground plate or separate storeys.

```ts
group.position.y = level.z * (spread - 1);        // exploding storeys
scene.nodes.filter((n) => n.level === shown);     // one storey
```

### Scene node roles {#scene-roles}

| role | what it is |
|---|---|
| `volume` | the air a space encloses, floor to ceiling |
| `plate` | a lower face of a volume cell or a site face with equal bottom and top elevations at each vertex |
| `body` | matter — a wall body, a column, a slab, an authored roof face, a beam, a foundation, a tread, a ramp, a leaf |
| `edge` | a line, not a body — a boundary's centreline, the site edge |
| `mark` | a seat for a symbol or a word |

A plate has zero thickness. In a shaped room each volume cell contributes
a plate at its lower surface, including intermediate splits at wall
stations. Void plates identify the footprint of the void. For physical
floors select bodies with `of: "slab"` and kind `floor` or `platform`.

### Solid rings and horizontal faces {#scene-rings}

Every solid carries `ring`, `bottom` and `top`, one z per vertex. Use `cap` when present for the upper XY ring and `ring` otherwise. `level` is true when both faces are horizontal and each upper vertex shares its XY coordinates with the corresponding lower vertex. A viewer can extrude this ring vertically. Inclined walls, sloping roof faces and ramps require the two rings and their per-vertex elevations.

Roof faces carry absolute surface elevations. Their underside follows their modelled vertical thickness, and a zero thickness gives coincident top and bottom vertices. An outline with no heights contributes only to the plan.

For wall geometry use `solid.ring`, which includes [junctions](bodies.md). The separate `centre` axis cannot be recovered by shrinking the footprint.

`scene.ground` is the lowest level at or above z = 0, which can differ from `levels[0]` in a building with a basement.

### Scene attributes and references {#scene-references}

Viewers interpret `facts.style`, `facts.name` and `facts.grid`, for example to infer glass transparency from a specification. [Mark](marks.md) references `written` and `pair` have the same meaning here. `written.boundary` indexes canonical boundary order, not `model.boundaries`.
