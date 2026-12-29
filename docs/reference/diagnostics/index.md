---
title: The diagnostic code index
mode: reference
---

# The diagnostic code index

Run `koyu check --json` to obtain a [diagnostic code](reading.md) or [look up a symptom](../../howto/by-symptom.md). Each code below links to a reproduction and fix. For `validate` findings about access, site area, stairs, ramps and escalators, see [assessment rules](../validate/index.md).

## Severity and exit status {#severity}

| Severity | `check` with this severity only | `check --strict` |
|---|---|---|
| `error` | 1 | 1 |
| `warning` | 0 | 1 |

Severity belongs to the code. A change of severity requires a new code.

## Every code

### REF — references

| Code | Severity | Condition |
|---|---|---|
| [REF01](ref.md#ref01) | error | References an undefined space |

### BND — boundaries

| Code | Severity | Condition |
|---|---|---|
| [BND01](bnd.md#bnd01) | error | A boundary between a space and itself |
| [BND02](bnd.md#bnd02) | error | A duplicate boundary |
| [BND03](bnd.md#bnd03) | error | A wall or open boundary connects regions on different levels |
| [BND04](bnd.md#bnd04) | error | The spaces do not touch, so no boundary can be derived |
| [BND05](bnd.md#bnd05) | warning | Edge-restricted and unrestricted boundaries coexist on one pair |
| [BND06](bnd.md#bnd06) | warning | No edge remains on the perimeter, so the segment is of zero length |
| [BND08](bnd.md#bnd08) | warning | A face onto the outside got a default wall, because no boundary says what it looks at |

### LVL — levels

| Code | Severity | Condition |
|---|---|---|
| [LVL01](lvl.md#lvl01) | error | Two levels have the same z |

### GEO — overlapping regions

| Code | Severity | Condition |
|---|---|---|
| [GEO01](geo.md#geo01) | error | The regions of one space overlap each other |
| [GEO02](geo.md#geo02) | error | The regions of two spaces overlap |
| [GEO03](geo.md#geo03) | error | A path or surface cannot be resolved on its host |

### VRT — vertical boundaries

| Code | Severity | Condition |
|---|---|---|
| [VRT01](vrt.md#vrt01) | error | A vertical boundary needs a region and a level on both sides |
| [VRT02](vrt.md#vrt02) | error | A vertical boundary spans one step between adjacent levels |
| [VRT03](vrt.md#vrt03) | error | The spaces of a vertical boundary do not overlap in plan |
| [VRT04](vrt.md#vrt04) | warning | The space above a void boundary is not marked `void:1` |
| [VRT05](vrt.md#vrt05) | warning | An opening on a vertical boundary is not interpreted |
| [VRT06](vrt.md#vrt06) | warning | A `seg` on a vertical boundary is not interpreted |

### OPN — openings

| Code | Severity | Condition |
|---|---|---|
| [OPN01](opn.md#opn01) | error | The wrong axis for `hinge` |
| [OPN02](opn.md#opn02) | error | The openings overlap |
| [OPN03](opn.md#opn03) | warning | An opening on an open boundary has no effect on passage |
| [OPN04](opn.md#opn04) | error | There is no boundary segment on which to place the opening |
| [OPN05](opn.md#opn05) | error | There is more than one boundary segment — ambiguous |
| [OPN06](opn.md#opn06) | error | The opening is wider than the boundary segment |
| [OPN07](opn.md#opn07) | error | The wrong axis for an explicit opening position |
| [OPN08](opn.md#opn08) | error | An explicit opening position runs off the segment |
| [OPN09](opn.md#opn09) | error | The opening operation belongs to the other opening kind |
| [OPN10](opn.md#opn10) | error | A curtain-wall panel count is incompatible or fractional |
| [OPN11](opn.md#opn11) | error | The wall must contain the specified opening height |
| [OPN12](opn.md#opn12) | error | A detail disagrees with its host or lacks the selected scope or seams |
| [OPN13](opn.md#opn13) | error | An opening crosses the finished floor or ceiling of an adjacent space |
| [OPN14](opn.md#opn14) | warning | An opening dimension overrides a different written value |

### CMP — area-hosted components

| Code | Severity | Condition |
|---|---|---|
| [CMP01](cmp.md#cmp01) | error | A component definition or placement cannot be resolved |
| [CMP02](cmp.md#cmp02) | error | The transformed physical footprint leaves its host area |

### SEG — uncounted subdivisions

`area` (inside a room) is SEG01–SEG02; `seg` (along a boundary) is SEG03–SEG08.

| Code | Severity | Condition |
|---|---|---|
| [SEG01](seg.md#seg01) | error | An `area` on a space with no region |
| [SEG02](seg.md#seg02) | warning | An `area` spills outside the region |
| [SEG03](seg.md#seg03) | warning | A `seg` on an open boundary is not interpreted |
| [SEG04](seg.md#seg04) | error | There is no boundary segment on which to place the `seg` |
| [SEG05](seg.md#seg05) | error | There is more than one boundary segment for the `seg` — ambiguous |
| [SEG06](seg.md#seg06) | error | The `seg` is wider than the boundary segment |
| [SEG07](seg.md#seg07) | error | The wrong axis for an explicit `seg` position |
| [SEG08](seg.md#seg08) | error | An explicit `seg` position runs off the segment |

### ZON — zones

| Code | Severity | Condition |
|---|---|---|
| [ZON01](zon.md#zon01) | warning | There are no spaces beneath the zone |
| [ZON02](zon.md#zon02) | warning | A space shares its path with a zone |

### HGT — the height invariant

| Code | Severity | Condition |
|---|---|---|
| [HGT01](hgt.md#hgt01) | error | It collides into the floor above |
| [HGT02](hgt.md#hgt02) | error | Insufficient coverage for a partial void |
| [HGT06](hgt.md#hgt06) | error | A detail references a space without a ceiling |

### SUF — sufficiency

| Code | Severity | Condition |
|---|---|---|
| [SUF01](suf.md#suf01) | error | An indoor space in building mode has neither a space nor a level ceiling height |
| [SUF02](suf.md#suf02) | error | The level cannot be determined; not one solid can be generated |
| [SUF03](suf.md#suf03) | warning | The level has no `slab`, so not one floor is generated |
| [SUF04](suf.md#suf04) | warning | A vertical-circulation declaration produces no shape at all |

### SIT — site outline

| Code | Severity | Condition |
|---|---|---|
| [SIT01](sit.md#sit01) | error | The site shape has a duplicate vertex |
| [SIT02](sit.md#sit02) | error | The site shape is self-intersecting |
| [SIT04](sit.md#sit04) | warning | No zone corresponds to the `polygon` |
| [SIT06](sit.md#sit06) | warning | `origin` is written without `azimuth` |

SIT03 and SIT05 are [retired numbers](retired.md).

### UID — identity

| Code | Severity | Condition |
|---|---|---|
| [UID01](uid.md#uid01) | error | A `uid` cannot be a numeric value |
| [UID02](uid.md#uid02) | error | A `uid` cannot contain whitespace |
| [UID03](uid.md#uid03) | error | A duplicate `uid` |
| [UID04](uid.md#uid04) | error | A duplicate `name` within one container |

### ATT — attributes

| Code | Severity | Condition |
|---|---|---|
| [ATT01](att.md#att01) | error | The attribute takes a positive number |
| [ATT02](att.md#att02) | error | The value is not in the ledger's vocabulary |
| [ATT03](att.md#att03) | error | The key is not in the ledger and carries no namespace |

### DAY — daylight scope

| Code | Severity | Condition |
|---|---|---|
| [DAY01](day.md#day01) | error | `daylight` is either 1 (in scope) or 0 (out of scope) |

### RUN — vertical circulation

| Code | Severity | Condition |
|---|---|---|
| [RUN01](run.md#run01) | error | More than one vertical-circulation declaration on one space |
| [RUN02](run.md#run02) | error | The value must be a direction of travel, N/E/S/W |
| [RUN03](run.md#run03) | error | The run has no rectangular frame, or the level is unknown |
| [RUN05](run.md#run05) | error | `form` is invalid, or the shape is not determined |

RUN04, RUN06, RUN07 and RUN08 are [retired numbers](retired.md).

### LIN — drawn lines

| Code | Severity | Condition |
|---|---|---|
| [LIN01](lin.md#lin01) | error | The line does not separate the two spaces |
| [LIN02](lin.md#lin02) | error | A vertical boundary cannot carry a line |
| [LIN03](lin.md#lin03) | warning | The line cuts nothing |

### COL — columns

| Code | Severity | Condition |
|---|---|---|
| [COL01](col.md#col01) | warning | Not one column stands for this declaration |
| [COL02](col.md#col02) | warning | Other column declarations supersede every placement |

### VER — language-version acceptance

| Code | Severity | Condition |
|---|---|---|
| [VER01](ver.md#ver01) | error | A koyu 0.1 file has a touching pair with no boundary declared |
| [VER02](ver.md#ver02) | error | A koyu 0.3-or-earlier file has a habitable type with no `daylight` |
| [VER03](ver.md#ver03) | error | A koyu 0.4-or-earlier file uses 0.5 vocabulary |
| [VER04](ver.md#ver04) | error | A koyu 0.5-or-earlier file uses 1.0 vocabulary |
| [VER05](ver.md#ver05) | error | A file through 1.0 uses a retired structural type, omits the type or sets `outside:` or `void:` |
| [VER06](ver.md#ver06) | error | The file declares a language version newer than this build reads |
| [VER07](ver.md#ver07) | error | The file declares a version in which a key it writes is retired |
| [VER08](ver.md#ver08) | error | A pre-1.5 file uses opening presentation introduced in muro 1.5 |
| [VER09](ver.md#ver09) | error | A pre-1.5 file uses component assets or placement introduced in muro 1.5 |
| [VER10](ver.md#ver10) | error | Spatial mode requires muro 1.6 |
| [VER11](ver.md#ver11) | error | Explicit roofs, continuous column centres, beams and foundations require muro 1.7 |
| [VER12](ver.md#ver12) | error | Rotated frames, sloped Y grids, named axes and grid cells require muro 1.8 |

### SYN — syntax and composition

| Code | Severity | Condition |
|---|---|---|
| [SYN01](syn.md#syn01) | error | Syntax or composition failure without a more specific code |

## Retired numbers

`BND07` is [retired without a replacement](retired.md#bnd07-alone-has-no-replacement). See [retired codes](retired.md) for earlier meanings and successors. Codes are never reused.

## Access and daylight {#assessment}

A [consistent building](../scope.md) can have no exit or no windows. Check that both paths exist, then test a route.

```sh
koyu doors <file> /L2/bed /out/road
```

[`koyu doors`](../cli/doors.md) reports reachability. [`koyu light`](../cli/light.md) measures daylight. The schematic [access](../validate/access.md) and [daylight](../validate/daylight.md) rules assess those results, including the 1/7 criterion for rooms in scope.
