---
title: house — site, semi-outdoor, layer composition
mode: reference
---

# house — site, semi-outdoor, layer composition

Run the queries on the [complete building entry](../../examples/house/main.muro).

Compare the single file `examples/house.muro` with the five layers in `examples/house/`. Both produce the same `stats`, `light` and `site` results. See [model sizes](index.md#scale).

![house L1](../img/house-L1.svg)

![house L2](../img/house-L2.svg)

## Source excerpts {#source}

The excerpts use English material names. The [zones](../reference/muro/zone.md) `/home` and `/site` group by path. Paths under `/home/…` need `level:` to locate each room. The LDK uses `X1..X2 Y1..Y3 + X2..X3 Y1..Y2`. The partial `boundary /home/ldk /home/void type:void` leaves its ceiling within the storey.

`zone /site … site:1 area:126.24` groups the garden and paths on L1, so the plan doubles as a site plan. The road is a separate exterior (`space /out/road … road:6000 outside:1`). The wall takes `spec` and the gate is a door.

```muro-part
boundary /site/garden /out/road edge:S t:120 spec:Block-wall+fence air:1 h:1200
  door w:900 style:gate-hinged name:Gate
boundary /site/garden /out/w edge:W t:120 spec:Block-wall air:1 h:1200
```

`air:1` makes the uncovered garden semi-outdoor. Its area appears separately and its daylight factor is 1.

The [entry](../reference/muro/import.md) declares `muro 2.1.0`, `name`, `unit`, `grid` and `level`, connects the stair and void and imports assets, site, L1 and L2.

```muro-part
grid X 0 3640 7280
grid Y 0 3640 7280

level L1 0 h:2400 slab:400
level L2 2900 h:2400 slab:500
level R 5800 slab:500

import ./assets.muro
import ./site.muro
import ./L1.muro
import ./L2.muro
```

[Assets](../reference/muro/asset.md) supply opening defaults.

```muro-part
asset D1  door   w:900  h:2100 style:hinged     name:Entrance-door
asset SD1 door   w:800  h:2000 style:sliding    name:Single-sliding-door
asset GT1 door   w:900  h:1200 style:gate-hinged name:Gate
asset W1  window w:2600 h:2200 sill:0           name:Full-height-window
asset W2  window w:1650 h:1100 sill:900         name:Waist-height-window
asset W3  window w:2600 h:1100 sill:1100        name:Clerestory
```

Instances can override them. `hinge:` and `swing:` control handing. The L1 layer specifies jamb gaps from the start of the wall segment.

```muro-part
boundary /home/ldk /site/garden t:150 spec:EW
  window W1 from-start:2340 name:Full-height-window
boundary /home/hall1 /site/east t:150 spec:EW
  door D1 from-start:1370 name:Entrance
```

## Site measurements {#site-measurements}

`area:126.24` is a declared survey figure. It is reconciled against the derived one.

```sh
npx tsx src/cli.ts site examples/house.muro
```

```text
Site /site (敷地)
  Site area: declared 126.24 m2 / derived 126.24 m2
  Road: /out/road (南側道路) width 6000mm / frontage 10280mm
  Building footprint (horizontal projection, rough): 53.00 m2 → building coverage ratio 42%
  Total floor area: 92.75 m2 → floor area ratio 73.5%
```

The frontage of 10280 mm is the sum of the boundary segment lengths between spaces under the site zone and exterior spaces carrying `road:`. Road-facing walls of `/home` contribute nothing because the rooms are outside the `/site` path. What coverage ratio and floor area ratio mean is in [Japanese building and regulatory terms](../glossary/japanese-building-terms.md).

## Effective window area {#effective-window-area}

```sh
npx tsx src/cli.ts light examples/house.muro
```

```text
  /home/ldk	LDK	window 7.54 m2 / floor 39.75 m2 = 1/5.3
  /home/bed1	主寝室	window 5.46 m2 / floor 26.50 m2 = 1/4.9
2 rooms in daylight scope — these are numbers, not a verdict (koyu validate applies the rule)
```

The LDK's 7.54 m² is the full-height window (2.6 × 2.2 = 5.72 m²) plus the sill window (1.65 × 1.1 = 1.815 m²). The garden is open to the sky, so the coefficient applied was 1.0.

## Single and layered files {#single-and-layered-files}

`stats`, `light` and `site` agree exactly. The only difference is how the openings are written, and [`diff`](../reference/cli/diff.md) says so in the language of composition.

```sh
npx tsx src/cli.ts diff examples/house.muro examples/house/main.muro
```

```text
+ asset D1
+ asset GT1
+ asset SD1
+ asset W1
+ asset W2
+ asset W3
± boundary /home/bed1 | /home/hall2: + door Bedroom-sliding-door SD1 w:800 h:2000 style:sliding name:Bedroom-sliding-door / − door at:0.5 (w:800)
± boundary /home/bed1 | /out/road edge:S: + window at:0.5 ref W1 / + window at:0.5 name Full-height-window
± boundary /home/hall1 | /home/ldk: + door edge:E at:0.5 ref SD1 / + door edge:E at:0.5 h 2000 / + door edge:E at:0.5 name Single-sliding-door / + door edge:E at:0.5 style sliding
± boundary /home/hall1 | /site/east: door Entrance at 0.5 → from-start:1370 / + door Entrance ref D1 / + door Entrance h 2100 / + door Entrance style hinged
± boundary /home/ldk | /site/garden: + window from-start:2340 W1 w:2600 h:2200 sill:0 name:Full-height-window / − window Full-height-window (w:2600 h:2200 sill:0 name:Full-height-window)
± boundary /home/ldk | /site/west: + window at:0.5 ref W2 / + window at:0.5 name Waist-height-window
± boundary /home/void | /out/road edge:S: + window Void-clerestory ref W3
± boundary /out/road | /site/garden edge:S: + door from-start:4690 GT1 w:900 h:1200 style:gate-hinged name:Gate / − door Gate (w:900 style:gate-hinged name:Gate)
```

The composed file introduces assets and replaces some centre ratios with end gaps. Layer boundaries do not affect the comparison.

**Related** · [mansion](mansion.md) · [tower](tower.md)
