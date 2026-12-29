---
title: What happens when you write nothing
mode: reference
---

# What happens when you write nothing

In building mode, omission can supply a value (a `wall` boundary), suppress geometry (no level `slab:`, SUF03) or produce an error (missing effective height, SUF01). [Spatial mode](mode.md) allows missing heights and slabs and leaves undeclared contacts unresolved.

A [roof sketch](roof.md#early-design) reports its assumptions. An outline alone can suffice for a plan. See [attributes](attributes.md), [positions](positions.md) and [orientation](orientation.md) for the written forms.

## The smallest file

```muro-warn
muro 2.1.0
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
```

The four wall segments belong to one derived exterior boundary.

```text
⚠ …/smallest.muro:line 5: A default wall was derived where /L1/a faces the outside: S 3600mm / E 4000mm / N 3600mm / W 4000mm (15200mm over 4 runs) — write a boundary to say which outside it faces
✔ Consistent — 1 space / 1 boundary (1 warning)
  Structural consistency only — architectural validity is what koyu validate says, separately
```

The boundary is absent from canonical JSON. Identify its outside space to resolve BND08.

```muro
muro 2.1.0
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /out
```

## Foundation declarations

| Written nothing | What happens |
|---|---|
| the version line | omitted, the file is read as `1.1` — frozen, not the newest. Write `muro 2.1.0` to opt into current semantics → [the version line](version.md) |
| `unit mm` | Millimetres. No other unit is accepted |
| `name` | the building has no name |
| `grid X` / `grid Y` | **no grid reference can be written at all.** Any line with a region stops with `Undefined grid line name` |
| `level` | a space with a region has no determinable level — `SUF02` (error) |
| `h:` on a level | the space can supply its own [effective height](space.md#interpreted). See [SUF01](../diagnostics/suf.md#suf01) for when building mode requires one |
| `slab:` on a level | no floor on that storey. Building mode warns with `SUF03` if the level has a space with a region that is neither a void nor exterior |
| `underground:` on a level | treated as above ground. It is never inferred from a negative z |
| `pitch:` on a level | required on a range declaration (`L4..L10`); it cannot be written on a single level |

## space

| Written nothing | What happens |
|---|---|
| a region | the space has no region. It appears in no area, carries no column and no floor — which is exactly right for an unbounded exterior (`outside:1`) or an aggregation-only space |
| `level:` | the first path segment, if it names a level. If it does not match, a space with a region triggers `SUF02` |
| `h:` | the level's `h:` unless the space supplies a ceiling underside, profile or detail |
| `daylight:` | **out of scope for the daylight question.** It is never inferred from the type — neither `room` nor `ldk` puts a space in scope |
| `ceiling:` | an [eligible room](level.md#surfaces-derived-from-a-level) gets a ceiling when its effective height is known. `ceiling:0` suppresses it |
| a namespaced key (`lease.category:`, `fire.compartment:`, …) | the value of the deepest zone ancestor carrying that key. With none there either, the space is in no grouping for it — [`stats --by`](../cli/stats.md) totals it under `(unspecified)` rather than dropping it |
| `road:` | not a road. It contributes no width to frontage |
| `uid:` | the path is the identity. Rename it and the correspondence is cut |
| `stair:` `ramp:` `escalator:` `lift:` | not a vertical circulation. Just a space |
| `floor:` `spec:` | there is simply no value to carry |

## boundary

In building mode a shared edge on one level defaults to a wall. [Spatial mode](mode.md#unwritten-boundaries) keeps unwritten contacts unresolved. The table describes building mode.

| Written nothing | What happens |
|---|---|
| a `boundary` for a touching pair on one level | **a `wall` boundary is derived.** It carries no door, so it cannot be passed. It does not appear in the machine format |
| a vertical boundary between stacked spaces | no direct passage. Only `type:stair` permits it. See [vertical relations and floor openings](stack.md#the-type-says-topology-and-nothing-else) |
| a `boundary` to the outside | **a `wall` boundary is derived** on every run of the perimeter that no declared boundary reaches. Its counterpart is the outside itself, spelled `outside`, and it does not appear in the machine format. That a run was left unnamed is [BND08](../diagnostics/bnd.md#bnd08), a warning |
| `type:` | `wall` |
| `t:` | 100 mm for drawing and for solids. An `air:1` boundary defaults to 60 mm, capped at 80 mm |
| `air:` | treated as a thing that blocks |
| `edge:` | **all** of that boundary's segments. To place an opening or a `seg`, the face must resolve to one, or `OPN05` / `SEG05` |
| `h:` (on `air:1`) | a top at 1100 mm |
| `spec:` `fire:` `sound:` | there is simply no value to carry |

**Between two spaces, one declaration on the pair suppresses the derived wall.** That holds even if the declaration named a single face with `edge:` — the remaining faces get no derived wall either.

**Against the outside it works by run instead.** The outside is not a pair — it is whatever the rest of the perimeter faces — so there is no pair to suppress. Each declared boundary takes the runs it reaches, and the default takes what is left. Write `edge:S` alone and walls still stand on N, E and W.

## door / window

| Written nothing | What happens |
|---|---|
| `w:` | A placement needs a width from the declaration, its type or a [bound detail](detail.md#opening-projections). |
| `at:` | without an end gap, the centre ratio defaults to `0.5`. A specified [end gap](door.md#at--where-along-the-segment) must fit |
| `hinge:` | the [start jamb](door.md#hinge--which-jamb-it-hangs-on) of the segment (lower X, or lower Y for a vertical segment) |
| `swing:` | opens toward `a` if a has a region, otherwise toward `b` |
| `style:` on a door | `hinged` |
| `style:` on a window | no operation mark — the two unfilled wall-face lines remain a general window |
| `h:` on a door | it rises from the floor to a head height of 2000 mm |
| `h:` on anything else | For an unbound window with no supplied height, geometry uses 1200 mm with a default head at 2000 mm. [Daylight omits this window](window.md#write-both-w-and-h) |
| `name:` | it has no name. **Composition can no longer point at it** — there is nothing for `= window W1` to find |
| a door on a wall | The wall blocks passage. Its lack of a door alone raises no consistency error. |

A [detail](detail.md) supplies opening dimensions and vertical extents directly. For other openings a sill height follows without writing `sill:` — it falls out of aligning the heads. From muro 2.0, `sill:` sets the bottom of an ordinary [door](door.md) or [window](window.md).

## column

| Written nothing | What happens |
|---|---|
| `d:` | the same as the size (a square column) |
| `x:` / `y:` | all grid lines on that axis, subject to [array eligibility](column.md#what-counts-as-a-floor-for-an-array) |
| `name:` | `drop column` can no longer point at it |

An [explicit centre](column.md#explicit-continuous-centre) takes priority over an array at its base crossing. At equal priority, the first declaration wins at a coincident centre.

## Vertical circulation

See [run attributes and defaults](vertical-circulation.md#the-attributes) for direction, turn, boarding floor, riser limit, target going, landing and escalator width. A written `landing:` constrains the remaining tread depth. [Named flights](vertical-circulation.md#named-flights-and-landings) can specify riser counts.

Without `slope:` the [ramp rule](../validate/runs.md#ramp-declared-slope) has no declared limit to compare. The [escalator rule](../validate/runs.md#escalator-usual-slope) uses its own range.

## zone / polygon / band

| Written nothing | What happens |
|---|---|
| `site:` on a zone | it is not a site aggregation and `koyu site` ignores it |
| `area:` on a zone | there is no surveyed figure to reconcile the derived area against |
| `polygon` | the site area is derived from the union of the spaces on the site and the indoor footprint. No site boundary line is drawn |
| `w:rest` in a band | **the band is closed.** The member widths must sum to the extent of the band, or the file stops — the same arithmetic as "part dimensions add up to the overall dimension" on a drawing |

## roof

A declared roof can carry just an outline. Its missing heights leave the projection available in plan. For a typed roof, the [sketch rules](roof.md#early-design) govern the exposed footprint, working slope, direction and eave datum when the author omits them. Roof sketches are enabled by default in building mode. Spatial mode requires an explicit opt-in. Omitting `t:` leaves a top surface with zero vertical thickness.

## Constants of derivation

See the [derivation constants](../form/constants.md) for wall and rail dimensions, opening heights, ceiling and roof thicknesses, the plan cut and run geometry. An inferred roof slab uses `ROOF_T` when the next level lacks `slab:` or there is no next level. In building mode the same value contributes to the top storey pitch.

## Default walls and access {#green-does-not-mean-it-stands-up-as-a-building}

These two storeys have no exterior door.

```muro
muro 2.1.0
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
level L2 2900 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L2/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /out t:150
boundary /L2/a /out t:150
```

```text
✔ Consistent — 3 spaces / 2 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

The schematic profile reports the unreachable spaces. The location prefixes below omit absolute paths.

```text
✖ [koyu.schematic.access.unreachable] …/sealed.muro:line 6: Cannot reach the exterior: /L1/a (no passable boundary leads out — write a door)
✖ [koyu.schematic.access.unreachable] …/sealed.muro:line 7: Cannot reach the exterior: /L2/a (no passable boundary leads out — write a door)
Validation — 2 violations / 0 cautions
```

See [the access rules](../validate/access.md).
