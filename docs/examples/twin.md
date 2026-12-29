---
title: twin — a twin-tower redevelopment
mode: reference
---

# twin — a twin-tower redevelopment

Run the queries on the [complete building entry](../../examples/twin/main.muro).

Two towers share levels above a common base. The entry declares 39 levels for two basement storeys, 34 storeys above ground and the additional reference levels. See [model sizes](index.md#scale).

![twin L1](../img/twin-L1.svg)

The composition:

| Band | Floors | Content |
|---|---|---|
| Podium | L1–L4 | Retail and food, stepping back as it rises; the setback roofs become planted terraces |
| L5 | L5 | Hotel entrance, banqueting, roof garden on the podium |
| Tower A | L6–L34 | Offices. A 67.2 m × 33.6 m plate with a 12.6 m central core band |
| Tower B | L6–L18 | Hotel below (L6–L12), residences above (L13–L18). A 42.0 m × 25.2 m plate |
| Plant | M1 / M2 | **Absent from the floor numbers the public sees.** Above the banqueting hall, and at mid-height |
| Basement | B1–B2 | Parking, heat source, substation, control room, MDF, waste |

98 hotel rooms and 36 residential units — both real counts, obtained from the band expansion.

## Source excerpts {#source}

The `level L6..L20 …` range serves both towers. Distinct paths (`/L8/aoff1` and `/L8/hs01`) and disjoint plates distinguish the towers. M1 sits between L5 and L6, M2 between L20 and L21.

```muro-part
level L5 21300 h:5500 slab:900
level M1 28200 h:3200 slab:900
level L6..L20 32800 h:2800 slab:1400 pitch:4200
level M2 95800 h:2800 slab:1400
level L21..L34 100000 h:2800 slab:1400 pitch:4200
level R1 158800 h:3000 slab:900
```

The `stack` declarations connect the lift shafts, stairs and ramp. Tower A's low-rise lift bank (`aevL…`) connects B1..L20 and its high-rise bank (`aevH…`) connects L1..L34. The shaft spaces themselves extend from B2 to R1.

```muro-part
stack aevLs1 B1..L20 type:shaft
stack aevHs1 L1..L34 type:shaft
stack ast1 B2..L34 type:stair
stack bev1 B1..L18 type:shaft
stack bst1 B2..L18 type:stair
stack ramp B2..L1 type:stair
```

Tower B's `bev1..3` shafts continue through B1..L18. The `bhall1` and `bhall2` lobbies exist only on B1..L1 and L5..L18. This models the stops through lobby spaces without an equipment schedule.

Tower B keeps the same plate, core and storey height. Its hotel floors (L6–L12) and residential floors (L13–L18) divide five bays differently and use different `daylight:` values.

```muro-part
band X X14..X19 Y6..Y7
  space /L6..L12/hs01 room w:4200 name:客室S01 lease.category:rentable daylight:0
  space /L6..L12/hs02 room w:4200 name:客室S02 lease.category:rentable daylight:0
```

```muro-part
band X X14..X19 Y6..Y7
  space /L13..L18/rs01 unit w:8400 name:住戸S01 lease.category:exclusive daylight:1
  space /L13..L18/rs02 unit w:8400 name:住戸S02 lease.category:exclusive daylight:1
```

The examples show ten hotel rooms and five dwellings respectively. M2 separates the two typical office ranges in tower A.

```muro-part
space /L6..L20/aoff1 room X3..X11 Y6..Y7 name:貸室南 lease.category:rentable
space /L21..L34/aoff1 room X3..X11 Y6..Y7 name:貸室南 lease.category:rentable
```

![twin L8](../img/twin-L8.svg)

## Thirtieth-floor route to the road {#thirtieth-floor-route-to-the-road}

```sh
npx tsx src/cli.ts doors examples/twin/main.muro /L30/aoff1 /road-s
```

```text
5 doors — /L30/aoff1 → /L30/aoffW → /L30/ahall → /L30/ast1 → /L29/ast1 → /L28/ast1 → /L27/ast1 → /L26/ast1 → /L25/ast1 → /L24/ast1 → /L23/ast1 → /L22/ast1 → /L21/ast1 → /M2/ast1 → /L20/ast1 → /L19/ast1 → /L18/ast1 → /L17/ast1 → /L16/ast1 → /L15/ast1 → /L14/ast1 → /L13/ast1 → /L12/ast1 → /L11/ast1 → /L10/ast1 → /L9/ast1 → /L8/ast1 → /L7/ast1 → /L6/ast1 → /M1/ast1 → /L5/ast1 → /L4/ast1 → /L3/ast1 → /L2/ast1 → /L1/ast1 → /L1/ahall → /L1/alobby → /site/plazaW → /road-s
```

**`/M2/ast1` and `/M1/ast1` appear on the route.** The plant levels are absent from the public floor numbers, but the escape stair naturally passes through them. Nothing is derived that was not written — the stairs on the plant levels were written, so they show up on the route.

## Rentable area {#rentable-area}

```sh
npx tsx src/cli.ts stats examples/twin/main.muro --by lease.category
```

```text
Total 141448.56 m2 (indoor floor area)
Semi-outdoor 6534.08 m2 (balconies, external stairs and the like — whether they count is a matter of regulatory detail, so it is reported separately)
By lease.category: common 60487.47 m2 (42.8%) / (unspecified) 14868.00 m2 (10.5%) / rentable 63462.21 m2 (44.9%) / exclusive 2630.88 m2 (1.9%)
```

(The `Outdoor` line and the breakdown by type are left out.)

`rentable` and `exclusive` together are 66093.09 m2 — 46.7% of the floor area. **That figure is not declared anywhere; it falls out of counting by `lease.category`.** Whether it is a good number for a building of this kind is a question about the design, and koyu has no view on it — what koyu supplies is that the number moves the moment the description does.

`(unspecified)` is the car park, which is neither let nor common and so carries no `lease.category`. Its area is counted like any other, which is why the buckets add up to Total.

## Three roads and the fourteen-vertex site {#three-roads-and-the-fourteen-vertex-site}

```sh
npx tsx src/cli.ts site examples/twin/main.muro
```

```text
Site /site (敷地)
  Site shape: polygon with 14 vertices (a polygon declaration — given geometry)
  Site area: declared 23167.40 m2 / derived 23167.40 m2
  Road: /road-s (南側道路) width 25000mm / frontage 168000mm
  Road: /road-e (東側道路) width 18000mm / frontage 151200mm
  Road: /road-n (北側道路) width 16000mm / frontage 168000mm
  Building footprint (horizontal projection, rough): 9596.16 m2 → building coverage ratio 41.4%
  Total floor area: 141448.56 m2 → floor area ratio 610.5%
```

Frontage on three roads, and the declared survey figure of 23,167.40 m² matches the shoelace area of the fourteen vertices.

## Profile assessment {#profile-assessment}

```sh
npx tsx src/cli.ts validate examples/twin/main.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03
```

```text
✔ Nothing caught by validation (this is a judgement, not a guarantee about the composition)
```

The [schematic profile](../reference/validate/index.md) evaluates each applicable rule on its own subjects, such as ramps for slope and doors for column clearance. Here `koyu.schematic.ramp.declared-slope` is inapplicable because no ramp declares a positive `slope:` denominator. Run the same command with `--json` to see the reason. The assessment covers only those criteria.

## Repeated storeys and JSON {#repeated-storeys-and-json}

The [source and JSON comparison](vs-ifc.md#it-still-fits-an-order-of-magnitude-up) counts all eleven input files. Repeated declarations expand into individual records in [canonical JSON](../reference/json/index.md). Editing a shared layer can change several floors at once.

**Related** · [complex](complex.md) · [Examples by feature](index.md#features)
