---
title: office — storeys and a void
mode: reference
---

# office — storeys and a void

Run the queries on the [complete building entry](../../examples/office.muro).

The office has two floors and a roof level. The example omits bulkheads and door hardware. See [model sizes](index.md#scale).

![office L1](../img/office-L1.svg)

![office L2](../img/office-L2.svg)

## Source excerpts {#source}

[`level R`](../reference/muro/level.md) bounds the L2 height check without hosting rooms. The hall rises `h:6700`. `void:1` on `/L2/void` and `boundary /L1/hall /L2/void type:void` remove the floor above it.

```muro-part
boundary /L1/stair /L2/stair type:stair
boundary /L1/ev /L2/ev type:shaft
boundary /L1/hall /L2/void type:void
```

The stair allows passage and the shaft does not. `type:open` permits passage. The low wall and railing facing the void carry `air:1`. Opening ratios such as `at:0.8` and `at:0.25` locate centres within the segment.

```muro-part
space /L1/hall     hall     X1..X2 Y1..Y2       name:エントランスホール lease.category:common floor:フローリング h:6700
  area X1..X1+1800 Y1..Y2 name:土間 floor:モルタル
space /L1/office   office   X2..X4 Y1..Y2       name:事務室 lease.category:rentable
boundary /L1/office /L1/corridor t:120 spec:LGS
  door w:900
  seg at:0.75 w:3600 spec:ガラスパーティション
```

An [`area`](../reference/muro/area.md) changes the hall finish while preserving one 40.96 m² room. A [`seg`](../reference/muro/boundary.md#seg) changes a wall finish without adding a boundary or route.

## Second-floor route to the exterior {#second-floor-route-to-the-exterior}

The lift is a shaft and cannot be walked, so the route goes through the stair.

```sh
npx tsx src/cli.ts doors examples/office.muro /L2/office /out
```

```text
4 doors — /L2/office → /L2/corridor → /L2/stair → /L1/stair → /L1/corridor → /L1/hall → /out
```

`/L2/stair → /L1/stair` is the vertical boundary of the stair, and `type:stair` is always passable, so it adds no door.

## Heights and voids {#heights-and-voids}

```sh
npx tsx src/cli.ts levels examples/office.muro
```

```text
R	z:8000	slab:1300
L2	z:4000	h:2700	slab:1300
  ↑ storey height 4000 = ceiling 2700 + slab 1300
L1	z:0	h:2700	slab:600
  ↑ storey height 4000 = ceiling 2700 + slab 1300
Per-space ceiling height: /L1/hall h:6700
```

For each ordinary room with an upper level and known dimensions, `check` compares ceiling height plus upper slab thickness with the storey height. Here 2700 + 1300 = 4000 mm fits exactly. The hall rises to 6700 mm through the [void](../reference/diagnostics/hgt.md#hgt01) and is listed separately.

## Floor area and the void {#floor-area-and-the-void}

The void contributes no indoor floor area.

```sh
npx tsx src/cli.ts stats examples/office.muro --by lease.category
```

```text
L1
  /L1/hall	エントランスホール	hall	40.96 m2
  /L1/office	事務室	office	81.92 m2
  /L1/corridor	廊下	corridor	30.72 m2
  /L1/stair	階段室	stair	12.80 m2
  /L1/ev	EV	ev	12.80 m2
  /L1/wc-m	男子WC	wc	12.00 m2
  /L1/wc-w	女子WC	wc	13.60 m2
  /L1/machine	機械室	machine	25.60 m2
  Subtotal 230.40 m2
L2
  /L2/void	エントランス吹抜け	void (not counted as floor area)
  /L2/office	執務室	office	102.40 m2
  /L2/corridor	廊下	corridor	10.24 m2
  /L2/stair	階段室	stair	12.80 m2
  /L2/ev	EV	ev	12.80 m2
  /L2/wc-m	男子WC	wc	12.00 m2
  /L2/wc-w	女子WC	wc	13.60 m2
  /L2/machine	倉庫	machine	25.60 m2
  Subtotal 189.44 m2
Total 419.84 m2 (indoor floor area)
  hall: 40.96 m2
  office: 184.32 m2
  corridor: 40.96 m2
  stair: 25.60 m2
  ev: 25.60 m2
  wc: 51.20 m2
  machine: 51.20 m2
By lease.category: common 235.52 m2 (56.1%) / rentable 184.32 m2 (43.9%)
```

Only the `void` row carries `(not counted as floor area)`. The rentable ratio of 43.9% is written nowhere — it falls out of counting by `lease.category`, the key this example writes.

**Related** · [house](house.md) · [mansion](mansion.md)
