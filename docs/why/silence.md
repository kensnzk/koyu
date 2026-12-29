---
title: "Spaces, boundaries and defaults"
mode: explanation
---

# Spaces, boundaries and defaults

A [space](../reference/muro/space.md) can have a name, area and neighbours before the wall construction is known. The [first two plans](../index.md) show the change when a second room shares an edge. See [a complete example](../../examples/two-rooms.muro) with a named exterior.

Building mode applies [default boundaries](../reference/muro/defaults.md#boundary). In [spatial mode](../reference/muro/mode.md) an unwritten contact stays unresolved and route queries are unavailable.

## Building boundaries in plan and section {#the-first-two-are-symmetrical}

```muro
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
space /out outside:1
boundary /L1/a /out
boundary /L1/b /out
```

```text
✔ Consistent — 3 spaces / 3 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

Two declarations identify the exterior contacts. A shared edge between rooms gives a third wall without a door. To connect the rooms, add a door or specify `type:open`.

Each line below is a separate example. The last one requires [two storeys](../howto/add-a-storey.md).

```muro-part
boundary /L1/a /L1/b type:open          # exception — open, not a wall
boundary /L1/a /L1/b t:120 spec:PW1     # give the defaulted wall a thickness and a spec
boundary /L1/hall /L2/hall type:stair    # passage between levels
```

One declaration replaces the default for that pair. It can also specify thickness. A vertical boundary alone cuts no floor opening. The [space and level](../reference/muro/stack.md#the-type-says-topology-and-nothing-else) determine whether a floor exists. See [building defaults](../reference/muro/defaults.md#boundary).

## Exterior walls and missing references {#exterior-walls}

The following rooms have an internal wall and exterior walls, but no named exterior contact.

```muro-warn
muro 1.5
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
```

[BND08](../reference/diagnostics/bnd.md#bnd08) identifies the missing exterior reference.

```text
⚠ …/rooms.muro:line 5: A default wall was derived where /L1/a faces the outside: S 3600mm / N 3600mm / W 4000mm (11200mm over 3 runs) — write a boundary to say which outside it faces
⚠ …/rooms.muro:line 6: A default wall was derived where /L1/b faces the outside: S 3600mm / E 4000mm / N 3600mm (11200mm over 3 runs) — write a boundary to say which outside it faces
✔ Consistent — 2 spaces / 3 boundaries (2 warnings)
```

Declare `/out` and connect both rooms to it. Declaring the outside space alone leaves the references missing.

```muro
muro 1.5
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
space /out name:外部 outside:1
boundary /L1/a /out t:150 spec:EW
boundary /L1/b /out t:150 spec:EW
```

An exterior declaration covers only the runs it selects. With `edge:S` on a rectangular room, the other three exposed sides still get default walls.

## Semi-outdoor spaces {#silence-generates-derivation--semi-outdoor}

The balcony's label does not decide whether it is semi-outdoor. The final boundary connects a region to a space declared outside.

```muro
grid X 0 3600 5400
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/room ldk X1..X2 Y1..Y2
space /L1/balcony balcony X2..X3 Y1..Y2
space /out outside:1
boundary /L1/room /L1/balcony t:150
  window w:1600 h:2000
boundary /L1/balcony /out type:open
boundary /L1/room /out
```

An `open` relation or a boundary with `air:1`, such as a railing, supplies this condition.

```text
L1
  /L1/room	room	ldk	14.40 m2
  /L1/balcony	balcony	balcony	7.20 m2 (semi-outdoor, reported separately)
  Subtotal 14.40 m2
Total 14.40 m2 (indoor floor area)
Semi-outdoor 7.20 m2 (balconies, external stairs and the like — whether they count is a matter of regulatory detail, so it is reported separately)
```

See [`isSemiOutdoor`](../reference/api/functions.md#model).

## Missing dimensions {#silence-is-not-licence-to-be-empty}

In building mode, SUF01 reports a missing effective ceiling height and SUF02 a region without a determinable level. See [sufficiency diagnostics](../reference/diagnostics/suf.md) and [derivation constants](../reference/form/constants.md).

## Adjacency, routes and grouping {#adjacency}

In the [two-room example](../examples/two-rooms.md), room A touches the outside but its route out passes through B. [`graph`](../reference/cli/graph.md) lists neighbours and connections. [`doors`](../reference/cli/doors.md) finds a route through the fewest doors.

A [zone](../reference/muro/zone.md) groups spaces by [path](paths.md). [Columns](../reference/muro/column.md) use grid arrays or an explicit centre. [Beams and foundations](../reference/muro/members.md) have their own declarations.

## Shared walls and openings {#shared-walls}

In `boundary /L1/a /L1/b`, the [wall line](../reference/muro/boundary.md) follows the common edge as the grid changes. The boundary holds thickness, specification and openings once for both rooms. A glass partition, curtain wall or railing can each have a specification. The type `open` allows passage.

For an exterior door or window, name the outside space, for example `space /out outside:1`. Between storeys, stairs, shafts and voids are vertical relations. [Floor, ceiling and roof geometry](../reference/form/index.md) also depends on the levels and surface declarations.

### Contact at a corner {#corner}

```muro-bad
grid X 0 3600 7200
grid Y 0 4000 8000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y2..Y3
space /out outside:1
boundary /L1/a /L1/b
boundary /L1/a /out
boundary /L1/b /out
```

```text
✖ b1.muro:line 7: The spaces do not touch, so no boundary can be derived: /L1/a | /L1/b
```

A shared corner gives no length for a wall. The horizontal relation needs a shared edge.

### Selecting a segment {#segments}

A room can face an unbounded exterior on several sides. One relation then has several segments. Specify the intended side for the opening.

```muro-bad
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/living room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/living /out
  door w:900
```

```text
✖ b2.muro:line 7: There is more than one boundary segment; pick an edge with edge:N/E/S/W (/L1/living | /out)
```

Read `edge:` from the first space with a region. In model coordinates N is +Y, S is −Y, E is +X and W is −X. [Azimuth](../reference/muro/origin.md#azimuth) supplies the real bearing.

```muro
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/living room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/living /out t:150
  door w:900 edge:S
```

When both spaces have regions, reversing the paths can change the selected side. See [orientation](../reference/muro/orientation.md) and [positions](../reference/muro/positions.md).

### Boundaries with the same endpoints {#rule-3--the-same-pair-of-spaces-may-not-carry-two-boundaries}

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /L1/b t:120
boundary /L1/a /L1/b type:open
boundary /L1/a /out
boundary /L1/b /out
```

```text
✖ b3.muro:line 8: Duplicate boundary: /L1/a | /L1/b (first seen at b3.muro:line 7)
```

See [BND02](../reference/diagnostics/bnd.md#bnd02) for the duplicate test, including two-point cuts. Different `edge:` values select distinct sides. Mixing restricted and unrestricted boundaries can trigger [BND05](../reference/diagnostics/bnd.md#bnd05).

Only spaces and zones take `uid`. The endpoints and any edge restriction identify the [relation](../reference/identity.md). Compare the [space and boundary counts](../examples/index.md#scale). A `boundary` may [refer forward](../reference/muro/import.md#forward-references) to a space. Declare grids and levels before use.
