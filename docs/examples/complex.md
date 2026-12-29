---
title: complex — a very large mixed-use building
mode: reference
---

# complex — a very large mixed-use building

Run the queries on the [complete building entry](../../examples/complex/main.muro).

The complex combines retail, plant, offices and a hotel on two basement storeys and nineteen storeys above ground. See [model sizes](index.md#scale).

![complex L1](../img/complex-L1.svg)

The composition:

| Band | Floors | Content |
|---|---|---|
| Podium | 1–5F | Retail and food. L1 has a 6,600 mm storey height and a 5,000 mm ceiling. L2–L5 have 4,800 mm storeys and 3,300 mm ceilings. |
| Plant | 6F | A whole level of plant between podium and tower |
| Mid-rise | 7–13F | Offices. A rectangular typical floor written once |
| High-rise | 14–19F | Hotel. Guest rooms divided by bands |
| Basement | B1–B2 | Parking, plant, loading. One scissor ramp |
| Core | B2–L19 | Two stairs and two lift banks. **Nine lines** |

## Source excerpts {#source}

Nine lines repeat the core over 21 levels. Check the stairs, lavatories, tea point and risers off the lift lobby with [`doors`](../reference/cli/doors.md). Contact alone creates no doorway.

```muro-part
space /B2..L19/ps shaft X4..X4+1400 Y4..Y5 name:PS・EPS lease.category:common
space /B2..L19/st1 stair X4+1400..X4+4100 Y4..Y5 name:階段1 lease.category:common stair:N form:return
space /B2..L19/ev1 shaft X4+4100..X4+8900 Y4..Y5 name:EVバンク1 lease.category:common lift:1
space /B2..L19/ev2 shaft X4+8900..X4+13700 Y4..Y5 name:EVバンク2 lease.category:common lift:1
space /B2..L19/wcm service X4+13700..X4+16900 Y4..Y5 name:男子便所 lease.category:common
space /B2..L19/wcw service X4+16900..X4+19900 Y4..Y5 name:女子便所 lease.category:common
space /B2..L19/tea service X4+19900..X4+21300 Y4..Y5 name:給湯室 lease.category:common
space /B2..L19/st2 stair X4+21300..X7 Y4..Y5 name:階段2 lease.category:common stair:N form:return
space /B2..L19/hall corridor X4..X7 Y4-3200..Y4 name:EVホール lease.category:common
```

The podium follows a site diagonal with [`line X1,Y5+2000 X2,Y6`](../reference/muro/line.md).

```muro-part
boundary /L1/w04 /out t:300 spec:カーテンウォール
  line X1,Y5+2000 X2,Y6
boundary /L1/bohE /out t:300 spec:カーテンウォール
  line X7+4000,Y6 X8,Y5+2000
```

[`column 900 B2..L6`](../reference/muro/column.md) uses floor-supported grid intersections. Sizes decrease on upper storeys.

```muro-part
column 900 B2..L6
column 800 L7..L13
column 700 L14..L19
```

Thirteen band members on six levels produce 78 hotel rooms. `daylight:0` excludes them from daylight measurements regardless of window size. The offices are also outside the declared scope.

```muro-part
band X X2..X8 Y2..Y2+9000
  space /L14..L19/r01 room w:6000 name:客室01 lease.category:rentable daylight:0
  space /L14..L19/r02 room w:6000 name:客室02 lease.category:rentable daylight:0
  space /L14..L19/r03 room w:6000 name:客室03 lease.category:rentable daylight:0
  space /L14..L19/r08 room w:rest name:客室08 lease.category:rentable daylight:0
```

![complex L14](../img/complex-L14.svg)

## Riser counts by storey {#riser-counts-by-storey}

The same stair enclosure can have different riser counts as the storey height changes. Neither riser count nor tread appears in the source.

```sh
npx tsx src/cli.ts runs examples/complex/main.muro
```

```text
B2→B1	lift	EVバンク1	/B2/ev1
B2→B1	lift	EVバンク2	/B2/ev2
B2→B1	ramp	車路	rise 4200mm	return	slope 1/9.2	going 38800mm	/B2/ramp
B2→B1	stair	階段1	rise 4200mm	return	24 risers of 175mm, tread 300mm	going 6600mm	/B2/st1
B2→B1	stair	階段2	rise 4200mm	return	24 risers of 175mm, tread 300mm	going 6600mm	/B2/st2
B1→L1	lift	EVバンク1	/B1/ev1
B1→L1	lift	EVバンク2	/B1/ev2
B1→L1	ramp	車路	rise 5100mm	return	slope 1/7.6	going 38800mm	/B1/ramp
B1→L1	stair	階段1	rise 5100mm	return	29 risers of 176mm, tread 300mm	going 8400mm	/B1/st1
B1→L1	stair	階段2	rise 5100mm	return	29 risers of 176mm, tread 300mm	going 8400mm	/B1/st2
L1→L2	escalator	エスカレーター	rise 6600mm	straight	slope 1/1.5	going 9800mm	/L1/es
L1→L2	lift	EVバンク1	/L1/ev1
L1→L2	lift	EVバンク2	/L1/ev2
L1→L2	stair	階段1	rise 6600mm	return	37 risers of 178mm, tread 300mm	going 10800mm	/L1/st1
L1→L2	stair	階段2	rise 6600mm	return	37 risers of 178mm, tread 300mm	going 10800mm	/L1/st2
```

(The first 15 of 90 lines.)

**The same stair enclosure takes 24 risers in the basement and 37 at the entrance level.** The rectangle of `/B2..L19/st1` is written once; all that changed is the z of the levels. Treads settle at 300 mm, and the remainder becomes landing.

## Site measurements {#site-measurements}

A ten-vertex corner site with roads to the south and east.

```sh
npx tsx src/cli.ts site examples/complex/main.muro
```

```text
Site /site (敷地)
  Site shape: polygon with 10 vertices (a polygon declaration — given geometry)
  Site area (derived): 3854.00 m2
  Road: /road-s (南側道路) width 22000mm / frontage 56000mm
  Road: /road-e (東側道路) width 16000mm / frontage 40000mm
  Building footprint (horizontal projection, rough): 2204.00 m2 → building coverage ratio 57.2%
  Total floor area: 31606.24 m2 → floor area ratio 820.1%
```

No site area is declared (`area:`), so only `derived` appears. Declare it and the two are reconciled.

## Rentable area {#rentable-area}

```sh
npx tsx src/cli.ts stats examples/complex/main.muro --by lease.category
```

```text
Total 31606.24 m2 (indoor floor area)
  ...
  parking: 2049.60 m2
  machine: 1612.80 m2
  backyard: 2615.20 m2
  escalator: 153.60 m2
  shop: 4680.00 m2
  office: 7526.40 m2
  room: 4204.80 m2
By lease.category: common 12809.44 m2 (40.5%) / (unspecified) 2385.60 m2 (7.5%) / rentable 16411.20 m2 (51.9%)
```

The excerpt shows the indoor total and the last eight lines.

The 51.9% is derived, not declared: it is what counting by `lease.category` produces once the core, the plant level and the back of house are all in the description. The car park and its ramp are neither let nor common, so they carry no `lease.category` and land in `(unspecified)` — the type position already says `parking` and `ramp`, which is where the by-type lines above count them.

## Connections and door clearance {#connections-and-door-clearance}

`escalator:N` with `stack es L1..L5 type:stair` links the podium floors. `stack atrium L1..L5 type:void` creates the five-storey atrium. Check the void above a diagonal separately. `underground:1` marks basements and `spec` describes retaining walls.

Inspect landings at doors and the number of parallel escalators. [`validate`](../reference/cli/validate.md) checks for door obstructions with `koyu.schematic.column.blocksdoor`.
