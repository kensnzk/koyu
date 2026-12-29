---
title: "Survey coordinates, bearing and site outline"
mode: reference
---

# Survey coordinates, bearing and site outline

`origin` locates the model's `(0, 0, 0)` on the earth. [`azimuth`](#azimuth) gives the bearing. [`polygon`](#polygon) records the site in model coordinates. All three are optional. See [a complete example](../../../conformance/cases/syntax-origin-azimuth/main.muro).

```text
origin epsg:<code> easting:<metres> northing:<metres> [elevation:<metres> vertical:<code>]
```

```muro-part
origin epsg:6677 easting:-8000.123 northing:-34000.456 elevation:2.35 vertical:6695
```

## origin — coordinates and units {#origin}

| Key | Meaning |
|---|---|
| `epsg` | The EPSG code of a **projected** coordinate reference system. Required |
| `easting` | The easting of the model's `x = 0`, **in metres**. Required |
| `northing` | The northing of the model's `y = 0`, **in metres**. Required |
| `elevation` | The height of the model's `z = 0`, **in metres**. Written with `vertical` |
| `vertical` | The EPSG code of the vertical coordinate reference system `elevation` is measured in |

Other keys are syntax errors.

```text
origin carries eastign:, which is not in the ledger (origin reads epsg / easting / northing / elevation / vertical)
```

Model lengths use millimetres. Copy survey coordinates in metres directly into `origin`. For example, an easting of −8000.123 m is written `easting:-8000.123`. The absolute limits are 10,000,000 m for easting and northing and 10,000 m for elevation.

On a Japanese plane rectangular survey, copy X to `northing:` and Y to `easting:`. `x:` and `y:` are invalid keys. Check the values against the sheet because a swapped number such as −34 km can still be in range.

## Horizontal and vertical datums {#datums}

Koyu checks that `epsg` is a positive integer. It neither looks up codes nor projects coordinates. Check the datum, projection, zone, axis order and units against the survey. Supply a projected horizontal code rather than a compound code or geographic coordinates.

| Code | What it is |
|---|---|
| 6669–6687 | JGD2011 plane rectangular systems I–XIX (6677 is system IX) |
| 6695 | JGD2011 vertical height — the usual value for `vertical` in Japan |

Supply both `elevation` and `vertical` or neither.

```text
elevation: and vertical: are written together (a height needs the datum it is measured from)
```

A projected horizontal system has no vertical datum. Distinguish local references such as T.P., A.P., O.P. and Y.P. and check whether heights are ellipsoidal or orthometric. `elevation` locates z = 0. It establishes no ground level or height limit.

## Grid north and true north {#convergence}

[Canonical JSON](../json/schema.md) carries the origin. Areas, adjacency and the derived model stay in model coordinates. To project them elsewhere, account for the meridian convergence γ between grid north and true north at the origin.

```text
rotation from the model frame to the CRS grid = azimuth − γ(origin)
```

Convergence is zero on the central meridian. A 0.5° error displaces a point 100 m away by about 0.87 m.

## Survey layers and local frames {#layers}

Declare `origin` and `azimuth` at most once each across all layers. Either may be in an imported file. A duplicate origin identifies the earlier declaration.

```text
Duplicate origin: a model has one frame (first seen in site-geometry.muro at line 4)
```

Two buildings can share an origin. Keep one on `grid X` and `grid Y` and use a [rotated frame](grid.md#rotated-orthogonal-frames) for the other. For example, `frame AB at:X3,Y1 angle:30 A:0,3000 B:0,4000` turns the room `A1..A2 B1..B2` 30° counterclockwise. Both buildings use the same bearing for the model's +Y axis.

Keep the survey in a separate [layer](import.md).

```muro-part
import ./site-geometry.muro
```

Neither declaration accepts overrides or removal. To compare positions or bearings, import one design from two entries with different survey values and run [`diff`](../cli/diff.md).

`origin` without `azimuth` triggers [SIT06](../diagnostics/sit.md#sit06). A bearing alone gives no warning.

```text
⚠ origin is written without azimuth, so the model has a position but no bearing
```

```muro
muro 2.1.0
name Survey origin
unit mm
grid X 0 8000
grid Y 0 6000
level L1 0 h:2700 slab:200

zone /site name:Site site:1 area:154.00
origin epsg:6677 easting:-8000.123 northing:-34000.456 elevation:2.35 vertical:6695
azimuth Y 347.5

space /site/house room X1..X2 Y1..Y2 level:L1 name:House
space /out/road name:Front-road road:6000 outside:1

polygon /site -2000,-2000 12000,-2000 12000,9000 -2000,9000

boundary /site/house /out/road edge:S t:150
  door w:900 name:Entry
boundary /site/house /out/road edge:N t:150
boundary /site/house /out/road edge:E t:150
boundary /site/house /out/road edge:W t:150
```

## azimuth — bearing of +Y {#azimuth}

```text
azimuth Y <degrees>
```

Only `Y` is valid. For example, `azimuth X` fails. Specify the bearing of +Y in degrees clockwise from true north, `0 ≤ a < 360`.

```muro-part
azimuth Y 347.5
```

`azimuth Y 347.5` means 12.5° west of north. Omission leaves the bearing unknown. `azimuth Y 0` explicitly points +Y north.

### Face bearings and north arrows {#bearings}

Site and floor plans show +Y upward. The arrow turns counterclockwise by the bearing, so `azimuth Y 90` puts north on the left.

| Word | Face | True bearing |
|---|---|---|
| `N` | +Y | *a* |
| `E` | +X | (*a* + 90) mod 360 |
| `S` | −Y | (*a* + 180) mod 360 |
| `W` | −X | (*a* + 270) mod 360 |

[`edge:N`](orientation.md) always selects +Y. [`light`](../cli/light.md) uses the conditions beyond the window and ignores the bearing. Verify the direction in the plan, [`site`](../cli/site.md) or model summary. The parser cannot distinguish a magnetic bearing from true north.

### Range and duplicate declarations {#azimuth-errors}

```text
azimuth is a bearing clockwise from true north, 0 <= v < 360: -12.5 (write 347.5)
```

`370`, `-12.5` and `360` fail. Write `10`, `347.5` or `0` respectively. The processor does not wrap input values.

A second declaration fails even in another layer.

```text
Duplicate azimuth: a model has one frame (first seen in site-geometry.muro at line 5)
```

### Window bearing example {#bearing-example}

```muro
muro 2.1.0
name Window bearing
unit mm
grid X 0 3600 7200
grid Y 0 4500
level L1 0 h:2400 slab:150
azimuth Y 347.5
space /L1/a room X1..X2 Y1..Y2 daylight:1
space /L1/b room X2..X3 Y1..Y2 daylight:1
space /out name:Outside outside:1
boundary /L1/a /L1/b
  door w:800
boundary /L1/a /out edge:S
  window w:1600 h:1200
boundary /L1/a /out edge:N
boundary /L1/a /out edge:W
boundary /L1/b /out
```

At 347.5°, the `S` window of `/L1/a` faces 167.5°, just east of south.

## polygon — site outline {#polygon}

Give at least three `x,y` pairs in model millimetres along the grid's +X and +Y axes. Negative coordinates are valid. Translate survey points into the model frame and rotate them if needed. The polygon closes automatically. See [a complete example](../../../conformance/cases/syntax-polygon-site-1/main.muro).

```text
polygon /zone-path x,y x,y x,y …
```

```muro-part
polygon /site -2600,-7000 38000,-7000 38000,19600 2000,21000 -2600,15000
```

### Site zone and quantities {#site-zone}

The first argument names a [zone](zone.md) with `site:1` for [`koyu site`](../cli/site.md). A missing matching zone gives a warning.

```text
⚠ No zone corresponds to polygon /siteX
```

```muro
muro 2.1.0
name Site polygon
unit mm
grid X 0 8000
grid Y 0 6000
level L1 0 h:2700 slab:200

zone /site name:Site site:1 area:154.00
space /site/house room X1..X2 Y1..Y2 level:L1 name:House
space /out/road name:Front-road road:6000 outside:1

polygon /site -2000,-2000 12000,-2000 12000,9000 -2000,9000

boundary /site/house /out/road edge:S t:150
  door w:900 name:Entry
boundary /site/house /out/road edge:N t:150
boundary /site/house /out/road edge:E t:150
boundary /site/house /out/road edge:W t:150
```

```text
Site /site (Site)
  Site shape: polygon with 4 vertices (a polygon declaration — given geometry)
  Site area: declared 154.00 m2 / derived 154.00 m2
  Road: /out/road (Front-road) width 6000mm / frontage 28000mm
  Building footprint (horizontal projection, rough): 48.00 m2 → building coverage ratio 31.2%
  Total floor area: 48.00 m2 → floor area ratio 31.2%
```

| Derivation | What it feeds |
|---|---|
| area (shoelace) | site area, reconciled against the zone's `area:` (the surveyed figure in m2) |
| the outline | the check for a building escaping the site |
| the site boundary line | the site plan — drawn on the lowest storey's plan as a dash-double-dot line (grid lines are dash-dot) |

The `site` question still answers without a `polygon` — the site area is then derived from the union of the spaces inside the site and the indoor footprint. A `polygon` replaces that with the surveyed shape.

### Outline checks and site assessment {#site-checks}

[Site diagnostics](../diagnostics/sit.md) report duplicate vertices (SIT01) and self-intersections (SIT02) as errors and an unmatched zone (SIT04) as a warning.

```text
✖ The site shape has a duplicate vertex (12000,-2000)
✖ The site shape is self-intersecting (near 5000,3500)
```

The [schematic rules](../validate/site.md) report `koyu.schematic.site.escape` as a violation and `koyu.schematic.site.area` as a caution (tolerance ±0.05 m²).

```text
✖ [koyu.schematic.site.escape] esc.muro:line 8: /L1/house escapes the site shape (near 0,0)
⚠ [koyu.schematic.site.area] site.muro:line 8: Declared and derived site areas disagree: declared 150 m2 / derived 154.00 m2 (/site)
```

The escape test uses the derived region after [line cuts](line.md). It excludes `outside:1` spaces and those beneath the polygon's own zone path.

A separate [site layer](../../howto/describe-a-site.md) can supply the polygon. A second polygon for the same path fails composition, even in another layer.

```muro-part
import ./site-geometry.muro
```
