---
title: Matter — walls, openings, columns, slabs
mode: reference
---

# Matter — walls, openings, columns, slabs

A [boundary segment](boundaries.md) is a centre line. Its thickness and height define a wall, and openings split that wall. Levels and space extents supply floors, ceilings and inferred horizontal roofs. A [declared roof](../muro/roof.md) can describe an independent canopy, folded roof planes or a traced extent. [Columns](../muro/column.md) can use grid intersections or a continuous grid-relative centre.

## Storey pitch — how far walls and columns rise

The level a boundary stands on is that of "a if a has a region, otherwise b". The bottom of the wall is that level's FL.

**Storey pitch** is decided like this.

```text
there is a level above : pitch = z of the level above − z of this level
there is none          : pitch = the tallest ceiling height on this storey + ROOF_T (200mm)
```

The top storey pitch aligns with the top of an inferred horizontal roof. A declared sloping roof supplies its own elevations. The wall and column height calculation still follows storey datums.

**If no ceiling height can be determined, neither can the pitch, and no wall and no column stands on that level.** [SUF01](../diagnostics/suf.md) already says so as an error.

`levelPitch(model, level)` answers this on its own.

## Wall thickness and z range

| | Thickness | Top |
|---|---|---|
| Wall (`type:wall`) | `t:` if written, otherwise `WALL_T` (100mm) | FL + pitch |
| Non-enclosing boundary (`air:1`) | `t:` if written, capped at `RAIL_T_MAX` (80mm); otherwise `RAIL_T` (60mm) | FL + the boundary's `h:`, otherwise `RAIL_H` (1100mm) |

Thickness is distributed **half to each side of the centre line**. The same holds for a diagonal segment: the quadrilateral is the centre line offset by ±t/2 along the unit normal (`thicken`).

An `type:open` boundary has a segment but **no matter** — `FormBoundary.material` is absent.

## Placing a band — openings and segs

An opening and a `seg` are both "an interval on a boundary segment", and both are placed by the same rule. **The order matters.**

1. Take the boundary's segments (the boundary's own `edge:` is already applied). If the band carries `edge:`, narrow further
2. No segment at all: it cannot be placed ([OPN04](../diagnostics/opn.md) / [SEG04](../diagnostics/seg.md))
3. Two or more segments: a face must be chosen (OPN05 / SEG05)
4. Band wider than the segment: it cannot be placed (OPN06 / SEG06). Equal is fine
5. Clamp the centre ratio (default 0.5) to keep the interval inside the segment. An end gap fixes the nearer edge in mm and must leave room for the full width (OPN08 / SEG08).

Through muro 1.8, a grid position must cross the segment on the correct axis (OPN07 / SEG07). In 1.8 a grid position can select one of several segments if only one can hold the full interval.

The centre is taken parametrically from the start of the segment to its end — one formula for axis-parallel and diagonal alike. **So if the direction of the segment changed, the same `at:` would point somewhere else.** Segments — derived and drawn alike — **always run in ascending coordinate order**, so the result depends on neither the a/b order nor the order the line's endpoints were written in.

## The z range of an opening

For a [bound detail](../muro/detail.md), `z0` is FL plus the bottom ordinate and `z1` is FL plus the top ordinate. The wall cut uses the same elevations.

**By default the head of an opening aligns with the lintel.** A door rises from the floor to the head; anything else drops from the head by its own height.

```text
door    : z0 = FL                                     ; z1 = FL + (h ?? OPENING_HEAD)
opening : z0 = FL + OPENING_HEAD − (h ?? OPENING_H)   ; z1 = FL + OPENING_HEAD
```

`OPENING_HEAD` is 2000mm, `OPENING_H` is 1200mm.

The default sill height follows from head alignment. In muro 2.0.0 an explicit [window sill](../muro/window.md) sets the bottom. `window w:2600 h:1100` on a level at FL 0 lands at z 900 to 2000.

```text
{ kind: "window", w: 2600, z0: 900, z1: 2000, t: 150 }
```

The leaf thickness `t` **equals the wall thickness**.

## A wall is a list of intervals split by openings

Openings on a segment are ordered by distance from its start. Between openings a full-height interval remains; at an opening a sill wall (floor up to the bottom of the opening) and a head wall (top of the opening up to the head of the wall) remain. Intervals whose length or height is at or below `SPAN_EPS` are not produced.

The partition in `examples/two-rooms.muro` (`t:120`, `door w:780 h:2000`, pitch 2600) really splits like this.

```text
panels:
  (3600,0)    → (3600,1860)   z 0 … 2600     full height
  (3600,1860) → (3600,2640)   z 2000 … 2600  head wall
  (3600,2640) → (3600,4500)   z 0 … 2600     full height
```

A door rises from the floor, so no sill wall appears. A window would produce both.

**With this rule, "paint the black band of the wall in the paper colour so it reads as a hole" simply does not exist as an operation.** In plan and in solid alike, the wall is a list of intervals that already has the hole in it.

Each interval carries **`footprint`** — its body, with the junctions at both of its ends already settled. That is what the next section is about, and it is the reason the interval carries a body at all rather than leaving the reader to thicken the centre line: at a junction, the body is no longer the centre line thickened.

## Where two walls meet

A centre line thickened about itself stops at its own end, so two walls meeting at a right angle leave the square of t/2 by t/2 outside the point they share belonging to neither of them. **The junction is derived, so nothing downstream has a corner to repair.**

**Nothing is merged.** A wall stays one body per interval, with its own identity, its own thickness and its own z range. What the junction decides is which of the walls meeting at a point runs through it, and where the others stop.

> **The winner runs through, and every wall that ends at the node is cut back to the winner's face.**

The election is a total order, so one model always gives one shape ([promise 1](index.md)).

1. A wall that does not end at the node beats one that does — it is already running through
2. The **thicker** wall wins
3. The centre line that comes first in ascending coordinate order wins

Nothing in it reads declaration order, and nothing reads which boundary a segment came from — the same three rules answer a corner, a T and a cross.

The winner runs on past the node just far enough that its face carries the whole cut edge of every wall stopping against it: half the loser's thickness at a right angle, further where the loser leans back over it. Two walls running **along** each other are not a junction — they simply butt, and neither moves. A cut that would leave nothing at all does not happen: a wall swallowed whole by the one it runs into keeps the body it had.

In muro 2.0.0 the walls present at each height determine the join.
A 1100 mm rail can extend or trim a taller return up to its own top.
Above that height the return ends at the node or meets the remaining
walls. A change of footprint divides the affected panel vertically.
At an internal division the upper interval owns the plan cut. At the
rail top the rail is below the cut.

- Through muro 1.9 a winning wall extends for its whole height. If it wins against a taller wall, a panel that extends above the winner keeps its footprint at that end, which can cause an overlap.
- **A losing end is cut against the winner and against nothing else.** Two ends leaning to the same side of the winner are each cut to that one face, so their bodies overlap between the face and the point where their centre lines part. It takes a wall neither parallel nor perpendicular to the winner to reach that state: with axis-parallel walls a node has at most one end per side.

The four walls of a rectangular room therefore tile the ring they stand in exactly — no corner hole, and no corner counted twice.

```text
room 4000 × 3000, t 100, walls in ascending coordinate order

  west   runs through both of its corners : body x −50 … 50,   y −50 … 3050
  south  stops against the west wall      : body x  50 … 4050, y −50 … 50
  north  stops against the west wall      : body x  50 … 4050, y 2950 … 3050
  east   stops against both               : body x 3950 … 4050, y 50 … 2950
```

**The centre line is untouched by any of this.** `FormPanel`'s `x1,y1,x2,y2` still runs from one end of the interval to the other, and `FormBoundary.segment` is still the whole segment: the junction moves matter, not relations. So at a junction the centre line is **not** the axis of the body and cannot be recovered from it, which is why both are carried.

### Junctions on fitted storeys

Fitted walls use the same level nodes, through walls and tie breakers.
A change in the set of adjacent wall heights starts a new interval.
A low return or rail can only cut a taller wall within that interval.
The endpoint tangent locates each offset face of a path. Two walls at
a curved corner meet along the line between the two face intersections.
At a T with a curved or moving leg, two straight continuous sides take
precedence. A moving third leg stops against the continuous face
of equal-width collinear walls. Both walls retain the same split station
at every height. Otherwise the leg most nearly normal to both returns spans
them. The meeting point follows the faces as they move in height.

If a curved wall spans the junction, the returning walls meet its
tangent faces. When the next sample lies at a jamb, the wall body
gets a separate cross section at the end of contact. Both wall faces
must clear this section before the interior jamb. The jamb and frame
retain their positions on the curve.

The first intact cross section bounds any redistribution of short end
samples. Jamb stations, centre lines, thicknesses and references retain
their written positions and identities. Where both sides of a trimmed
wall end at the jamb, the intervening strip has zero length. It is
omitted only over that height interval. A join that passes an interior
jamb or reverses a wall cannot be fitted. A terminal opening may reach
the exact end of a path. The wall below the sill or above the head
continues to meet its neighbour.

The plan intersects these bodies at the cut. The section and scene use
their lower and upper rings, including the intersection with each
fitted roof face.

## Where a door opens, and its trace

The side it opens into is `swing:a/b`, or, unwritten, "a if a has a region, otherwise b".

The direction is decided by the component pointing at the centre of the bounding box of **the derived piece** nearest the opening, on the side it opens into. It reads shape, not allocation — in a space cut by a drawn line, the centre of the nearest allocation can land on the wrong side of the line.

The hinge coordinate is the jamb selected by [the opening's hinge and swing side](../muro/door.md#hinge--which-jamb-it-hangs-on). The same resolved point locates the leaf and its symbol.

The trace is a quarter circle centred on the hinge with **radius equal to the opening width**, sweeping from the leaf tip (the opening width from the hinge, into the swing side) to the far jamb (the opening width from the hinge, along the segment). The sweep direction is the sign of the cross product of those two points about the hinge.

```text
swing: { into: "/L1/b", hinge: {...}, leaf: {...}, jamb: {...}, ccw: false }
```

An opening with a sliding, automatic, entrance, sliding-gate, projecting or curtain-wall style has **no swing
trace**. `FormOpening.sliding` is set to tell plan consumers not to read the directional fact as a
quarter-circle arc. Hinged door and window styles carry the trace.

`FormOpening.panels` carries the equal panel count written for a curtain wall. It is absent when
`panels:` is omitted; plan marks read the absence as one panel and invent no interior division.

## Columns

An array column stands where a grid intersection meets an eligible floor. An explicit column uses the declared grid-relative centre on every storey of its run.

The population of floors is: on that level, neither `exterior` nor `void`, has a region, and **is not a semi-outdoor space that holds up nothing but sky**. The last clause excludes roof gardens and terraces — semi-outdoor with no floor above — because a column there has nothing to hold up.

If the declaration names grids, only those are considered; otherwise all of them. The scan runs X outer, Y inner. If the intersection lies inside one of the floors' pieces (points on an edge count as inside, within `POINT_EPS`), a column stands there.

Explicit placements supersede array candidates at the named base crossing and at coincident centres. Distinct explicit centres may share a base crossing. Within the same priority the first declaration takes a coincident centre.

A column's z range runs from that level's FL to FL + pitch.

## Floors, ceilings and inferred roofs

The scan goes level by level in ascending z, spaces in **path collation order** within a level, and floor → ceiling → roof within a space. Declaration order is information the canonical form discards, so it is never read ([promise 1 of shape](index.md)). Every outline is a derived piece.

| Slab | Condition | z range |
|---|---|---|
| **Floor** | not `void`, not `exterior`, and the level has `slab` | FL − slab … FL |
| **Exterior floor** | a bounded exterior has an explicit [floor area](../muro/area.md) and a level slab | floor-z − slab … floor-z, only inside that area |
| **Ceiling** | not `ceiling:0`, not `void` / `exterior` / semi-outdoor / vertical circulation, and a ceiling height is determined | FL + h − `CEILING_T` … FL + h |
| **Roof** | not `exterior`, not semi-outdoor. **Only over the part with no space above** | apex − thickness … apex |

On ordinary storeys a space with local elevations or room profiles has
`heightRegions`. The plan exposes these cells in `heights`. Each
`floor` and `ceiling` is an elevation or an array in `poly` vertex order.
An outdoor cell omits `ceiling`. A ceiling profile also supplies
`ceilingTop`. A slab's `z0` and `z1` bound its vertical extent. Where a
face varies, use `bottom` or `top` in `outline` order for that face.
`formBodies` always returns both arrays.

On fitted storeys, read the room, floor and ceiling bodies in world
coordinates. The lower vertices are in `poly` and the upper vertices
in `cap` when present. A room's `box` bounds the original allocation.
Successive wall stations can divide one room cell into several bodies.
Match the upper ring and elevations to the next lower ring and elevations
within that room. The first body's `datumRing` gives the corresponding
vertices at the wall datum if the floor moves in plan. Otherwise use
its `poly`. Use the first `bottom` and last `top` for a developed view.
`rings` lists every perimeter when the room has more than one.
Use `FormSpace.outline` for the partition with holes removed.
A frame, skew or parallel named-axis station includes `projection`. Its coordinate
is the dot product of `normal` and the world point plus `offset`.
For named axes, `normal` is a unit vector from the first station towards
the last, and `family` is the first axis name. The coordinate is zero
on that axis. A local ramp records `profile` and its area records `ring` in world
coordinates. The [plan](plan.md) intersects the bodies at its cut height.

In muro 2.0.0 a lower room can meet several upper voids. A partial
opening cuts the ceiling in the common footprint. On ordinary storeys
the room carries height regions. An `openAbove` region has the upper
datum as its volume limit and no ceiling slab. An explicit full-height
ceiling above that datum keeps its stated height. A local drop cannot
cross an opening. The plan projects each upper void once, including
when multiple lower rooms refer to it. Fitted storeys use the same
perimeter to cut lower volumes, ceilings and inferred roofs.

**The absence of a floor is not the absence of a roof** — a void is roofed too. A void with nothing above it is either a shaft closed by a skylight or a courtyard open to the sky, and the latter is derived as semi-outdoor. So only exterior and semi-outdoor are excluded. Conversely, **voids and semi-outdoor spaces count as coverers**. Coverage is taken from **every level above**, not only the one directly above, and subtracted using derived shape. Subtracting allocations would count a slice of an obliquely cut upper storey as "covered" and leave no roof beneath it.

The apex and thickness switch on whether there is a level above.

```text
a level above : apex = z of that level     ; thickness = its slab ?? ROOF_T
none          : apex = FL + h + ROOF_T     ; thickness = ROOF_T
```

**When there is a level above, the ceiling height is never read.** So a roof is generated even where no ceiling height is determined. With nothing above and no ceiling height, the shape comes out thin — but SUF01 already blocks that state as an error.

Tiles whose remaining area is at or below `AREA_EPS` do not become roof.

In a building where a tower sits on a podium, this rule produces **the podium roof** without anyone writing it.

## Neighbouring pages

- [Boundary segments](boundaries.md) — the centre line before thickness
- [Constants and tolerances](constants.md) — where 100 / 2000 / 1200 / 30 / 200 come from
- [The plan](plan.md) — how this matter is classified at the cut
- [door](../muro/door.md) / [window](../muro/window.md) — writing openings
- [column](../muro/column.md) — declaring columns
- [level](../muro/level.md) — `h:` and `slab:`

## Bodies with different lower and upper rings

For [shaped boundaries and profiles](../muro/paths.md), an optional `cap` holds the upper XY ring in the same vertex order as `poly`. A side connects successive lower vertices to the corresponding upper vertices. Use `formBodies` to obtain the full set, including the walls, roofs, platforms and ceilings. A section intersects both rings and their connecting edges. A plan at a height interpolates between corresponding vertices. The curved source and the sampled rings have different roles. Space area on a cubic uses the curve integral. On a circular run it uses circular segment area.

A roof whose sampled surface turns back in plan has `folded: true`. Its
`outline` consists of non-overlapping pieces. Each branch contributes to
`faces`. Near a bend the upper body's bottom rises to the lower body's
top if their thicknesses overlap. A side can taper to a point. Use the
body rings for volume and the [roof faces](../muro/roof.md) for surface area.
