---
title: Beams and foundations
mode: reference
---

# Beams and foundations

The fragments omit part of the input. See [a complete example](../../../conformance/cases/grid-relative-members/main.muro) for the declarations referenced by the members examples.

A beam spans two grid-relative points. Its top elevation is measured in millimetres from the named level. Omitting `top:` aligns its top with the level datum. `w:` measures across the span, and `d:` measures down from the top. The ends are square to the span, including a diagonal span.

```muro-part
beam /frame/b1 level:L2 from:X1,Y1 to:X2+150,Y2-75 w:400 d:700 top:0
```

A foundation uses the same level and top convention. `t:` measures down from the top surface. A negative top locates the entire body below the reference level.

```muro-part
foundation /substructure/p1 level:L1 type:pad at:X2+150,Y2-75 w:1800 d:2000 t:700 top:-600
foundation /substructure/s1 level:L1 type:strip from:X1,Y1 to:X2,Y2 w:1200 t:600 top:-500
foundation /substructure/m1 level:L1 type:mat t:500 top:-600
  outline X1,Y1 X3,Y1 X3,Y2 X1,Y2
```

| Foundation type | Plan extent |
|---|---|
| `pad` | Rectangle at the declared centre. On one [local frame](grid.md#rotated-orthogonal-frames), `w:` follows its first dimension and `d:` follows its second. Primary and mixed-frame intersections use world X and Y. |
| `strip` | Rectangle following the line between the declared endpoints, with perpendicular width `w:` |
| `mat` | One simple polygon of grid-relative vertices. A concave perimeter can follow a re-entrant corner. Closing the polygon is implicit. |

On a pad, `frame:AB` selects a declared local frame and `frame:XY` selects the world axes. The orientation can change independently of the grid lines locating the centre.

Each declaration has a unique path within its kind. Use `drop beam /frame/b1` or `drop foundation /substructure/p1` in a stronger layer to remove that member.

`derive(model).beams` and `.foundations` carry the plan outline, world top and bottom elevations, projected area in m² and individual gross volume in m³. These quantities include any physical intersections with adjacent members. Storey floor area still measures spaces. An occupied pit, its slab and a foundation can be described independently.

- [Column arrays and explicit centres](column.md)
- [Grid-relative positions](positions.md)
- [Derived geometry](../form/index.md)
