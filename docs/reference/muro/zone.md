---
title: zone — the counted aggregation
mode: reference
---

# zone — the counted aggregation

See [a complete example](../../../conformance/cases/syntax-zone-example/main.muro) for the surrounding declarations.

```muro-part
zone /L3..L10/A name:Type-A lease.category:exclusive
zone /site name:Site site:1 area:1097.80
```

`zone <path> [attributes...]` is **an aggregation with no geometry**. It groups the [spaces](space.md) beneath it by path prefix, sums their area, and hands attributes down. A dwelling, a department, a site — anything that is counted but has no form of its own — belongs here.

Because a zone has no form, it appears in no plan and no axonometric, and it cannot be an end of a [boundary](boundary.md).

## The path prefix decides what is beneath

Beneath the zone `/L1/A` is every space whose path begins `/L1/A/`. A space at the zone's own path is not beneath it.

```muro
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
zone /L1/A name:Type-A lease.category:exclusive
space /L1/A/ldk ldk X1..X2 Y1..Y2
space /L1/A/room room X2..X3 Y1..Y2 lease.category:common
space /out outside:1
boundary /L1/A/ldk /out
boundary /L1/A/room /out
```

```text
$ npx tsx src/cli.ts stats z2.muro --by lease.category
L1
  /L1/A/ldk	ldk	ldk	14.40 m2
  /L1/A/room	room	room	14.40 m2
  Subtotal 28.80 m2
Total 28.80 m2 (indoor floor area)
By zone (counted aggregation):
  /L1/A	Type-A	28.80 m2
  ldk: 14.40 m2
  room: 14.40 m2
By lease.category: exclusive 14.40 m2 (50.0%) / common 14.40 m2 (50.0%)
```

**A namespaced key not written on the space is taken from the deepest zone above it that carries it.** Above, `/L1/A/ldk` takes `lease.category:exclusive` from the zone while `/L1/A/room` keeps the `common` it wrote itself.

A zone carries as many such keys as you write on it, and none of them crowds out the others. The `By lease.category:` line appears only because `--by` asked for that key; [stats](../cli/stats.md) groups by no key of its own.

## To divide into rooms, make the parent a zone

When splitting a dwelling into rooms, **the parent must not be a `space`.** If the parent and child occupy overlapping regions on the same level, koyu reports [GEO02](../diagnostics/geo.md#geo02).

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/A unit X1..X3 Y1..Y2
space /L1/A/ldk ldk X1..X2 Y1..Y2
space /out outside:1
boundary /L1/A /out
boundary /L1/A/ldk /out
```

```text
✖ z1.muro:line 4: Space regions overlap: /L1/A and /L1/A/ldk
```

Replace `space /L1/A unit X1..X3 Y1..Y2` with `zone /L1/A name:Type-A` and remove `boundary /L1/A /out`. Keep the boundary on `/L1/A/ldk`. A zone has no boundary of its own. Its floor area is the sum of its members’ floor areas.

## The attributes

The keys writable on a zone are the ones listed here, plus any namespaced key containing a dot. A key in neither category is the error [ATT03](../diagnostics/att.md#att03). A division of the building — a tenancy, a fire compartment, a department — is written as a namespaced key.

| Key | Value | Meaning |
|---|---|---|
| `name:` | free word | Display name, shown in listings and totals |
| `site:` | `0` / `1` | The mark of the site. The zone with `1` is what `site` asks about. One per model |
| `area:` | positive number, m² | The declared site area (a survey figure). Reconciled against the derived area |
| `uid:` | opaque token | Persistent identity across renames. Digits alone, or whitespace, is an error. Unique across the whole model, spanning space and zone |
| `use:` | free word | **Retired after muro 1.2.** A file declaring 1.3 or later that writes it is [VER07](../diagnostics/ver.md#ver07) |

`road:` belongs to the `exterior` space that is the road, not to a zone. On a zone it is stopped.

```text
✖ z7.muro:line 4: zone /L1/A carries road:, which is not in the ledger (check the spelling, or add a namespace if the value is only carried — e.g. acme.road:12000)
```

## The site zone

The zone carrying `site:1` is the site. Site area, road frontage, building coverage and floor area ratio are all derived starting from it.

```muro
muro 2.1.0
grid X 0 12000
grid Y 0 10000
level L1 0 h:3000 slab:200
zone /site name:Site site:1 area:120.00
space /site/bldg office X1..X2 Y1..Y2 level:L1 name:Office
space /road road:6000 name:Front-road outside:1
boundary /site/bldg /road edge:S t:200
polygon /site 0,0 12000,0 12000,10000 0,10000
```

```text
$ npx tsx src/cli.ts site site.muro
Site /site (Site)
  Site shape: polygon with 4 vertices (a polygon declaration — given geometry)
  Site area: declared 120.00 m2 / derived 120.00 m2
  Road: /road (Front-road) width 6000mm / frontage 12000mm
  Building footprint (horizontal projection, rough): 120.00 m2 → building coverage ratio 100%
  Total floor area: 120.00 m2 → floor area ratio 100%
```

Three things to read in that.

- With a site polygon, the [schematic area rule](../validate/site.md#site-area) compares `area:` with the polygon area. An absolute difference of 0.05 m² or more produces a caution. Without a polygon this rule has no comparison to make.
- The shape of the site is written separately, by [polygon](origin.md#polygon). Without a polygon for the `site:1` zone, the derived area comes from the union of the spaces on the site and the building's horizontal projection. A polygon with no corresponding zone is the warning [SIT04](../diagnostics/sit.md#sit04).
- **`/site` is not a level name, so the spaces beneath it inherit no level.** Drop the `level:L1` above and it becomes the error [SUF02](../diagnostics/suf.md#suf02).

## Level spans

If the first segment of the path has the form `L3..L10`, it expands over the declared levels in ascending z, exactly as for a [space](space.md). This is how the same zone is placed on every typical floor.

```muro-part
zone /L3..L10/A name:Type-A lease.category:exclusive
```

## Diagnostics

| Situation | What comes out |
|---|---|
| The same zone path declared twice | a parse error (`Duplicate zone path: /L1/A`) |
| No space beneath it | [ZON01](../diagnostics/zon.md#zon01) — warning |
| A space and a zone at the same path | [ZON02](../diagnostics/zon.md#zon02) — warning |
| `uid:` all digits / containing whitespace / duplicated | [UID01 / UID02 / UID03](../diagnostics/uid.md) — errors |

```text
$ npx tsx src/cli.ts check z3.muro --json
[
 {
  "code": "ZON01",
  "severity": "warning",
  "message": "There are no spaces beneath zone /L2/A",
```

ZON01 stays a warning because a file split into layers may legitimately be read before the layer holding its spaces. If it is still empty after composition, the path is almost always misspelled.

## Canonical JSON

A zone holds its path and its attributes. Area is derived, so it is not stored.

```text
  "zones": {
    "/site": {
      "attrs": {
        "area": 120,
        "name": "Site",
        "site": 1
      }
    }
  },
```
