---
title: roof — roofs and canopies
mode: reference
---

# Roofs and canopies

The `roof` fragments omit surrounding declarations. See [a complete example](../../../conformance/cases/roof-frame-dimensions/main.muro).

A roof has a path and a reference storey. Its perimeter follows grid lines and offsets. Its heights are in millimetres above that storey's datum. The same declaration can cover the building, a lower wing or an entrance beyond the building footprint. Available from Muro 1.7.

```muro-part
roof /roof/entrance level:L1 type:shed eave-z:2850 rise:+Y slope:1/20 t:120
  outline X2,Y1-1200 X3,Y1-1200 X3,Y1 X2,Y1
```

This canopy rises 60 mm over its 1,200 mm horizontal run. Its top reaches 2,910 mm above L1. Its bottom is 120 mm vertically below the top. Omitting `t` describes a top surface alone.

## Plan outline and heights

An `outline` child traces the outer eave projection as one simple polygon. A `hole` child removes a simple polygon from it, such as an open courtyard. Write each vertex once, in perimeter order. A roof with only an outline contributes its horizontal area and can be drawn in plan.

| Roof type | Geometry |
|---|---|
| `flat` | Horizontal top at `eave-z`. |
| `shed` | One plane rising in the signed dimension direction named by `rise`. |
| `gable` | Two equal pitches on a rectangular footprint. `ridge-axis` selects the direction parallel to the ridge and the pair of opposite eaves. |
| `hip` | Equal pitches up from the perimeter of a convex footprint. The intersections of adjacent planes define the hips and ridge. |

A pitched roof takes a positive `slope` (rise/run, as a decimal or ratio). Choose `eave-z` or `high-z` as the fixed height. Giving both heights instead determines the slope. A `high-z` value is the elevation of the highest point of the roof. Flat roofs use one height. For compound pitched outlines, differing eave heights or asymmetric ridges, write the roof faces directly.

`X` and `Y` denote world directions. Muro 1.8 also accepts either dimension direction of a [declared frame](grid.md#rotated-orthogonal-frames). For a wing on AB, `ridge-axis:A` places the ridge parallel to increasing A. A shed with `rise:+B` rises towards increasing B and has constant height across A. Editing the frame angle rotates its roof faces. If a specified gable direction is incompatible with the footprint, the outline retains its projection while `modeledProjectionM2` is zero.

## Surveyed panels

```muro-part
roof /roof/wing level:L2
  outline X1,Y1 X3,Y1 X3,Y2 X1,Y2
  face X1,Y1,2800 X2,Y1,3750 X2,Y2,3750 X1,Y2,2800
```

Each `face` child gives a planar top panel, as grid-relative X, grid-relative Y and storey-relative Z. Panels may cover only part of the outline. Without an outline, their combined projection defines the extent. Panels of one roof have disjoint interiors in projection. Write separate roof paths when two surfaces lie over each other. A type may label the surveyed panels. The heights and slope are carried by the vertices.

## Bicubic surfaces

In muro 2.0.0 each `surface` child of a roof supplies one row of control points. The point grammar is the same as for `face`. Each point carries X and Y grid references and either a height relative to the roof level or a named level with an optional offset.

```muro-part
roof /r level:L2 t:200
  tolerance 5
  surface X1,Y1,R X2,Y1,R+500 X3,Y1,R+500 X4,Y1,R
  surface X1,Y2,R+200 X2,Y2,R+1800 X3,Y2,R+1800 X4,Y2,R+200
  surface X1,Y3,R+200 X2,Y3,R+1800 X3,Y3,R+1800 X4,Y3,R+200
  surface X1,Y4,R X2,Y4,R+500 X3,Y4,R+500 X4,Y4,R
  lining 100 30
```

Use a rectangular net with 4, 7, 10 or more controls in steps of three along each direction. Each four-by-four block supplies a tensor-product cubic Bézier patch in XYZ. Move three columns or rows to start the next patch. The common edge coincides. Tangency depends on the controls on either side.

Each sampled triangle needs nonzero area in plan. A net with consistent projected orientation needs a simple projected rim, which may be concave. A net can turn back over itself. The two branches must have a consistent vertical order over each shared polygon. They may meet along the bend. Crossing or coincident faces fail. Horizontal area counts their union once. Surface area counts both faces. At the bend the two thicknesses share material. Walls and following linings meet the lowest underside.

A surface requires positive vertical thickness `t` and supplies its own perimeter and heights. Omit independent outlines, faces, type and slope parameters. A [fitted storey](#roofs-on-fitted-storeys) can combine adjoining surfaces and planar roofs.

By default koyu evaluates each patch at 24 equal intervals along each parameter and divides each cell along its low-low to high-high diagonal. The roof quantities, wall intersections, sections and 3D use these triangles. `lining gap thickness` places the top of the ceiling that far below the underside and adds its thickness downwards. Both distances are vertical.

An optional `tolerance 5` child requests a maximum vertical plane residual of 5 mm for the bicubic surface. Write one positive finite number in millimetres. The processor starts with six intervals per axis and doubles the count on all patches together. It rejects a request that cannot be met within 384 intervals. The resolved roof reports `sampling.divisions`, `sampling.bound` and `sampling.tolerance`. Only the request belongs to the canonical declaration.

For each parameter triangle the residual is the surface height minus the height of its triangle plane at the surface XY. Bounds on the two pure second derivatives of this residual bound the error of bilinear interpolation. The fourth corner contributes at most a quarter of its residual in the opposite half-cell. The sum bounds the plane residual. This criterion does not bound lateral movement of a curved rim, distance to a finite triangle off its footprint or joint fit between components.

## Roofs on fitted storeys

On a [fitted storey](paths.md#fitted-storeys), give each roof explicit
panels or a control net, heights and positive thickness. A room, a wall or
a column can cross their joint. Same-level panels of separate roofs may
overlap in plan where the top of one stays at or below the underside of
the other. Both contribute material. The lowest underside controls the
wall head and any following lining. Intersecting thicknesses fail.
A wall with `top /roof/name` must fit entirely under the named roof.
An independent level top keeps its elevation. When a vertical wall
passes through the roof, the roof owns the shared thickness. The
wall can continue above the upper face. A sloping roof can cut only
part of that wall. Koyu checks each opening against the roof over
their common footprint. Contact is allowed, material overlap fails.
An inclined wall crossing the roof needs a roof reference for its top.

An upper storey can cover part of a lower room. The remaining room
projection needs continuous roof coverage, except at a written `hole`.
With `cover:partial` in muro 2.0.0, a room can also extend beyond all its explicit
roofs. The uncovered portion uses the ordinary exposed roof and wall
height rules. Roof holes remove material across all their intersected
faces and cut any following lining. They do not cut an independent ceiling.

```muro-part
roof /low level:L1 type:flat t:180 eave-z:3600 cover:partial
  outline X1-400,Y1-400 X2,Y1-400 X2,Y3+400 X1-400,Y3+400
  hole X1+500,Y1+500 X1+1500,Y1+500 X1+1500,Y1+1500 X1+500,Y1+1500
```

A roof accepts one `trim S /path -400` child. Substitute N, E or W to
cut a different eave. The side names the discarded half. Offset is a
signed distance normal to the endpoint chord, positive toward increasing
Y for S and N or increasing X for E and W. The normal must have a nonzero
component along that axis. Path order is immaterial. Beyond the path ends
the cut continues parallel to the chord. The path and the continuation
must enclose a simple cut. Each retained face keeps its plane and pitch.
For trimmed planar roofs, `Form.storeys.ridges` records the shared portions
of edges on distinct planes in plan coordinates. The segments cover the
retained joint once, even when the faces subdivide it at different points.
Holes interrupt the joint. Coplanar subdivisions add no ridges.

## Early design

```muro-part
roof /roof/main level:L2 type:gable
```

In building mode a roof sketch follows the storey's exposed footprint when no perimeter was written. The eave follows the next datum or the derived storey top when available. A sketch of a pitched roof can use a working slope of 1/4. When the written outline or the spaces contributing its exposed footprint share one rotated frame, its two dimension directions supply the sketch axes. A footprint spanning several frames uses X and Y unless a direction is given. A rectangular gable's ridge follows the longer axis (the first on a square). A shed rises in the positive second direction unless directed otherwise. A written height, slope, axis or perimeter controls the corresponding part of the geometry. These working values appear in `Form.roofs[].assumptions`; saving the source preserves only the authored parameters.

In spatial mode only the traced outline and supported top faces are derived by default. `derive(model, {roofSketches:true})` enables the same design assumptions for either mode. With `roofSketches:false`, the perimeter and faces supported by explicit data remain available, including partial panels.

## Derived quantities

Each roof in [Form](../form/index.md) has the outer projection as convex pieces excluding holes (`outline`), `faces` with absolute XYZ top vertices, and vertical `thickness`. `projectedAreaM2` gives the complete known projection, `modeledProjectionM2` gives the projection of the available faces, and `surfaceAreaM2` gives their actual sloping area when faces are available. Overlapping roofs on different heights have individual quantities. Roofs add no floor area or rooms.

On its reference storey a declared roof replaces the inferred roof inside its perimeter, including the openings it specifies. Where a horizontal roof of specified thickness exactly coincides with a floor layer, the explicit roof carries their common solid; the space retains its floor area.
