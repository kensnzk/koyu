---
title: koyu site
mode: reference
---

# koyu site

Reports site area, road frontage, coverage and floor area ratio.

For curved rooms the footprint uses the union of sampled outlines at
the storey datums. A site without a polygon uses the same projection
including site spaces. Floor totals use the [room areas](stats.md).

## Usage {#usage}

```text
koyu site <entry.muro>
```

No flags.

## Site and road declarations {#the-two-declarations-it-needs}

| Element | How it is written |
|---|---|
| The site | A **zone** carrying `site:1` |
| A road | An outside space with `outside:1` and `road:<width in mm>` |

Either declaration is enough for a report. With neither, the command exits 1. Use both to measure frontage along a site boundary.

## Output {#output}

```sh
npx tsx src/cli.ts site examples/house/main.muro
```

```text
Site /site (敷地)
  Site area: declared 126.24 m2 / derived 126.24 m2
  Road: /out/road (南側道路) width 6000mm / frontage 10280mm
  Building footprint (horizontal projection, rough): 53.00 m2 → building coverage ratio 42%
  Total floor area: 92.75 m2 → floor area ratio 73.5%
```

| Line | Contents |
|---|---|
| `Frame` | Only when [`origin`](../muro/origin.md) is declared. The EPSG code, the easting and northing **in metres**, and the height of `z = 0` if written |
| `Bearing` | Only when [`azimuth`](../muro/origin.md#azimuth) is declared. **The bearing in figures and again in words** |
| `Site` | The site zone's path and display name |
| `Site shape` | Only when a `polygon` is declared. The vertex count |
| `Site area` | Both figures as `declared … / derived …` when `area:` is written; otherwise one figure as `Site area (derived):` |
| `Road` | One line per road: width and frontage |
| `Building footprint` | Building footprint (horizontal projection, rough) and coverage ratio |
| `Total floor area` | Total floor area and floor area ratio |

The denominator of the ratios is the declared value when `area:` is written, and the derived value otherwise.

`Frame` and `Bearing` appear even without a site. A bearing of 352.4° reads as 7.6° west of true north. Check the drawing’s north reference before copying a bearing.

## When the site shape is declared

Writing the site shape as a `polygon` makes the area come from that polygon. The reconciliation against the zone's `area:` (the surveyed figure) is simply the two numbers side by side.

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

`site` prints both figures without judging the difference. In [`koyu validate`](validate.md), `koyu.schematic.site.area` issues a caution if the declared area differs from the unrounded polygon area by at least 0.05 m². The same profile checks [containment and road frontage](../validate/site.md) with `koyu.schematic.site.escape` and `koyu.schematic.site.frontage`. The latter screens each road for at least 2 m of frontage.

## How frontage is counted

Frontage sums the lengths of boundary segments between the road and spaces whose paths lie under the selected site zone. A direct boundary with `/site/house` counts when `/site` is the site zone. One with `/house` does not.

## When there is no site

```sh
npx tsx src/cli.ts site examples/mansion.muro
```

```text
There is no site (write site:1 on a zone and road:<width> on the road)
```

## Exit codes {#exit-codes}

| Exit code | Meaning |
|---|---|
| 0 | The site report came out |
| 1 | There is no site (no zone with `site:1` and no exterior with `road:`), or the input could not be read |
| 2 | No file path was given (usage is printed) |

**`site` only produces numbers; it never passes judgement.** Whether a coverage ratio of 51.9% exceeds the permitted figure is not information this surface holds.

## About the coarseness

The rules for what counts toward the building footprint are rough. Overhangs, the treatment of basements and garage relief are all ignored. Total floor area is the same figure as [`koyu stats`](stats.md)'s indoor floor area, so semi-outdoor and outdoor are not in it.
