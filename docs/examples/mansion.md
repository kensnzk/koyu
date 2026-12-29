---
title: mansion — writing the typical floor once
mode: reference
---

# mansion — writing the typical floor once

Run the queries on the [complete building entry](../../examples/mansion.muro).

This ten-storey building has 43 dwellings and internal corridors. A single typical floor describes repeated storeys. See [model sizes](index.md#scale).

![mansion L1](../img/mansion-L1.svg)

![mansion L5](../img/mansion-L5.svg)

![mansion L10](../img/mansion-L10.svg)

## Source excerpts {#source}

`level L3..L9 6700 pitch:2900 h:2400 slab:500` declares seven levels. The path segment `L2..L9` repeats spaces, zones, boundaries and indented doors across eight levels in elevation order. `zone /L2..L9/A` totals individual rooms alongside whole dwellings B–E.

```muro-part
zone /L2..L9/A name:Aタイプ lease.category:exclusive
space /L2..L9/A/ldk     ldk     X1+2600..X2 Y1..Y2-1800 + X1..X1+2600 Y1..Y1+1400 name:LDK
space /L2..L9/A/bedroom bedroom X1..X1+2600 Y1+1400..Y2-1800 name:洋室
space /L2..L9/A/balcony balcony X1..X2 Y1-1400..Y1 name:バルコニー
space /L2..L9/B unit X2..X3 Y1..Y2               name:Bタイプ lease.category:exclusive
```

[`stack ev L1..L10 type:shaft`](../reference/muro/stack.md) links the `/L?/ev` spaces on nine consecutive pairs of levels. The external stair adds nine more connections.

```muro-part
stack ev L1..L10 type:shaft
stack stair L1..L10 type:stair
```

The balcony assembly uses a sliding door for passage and a fixed window for daylight.

```muro-part
boundary /L2..L9/A/ldk /L2..L9/A/balcony t:180 spec:EW fire:60
  door w:1200 h:2200 from-start:800 name:掃き出し引違い
  window w:2600 h:2200 sill:0 from-start:2700 name:掃き出し窓
boundary /L2..L9/A/balcony /out t:120 spec:手すり air:1 h:1100
```

The railing's `air:1` makes the balcony semi-outdoor. The external stair uses the same condition. The daylight factor is 0.7 under cover and 1.0 in the open.

## Fifth-floor route to the exterior {#fifth-floor-route-to-the-exterior}

The external stair is `type:stair`, so it is passable, and it carries no doors — so descending any number of storeys adds none.

```sh
npx tsx src/cli.ts doors examples/mansion.muro /L5/A/ldk /out
```

```text
3 doors — /L5/A/ldk → /L5/A/hall → /L5/corridor → /L5/stair → /L4/stair → /L3/stair → /L2/stair → /L1/stair → /out
```

The route passes through eight spaces and three doors.

## Daylight across balconies {#daylight-across-balconies}

It can. The typical-floor window is written once, but the verdict is issued for all 51 rooms after expansion.

```sh
npx tsx src/cli.ts light examples/mansion.muro
```

```text
  /L2/A/ldk	LDK	window 4.00 m2 / floor 17.08 m2 = 1/4.3
  /L3/A/ldk	LDK	window 4.00 m2 / floor 17.08 m2 = 1/4.3
  /L4/A/ldk	LDK	window 4.00 m2 / floor 17.08 m2 = 1/4.3
  /L5/A/ldk	LDK	window 4.00 m2 / floor 17.08 m2 = 1/4.3
  /L6/A/ldk	LDK	window 4.00 m2 / floor 17.08 m2 = 1/4.3
  /L7/A/ldk	LDK	window 4.00 m2 / floor 17.08 m2 = 1/4.3
  /L8/A/ldk	LDK	window 4.00 m2 / floor 17.08 m2 = 1/4.3
  /L9/A/ldk	LDK	window 5.72 m2 / floor 17.08 m2 = 1/3.0
```

(Only the eight type-A LDK lines are shown. The full output is 52 lines, ending in `51 rooms in daylight scope`.)

The full-height window is 2.6 × 2.2 = 5.72 m². On floors 2 through 8 it counts as 4.00 m²; on the ninth it stays at 5.72. **Nothing sits above the ninth-floor balcony.** There is nowhere to write a roof, and "what is above" is read off the arrangement of spaces on the levels overhead.

## Dwelling totals {#dwelling-totals}

They can. The zone keeps the word "one dwelling".

```sh
npx tsx src/cli.ts stats examples/mansion.muro --by lease.category
```

```text
By zone (counted aggregation):
  /L2/A	Aタイプ	34.80 m2
  /L3/A	Aタイプ	34.80 m2
  /L4/A	Aタイプ	34.80 m2
  /L5/A	Aタイプ	34.80 m2
  /L6/A	Aタイプ	34.80 m2
  /L7/A	Aタイプ	34.80 m2
  /L8/A	Aタイプ	34.80 m2
  /L9/A	Aタイプ	34.80 m2
```

Type A is split into four spaces — LDK, bedroom, wet core, entrance hall — but as a zone it is one dwelling of 34.80 m². Types B to E are not split, so the space itself is the dwelling. From the counting side the difference does not arise.

The totals at the end read:

```text
Total 2366.40 m2 (indoor floor area)
Semi-outdoor 162.16 m2 (balconies, external stairs and the like — whether they count is a matter of regulatory detail, so it is reported separately)
By lease.category: common 662.40 m2 (28.0%) / exclusive 1704.00 m2 (72.0%)
```

The 162.16 m² of semi-outdoor is the balconies and the external stair. **Whether they count is a matter of regulatory detail, so they are never folded into the total.**

**Related** · [tower](tower.md) · [basement](basement.md)
