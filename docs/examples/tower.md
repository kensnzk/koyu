---
title: tower — site polygon, exception floors, bands
mode: reference
---

# tower — site polygon, exception floors, bands

Run the queries on the [complete building entry](../../examples/tower/main.muro).

Retail occupies the lower floors of this eleven-storey building on an irregular corner site. The upper floors contain housing. The entry composes separately authored layers. See [model sizes](index.md#scale).

`main.muro` is the base layer; the other eight are `assets`, `site-geometry`, `site`, `L1`, `L2`, `typical`, `L3` and `L11`.

![tower L1](../img/tower-L1.svg)

## Source excerpts {#source}

`site-geometry.muro` supplies the surveyed [`polygon`](../reference/muro/origin.md#polygon). The 12 m south road and 6 m east road have frontage equal to the lengths of their respective boundary segments.

```muro-part
polygon /site -2600,-7000 38000,-7000 38000,19600 2000,21000 -2600,15000
```

The [bands](../reference/muro/band.md) divide type A into bedrooms, a wet core and an entrance hall. Both omit `w:rest`, so the widths must fill the band exactly. Expansion gives the same [canonical JSON](../reference/json/index.md) as explicit positions.

```muro-part
band Y X1..X1+3200 Y1..Y2
  space /L3..L10/A/bed2 bedroom w:2400 name:洋室2 daylight:1
  space /L3..L10/A/bed1 bedroom w:3200 name:洋室1 daylight:1

band X X1+3200..X2+3200 Y1+4000..Y2
  space /L3..L10/A/wet  wet  w:4800 name:水回り
  space /L3..L10/A/hall hall w:1600 name:玄関
```

`typical.muro` spans dwellings over `/L3..L10/`, core over `/L3..L11/` and balconies over `/L4..L10/`. The 31 lines in `L3.muro` add terraces and change glazing without replacing dwellings. `style:auto` selects an automatic door symbol.

```muro-part
space /L3/tA terrace X1..X3 Y1-4600..Y1 name:テラスA
space /L3/tB terrace X3..X4+3200 Y1-4600..Y1 name:テラスB
space /L3/tC terrace X4+3200..X6 Y1-4600..Y1 name:テラスC

boundary /L3/A/ldk /L3/tA t:100 spec:サッシ
  door BD1 from-start:5000 name:掃き出し引違い
  window W1 from-start:1900 name:掃き出し
  window W3 from-start:6700
boundary /L3/tA /L3/tB t:60 spec:隔て板 air:1
boundary /L3/tA /out/road-s edge:S t:120 spec:パラペット+手すり air:1 h:1200
```

![tower L3](../img/tower-L3.svg)

![tower L5](../img/tower-L5.svg)

L3 and L5 both come to 422.40 m² of interior floor area, but the semi-outdoor breakdown differs.

```text
  /L3/tA	テラスA	terrace	58.88 m2 (semi-outdoor, reported separately)
  /L3/tB	テラスB	terrace	44.16 m2 (semi-outdoor, reported separately)
  /L3/tC	テラスC	terrace	44.16 m2 (semi-outdoor, reported separately)
  Subtotal 422.40 m2
```

```text
  /L5/bA	バルコニーA	balcony	19.20 m2 (semi-outdoor, reported separately)
  /L5/bB	バルコニーB	balcony	14.40 m2 (semi-outdoor, reported separately)
  /L5/bC	バルコニーC	balcony	14.40 m2 (semi-outdoor, reported separately)
  Subtotal 422.40 m2
```

147.20 m² of terrace against 48.00 m² of balcony. **Thirty-one lines of difference layer produce that.**

The penthouses and the shared roof terrace on the top floor.

![tower L11](../img/tower-L11.svg)

## Ninth-floor route to the road {#ninth-floor-route-to-the-road}

The route runs out of the tower, through the podium, across the landscape and onto the road as one continuous path across storeys.

```sh
npx tsx src/cli.ts doors examples/tower/main.muro /L9/A/ldk /out/road-s
```

```text
4 doors — /L9/A/ldk → /L9/A/hall → /L9/corridor → /L9/st2 → /L8/st2 → /L7/st2 → /L6/st2 → /L5/st2 → /L4/st2 → /L3/st2 → /L2/st2 → /L1/st2 → /site/west → /site/walk → /out/road-s
```

## Site measurements {#site-measurements}

The declared survey figure matches the shoelace area of the polygon.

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

## Terrace cover and daylight {#terrace-cover-and-daylight}

The L4 balconies cover the inner strip of the 4600 mm L3 terraces. On both L3 and L5 the LDK windows have a 0.7 factor and 6.01 m² effective area.

```sh
npx tsx src/cli.ts light examples/tower/main.muro
```

```text
  /L3/A/ldk	LDK	window 6.01 m2 / floor 33.28 m2 = 1/5.5
  /L5/A/ldk	LDK	window 6.01 m2 / floor 33.28 m2 = 1/5.5
  /L11/PA	ペントハウスA	window 15.07 m2 / floor 89.60 m2 = 1/5.9
  /L11/PB	ペントハウスB	window 15.07 m2 / floor 89.60 m2 = 1/5.9
```

These four lines come from measurements for 66 rooms. The last line starts with `66 rooms in daylight scope`. This example derives cover from overlap with upper spaces. Muro also supports [explicit roofs and canopies](../reference/muro/roof.md).
