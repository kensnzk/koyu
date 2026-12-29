---
title: SIT — the site shape
mode: reference
---

# SIT — the site shape

`polygon` records site vertices in model coordinates, in millimetres.

```text
polygon /zone-path x,y x,y x,y ...
```

Give at least three readable vertices or parsing fails. The outline closes automatically. Omit the repeated starting point.

SIT checks the outline, its zone and the pairing of [`origin`](../muro/origin.md) and [`azimuth`](../muro/origin.md#azimuth). See [site assessment](../validate/site.md) for the relationship between building and site and [retired codes](retired.md) for SIT03 and SIT05.

## SIT01 — the site shape has a duplicate vertex {#sit01}

`error`

```muro-bad
grid X 0 10000
grid Y 0 10000
level L1 0 h:2400 slab:150
zone /site name:敷地 site:1
polygon /site 0,0 0,0 10000,0 10000,10000 0,10000
space /site/yard yard X1..X2 Y1..Y2 level:L1
```

```text
The site shape has a duplicate vertex (0,0)
```

**Cause** — two consecutive vertices sit at the same point. The test is whether the distance between neighbours is **1mm or less**, so `0,0` followed by `0,0.5` counts as a duplicate too.

Nearly always this is survey data pasted in with the last point repeating the first. A zero-length edge makes both the area and the inside/outside test untrustworthy.

**Fix** — delete the duplicate vertex. No repetition is needed to close the shape.

```muro
grid X 0 10000
grid Y 0 10000
level L1 0 h:2400 slab:150
zone /site name:敷地 site:1
polygon /site 0,0 10000,0 10000,10000 0,10000
space /site/yard yard X1..X2 Y1..Y2 level:L1
```

## SIT02 — the site shape is self-intersecting {#sit02}

`error`

```muro-bad
grid X 0 10000
grid Y 0 10000
level L1 0 h:2400 slab:150
zone /site name:敷地 site:1
polygon /site 0,0 10000,0 0,10000 10000,10000
space /site/yard yard X1..X2 Y1..Y2 level:L1
```

```text
The site shape is self-intersecting (near 5000,5000)
```

**Cause** — the edges cross each other: a bow tie. The reason is nearly always that the vertices are in **the wrong order**. The example jumps bottom-right, top-left, top-right.

`check` reports the crossing coordinates and skips the zone lookup for this polygon. `koyu site` can still print measurements. Correct the outline before using those figures. The schematic profile leaves its rules indeterminate while the model has errors.

**Fix** — reorder the vertices along the perimeter. Clockwise or counter-clockwise, either is fine — the winding only signs the area, and koyu takes the absolute value.

```muro
grid X 0 10000
grid Y 0 10000
level L1 0 h:2400 slab:150
zone /site name:敷地 site:1
polygon /site 0,0 10000,0 10000,10000 0,10000
space /site/yard yard X1..X2 Y1..Y2 level:L1
```

## SIT04 — no zone corresponds to the polygon {#sit04}

`warning`

```muro-warn
grid X 0 10000
grid Y 0 10000
level L1 0 h:2400 slab:150
polygon /site 0,0 10000,0 10000,10000 0,10000
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /out
```

```text
No zone corresponds to polygon /site
```

**Cause** — no zone has the path used by `polygon`. The polygon still appears on the lowest plan. The site report and the containment rule cannot use it as a site outline.

**Fix** — declare the zone at the same path.

```muro
grid X 0 10000
grid Y 0 10000
level L1 0 h:2400 slab:150
zone /site name:敷地 site:1
polygon /site 0,0 10000,0 10000,10000 0,10000
space /site/yard yard X1..X2 Y1..Y2 level:L1
```

**Set `site:1` to designate the site.** A matching zone without this flag clears SIT04 but leaves the polygon out of site measurements and assessment. A declared road can still produce a `koyu site` report.

## SIT06 — `origin` is written without `azimuth` {#sit06}

`warning`

```muro-warn
grid X 0 10000
grid Y 0 10000
level L1 0 h:2400 slab:150
origin epsg:6677 easting:-8000.123 northing:-34000.456
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /out
```

```text
origin is written without azimuth, so the model has a position but no bearing
```

**Cause** — `origin` locates the model in the survey frame. Without `azimuth`, the direction of the +Y axis is unknown. Assuming zero for a model rotated 30° from true north would misorient it by 30°.

**The reverse is not warned about.** `azimuth` on its own is a finished statement: the bearing is known and the position is not. It is the normal state early in a project, and it is already enough for the questions that turn on which way a face looks.

**Fix** — supply the known bearing in the same or another layer.

```muro
grid X 0 10000
grid Y 0 10000
level L1 0 h:2400 slab:150
origin epsg:6677 easting:-8000.123 northing:-34000.456
azimuth Y 347.5
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /out
```

If the bearing is unknown, omit `azimuth` and keep the warning. `azimuth Y 0` explicitly states that +Y points to true north.

## Retired numbers — SIT03 and SIT05

These two numbers are **never reused**. A spelling that comes to mean something else makes past output unreadable.

SIT03 once meant "the building escapes the site shape" and SIT05 "the declared and derived site areas disagree". Both are **judgements about the relation between building and site**, not about whether what was written holds together as data. So both left `check` and became validation rules.

| Was | Now | Level |
|---|---|---|
| SIT03 | `koyu.schematic.site.escape` | violation |
| SIT05 | `koyu.schematic.site.area` | caution |

`check` stays green; only `validate` speaks.

```muro
grid X 0 10000 12000
grid Y 0 10000
level L1 0 h:2400 slab:150
zone /site name:敷地 site:1 area:120
polygon /site 0,0 10000,0 10000,10000 0,10000
space /site/yard yard X1..X2 Y1..Y2 level:L1
space /L1/a room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /out
```

```sh
koyu check bad.muro --strict
```

```text
✔ Consistent — 3 spaces / 2 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

```sh
koyu validate bad.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03
```

```text
✖ [koyu.schematic.access.unreachable] <absolute path>/bad.muro:line 7: Cannot reach the exterior: /L1/a (no passable boundary leads out — write a door)
✖ [koyu.schematic.access.unreachable] <absolute path>/bad.muro:line 6: Cannot reach the exterior: /site/yard (no passable boundary leads out — write a door)
✖ [koyu.schematic.site.escape] <absolute path>/bad.muro:line 7: /L1/a escapes the site shape (near 12000,0)
⚠ [koyu.schematic.site.area] <absolute path>/bad.muro:line 4: Declared and derived site areas disagree: declared 120 m2 / derived 100.00 m2 (/site)
Validation — 3 violations / 1 caution
  koyu.profile.schematic-screen@1 — 3 evaluated / 14 not applicable / 0 indeterminate / 0 error
```

The area rule issues a caution for an absolute difference of **0.05 m² or more** against the unrounded polygon area. The containment rule checks derived regions with a 1 mm tolerance. It excludes exterior spaces and spaces under the site zone (`/site/…`).

`koyu validate` also carries a minimum road frontage (`koyu.schematic.site.frontage` — 2000mm). It asks nothing of a model where no site is declared: drawing a line under a number that could not be derived would turn "not written" into "in violation".

**Related** · [ZON — zones](./zon.md) · [ATT — attributes](./att.md)
