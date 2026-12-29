---
title: Glossary
mode: reference
---

# Glossary

Use these terms to find the defining [muro rules](reference/muro/index.md), [derived geometry](reference/form/index.md) and [processor contracts](reference/index.md).

Japanese equivalents help identify labels in the bundled examples.

## The skeleton — what fixes position

| Term | Definition | More |
|---|---|---|
| grid line, 通り芯 | A named coordinate on one axis. A list such as `grid X 0 3600 7200` defines X1, X2 and X3 in order. | [grid](reference/muro/grid.md) |
| grid reference, 通り参照 | A grid line with an optional offset in millimetres, such as `X2`, `X2+600` or `Y3-150`. Site polygons and local detail views also accept numeric coordinates. | [positions](reference/muro/positions.md) |
| level, レベル | A storey. It has a name and a floor level z, and optionally a base ceiling height `h` and a slab thickness `slab` | [level](reference/muro/level.md) |
| range declaration, 範囲宣言 | `level L4..L10 11000 pitch:3000` — levels in arithmetic progression declared on one line | [level](reference/muro/level.md) |
| span expansion, スパン展開 | That when the **first segment** of a space path has the form `L3..L10`, it expands across the declared levels in z order. The mechanism for writing a typical floor once: `space`, `zone` and `boundary` all expand, and indented openings come along to every expansion | [level](reference/muro/level.md) |
| stack, 積層 | `stack ev L1..L11 type:shaft` — one declaration drawing a vertical boundary between the like-named spaces of every consecutive level pair | [stack](reference/muro/stack.md) |
| band, 帯 | `band X X1..X3 Y1..Y2` plus indented `space` lines — the notation that writes dimension and order rather than position, and lets position be derived. Expanded into ordinary spaces at parse time, surviving neither in the model nor in the canonical JSON | [band](reference/muro/band.md) |
| closed band, 閉じた帯 | A band where every member carries a dimension and their sum equals the width of the band. Using no `w:rest` is the default, and reconciling the sum catches a mistyped dimension | [band](reference/muro/band.md) |
| compass, 方位 (N/E/S/W) | The primary grid uses N=+Y, E=+X, S=−Y and W=−X. [`azimuth`](reference/muro/origin.md#azimuth) gives the true bearing of +Y without changing those labels. | [orientation](reference/muro/orientation.md) |
| frame, 枠 | A [`frame`](reference/muro/grid.md#rotated-orthogonal-frames) defines local axes in the model. The optional survey `origin` and `azimuth` locate and orient the model on Earth. | [origin](reference/muro/origin.md) |
| wall centerline, 壁芯 | The reference line for room area and wall placement. In the default alignment, half the wall thickness `t` lies on each side. | [boundary](reference/muro/boundary.md) |

## The elements — what is written

| Term | Definition | More |
|---|---|---|
| space, 空間 | A named path with an optional use label and an optional region, such as a union of rectangles, a grid cell or a closed path. | [space](reference/muro/space.md) |
| path, パス | An identifier such as `/L1/A/ldk`. A path prefix selects the members of a zone. For a space, `level:` takes precedence over a declared level named by the first path segment. | [space](reference/muro/space.md) |
| type, 型 | An optional use label after the space path, such as `office`, `stair` or `parking`. It can appear on a plan or select a group for aggregation or validation. State `outside:`, `void:` and `daylight:` explicitly. | [space](reference/muro/space.md) |
| exterior, 外部 | A space marked `outside:1`. It may omit its region. Add `road:<width>` in millimetres to represent a road. | [space](reference/muro/space.md) |
| void, 吹抜け | A space marked `void:1` has no floor and contributes no floor area. A vertical boundary with `type:void` connects levels without allowing passage. | [boundary](reference/muro/boundary.md) |
| boundary, 境界 | A relation between two spaces. Shared edges supply wall segments. A line or path can specify the boundary geometry. | [boundary](reference/muro/boundary.md) |
| kind (of a boundary) | The word that states only the topology of the relation. Horizontally `wall` / `open`; vertically `stair` / `shaft` / `void` | [boundary](reference/muro/boundary.md) |
| opening, 開口 | A `door` or `window` indented under a boundary. A door allows passage. A window can contribute to daylight. The placement, asset or bound detail supplies the width. | [door](reference/muro/door.md) / [window](reference/muro/window.md) |
| asset, アセット | A named reusable definition. Door and window assets supply defaults to openings; component assets supply fixed plan dimensions and an external SVG to a named area. It is not a fourth element and does not create geometry by itself | [asset](reference/muro/asset.md) |
| zone, ゾーン | A **counted** aggregation with no geometry, bundling the spaces beneath it by path prefix. Make the parent one of these when you want children that have regions | [zone](reference/muro/zone.md) |
| uncounted subdivision, 数えない分節 | A division that affects neither area, room count, graph, nor passage. `area` is a region inside a space and may also host one component; `seg` is an interval along a boundary | [area](reference/muro/area.md) / [seg](reference/muro/boundary.md#seg) |
| site polygon, 敷地形状 | `polygon /site x,y x,y …` gives the site outline in model coordinates, in millimetres. | [polygon](reference/muro/origin.md#polygon) |
| line, 線 | A declaration subordinate to a boundary that makes it follow a straight line drawn in grid references. Diagonals are written this way, and no vertex coordinate appears in the source | [line](reference/muro/line.md) |
| column, 柱 | `column 900 B2..L6` places an array at eligible grid intersections. `x:` and `y:` restrict the array. `at:` selects an explicit centre. | [column](reference/muro/column.md) |
| uid | An opaque persistent identity token attached to a space or a zone. Unique across the whole model and never derived from the path. **It exists for joining against an external register across a rename**; references inside the repository stay on paths. Those two are the closed list of what can carry one, and generation is random | [identity](reference/identity.md) |

## Attributes — the three tiers

**Every attribute key is either in the ledger or carries a namespace.** A key that is in neither is diagnostic ATT03 (an error). The boundary exists to keep "not looked at" distinct from "looked at and fine".

| Term | Definition | More |
|---|---|---|
| structural tier, 構造層 | Attributes that change meaning. Rewrite one and area, passage or the population of a verdict moves (`level`, `air`, `road`, `site`, `daylight`, …) | [attributes](reference/muro/attributes.md) |
| interpreted tier, 解釈層 | Attributes that are read and affect numbers or display (`w`, `h`, `t`, `sill`, `ceiling`, `name`, `at`, …). Their value form is checked, and a value written but not interpreted becomes a diagnostic | [attributes](reference/muro/attributes.md) |
| carry tier, 運搬層 | Attributes the tools never interpret, only carry (`spec`, `fire`, `sound`, `floor`, …). What IFC makes an element class is an attribute value here | [attributes](reference/muro/attributes.md) |
| namespace, 名前空間 | An application key such as `acme.sensor` or `bems.temp` starts with a lowercase letter. Use lowercase letters, digits, hyphens and underscores in at least two nonempty segments separated by dots. | [attributes](reference/muro/attributes.md) |
| the `spec` vocabulary | The carry-tier key holding the name of a thing (RC, LGS, railing, curtain wall…). The tools do not interpret it | [attributes](reference/muro/attributes.md) |
| `air` | `air:1` = something is there but it blocks neither outside air nor light (a railing, a fence, a balustrade). It affects the derivation of semi-outdoor, the daylight coefficient, and thin-line drawing | [attributes](reference/muro/attributes.md) |
| `edge` | Selects a face by direction. Read it from the first space when both have regions, or from the only space with a region. A single opening needs a unique segment. | [boundary](reference/muro/boundary.md) |
| `daylight` | The declaration of whether a space joins the daylight population. `daylight:1` is in scope, `daylight:0` is out. **It is never inferred from the type** | [daylight](reference/validate/daylight.md) |

## Derived properties — what is not written

| Term | Definition | More |
|---|---|---|
| derivation, 導出 | Something determined mechanically and **uniquely** from the authored composition (wall segments, areas, adjacency, semi-outdoor, passability). Absent from the source | [form](reference/form/index.md) |
| generation, 生成 | Something *not* uniquely determined. The plan drawing is one, and that several drawings come from one composition is not a defect | [plan](reference/form/plan.md) |
| shared edge, 共有辺 | A common length along the outlines of two regions on the same level. A corner alone has zero length. | [boundaries](reference/form/boundaries.md) |
| default boundary, 既定境界 | In building mode a wall closes an undeclared contact between touching spaces and each unassigned exterior run. These walls have no openings and are absent from canonical JSON. Spatial mode leaves those contacts unresolved. | [defaults](reference/muro/defaults.md) |
| vertical adjacency, 垂直の隣接 | Overlap in plan on consecutive levels. Only a `type:stair` boundary permits passage between them. Floor geometry depends on the level’s `slab:` and the space. | [vertical runs](reference/form/vertical-runs.md) |
| semi-outdoor, 半屋外 | A space with a region that carries an `open` or `air:1` boundary with the outside. **Derived rather than declared**; not counted in the interior floor area but reported separately. Balconies, external stairs and terraces become this | [regions](reference/form/regions.md) |
| covered above, 庇下 | A region overlaps another space on a higher level. Daylight measurement uses a factor of 0.7 through such a semi-outdoor space. The overlap test reads spaces, independently of roof declarations. | [regions](reference/form/regions.md) |
| passability, 通行可能性 | A `wall` is passable only with a door, `open` and `stair` are always passable, and `shaft` and `void` never are. `air:1` is about shielding, not passage | [boundaries](reference/form/boundaries.md) |
| height invariant, 高さの不変量 | For an ordinary room with a known ceiling height and upper slab, their combined height must fit the storey. HGT01 reports conflicts. A void above the room can allow a taller ceiling. | [height diagnostics](reference/diagnostics/hgt.md) |
| interior floor area, 屋内床面積 | The sum of indoor areas measured to wall centrelines. A counted space has a region and level. `outside:1`, `void:1` and semi-outdoor spaces are excluded. | [stats](reference/cli/stats.md) |
| the effect of a drawn line | For a boundary carrying a `line`, what that line actually did. `"cut"` means it cut the region, `"nothing"` means it cut nothing, `"undetermined"` means it could not be settled | [boundaries](reference/form/boundaries.md) |

## Files and versions

| Term | Definition | More |
|---|---|---|
| author format (.muro) | The textual source format that people and LLMs read and write. One line is one sentence, and indentation expresses subordination | [notation](reference/muro/index.md) |
| composition, 合成 (import) | `import ./L1.muro` — loading a layer by a path relative to the file that wrote it. Double imports and cycles are idempotent | [import](reference/muro/import.md) |
| layer, レイヤー | One file taking part in composition. It is the unit of division of labour, and **layers have strength** — a layer read later is stronger. Collisions (duplicate paths, asset names or grids) become build errors carrying provenance. Nothing is ever silently overwritten | [composition](reference/muro/composition.md) |
| base layer, base層 (entry) | Composition starts here. Only the entry may set the language version and `mode spatial`. Other layers can supply `name`, `unit mm`, `grid` and `level`. Define grids and levels before use. | [declaration rules](reference/muro/import.md#what-is-declared-exactly-once) |
| `over` / `drop` | The forms by which a stronger layer overrides (`over`) or withdraws (`drop`) a declaration from a weaker one. Refused when the name does not resolve to exactly one target | [over / drop](reference/muro/over-drop.md) |
| provenance, 出所 (file:line) | The position a diagnostic points at, expressed as the name of a layer that took part in composition and a line number | [reading diagnostics](reference/diagnostics/reading.md) |
| language version | `muro 1.5` — the version of the semantics of the notation, written once in the base layer. **Omitted, the file is read as `1.1` — and always will be.** The word is `muro` from 1.2 and `koyu` at 1.1 and earlier | [version](reference/muro/version.md) |
| format version, 形式版 | The version of the spelling of the canonical JSON (the `format` field). It moves independently of the language version | [machine format](reference/json/index.md) |
| canonical JSON, 正準JSON | The machine format emitted by `koyu json`. **Byte-identical for the same composition every time**, with keys in ascending code-point order and text NFC-normalised. It holds **only what was written** — derived artifacts such as default boundaries never appear. It is the ground for diffs, hashes and external connections | [machine format](reference/json/index.md) |
| semantic diff, 意味差分 | `koyu diff` compares composed models. It ignores formatting and uses `uid` to match renames. A bare wall can match its implicit counterpart in building mode. In spatial mode removing the wall leaves an unresolved face. Order can matter, for example for coincident column arrays. | [diff](reference/cli/diff.md) |

## Checking and questions

`check` tests the composition, `validate` assesses rules and drawing tools render the derived geometry.

| Term | Definition | More |
|---|---|---|
| diagnostic, 診断 | The primary form of `check`. One structured item consisting of `code`, `severity`, `message`, provenance, target paths and related positions | [diagnostics](reference/diagnostics/index.md) |
| diagnostic code | An identifier with a fixed severity, such as BND04. Read it in `koyu check --json`. The human-readable `check` message omits the code. | [diagnostics](reference/diagnostics/index.md) |
| error / warning | An error says the composition does not stand; a warning says something is suspect. `--strict` makes a warning exit 1 as well | [check](reference/cli/check.md) |
| finding, 判定 | The primary form of `validate`, consisting of `rule`, `level`, `message` and provenance. **It is a different type from a diagnostic** — being impossible to confuse is what this type is for | [validation](reference/validate/index.md) |
| validation rule | A name such as `koyu.schematic.site.escape`. Its `level` is one of `violation` (it was not met) or `caution` (it is suspect). **That is architectural weight**, not a way the composition is broken | [validation](reference/validate/index.md) |
| question, 問い | A different reading of the same description. `doors` (circulation) / `stats` (area) / `light` (daylight) / `site` / `levels` (section stack-up) / `runs` (risers and slope) / `graph` (adjacency) | [CLI](reference/cli/index.md) |
| unreachable, 到達不能 | The state where `doors` finds no route through the space graph. **It happens with a green `check`** — a wall with no door cannot be passed, so a building that declares not one door stays green while being perfectly sealed | [access](reference/validate/access.md) |
| daylighting, 採光 | `light` measures effective window area and floor area for rooms marked `daylight:1`. The schematic profile compares effective window area with one seventh of the floor area. | [daylight](reference/validate/daylight.md) |
| road frontage, 接道 | Sum of the boundary segment lengths between spaces under the selected site zone and a road marked `outside:1` and `road:<width>`. The path under the zone determines which contacts count. | [site](reference/validate/site.md) |
| MCP server | `koyu-mcp` — the entrance for agents. A dependency-free stdio server whose tools follow the standard loop `model_summary` → `layers` → `write_layer` → `check` | [MCP](reference/mcp/index.md) |
| public surface, 公開面 | The set of names written down as the TypeScript API | [API](reference/api/index.md) |

## Neighbouring words (outside koyu)

| Term | Definition |
|---|---|
| BIM | Building information modelling. A model combines geometry and descriptive data for a building. |
| IFC | buildingSMART's open standard for exchanging building information. STEP Physical Files refer to entities by local numbers, which can change on export. |
| IfcSpace | The IFC entity for a room or a region. It exists in the standard, but on many projects it is treated as secondary information derived from what the elements happen to enclose |
| IFC5 / IFCX | The next-generation standard under development and its JSON form. It adopts text and composition, but what it carries is still the ontology of a building as an object |
| OpenUSD | A framework for scene description. koyu borrows only mechanism from it — the path namespace, and the non-destructive layering of overrides |
| 建築 / 建築物 | Japanese distinguishes the two. 建築物 is the category of a building as a legal object, and IFC and CityGML are ontologies of that side. **What koyu writes is the other side, 建築** — the articulation, connection and hierarchy of space |

Japanese building and regulatory terms — coverage ratio, floor area ratio, frontage, habitable room, section stack-up — are in [Japanese building and regulatory terms](glossary/japanese-building-terms.md). The measured comparison with IFC is in [koyu measured against IFC](examples/vs-ifc.md).
