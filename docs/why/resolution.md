---
title: Level of detail
mode: explanation
---

# Level of detail

A building can describe the position of a room, the path of its wall and the profile of a window. The level of detail depends on the declarations and the question being asked.

## Building geometry and local details {#the-abstraction-level-drawings-have-carried-for-centuries}

Use [spaces](../reference/muro/space.md) and [boundaries](../reference/muro/boundary.md) for the layout and connections. A [path](../reference/muro/paths.md) can specify a curved wall. A [detail](../reference/muro/detail.md) can give an opening its section or describe a joint at a particular location. A material name alone supplies no section.

## What can be said at this resolution

The [tower site report](../reference/cli/site.md) gives frontage,
coverage and floor area ratios. Use `stats` to group areas by a space
attribute. This excerpt shows the last output line.

```text
$ npx tsx src/cli.ts stats examples/tower/main.muro --by lease.category
By lease.category: rentable 558.08 m2 (11.7%) / common 1611.52 m2 (33.7%) / exclusive 2616.32 m2 (54.7%)
```

A [roof or canopy](../reference/muro/roof.md) can carry its outline, slope or surveyed faces. The same section can show the underside of a [beam](../reference/muro/members.md), a column's changing width and the depth of its footing.

The [survey origin](../reference/muro/origin.md) and [true bearing](../reference/muro/azimuth.md) in the report describe the model's placement. The processor returns these values without transforming the building into another coordinate system.

## Limits of the model {#what-cannot-be-said-at-this-resolution}

A beam section gives the shape of a member. An assessment of its load capacity needs a structural analysis with loads, restraints and material properties. Likewise, a plant room can be a space without specifying air flows or sizing its equipment.

## Detail and source size {#adding-breaks-the-goal}

A local detail adds lines to the source. Repeating its geometry for every opening would make a shared change hard to review. Define it once and refer to it at each placement. The views and solids follow from those placements. See [source and derived information](source-and-derived.md).

<a id="resolution-is-not-coarse-but-where-it-gets-decided"></a>
<a id="upstream-and-downstream"></a>

## Space boundaries

A car park can be one space or a set of bays. Subdivide it when the
model needs to identify or measure individual bays.

<a id="check-guards-consistency-not-the-realism-of-dimensions"></a>

[`check`](green-is-not-a-building.md) tests the consistency of the
declarations. Suitability for a particular use depends on design
requirements and any [validation rules](../reference/validate/index.md)
you apply.

<a id="next"></a>

**Related** · [IFC4 coverage](ifc4-coverage.md) · [What koyu does not hold](../reference/not-held.md) · [Comparison with IFC and USD](vs-ifc.md)
