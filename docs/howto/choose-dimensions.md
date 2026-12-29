---
title: "Dimensions, derived quantities and area totals"
mode: explanation
---

# Dimensions, derived quantities and area totals

A 2 m lift width or a 30 m tenancy depth can pass [`check`](../reference/cli/check.md). The designer chooses dimensions under local requirements. These examples show how stair geometry, window ratios and area subtotals change with the inputs.

## Stair enclosure and tread depth {#stair}

[`runs`](../reference/cli/runs.md) derives the riser count and tread depth. It targets a 300 mm tread and assigns spare length to the landing. The six return stairs below share a 4200 mm rise and a 2800 mm width. Only the depth along the climb varies.

```text
4000	L1→L2	stair	S	rise 4200mm	return	24 risers of 175mm, tread 164mm	going 3600mm	/L1/s
4600	L1→L2	stair	S	rise 4200mm	return	24 risers of 175mm, tread 218mm	going 4800mm	/L1/s
5000	L1→L2	stair	S	rise 4200mm	return	24 risers of 175mm, tread 255mm	going 5600mm	/L1/s
5600	L1→L2	stair	S	rise 4200mm	return	24 risers of 175mm, tread 300mm	going 6600mm	/L1/s
6000	L1→L2	stair	S	rise 4200mm	return	24 risers of 175mm, tread 300mm	going 6600mm	/L1/s
7000	L1→L2	stair	S	rise 4200mm	return	24 risers of 175mm, tread 300mm	going 6600mm	/L1/s
```

[`validate`](../reference/cli/validate.md) reports `koyu.schematic.stair.proportion` cautions at 4000 and 4600 mm. The remaining examples pass this [schematic rule](../reference/validate/runs.md), which reflects Japanese practice.

```text
⚠ [koyu.schematic.stair.proportion] s4000.muro:line 11: Cramped step: /L1/s — derived tread 164mm, 2×riser+tread 514mm (wants tread ≥ 240mm and pace 550–700mm; deepen the shaft along travel, fold it with form:return, or raise riser:)
⚠ [koyu.schematic.stair.proportion] s4600.muro:line 11: Cramped step: /L1/s — derived tread 218mm, 2×riser+tread 568mm (wants tread ≥ 240mm and pace 550–700mm; deepen the shaft along travel, fold it with form:return, or raise riser:)
```

A taller storey needs a deeper enclosure for the same tread. At 6900 mm rise and 2800 mm width, 7000 mm depth gives a 253 mm tread.

```text
L1→L2	stair	S	rise 6900mm	return	39 risers of 177mm, tread 253mm	going 9600mm	/L1/s
```

[`levels`](../reference/cli/levels.md) shows whether the ceiling and the slab above fit the storey height.

## Floor depth and window ratio {#depth}

For a fixed 5600 × 2600 mm panel and 8400 mm room width, [`light`](../reference/cli/light.md) gives these ratios at depths of 10.2 and 16.8 m.

```text
  /L1/shallow	Depth-10200	window 14.56 m2 / floor 85.68 m2 = 1/5.9
  /L1/deep	Depth-16800	window 14.56 m2 / floor 141.12 m2 = 1/9.7
2 rooms in daylight scope — these are numbers, not a verdict (koyu validate applies the rule)
```

The deeper room falls below one seventh. With fixed window height, even full-width glazing has a depth limit. For a window facing a semi-outdoor space, the exterior boundary (`open` or `air:1`) and any cover above also affect the [measurement](windows-and-daylight.md).

## Area totals by category {#totals}

Set `lease.category:` on a space or its zone. [`stats`](../reference/cli/stats.md) groups by this key only when requested. The excerpt omits the type breakdown.

```text
$ npx tsx src/cli.ts stats examples/twin/main.muro --by lease.category
Total 141448.56 m2 (indoor floor area)
Outdoor 24911.04 m2 (plazas, open ground and the like — not counted as floor area)
Semi-outdoor 6534.08 m2 (balconies, external stairs and the like — whether they count is a matter of regulatory detail, so it is reported separately)
By lease.category: common 60487.47 m2 (42.8%) / (unspecified) 14868.00 m2 (10.5%) / rentable 63462.21 m2 (44.9%) / exclusive 2630.88 m2 (1.9%)
```

The car park has no category, so its area appears in `(unspecified)` and remains in the total. Compute the let proportion from these totals. [`site`](../reference/cli/site.md) reports ratios derivable from site data without assuming a zoning district.

```text
$ npx tsx src/cli.ts site examples/twin/main.muro
Site /site (敷地)
  Site shape: polygon with 14 vertices (a polygon declaration — given geometry)
  Site area: declared 23167.40 m2 / derived 23167.40 m2
  Road: /road-s (南側道路) width 25000mm / frontage 168000mm
  Road: /road-e (東側道路) width 18000mm / frontage 151200mm
  Road: /road-n (北側道路) width 16000mm / frontage 168000mm
  Building footprint (horizontal projection, rough): 9596.16 m2 → building coverage ratio 41.4%
  Total floor area: 141448.56 m2 → floor area ratio 610.5%
```
