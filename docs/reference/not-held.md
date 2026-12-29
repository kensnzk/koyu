---
title: What koyu does not hold
mode: reference
---

# What koyu does not hold

The canonical building contains declarations and [local details](muro/detail.md). A [drawing entry](drawing.md) selects views and sheets separately.

## Geometry derived from written dimensions

Koyu [derives](form/index.md) plans, meshes, quantities and circulation from regions, dimensions and relationships. A grid edit can move a wall or change a stair's step division. Inputs include [surveyed site vertices](muro/polygon.md), [boundary lines](muro/line.md), [roof perimeters and panels](muro/roof.md) and [structural members](muro/members.md).

## Element placement

Muro describes placement for specific elements. A [column](muro/column.md) can follow floor-supported grid crossings or one grid-relative centre across storeys. A [component asset](muro/asset.md) can be placed in a named area. Muro has no general-purpose transform for arbitrary 3D objects.

## Architectural judgement as part of the source contract

A [validation profile](validate/index.md) can test daylight, frontage and stair dimensions. These thresholds fall outside the [building consistency checks](scope.md).

## Limits of local geometry

[Paths and height profiles](muro/paths.md) support curved boundaries,
sloping ceilings and local changes of level. A detail can replace a
portion of a plan or section cut. Koyu does not infer a complete solid
for each drawn part or a front elevation from its other projections.

## Round-tripping

Koyu writes [canonical JSON](json/index.md) for other programs. The public [parsers](api/functions.md#root) read muro. They cannot restore the authored layers from that JSON.

## Where it is nonetheless open

Applications can carry namespaced values such as `acme.sensor:23`, `bems.temp:24.5` and `survey.measured:2026-03-11`. See [attribute tiers](scope.md#the-three-attribute-tiers) for interpretation and unknown keys.

<a id="neighbouring-pages"></a>

[Stability](stability.md) · [Attributes](muro/attributes.md)
