---
title: Paths and area aggregation
mode: explanation
---

# Paths and area aggregation

The path `/L5/A/ldk` addresses one room and groups it under a dwelling and a storey. See [a complete example](../../conformance/cases/paths/main.muro).

## As an address

A sensor, booking system or BEMS can reference `/L5/A/ldk` directly.

```muro-part
space /L5/A/ldk ldk X1..X3 Y1..Y2 name:リビングダイニング
```

A leading `/L1/` identifies a level only if `level L1` exists.

```muro-bad
grid X 0 3600
grid Y 0 4000
space /L1/x room X1..X2 Y1..Y2
```

```text
✖ p3.muro:line 3: /L1/x has a region, but its level cannot be determined (give it at the head of the path or with level:)
```

`check` reports SUF02 and exits 1. For a dwelling across storeys, specify `level:` on its spaces. An explicit level takes precedence over the path prefix.

## As an aggregation hierarchy

Giving the parent and its rooms overlapping regions produces an error.

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/home unit X1..X3 Y1..Y2
space /L1/home/a room X1..X2 Y1..Y2
space /L1/home/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/home /out
boundary /L1/home/a /out
boundary /L1/home/b /out
```

```text
✖ p1.muro:line 4: Space regions overlap: /L1/home and /L1/home/a
✖ p1.muro:line 4: Space regions overlap: /L1/home and /L1/home/b
```

Use a [zone](../reference/muro/zone.md) for the parent. It has no geometry and totals the rooms under its prefix.

```muro
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
zone /L1/home name:住戸
space /L1/home/a room X1..X2 Y1..Y2
space /L1/home/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/home/a /out
boundary /L1/home/b /out
```

```text
L1
  /L1/home/a	a	room	14.40 m2
  /L1/home/b	b	room	14.40 m2
  Subtotal 28.80 m2
Total 28.80 m2 (indoor floor area)
By zone (counted aggregation):
  /L1/home	住戸	28.80 m2
```

Place the grouping key first.

| Idiom | Examples | What you want to aggregate by |
|---|---|---|
| `/L1/room` — level first | `two-rooms`, `office`, `mansion`, `tower`, `complex` | area per storey, checks per storey |
| `/home/room` + `level:L1` — dwelling first | `house` | area per dwelling, maisonettes |

## Identity across renames {#identity}

Use paths for `boundary`, `doors` and [area totals](../reference/cli/stats.md). For sensors, surveys and registers that must survive a rename, use an opaque `uid:` unique across the model. Generated tokens are random and independent of the path.

```muro-part
space /L5/A/ldk ldk X1..X3 Y1..Y2 uid:u-7f3k9m2qx4b8dhtv
```

Only `space` and `zone` take `uid`. See [identity](../reference/identity.md) for relation keys.

## It also works as a namespace

[Layers](composition-is-for-time.md) share one namespace. For example, `L5.muro` can define `/L5/...` and `core.muro` can define `/B2..L19/core/...` without a file prefix. Use distinct paths for distinct declarations.
