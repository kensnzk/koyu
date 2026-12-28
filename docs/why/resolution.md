---
title: Level of detail
mode: explanation
---

# Level of detail

A building can describe the position of a room, the path of its wall and the profile of a window. The level of detail depends on the declarations and the question being asked.

## Building geometry and local details {#the-abstraction-level-drawings-have-carried-for-centuries}

Use [spaces](../reference/muro/space.md) and [boundaries](../reference/muro/boundary.md) for the layout and connections. A [path](../reference/muro/paths.md) can specify a curved wall. A [detail](../reference/muro/detail.md) can give an opening its section or describe a joint at a particular location. A material name alone supplies no section.

## What can be said at this resolution

Of the bundled eleven-storey mixed-use building you can ask this.

```sh
npx tsx src/cli.ts site examples/tower/main.muro
```

```text
Frame: EPSG 6677 / easting -6250.48 m / northing -35720.115 m / elevation 3.85 m of z=0 (vertical CRS 6695)
Bearing: +Y bears 352.4° true — 7.6° west of true north
Site /site (敷地)
  Site shape: polygon with 5 vertices (a polygon declaration — given geometry)
  Site area: declared 1097.80 m2 / derived 1097.80 m2
  Road: /out/road-s (南側道路) width 12000mm / frontage 40600mm
  Road: /out/road-e (東側道路) width 6000mm / frontage 20200mm
  Building footprint (horizontal projection, rough): 569.60 m2 → building coverage ratio 51.9%
  Total floor area: 4785.92 m2 → floor area ratio 436%
```

The site report gives frontage, coverage and floor area ratios. The following command groups floor areas by a key the spaces carry.

```text
$ npx tsx src/cli.ts stats examples/tower/main.muro --by lease.category
By lease.category: rentable 558.08 m2 (11.7%) / common 1611.52 m2 (33.7%) / exclusive 2616.32 m2 (54.7%)
```

(The last line. Which key to count by is the caller's choice — nothing in the notation privileges this one.)

A [roof or canopy](../reference/muro/roof.md) can carry its outline, slope or surveyed faces. The same section can show the underside of a [beam](../reference/muro/members.md), a column's changing width and the depth of its footing.

The [survey origin](../reference/muro/origin.md) and [true bearing](../reference/muro/azimuth.md) in the report describe the model's placement. The processor returns these values without transforming the building into another coordinate system.

## Limits of the model {#what-cannot-be-said-at-this-resolution}

A beam section gives the shape of a member. An assessment of its load capacity needs a structural analysis with loads, restraints and material properties. Likewise, a plant room can be a space without specifying air flows or sizing its equipment.

## Detail and source size {#adding-breaks-the-goal}

A local detail adds lines to the source. Repeating its geometry for every opening would make a shared change hard to review. Define it once and refer to it at each placement. The views and solids follow from those placements. See [source and derived information](source-and-derived.md).

## Resolution is not "coarse" but "where it gets decided"

Granularity can be made finer, and it is cheap. In the same complex, the podium layer produces 92 spaces from 140 lines and the hotel layer 84 spaces from 117 — **under two lines per space.** Re-cutting tenancies finer adds at that rate.

**Choosing the resolution is a design decision, not a limit of the notation.** Hold the car park as one space or as bays. Hold the office typical floor as three tenancies or divide it down to layout. **Both are writable.**

And the size of the written source is proportional **not to the size of the building but to the number of design decisions.**

## check guards consistency, not the realism of dimensions

This is easy to get wrong.

**A 2 m-wide lift and a 30 m-deep tenancy both come out green.** They are not contradictions in the composition ([What check guarantees](green-is-not-a-building.md)).

So a description at this resolution is only as plausible as the dimensions written into it, and **those come from somewhere koyu cannot see.** A lift that fits a real machine, a tenancy depth that works, a corridor wide enough for the traffic it carries: each of those follows from the regulations and the building conventions of the place it is being built, which differ by country and change over time. The notation is the same everywhere; the numbers are not, and this repository holds no view on them ([AGENTS.md](https://github.com/kensnzk/koyu/blob/main/AGENTS.md) law 14).

**What koyu guards is consistency, not realism.** That is a division of labour rather than a shortcoming: it lets the same notation carry a building designed under any set of conventions, and it is why the thresholds `validate` does apply are declared as one profile that can be replaced rather than as part of the language.

## Upstream and downstream

This resolution is not isolated. **There is room to extend both up and downstream.**

**Downstream** — on top of a settled composition, a person adds lines and raises the level of detail. Less derivation of position, more pins.

**Upstream** — give only the site and the brief, and have the composition itself generated. Only the site and the brief are pinned. In that direction the written source becomes **a record of a solution.** What is probabilistic is the agent's choice, and **the written source is a deterministic fixed point** — the build yields the same building every time.

**Both ride on the same notation.** Taking the present resolution (a resolved composition) as the midpoint, both are the same movement, extending the vocabulary of what is stipulated towards detail on one side and towards the brief on the other.

## Next

- [IFC4 coverage](ifc4-coverage.md) — what can be written, and what will not be
- [What koyu does not hold](../reference/not-held.md)
- [What check guarantees](green-is-not-a-building.md)
- [Comparison with IFC and USD](vs-ifc.md)
