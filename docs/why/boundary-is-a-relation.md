---
title: Walls as boundaries
mode: explanation
---

# Walls as boundaries

In `boundary /L1/a /L1/b` the two paths identify a relation. If the rooms share a straight edge, the [wall line](../reference/muro/boundary.md) follows their regions when either grid changes.

## Shared attributes and vertical relations {#substance-rides-on-the-relation}

A wall can have thickness, a specification and openings. Recording the shared properties on the boundary avoids conflicting versions for the two rooms. For example, a glass partition, curtain wall or railing can have its own specification. A type such as `open` describes passage.

Between storeys, a stair, shaft or void describes a vertical relation. [Floor, ceiling and roof geometry](../reference/form/index.md) also needs the relevant levels and surface declarations. A named exterior such as `space /out outside:1` lets doors and windows refer to a particular outside space.

## Rule 1 — no boundary may be written between spaces that do not touch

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
✖ b1.muro:line 6: The spaces do not touch, so no boundary can be derived: /L1/a | /L1/b
```

A shared corner gives no length for a wall. The horizontal relation needs a shared edge.

## Rule 2 — one relation may split into several segments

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

`edge` is relative to the first space. In model coordinates N is +Y, S is −Y, E is +X and W is −X. [Azimuth](../reference/muro/azimuth.md) supplies the real bearing.

```muro
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/living room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/living /out t:150
  door w:900 edge:S
```

Reversing the two paths can change the selected side. See [orientation](../reference/muro/orientation.md) and [positions](../reference/muro/positions.md).

## Boundaries with the same endpoints {#rule-3--the-same-pair-of-spaces-may-not-carry-two-boundaries}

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
✖ b3.muro:line 7: Duplicate boundary: /L1/a | /L1/b (first seen at b3.muro:line 6)
```

Two declarations for the same pair and the same edge restriction conflict. Different `edge:` restrictions can select distinct sides. Mixing a restricted boundary and an unrestricted one can trigger [BND05](../reference/diagnostics/bnd.md#bnd05).

## Because it is a relation, its identity need not be written

Only spaces and zones carry `uid`. Use the endpoints and any edge restriction to identify the relation. See [identity](../reference/identity.md) and the [space and boundary counts](../examples/index.md#scale) for the mixed-use example.

## Ordering constraints are small

A `boundary` can name spaces declared later. A grid or level must exist before use. See [declaration order](../reference/muro/import.md#forward-references).

<a id="next"></a>

[Default boundaries](silence.md) · [Plans](plan-is-not-a-section.md)
