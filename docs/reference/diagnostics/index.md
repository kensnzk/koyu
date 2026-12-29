---
title: The diagnostic code index
mode: reference
---

# The diagnostic code index

Run `koyu check --json` to obtain a code. The tables below give its severity and link to reproductions and fixes. See [diagnostic fields](reading.md) for the JSON format. For `validate` results, use [assessment rules](../validate/index.md).

## There are only two severities

| Severity | `check` with this severity only | `check --strict` |
|---|---|---|
| `error` | 1 | 1 |
| `warning` | 0 | 1 |

Severity belongs to the code. A change of severity requires a new code.

## Looking up by symptom

| Symptom | Codes to look at |
|---|---|
| You wrote a boundary and were told the spaces "do not touch" | [BND04](bnd.md#bnd04) |
| You placed a door or window and were told "there is more than one segment" | [OPN05](opn.md#opn05) |
| You cannot get a window onto an external wall | [OPN04](opn.md#opn04) [OPN05](opn.md#opn05) |
| You wrote a stair or a void and were told off | [VRT01](vrt.md#vrt01) [VRT02](vrt.md#vrt02) [VRT03](vrt.md#vrt03) |
| You put a door on a stair and were told it "is not interpreted" | [VRT05](vrt.md#vrt05) |
| You laid out spaces and were told "the regions overlap" | [GEO02](geo.md#geo02) |
| The overlap appeared while subdividing a dwelling into rooms | [GEO02](geo.md#geo02) — the fix is not the layout |
| A path on a boundary is reported undefined | [REF01](ref.md#ref01) |
| A floor finish written as an `area` will not pass | [SEG01](seg.md#seg01) [SEG02](seg.md#seg02) |
| You thought you wrote a level and were told "its level cannot be determined" | [SUF02](suf.md) |
| The floor-height arithmetic does not pass | [HGT01](hgt.md) [HGT02](hgt.md) |
| No ceiling height or slab thickness written, and neither ceilings nor floors are generated | [SUF01](suf.md) [SUF03](suf.md) |
| You wrote an attribute and it had no effect | [ATT01](att.md) [ATT02](att.md) [ATT03](att.md) |
| The site's figures do not agree | `check` does not say — `koyu validate`'s `koyu.schematic.site.escape` / `koyu.schematic.site.area` do |
| The stair's going or slope is cramped | `check` does not say — `koyu validate`'s `koyu.schematic.stair.proportion` / `koyu.schematic.ramp.declared-slope` / `koyu.schematic.escalator.usual-slope` do |
| Nobody said which outside a face looks at | [BND08](bnd.md#bnd08) — the wall is derived either way, and the warning asks for the name |
| Loading stops before a model is available | [Specific version code](ver.md) or [SYN01](syn.md) |

## Every code

The order is the ledger's.

### REF — references

| Code | severity | One line |
|---|---|---|
| [REF01](ref.md#ref01) | error | References an undefined space |

### BND — boundaries

| Code | severity | One line |
|---|---|---|
| [BND01](bnd.md#bnd01) | error | A boundary between a space and itself |
| [BND02](bnd.md#bnd02) | error | A duplicate boundary |
| [BND03](bnd.md#bnd03) | error | A wall boundary to a space on a different level |
| [BND04](bnd.md#bnd04) | error | The spaces do not touch, so no boundary can be derived |
| [BND05](bnd.md#bnd05) | warning | Edge-restricted and unrestricted boundaries coexist on one pair |
| [BND06](bnd.md#bnd06) | warning | No edge remains on the perimeter, so the segment is of zero length |
| [BND08](bnd.md#bnd08) | warning | A face onto the outside got a default wall, because no boundary says what it looks at |

### LVL — levels

| Code | severity | One line |
|---|---|---|
| [LVL01](lvl.md) | error | Two levels have the same z |

### GEO — overlapping regions

| Code | severity | One line |
|---|---|---|
| [GEO01](geo.md#geo01) | error | The regions of one space overlap each other |
| [GEO02](geo.md#geo02) | error | The regions of two spaces overlap |
| [GEO03](geo.md#geo03) | error | A path or surface cannot be resolved on its host |

### VRT — vertical boundaries

| Code | severity | One line |
|---|---|---|
| [VRT01](vrt.md#vrt01) | error | A vertical boundary needs a region and a level on both sides |
| [VRT02](vrt.md#vrt02) | error | A vertical boundary spans one step between adjacent levels |
| [VRT03](vrt.md#vrt03) | error | The spaces of a vertical boundary do not overlap in plan |
| [VRT04](vrt.md#vrt04) | warning | The space above a void boundary is not `type:void` |
| [VRT05](vrt.md#vrt05) | warning | An opening on a vertical boundary is not interpreted |
| [VRT06](vrt.md#vrt06) | warning | A `seg` on a vertical boundary is not interpreted |

### OPN — openings

| Code | severity | One line |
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

| Code | severity | One line |
|---|---|---|
| [CMP01](cmp.md#cmp01) | error | A component definition or placement cannot be resolved |
| [CMP02](cmp.md#cmp02) | error | The transformed physical footprint leaves its host area |

### SEG — uncounted subdivisions

`area` (inside a room) is SEG01–SEG02; `seg` (along a boundary) is SEG03–SEG08.

| Code | severity | One line |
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

| Code | severity | One line |
|---|---|---|
| [ZON01](zon.md) | warning | There are no spaces beneath the zone |
| [ZON02](zon.md) | warning | A space shares its path with a zone |

### HGT — the height invariant

| Code | severity | One line |
|---|---|---|
| [HGT01](hgt.md) | error | It collides into the floor above |
| [HGT02](hgt.md) | error | Insufficient coverage for a partial void |
| [HGT06](hgt.md#hgt06) | error | A detail references a space without a ceiling |

### SUF — sufficiency

| Code | severity | One line |
|---|---|---|
| [SUF01](suf.md) | error | An indoor space in building mode has neither a space nor a level ceiling height |
| [SUF02](suf.md) | error | The level cannot be determined; not one solid can be generated |
| [SUF03](suf.md) | warning | The level has no `slab`, so not one floor is generated |
| [SUF04](suf.md) | warning | A vertical-circulation declaration produces no shape at all |

### SIT — site outline

| Code | severity | One line |
|---|---|---|
| [SIT01](sit.md) | error | The site shape has a duplicate vertex |
| [SIT02](sit.md) | error | The site shape is self-intersecting |
| [SIT04](sit.md) | warning | No zone corresponds to the `polygon` |
| [SIT06](sit.md) | warning | `origin` is written without `azimuth` |

SIT03 and SIT05 are [retired numbers](retired.md).

### UID — identity

| Code | severity | One line |
|---|---|---|
| [UID01](uid.md) | error | A `uid` cannot be a token of digits alone |
| [UID02](uid.md) | error | A `uid` cannot contain whitespace |
| [UID03](uid.md) | error | A duplicate `uid` |
| [UID04](uid.md) | error | A duplicate `name` within one container |

### ATT — attributes

| Code | severity | One line |
|---|---|---|
| [ATT01](att.md) | error | The attribute takes a positive number |
| [ATT02](att.md) | error | The value is not in the ledger's vocabulary |
| [ATT03](att.md) | error | The key is not in the ledger and carries no namespace |

### DAY — daylight scope

| Code | severity | One line |
|---|---|---|
| [DAY01](day.md) | error | `daylight` is either 1 (in scope) or 0 (out of scope) |

### RUN — vertical circulation

| Code | severity | One line |
|---|---|---|
| [RUN01](run.md) | error | More than one vertical-circulation declaration on one space |
| [RUN02](run.md) | error | The value must be a direction of travel, N/E/S/W |
| [RUN03](run.md) | error | The run has no rectangular frame, or the level is unknown |
| [RUN05](run.md) | error | `form` is invalid, or the shape is not determined |

RUN04, RUN06, RUN07 and RUN08 are [retired numbers](retired.md).

### LIN — drawn lines

| Code | severity | One line |
|---|---|---|
| [LIN01](lin.md) | error | The line does not separate the two spaces |
| [LIN02](lin.md) | error | A vertical boundary cannot carry a line |
| [LIN03](lin.md) | warning | The line cuts nothing |

### COL — columns

| Code | severity | One line |
|---|---|---|
| [COL01](col.md) | warning | Not one column stands for this declaration |
| [COL02](col.md) | warning | Other column declarations supersede every placement |

### VER — language-version acceptance

| Code | severity | One line |
|---|---|---|
| [VER01](ver.md) | error | A koyu 0.1 file has a touching pair with no boundary declared |
| [VER02](ver.md) | error | A koyu 0.3-or-earlier file has a habitable type with no `daylight` |
| [VER03](ver.md) | error | A koyu 0.4-or-earlier file uses 0.5 vocabulary |
| [VER04](ver.md) | error | A koyu 0.5-or-earlier file uses 1.0 vocabulary |
| [VER05](ver.md) | error | A file through 1.0 uses a retired structural type, omits the type or sets `outside:` or `void:` |
| [VER06](ver.md) | error | The file declares a language version newer than this build reads |
| [VER07](ver.md) | error | The file declares a version in which a key it writes is retired |
| [VER08](ver.md) | error | A pre-1.5 file uses opening presentation introduced in muro 1.5 |
| [VER09](ver.md#ver09) | error | A pre-1.5 file uses component assets or placement introduced in muro 1.5 |
| [VER10](ver.md#ver10) | error | Spatial mode requires muro 1.6 |
| [VER11](ver.md#ver11) | error | Explicit roofs, continuous column centres, beams and foundations require muro 1.7 |
| [VER12](ver.md#ver12) | error | Rotated frames, sloped Y grids, named axes and grid cells require muro 1.8 |

### SYN — syntax and composition

| Code | severity | One line |
|---|---|---|
| [SYN01](syn.md) | error | Syntax or composition failure without a more specific code |

When loading fails, `check --json` preserves a specific error code or falls back to [SYN01](syn.md).

## Retired numbers

`BND07` is [retired without a replacement](retired.md#bnd07-alone-has-no-replacement). See [retired codes](retired.md) for earlier meanings and successors. Codes are never reused.

## What a green check has not looked at

A [consistent building](../scope.md) can have no exit or no windows. Check that both paths exist, then test a route.

```sh
koyu doors <file> /L2/bed /out/road
```

[`koyu doors`](../cli/doors.md) reports reachability. [`koyu light`](../cli/light.md) measures daylight. The schematic [access](../validate/access.md) and [daylight](../validate/daylight.md) rules assess those results, including the 1/7 criterion for rooms in scope.
